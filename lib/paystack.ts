import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";

import { checkouts, orders, type Checkout, type NewOrder } from "@/database";
import { getDeliverySettings } from "@/lib/delivery-config";
import {
  deliveryFeeFor,
  type DeliveryType,
  type DeliverySettings,
} from "@/lib/delivery-settings";
import { commitReservations, releaseReservations } from "@/lib/inventory";
import { db } from "@/lib/drizzleconnect";

const PAYSTACK_API_URL =
  process.env.PAYSTACK_API_URL ?? "https://api.paystack.co";

export const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const MAX_CART_ITEMS = 50;
export const MAX_QUANTITY = 99;

const REFERENCE_PATTERN = /^[A-Za-z0-9_-]{6,120}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class PaystackError extends Error {
  constructor(
    message: string,
    readonly status: number = 502,
  ) {
    super(message);
    this.name = "PaystackError";
  }
}

// Raised when Paystack succeeds but the payment does not match the order we
// stored at initialization. Retrying cannot fix it, so callers must not retry.
export class PaymentVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaymentVerificationError";
  }
}

/** One cart line stored in Paystack metadata and later written to `orders`. */
export interface CheckoutMetadataItem {
  productId: string;
  variantId: string;
  name: string;
  variantLabel: string;
  sku: string;
  quantity: number;
  unitPriceKobo: number;
}

export interface CheckoutMetadata {
  version: 3;
  expectedAmountKobo: number;
  itemsSubtotalKobo: number;
  deliveryFeeKobo: number;
  customer: {
    email: string;
    name: string;
    phone?: string;
    deliveryType: DeliveryType;
    address: string;
  };
  items: CheckoutMetadataItem[];
}

export interface PaystackTransaction {
  status: string;
  reference: string;
  amount: number;
  currency: string;
  metadata: unknown;
}

interface PaystackResponse<T> {
  status: boolean;
  message: string;
  data?: T;
}

interface InitializeData {
  authorization_url: string;
  access_code: string;
  reference: string;
}

export const toKobo = (amount: string | number): number => {
  const parsed = typeof amount === "number" ? amount : Number(amount);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
};

export const isReference = (value: string): boolean =>
  REFERENCE_PATTERN.test(value);

/**
 * A reference we create up front, so stock reservations, Paystack and the
 * checkout row all share one idempotency key.
 */
export const createPaymentReference = (): string =>
  `PH-${randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`;

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const isKoboAmount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0;

const isKobo = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

