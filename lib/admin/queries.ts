import "server-only";

import { and, desc, eq, inArray, sql } from "drizzle-orm";

import {
  categories,
  checkouts,
  inventory,
  orders,
  productCategories,
  productImages,
  productOptions,
  productOptionValues,
  products,
  productVariants,
  variantOptionValues,
  type Category,
  type Order,
  type Product,
  type ProductImage,
  type ProductOption,
  type ProductOptionValue,
} from "@/database";
import { db } from "@/lib/drizzleconnect";
import type { AdminProductDetail, AdminProductVariant } from "@/lib/admin/types";

/**
 * Server-side reads for admin pages. Authorisation runs in the admin layout
 * before any page renders; these helpers only shape queries.
 */

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AdminProductListRow {
  id: string;
  title: string;
  slug: string;
  image: string;
  isActive: boolean;
  basePrice: string | null;
  createdAt: Date;
  updatedAt: Date;
  categories: Array<{ id: string; name: string; slug: string }>;
  variantCount: number;
  minPrice: number | null;
  maxPrice: number | null;
  totalStock: number;
  lowStockVariants: number;
}

export async function listAdminProducts(): Promise<AdminProductListRow[]> {
  const productRows = await db
    .select()
    .from(products)
    .orderBy(desc(products.createdAt));

  if (productRows.length === 0) return [];

  const ids = productRows.map((product) => product.id);

  const [categoryRows, variantRows] = await Promise.all([
    db
      .select({
        productId: productCategories.productId,
        id: categories.id,
        name: categories.name,
        slug: categories.slug,
      })
      .from(productCategories)
      .innerJoin(categories, eq(categories.id, productCategories.categoryId))
      .where(inArray(productCategories.productId, ids))
      .orderBy(categories.sortOrder),
    db
      .select({
        productId: productVariants.productId,
        price: productVariants.price,
        isActive: productVariants.isActive,
        quantity: sql<number>`coalesce(${inventory.quantity}, 0)::int`,
        reserved: sql<number>`coalesce(${inventory.reserved}, 0)::int`,
        threshold: sql<number>`coalesce(${inventory.lowStockThreshold}, 3)::int`,
      })
      .from(productVariants)
      .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
      .where(inArray(productVariants.productId, ids)),
  ]);

  const categoriesByProduct = new Map<
    string,
    Array<{ id: string; name: string; slug: string }>
  >();

  for (const row of categoryRows) {
    const bucket = categoriesByProduct.get(row.productId) ?? [];
    bucket.push({ id: row.id, name: row.name, slug: row.slug });
    categoriesByProduct.set(row.productId, bucket);
  }

  const statsByProduct = new Map<
    string,
    {
      count: number;
      min: number | null;
      max: number | null;
      stock: number;
      low: number;
    }
  >();

  for (const row of variantRows) {
    if (!row.isActive) continue;

    const price = Number(row.price);
    const available = Math.max(0, row.quantity - row.reserved);
    const stats = statsByProduct.get(row.productId) ?? {
      count: 0,
      min: null,
      max: null,
      stock: 0,
      low: 0,
    };

    stats.count += 1;
    stats.stock += available;
    if (available <= row.threshold) stats.low += 1;
    if (Number.isFinite(price)) {
      stats.min = stats.min === null ? price : Math.min(stats.min, price);
      stats.max = stats.max === null ? price : Math.max(stats.max, price);
    }

    statsByProduct.set(row.productId, stats);
  }

  return productRows.map((product) => {
    const stats = statsByProduct.get(product.id);

    return {
      id: product.id,
      title: product.title,
      slug: product.slug,
      image: product.image,
      isActive: product.isActive,
      basePrice: product.basePrice,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
      categories: categoriesByProduct.get(product.id) ?? [],
      variantCount: stats?.count ?? 0,
      minPrice: stats?.min ?? null,
      maxPrice: stats?.max ?? null,
      totalStock: stats?.stock ?? 0,
      lowStockVariants: stats?.low ?? 0,
    };
  });
}

export async function getProductById(id: string): Promise<Product | null> {
  if (!UUID_PATTERN.test(id)) return null;

  const [product] = await db
    .select()
    .from(products)
    .where(eq(products.id, id))
    .limit(1);

  return product ?? null;
}

