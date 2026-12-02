import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Catalog tables, mirrored 1:1 from the live Neon database.
 *
 * A product owns ordered options (e.g. "Length", "Color"); each option owns
 * ordered values; every purchasable combination is a variant whose
 * `option_signature` is the sorted list of option-value ids joined with "|".
 * Images belong to the product and may optionally be tied to one option value
 * (for colour swatches), and stock lives per variant in `inventory`.
 */

export const mediaTypeEnum = pgEnum("media_type", ["image", "model"]);
export type MediaType = (typeof mediaTypeEnum.enumValues)[number];

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    // Set by the application from the title (no DB default or trigger live).
    slug: text("slug").notNull(),
    description: text("description").notNull(),
    overview: text("overview").notNull(),
    image: text("image").notNull(),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    // Optional "from" price for display; variants carry the real prices.
    basePrice: numeric("base_price", { precision: 12, scale: 2 }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("products_slug_idx").on(t.slug),
    index("products_created_at_idx").on(t.createdAt),
  ],
);

export const productOptions = pgTable(
  "product_options",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [
    index("product_options_product_idx").on(t.productId, t.sortOrder),
    uniqueIndex("product_options_product_name_idx").on(t.productId, t.name),
  ],
);

export const productOptionValues = pgTable(
  "product_option_values",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    optionId: uuid("option_id")
      .notNull()
      .references(() => productOptions.id, { onDelete: "cascade" }),
    value: text("value").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [
    index("product_option_values_option_idx").on(t.optionId, t.sortOrder),
    uniqueIndex("product_option_values_option_value_idx").on(
      t.optionId,
      t.value,
    ),
  ],
);

export const productVariants = pgTable(
  "product_variants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    sku: text("sku").notNull(),
    price: numeric("price", { precision: 12, scale: 2 }).notNull(),
    compareAtPrice: numeric("compare_at_price", { precision: 12, scale: 2 }),
    isActive: boolean("is_active").notNull().default(true),
    // Sorted option-value ids joined with "|", e.g. "id-a|id-b".
    optionSignature: text("option_signature").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("product_variants_product_idx").on(t.productId),
    uniqueIndex("product_variants_sku_idx").on(t.sku),
    uniqueIndex("product_variants_product_signature_idx").on(
      t.productId,
      t.optionSignature,
    ),
    check("product_variants_price_non_negative", sql`${t.price} >= 0`),
  ],
);

export const variantOptionValues = pgTable(
  "variant_option_values",
  {
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    optionValueId: uuid("option_value_id")
      .notNull()
      .references(() => productOptionValues.id, { onDelete: "restrict" }),
  },
  (t) => [
    index("variant_option_values_option_value_idx").on(t.optionValueId),
    primaryKey({
      name: "variant_option_values_pk",
      columns: [t.variantId, t.optionValueId],
    }),
  ],
);

export const productImages = pgTable(
  "product_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    mediaType: mediaTypeEnum("media_type").notNull().default("image"),
    optionValueId: uuid("option_value_id").references(
      () => productOptionValues.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("product_images_product_idx").on(t.productId, t.sortOrder),
    index("product_images_option_value_idx").on(t.optionValueId),
  ],
);

export type Product = typeof products.$inferSelect;
export type NewProduct = typeof products.$inferInsert;
export type ProductOption = typeof productOptions.$inferSelect;
export type NewProductOption = typeof productOptions.$inferInsert;
export type ProductOptionValue = typeof productOptionValues.$inferSelect;
export type NewProductOptionValue = typeof productOptionValues.$inferInsert;
export type ProductVariant = typeof productVariants.$inferSelect;
export type NewProductVariant = typeof productVariants.$inferInsert;
export type VariantOptionValue = typeof variantOptionValues.$inferSelect;
export type NewVariantOptionValue = typeof variantOptionValues.$inferInsert;
export type ProductImage = typeof productImages.$inferSelect;
export type NewProductImage = typeof productImages.$inferInsert;