async function paystackRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;

  if (!secretKey) {
    throw new PaystackError("PAYSTACK_SECRET_KEY is not configured.", 500);
  }

  const response = await fetch(`${PAYSTACK_API_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
    cache: "no-store",
  });

  let payload: PaystackResponse<T> | null = null;

  try {
    payload = (await response.json()) as PaystackResponse<T>;
  } catch {
    // A non-JSON body carries no usable detail; the status code is the signal.
  }

  if (!response.ok || !payload?.status || !payload.data) {
    throw new PaystackError(
      payload?.message ?? `Paystack request failed (${response.status}).`,
      response.status >= 400 && response.status < 500 ? 400 : 502,
    );
  }

  return payload.data;
}

export async function initializeTransaction(input: {
  email: string;
  amountKobo: number;
  callbackUrl: string;
  metadata: CheckoutMetadata;
  reference?: string;
}): Promise<{ authorization_url: string; reference: string }> {
  const data = await paystackRequest<InitializeData>("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email: input.email,
      amount: input.amountKobo,
      currency: "NGN",
      callback_url: input.callbackUrl,
      metadata: input.metadata,
      ...(input.reference ? { reference: input.reference } : {}),
    }),
  });

  return {
    authorization_url: data.authorization_url,
    reference: data.reference,
  };
}

export async function verifyTransaction(
  reference: string,
): Promise<PaystackTransaction> {
  return paystackRequest<PaystackTransaction>(
    `/transaction/verify/${encodeURIComponent(reference)}`,
  );
}

export function parseCheckoutMetadata(
  raw: unknown,
  settings: DeliverySettings,
): CheckoutMetadata | null {
  let value = raw;

  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }

  const record = asRecord(value);

  if (!record || record.version !== 3) return null;

  const customer = asRecord(record.customer);

  if (!customer) return null;

  const email =
    typeof customer.email === "string"
      ? customer.email.trim().toLowerCase()
      : "";
  const name = typeof customer.name === "string" ? customer.name.trim() : "";
  const phone =
    typeof customer.phone === "string" ? customer.phone.trim() : undefined;
  const address =
    typeof customer.address === "string" ? customer.address.trim() : "";
  const deliveryType = customer.deliveryType;

  if (!EMAIL_PATTERN.test(email) || !name || !address) return null;
  if (deliveryType !== "doorstep" && deliveryType !== "branch") return null;
  if (phone !== undefined && (phone.length === 0 || phone.length > 30)) {
    return null;
  }

  if (
    !Array.isArray(record.items) ||
    record.items.length === 0 ||
    record.items.length > MAX_CART_ITEMS
  ) {
    return null;
  }

  const items: CheckoutMetadataItem[] = [];
  let itemsSubtotalKobo = 0;

  for (const rawItem of record.items) {
    const item = asRecord(rawItem);

    if (!item) return null;
    if (typeof item.productId !== "string" || !UUID_PATTERN.test(item.productId)) {
      return null;
    }
    if (typeof item.variantId !== "string" || !UUID_PATTERN.test(item.variantId)) {
      return null;
    }
    if (
      typeof item.name !== "string" ||
      item.name.trim().length === 0 ||
      item.name.length > 200
    ) {
      return null;
    }
    if (
      typeof item.variantLabel !== "string" ||
      item.variantLabel.trim().length === 0 ||
      item.variantLabel.length > 300
    ) {
      return null;
    }
    if (
      typeof item.sku !== "string" ||
      item.sku.trim().length === 0 ||
      item.sku.length > 100
    ) {
      return null;
    }
    if (!isKoboAmount(item.unitPriceKobo)) return null;
    if (
      typeof item.quantity !== "number" ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > MAX_QUANTITY
    ) {
      return null;
    }

    items.push({
      productId: item.productId,
      variantId: item.variantId,
      name: item.name.trim(),
      variantLabel: item.variantLabel.trim(),
      sku: item.sku.trim(),
      quantity: item.quantity,
      unitPriceKobo: item.unitPriceKobo,
    });

    itemsSubtotalKobo += item.unitPriceKobo * item.quantity;
  }

  const deliveryFeeKobo = record.deliveryFeeKobo;

  if (!isKobo(deliveryFeeKobo)) return null;

  // The fee must still match the admin-configured delivery settings, so stale
  // or edited metadata cannot be used to pay less than the configured fee.
  if (
    deliveryFeeKobo !==
    Math.round(deliveryFeeFor(settings, deliveryType) * 100)
  ) {
    return null;
  }

  if (record.itemsSubtotalKobo !== itemsSubtotalKobo) return null;

  // The stored total must agree with items + delivery, or metadata was tampered with.
  if (record.expectedAmountKobo !== itemsSubtotalKobo + deliveryFeeKobo) {
    return null;
  }

  return {
    version: 3,
    expectedAmountKobo: itemsSubtotalKobo + deliveryFeeKobo,
    itemsSubtotalKobo,
    deliveryFeeKobo,
    customer: { email, name, phone, deliveryType, address },
    items,
  };
}

const createOrderNumber = (): string =>
  `PH-${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`;

export interface FinalizeResult {
  checkout: Checkout;
  metadata: CheckoutMetadata;
  alreadyProcessed: boolean;
}

/**
 * Persists a confirmed Paystack payment exactly once per reference.
 *
 * The checkout row's unique payment_reference is the idempotency key: whichever
 * request (callback verify or webhook) inserts it wins and writes the orders;
 * every later request for the same reference finds it and does nothing. Stock
 * held at initialization is converted into a sale only by the winner.
 */
export async function finalizeTransaction(
  transaction: PaystackTransaction,
): Promise<FinalizeResult> {
  if (transaction.status !== "success") {
    throw new PaymentVerificationError("Payment has not been completed.");
  }

  if (transaction.currency !== "NGN") {
    throw new PaymentVerificationError("Unsupported payment currency.");
  }

  const settings = await getDeliverySettings();
  const metadata = parseCheckoutMetadata(transaction.metadata, settings);

  if (!metadata) {
    throw new PaymentVerificationError(
      "The payment is missing its order details.",
    );
  }

  if (transaction.amount !== metadata.expectedAmountKobo) {
    throw new PaymentVerificationError(
      "The amount paid does not match the order total.",
    );
  }

  const [existing] = await db
    .select()
    .from(checkouts)
    .where(eq(checkouts.paymentReference, transaction.reference))
    .limit(1);

  if (existing) {
    return { checkout: existing, metadata, alreadyProcessed: true };
  }

  const [claimed] = await db
    .insert(checkouts)
    .values({
      orderNumber: createOrderNumber(),
      customerEmail: metadata.customer.email,
      customerName: metadata.customer.name,
      paymentReference: transaction.reference,
      paymentStatus: "paid",
      orderStatus: "processed",
      deliveryType: metadata.customer.deliveryType,
      address: metadata.customer.address,
    })
    .onConflictDoNothing({ target: checkouts.paymentReference })
    .returning();

  if (!claimed) {
    // Another request claimed the reference between our SELECT and INSERT.
    const [raced] = await db
      .select()
      .from(checkouts)
      .where(eq(checkouts.paymentReference, transaction.reference))
      .limit(1);

    if (!raced) {
      throw new Error("Could not load the checkout for this payment.");
    }

    return { checkout: raced, metadata, alreadyProcessed: true };
  }

  const orderRows: NewOrder[] = metadata.items.map((item) => ({
    checkoutId: claimed.id,
    productId: item.productId,
    variantId: item.variantId,
    title: item.name,
    variantLabel: item.variantLabel,
    sku: item.sku,
    unitPrice: (item.unitPriceKobo / 100).toFixed(2),
    quantity: item.quantity,
    email: metadata.customer.email,
  }));

  try {
    await db.insert(orders).values(orderRows);
  } catch (error) {
    // Without the order rows the checkout is a half-written record; release the
    // claim and the stock hold so a later verification can retry.
    await db.delete(checkouts).where(eq(checkouts.id, claimed.id));
    await releaseReservations(transaction.reference);
    throw error;
  }

  // Convert the hold into a sale. If this fails the payment is still recorded;
  // reconciliation can replay it from the reservation rows.
  try {
    await commitReservations(transaction.reference);
  } catch (error) {
    console.error(
      "Could not commit stock reservations for",
      transaction.reference,
      error,
    );
  }

  return { checkout: claimed, metadata, alreadyProcessed: false };
}