export async function getAdminProductDetail(
  id: string,
): Promise<AdminProductDetail | null> {
  const product = await getProductById(id);
  if (!product) return null;

  const [imageRows, optionRows, valueRows, variantRows, categoryLinks] =
    await Promise.all([
      db
        .select()
        .from(productImages)
        .where(eq(productImages.productId, product.id))
        .orderBy(productImages.sortOrder),
      db
        .select()
        .from(productOptions)
        .where(eq(productOptions.productId, product.id))
        .orderBy(productOptions.sortOrder),
      db
        .select({
          id: productOptionValues.id,
          optionId: productOptionValues.optionId,
          value: productOptionValues.value,
          sortOrder: productOptionValues.sortOrder,
        })
        .from(productOptionValues)
        .innerJoin(
          productOptions,
          eq(productOptions.id, productOptionValues.optionId),
        )
        .where(eq(productOptions.productId, product.id))
        .orderBy(productOptionValues.sortOrder),
      db
        .select({
          id: productVariants.id,
          sku: productVariants.sku,
          price: productVariants.price,
          compareAtPrice: productVariants.compareAtPrice,
          isActive: productVariants.isActive,
          quantity: sql<number>`coalesce(${inventory.quantity}, 0)::int`,
          reserved: sql<number>`coalesce(${inventory.reserved}, 0)::int`,
          lowStockThreshold: sql<number>`coalesce(${inventory.lowStockThreshold}, 3)::int`,
        })
        .from(productVariants)
        .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
        .where(eq(productVariants.productId, product.id))
        .orderBy(productVariants.optionSignature),
      db
        .select({ categoryId: productCategories.categoryId })
        .from(productCategories)
        .where(eq(productCategories.productId, product.id)),
    ]);

  const options = optionRows.map((option) => ({
    ...option,
    values: valueRows
      .filter((value) => value.optionId === option.id)
      .map((value) => ({
        id: value.id,
        optionId: value.optionId,
        value: value.value,
        sortOrder: value.sortOrder,
      })),
  }));

  const valueById = new Map(valueRows.map((value) => [value.id, value]));

  const variantIds = variantRows.map((variant) => variant.id);

  const links =
    variantIds.length > 0
      ? await db
          .select({
            variantId: variantOptionValues.variantId,
            optionValueId: variantOptionValues.optionValueId,
          })
          .from(variantOptionValues)
          .where(inArray(variantOptionValues.variantId, variantIds))
      : [];

  const linksByVariant = new Map<string, string[]>();
  for (const link of links) {
    const bucket = linksByVariant.get(link.variantId) ?? [];
    bucket.push(link.optionValueId);
    linksByVariant.set(link.variantId, bucket);
  }

  const variants: AdminProductVariant[] = variantRows.map((variant) => {
    const values = (linksByVariant.get(variant.id) ?? [])
      .map((optionValueId) => valueById.get(optionValueId))
      .filter((value): value is NonNullable<typeof value> => Boolean(value));

    // Align values to the product's option order so the form can index them.
    const optionValues = options.map((option) => {
      const match = values.find((value) => value.optionId === option.id);
      return match?.value ?? "";
    });

    return {
      id: variant.id,
      sku: variant.sku,
      price: variant.price,
      compareAtPrice: variant.compareAtPrice,
      isActive: variant.isActive,
      quantity: variant.quantity,
      reserved: variant.reserved,
      lowStockThreshold: variant.lowStockThreshold,
      optionValues,
    };
  });

  return {
    product,
    images: imageRows,
    options,
    variants,
    categoryIds: categoryLinks.map((link) => link.categoryId),
  };
}

export async function listAdminCategories(): Promise<Category[]> {
  return db.select().from(categories).orderBy(categories.sortOrder);
}

export interface AdminCheckoutRow {
  checkout: typeof checkouts.$inferSelect;
  lines: Order[];
  lineCount: number;
  lineTotalNgn: number;
}

const orderTotal = sql<number>`coalesce(sum(${orders.unitPrice} * ${orders.quantity}), 0)::float8`;

export async function listAdminCheckouts(
  limit?: number,
): Promise<AdminCheckoutRow[]> {
  const base = db
    .select()
    .from(checkouts)
    .orderBy(desc(checkouts.createdAt));

  const checkoutRows = limit ? await base.limit(limit) : await base;

  if (checkoutRows.length === 0) return [];

  const lines = await db
    .select()
    .from(orders)
    .where(
      inArray(
        orders.checkoutId,
        checkoutRows.map((checkout) => checkout.id),
      ),
    )
    .orderBy(orders.createdAt);

  const linesByCheckout = new Map<string, Order[]>();

  for (const line of lines) {
    if (!line.checkoutId) continue;
    const bucket = linesByCheckout.get(line.checkoutId) ?? [];
    bucket.push(line);
    linesByCheckout.set(line.checkoutId, bucket);
  }

  return checkoutRows.map((checkout) => {
    const rows = linesByCheckout.get(checkout.id) ?? [];

    return {
      checkout,
      lines: rows,
      lineCount: rows.reduce((total, line) => total + line.quantity, 0),
      lineTotalNgn: rows.reduce(
        (total, line) => total + Number(line.unitPrice) * line.quantity,
        0,
      ),
    };
  });
}

export interface AdminMetricSummary {
  revenueNgn: number;
  totalOrders: number;
  doorstepOrders: number;
  branchOrders: number;
  totalProducts: number;
  lowStockVariants: number;
  recentOrders: Array<typeof checkouts.$inferSelect>;
}

export async function getAdminMetrics(): Promise<AdminMetricSummary> {
  const [deliveries] = await db
    .select({
      totalOrders: sql<number>`count(*)::int`,
      doorstepOrders: sql<number>`count(*) filter (where ${checkouts.deliveryType} = 'doorstep')::int`,
      branchOrders: sql<number>`count(*) filter (where ${checkouts.deliveryType} = 'branch')::int`,
    })
    .from(checkouts)
    .where(eq(checkouts.paymentStatus, "paid"));

  const [productCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(products);

  const [lowStock] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(inventory)
    .where(sql`${inventory.quantity} - ${inventory.reserved} <= ${inventory.lowStockThreshold}`);

  const [revenue] = await db
    .select({ total: orderTotal })
    .from(orders)
    .innerJoin(
      checkouts,
      and(
        eq(orders.checkoutId, checkouts.id),
        eq(checkouts.paymentStatus, "paid"),
      ),
    );

  const recentOrders = await db
    .select()
    .from(checkouts)
    .orderBy(desc(checkouts.createdAt))
    .limit(6);

  return {
    revenueNgn: Number.isFinite(revenue?.total) ? revenue.total : 0,
    totalOrders: deliveries?.totalOrders ?? 0,
    doorstepOrders: deliveries?.doorstepOrders ?? 0,
    branchOrders: deliveries?.branchOrders ?? 0,
    totalProducts: productCount?.count ?? 0,
    lowStockVariants: lowStock?.count ?? 0,
    recentOrders,
  };
}
