import { and, desc, eq, inArray, sql } from "drizzle-orm";

import {
  categories,
  inventory,
  productCategories,
  productImages,
  productOptions,
  productOptionValues,
  products,
  productVariants,
  variantOptionValues,
} from "@/database";
import { db } from "@/lib/drizzleconnect";

/**
 * Server-side catalog reads against the live variant-based schema.
 *
 * Everything here returns plain, serialisable shapes so pages and API routes
 * can share one definition of "a product" without leaking Drizzle rows.
 */

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface CatalogCategory {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
}

export interface CatalogImage {
  id: string;
  url: string;
  sortOrder: number;
  mediaType: "image" | "model";
  optionValueId: string | null;
}

export interface CatalogOptionValue {
  id: string;
  value: string;
  sortOrder: number;
}

export interface CatalogOption {
  id: string;
  name: string;
  sortOrder: number;
  values: CatalogOptionValue[];
}

export interface CatalogVariantOption {
  optionId: string;
  optionName: string;
  optionValueId: string;
  value: string;
}

export interface CatalogVariant {
  id: string;
  sku: string;
  /** Naira, as a number for display and arithmetic. */
  price: number;
  compareAtPrice: number | null;
  isActive: boolean;
  optionValues: CatalogVariantOption[];
  quantity: number;
  reserved: number;
  /** Sellable units: quantity - reserved. */
  available: number;
  lowStockThreshold: number;
  isLowStock: boolean;
}

export interface CatalogProductSummary {
  id: string;
  title: string;
  slug: string;
  description: string;
  overview: string;
  image: string;
  tags: string[];
  basePrice: number | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  categories: CatalogCategory[];
  minPrice: number | null;
  maxPrice: number | null;
  variantCount: number;
  totalAvailable: number;
}

export interface CatalogProduct extends CatalogProductSummary {
  images: CatalogImage[];
  options: CatalogOption[];
  variants: CatalogVariant[];
}

