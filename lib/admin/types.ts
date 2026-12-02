/** Shared, client-safe helpers and input contracts for the admin dashboard. */

import type {
  Product,
  ProductImage,
  ProductOption,
  ProductOptionValue,
} from "@/database";

/** Naira, as typed by an admin ("45,000" or "45000.50"). */
export const NAIRA_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;

/** Numeric string with at most two decimal places, as stored in Postgres. */
export const MONEY_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;

export const parseNaira = (raw: string): number | null => {
  const normalized = raw.replace(/[,₦\s]/g, "");
  if (!NAIRA_PATTERN.test(normalized)) return null;
  return Number(normalized);
};

export const toMoneyString = (value: number): string => value.toFixed(2);

export const slugify = (title: string): string =>
  title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export const formatNaira = (amount: number): string =>
  `₦${amount.toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

/** One product option and its ordered values, e.g. Length → 18", 20". */
export interface AdminOptionInput {
  name: string;
  values: string[];
}

/**
 * One purchasable combination. `optionValues` holds one value per option,
 * aligned by index with `ProductInput.options`, so the server can resolve the
 * option-value ids and derive the variant signature.
 */
export interface AdminVariantInput {
  /** Existing variant id when editing; null for a new combination. */
  id: string | null;
  sku: string;
  price: string;
  compareAtPrice: string | null;
  isActive: boolean;
  /** Physical units on hand. */
  quantity: number;
  lowStockThreshold: number;
  optionValues: string[];
}

export interface ProductInput {
  title: string;
  description: string;
  overview: string;
  /** Ordered gallery; the first URL becomes `products.image`. */
  images: string[];
  tags: string[];
  /** Optional display price; variants carry the real selling prices. */
  basePrice: string | null;
  isActive: boolean;
  categoryIds: string[];
  options: AdminOptionInput[];
  variants: AdminVariantInput[];
}

export type ProductActionState =
  | { status: "idle" }
  | { status: "success"; message: string }
  | { status: "error"; message: string; fieldErrors?: Record<string, string> };

/** A saved variant, shaped for the edit form. */
export interface AdminProductVariant {
  id: string;
  sku: string;
  price: string;
  compareAtPrice: string | null;
  isActive: boolean;
  quantity: number;
  reserved: number;
  lowStockThreshold: number;
  /** One value per option, aligned with `AdminProductDetail.options`. */
  optionValues: string[];
}

/** Everything the edit form needs about one product. */
export interface AdminProductDetail {
  product: Product;
  images: ProductImage[];
  options: Array<ProductOption & { values: ProductOptionValue[] }>;
  variants: AdminProductVariant[];
  categoryIds: string[];
}
