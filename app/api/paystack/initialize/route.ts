import { and, eq, inArray, or } from "drizzle-orm";
import { NextResponse } from "next/server";

import {
  inventory,
  productOptions,
  productOptionValues,
  products,
  productVariants,
  variantOptionValues,
} from "@/database";
import { getDeliverySettings } from "@/lib/delivery-config";
import { deliveryFeeFor } from "@/lib/delivery-settings";
import { reserveStock, releaseReservations, type StockLine } from "@/lib/inventory";
import { db } from "@/lib/drizzleconnect";
import {
  createPaymentReference,
  EMAIL_PATTERN,
  initializeTransaction,
  MAX_CART_ITEMS,
  MAX_QUANTITY,
  PaystackError,
  toKobo,
  type CheckoutMetadata,
  type CheckoutMetadataItem,
} from "@/lib/paystack";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHONE_PATTERN = /^[+()\d\s-]{7,20}$/;

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const fail = (message: string, status = 400) =>
  NextResponse.json({ message }, { status });

interface RequestedLine {
  identifier: string;
  variantId: string | null;
  quantity: number;
}

export async function POST(request: Request): Promise<NextResponse> {
  const body = asRecord(await request.json().catch(() => null));

  if (!body) return fail("A JSON body is required.");

  const customer = asRecord(body.customer);
  const delivery = asRecord(body.delivery);

  const customerName =
    customer && typeof customer.name === "string"
      ? customer.name.trim()
      : "";
  const email =
    customer && typeof customer.email === "string"
      ? customer.email.trim().toLowerCase()
      : "";
  const phone =
    customer && typeof customer.phone === "string"
      ? customer.phone.trim()
      : "";

  if (customerName.length < 2 || customerName.length > 120) {
    return fail("A valid full name is required.");
  }

  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return fail("A valid email address is required.");
  }

  if (phone && !PHONE_PATTERN.test(phone)) {
    return fail("A valid phone number is required.");
  }

  const deliveryType = delivery?.deliveryType;

  if (deliveryType !== "doorstep" && deliveryType !== "branch") {
    return fail("Choose a valid delivery method.");
  }

  const address =
    typeof delivery?.address === "string" ? delivery.address.trim() : "";

  if (!address || address.length > 500) {
    return fail("A delivery address is required.");
  }

  const settings = await getDeliverySettings();

  if (deliveryType === "branch" && !settings.branchLocations.includes(address)) {
    return fail("Choose a valid pickup branch.");
  }

  if (
    !Array.isArray(body.items) ||
    body.items.length === 0 ||
    body.items.length > MAX_CART_ITEMS
  ) {
    return fail(`Your cart must contain between 1 and ${MAX_CART_ITEMS} items.`);
  }

  const requested: RequestedLine[] = [];

  for (const rawItem of body.items) {
    const item = asRecord(rawItem);
    const identifier =
      item && typeof item.productId === "string" ? item.productId.trim() : "";
    const quantity = item?.quantity;
    const variantId =
      item && typeof item.variantId === "string" && item.variantId.trim()
        ? item.variantId.trim()
        : null;

    if (!identifier) return fail("Every cart item needs a product id.");

    if (variantId && !UUID_PATTERN.test(variantId)) {
      return fail("A cart item has an invalid variant.");
    }

    if (
      typeof quantity !== "number" ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > MAX_QUANTITY
    ) {
      return fail(`Quantity must be a whole number between 1 and ${MAX_QUANTITY}.`);
    }

    requested.push({ identifier, variantId, quantity });
  }

  const identifiers = [...new Set(requested.map((item) => item.identifier))];
  const uuidIdentifiers = identifiers.filter((identifier) =>
    UUID_PATTERN.test(identifier),
  );

  const rows = await db
    .select()
    .from(products)
    .where(
      and(
        eq(products.isActive, true),
        uuidIdentifiers.length > 0
          ? or(
              inArray(products.slug, identifiers),
              inArray(products.id, uuidIdentifiers),
            )
          : inArray(products.slug, identifiers),
      ),
    );

  const byIdentifier = new Map<string, (typeof rows)[number]>();

  for (const product of rows) {
    byIdentifier.set(product.slug, product);
    byIdentifier.set(product.id, product);
  }

  const metadataItems: CheckoutMetadataItem[] = [];
  const stockLines: StockLine[] = [];
  let itemsSubtotalKobo = 0;

  for (const item of requested) {
    const product = byIdentifier.get(item.identifier);

    if (!product) {
      return fail(`Product "${item.identifier}" is no longer available.`);
    }

    const variantRows = await db
      .select({
        id: productVariants.id,
        sku: productVariants.sku,
        price: productVariants.price,
        quantity: inventory.quantity,
        reserved: inventory.reserved,
      })
      .from(productVariants)
      .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
      .where(
        and(
          eq(productVariants.productId, product.id),
          eq(productVariants.isActive, true),
          item.variantId ? eq(productVariants.id, item.variantId) : undefined,
        ),
      );

    if (variantRows.length === 0) {
      return fail(`${product.title} is no longer available in that option.`);
    }

    if (variantRows.length > 1) {
      return fail(`Choose an option for ${product.title} before paying.`);
    }

    const variant = variantRows[0];
    const available = Math.max(
      0,
      (variant.quantity ?? 0) - (variant.reserved ?? 0),
    );

    if (available < item.quantity) {
      return fail(
        `${product.title} only has ${available} left in that option.`,
      );
    }

    const unitPriceKobo = toKobo(variant.price);

    if (unitPriceKobo <= 0) {
      return fail(`${product.title} does not have a valid price.`);
    }

    const optionRows = await db
      .select({
        name: productOptions.name,
        value: productOptionValues.value,
      })
      .from(variantOptionValues)
      .innerJoin(
        productOptionValues,
        eq(productOptionValues.id, variantOptionValues.optionValueId),
      )
      .innerJoin(
        productOptions,
        eq(productOptions.id, productOptionValues.optionId),
      )
      .where(eq(variantOptionValues.variantId, variant.id))
      .orderBy(productOptions.sortOrder, productOptionValues.sortOrder);

    const variantLabel =
      optionRows.length > 0
        ? optionRows.map((option) => option.value).join(" / ")
        : "Standard";

    itemsSubtotalKobo += unitPriceKobo * item.quantity;
    stockLines.push({ variantId: variant.id, quantity: item.quantity });

    metadataItems.push({
      productId: product.id,
      variantId: variant.id,
      name: product.title,
      variantLabel,
      sku: variant.sku,
      quantity: item.quantity,
      unitPriceKobo,
    });
  }

  const deliveryFeeNaira = deliveryFeeFor(settings, deliveryType);
  const deliveryFeeKobo = Math.round(deliveryFeeNaira * 100);
  const amountKobo = itemsSubtotalKobo + deliveryFeeKobo;

  if (amountKobo <= 0) {
    return fail("The order total must be greater than zero.");
  }

  const metadata: CheckoutMetadata = {
    version: 3,
    expectedAmountKobo: amountKobo,
    itemsSubtotalKobo,
    deliveryFeeKobo,
    customer: {
      email,
      name: customerName,
      phone: phone || undefined,
      deliveryType,
      address,
    },
    items: metadataItems,
  };

  const baseUrl = (
    process.env.NEXT_PUBLIC_BASE_URL || new URL(request.url).origin
  ).replace(/\/+$/, "");

  // Hold the stock first so two simultaneous checkouts cannot buy the last unit.
  const reference = createPaymentReference();
  const reserved = await reserveStock(stockLines, reference);

  if (!reserved.ok) {
    return fail(reserved.message, 409);
  }

  try {
    const { authorization_url, reference: confirmedReference } =
      await initializeTransaction({
        email,
        amountKobo,
        callbackUrl: `${baseUrl}/checkout/callback`,
        metadata,
        reference,
      });

    if (confirmedReference !== reference) {
      // Paystack should echo our reference; if it does not, move the holds.
      await releaseReservations(reference);
      await reserveStock(stockLines, confirmedReference);
    }

    return NextResponse.json({
      authorization_url,
      reference: confirmedReference,
      amountKobo,
      deliveryFeeKobo,
      itemsSubtotalKobo,
    });
  } catch (error) {
    await releaseReservations(reference);

    if (error instanceof PaystackError) {
      return fail(error.message, error.status);
    }

    console.error("Paystack initialize error:", error);

    return fail("Could not start the payment. Please try again.", 502);
  }
}