const toNumber = (value: string | null | undefined): number | null => {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export async function getCategories(): Promise<CatalogCategory[]> {
  return db
    .select({
      id: categories.id,
      name: categories.name,
      slug: categories.slug,
      sortOrder: categories.sortOrder,
    })
    .from(categories)
    .orderBy(categories.sortOrder, categories.name);
}

export async function getCategoryBySlug(
  slug: string,
): Promise<CatalogCategory | null> {
  const normalized = slug.trim().toLowerCase();
  if (!normalized) return null;

  const [row] = await db
    .select({
      id: categories.id,
      name: categories.name,
      slug: categories.slug,
      sortOrder: categories.sortOrder,
    })
    .from(categories)
    .where(eq(categories.slug, normalized))
    .limit(1);

  return row ?? null;
}

interface ProductListOptions {
  categorySlug?: string;
  includeInactive?: boolean;
  limit?: number;
}

/** Product cards for the shop, home page and category pages. */
export async function getCatalogProducts(
  options: ProductListOptions = {},
): Promise<CatalogProductSummary[]> {
const { categorySlug, includeInactive = false, limit } = options;
  let categoryId: string | null = null;

  if (categorySlug) {
    const category = await getCategoryBySlug(categorySlug);
    if (!category) return [];
    categoryId = category.id;
  }

  let productIdsForCategory: string[] | null = null;

  if (categoryId) {
    const rows = await db
      .select({ productId: productCategories.productId })
      .from(productCategories)
      .where(eq(productCategories.categoryId, categoryId));

    productIdsForCategory = rows.map((row) => row.productId);
    if (productIdsForCategory.length === 0) return [];
  }

  const baseConditions = [];

  if (!includeInactive) baseConditions.push(eq(products.isActive, true));
  if (productIdsForCategory) {
    baseConditions.push(inArray(products.id, productIdsForCategory));
  }

  const base = db
    .select()
    .from(products)
    .where(baseConditions.length > 0 ? and(...baseConditions) : undefined)
    .orderBy(desc(products.createdAt));

  const productRows = limit ? await base.limit(limit) : await base;
  if (productRows.length === 0) return [];

  const ids = productRows.map((product) => product.id);

  const [categoryRows, variantRows] = await Promise.all([
    db
      .select({
        productId: productCategories.productId,
        id: categories.id,
        name: categories.name,
        slug: categories.slug,
        sortOrder: categories.sortOrder,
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
      })
      .from(productVariants)
      .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
      .where(inArray(productVariants.productId, ids)),
  ]);

  const categoriesByProduct = new Map<string, CatalogCategory[]>();
  for (const row of categoryRows) {
    const bucket = categoriesByProduct.get(row.productId) ?? [];
    bucket.push({
      id: row.id,
      name: row.name,
      slug: row.slug,
      sortOrder: row.sortOrder,
    });
    categoriesByProduct.set(row.productId, bucket);
  }

  const priceByProduct = new Map<
    string,
    { min: number; max: number; count: number; available: number }
  >();

  for (const row of variantRows) {
    if (!row.isActive) continue;
    const price = toNumber(row.price);
    if (price === null) continue;

    const current = priceByProduct.get(row.productId) ?? {
      min: price,
      max: price,
      count: 0,
      available: 0,
    };

    current.min = Math.min(current.min, price);
    current.max = Math.max(current.max, price);
    current.count += 1;
    current.available += Math.max(0, row.quantity - row.reserved);
    priceByProduct.set(row.productId, current);
  }

  return productRows.map((product) => {
    const pricing = priceByProduct.get(product.id);

    return {
      id: product.id,
      title: product.title,
      slug: product.slug,
      description: product.description,
      overview: product.overview,
      image: product.image,
      tags: product.tags,
      basePrice: toNumber(product.basePrice),
      isActive: product.isActive,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
      categories: categoriesByProduct.get(product.id) ?? [],
      minPrice: pricing?.min ?? null,
      maxPrice: pricing?.max ?? null,
      variantCount: pricing?.count ?? 0,
      totalAvailable: pricing?.available ?? 0,
    };
  });
}

/** Full product detail for `/products/[slug]`: images, options, variants, stock. */
export async function getCatalogProductBySlug(
  slug: string,
  options: { includeInactive?: boolean } = {},
): Promise<CatalogProduct | null> {
  const normalized = slug.trim().toLowerCase();
  if (!normalized) return null;

  const [product] = await db
    .select()
    .from(products)
    .where(eq(products.slug, normalized))
    .limit(1);

  if (!product) return null;
  if (!options.includeInactive && !product.isActive) return null;

  return buildCatalogProduct(product);
}

export async function getCatalogProductById(
  id: string,
  options: { includeInactive?: boolean } = {},
): Promise<CatalogProduct | null> {
  if (!UUID_PATTERN.test(id)) return null;

  const [product] = await db
    .select()
    .from(products)
    .where(eq(products.id, id))
    .limit(1);

  if (!product) return null;
  if (!options.includeInactive && !product.isActive) return null;

  return buildCatalogProduct(product);
}

type ProductRow = typeof products.$inferSelect;

async function buildCatalogProduct(product: ProductRow): Promise<CatalogProduct> {
  const [imageRows, optionRows, valueRows, variantRows, categoryRows] =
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
        .orderBy(
          productOptions.sortOrder,
          productOptionValues.sortOrder,
        ),
      db
        .select({
          id: productVariants.id,
          sku: productVariants.sku,
          price: productVariants.price,
          compareAtPrice: productVariants.compareAtPrice,
          isActive: productVariants.isActive,
          optionSignature: productVariants.optionSignature,
          quantity: sql<number>`coalesce(${inventory.quantity}, 0)::int`,
          reserved: sql<number>`coalesce(${inventory.reserved}, 0)::int`,
          lowStockThreshold: sql<number>`coalesce(${inventory.lowStockThreshold}, 3)::int`,
        })
        .from(productVariants)
        .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
        .where(eq(productVariants.productId, product.id)),
      db
        .select({
          id: categories.id,
          name: categories.name,
          slug: categories.slug,
          sortOrder: categories.sortOrder,
        })
        .from(productCategories)
        .innerJoin(categories, eq(categories.id, productCategories.categoryId))
        .where(eq(productCategories.productId, product.id))
        .orderBy(categories.sortOrder),
    ]);

  const options: CatalogOption[] = optionRows.map((option) => ({
    id: option.id,
    name: option.name,
    sortOrder: option.sortOrder,
    values: valueRows
      .filter((value) => value.optionId === option.id)
      .map((value) => ({
        id: value.id,
        value: value.value,
        sortOrder: value.sortOrder,
      })),
  }));

  const variantIds = variantRows.map((variant) => variant.id);
  const optionById = new Map(options.map((option) => [option.id, option]));
  const valueById = new Map(valueRows.map((value) => [value.id, value]));

  const variantLinks =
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
  for (const link of variantLinks) {
    const bucket = linksByVariant.get(link.variantId) ?? [];
    bucket.push(link.optionValueId);
    linksByVariant.set(link.variantId, bucket);
  }

  const variants: CatalogVariant[] = variantRows.map((variant) => {
    const optionValues = (linksByVariant.get(variant.id) ?? [])
      .map((optionValueId) => {
        const value = valueById.get(optionValueId);
        if (!value) return null;
        return {
          optionId: value.optionId,
          optionName: optionById.get(value.optionId)?.name ?? "",
          optionValueId: value.id,
          value: value.value,
        };
      })
      .filter((entry): entry is CatalogVariantOption => entry !== null)
      .sort((a, b) => {
        const optionDelta =
          (optionById.get(a.optionId)?.sortOrder ?? 0) -
          (optionById.get(b.optionId)?.sortOrder ?? 0);
        if (optionDelta !== 0) return optionDelta;

        return (valueById.get(a.optionValueId)?.sortOrder ?? 0) -
          (valueById.get(b.optionValueId)?.sortOrder ?? 0);
      });

    const available = Math.max(0, variant.quantity - variant.reserved);

    return {
      id: variant.id,
      sku: variant.sku,
      price: toNumber(variant.price) ?? 0,
      compareAtPrice: toNumber(variant.compareAtPrice),
      isActive: variant.isActive,
      optionValues,
      quantity: variant.quantity,
      reserved: variant.reserved,
      available,
      lowStockThreshold: variant.lowStockThreshold,
      isLowStock: available <= variant.lowStockThreshold,
    };
  });

  const activeVariants = variants.filter((variant) => variant.isActive);
  const prices = activeVariants
    .map((variant) => variant.price)
    .filter((price) => price > 0);

  return {
    id: product.id,
    title: product.title,
    slug: product.slug,
    description: product.description,
    overview: product.overview,
    image: product.image,
    tags: product.tags,
    basePrice: toNumber(product.basePrice),
    isActive: product.isActive,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
    categories: categoryRows,
    images: imageRows.map((image) => ({
      id: image.id,
      url: image.url,
      sortOrder: image.sortOrder,
      mediaType: image.mediaType,
      optionValueId: image.optionValueId,
    })),
    options,
    variants,
    minPrice: prices.length > 0 ? Math.min(...prices) : null,
    maxPrice: prices.length > 0 ? Math.max(...prices) : null,
    variantCount: activeVariants.length,
    totalAvailable: activeVariants.reduce(
      (total, variant) => total + variant.available,
      0,
    ),
  };
}

/** Other active products, preferring the same categories. */
export async function getRelatedProducts(
  productId: string,
  limit = 4,
): Promise<CatalogProductSummary[]> {
  const all = await getCatalogProducts();

  const current = all.find((product) => product.id === productId);
  const currentSlugs = new Set(
    (current?.categories ?? []).map((category) => category.slug),
  );

  return all
    .filter((product) => product.id !== productId)
    .sort((a, b) => {
      const aShared = a.categories.filter((category) =>
        currentSlugs.has(category.slug),
      ).length;
      const bShared = b.categories.filter((category) =>
        currentSlugs.has(category.slug),
      ).length;
      return bShared - aShared;
    })
    .slice(0, limit);
}
