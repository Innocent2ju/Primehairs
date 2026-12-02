import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { checkouts } from "./checkout.model";
import { products, productVariants } from "./product.model";

/**
 * One immutable order line: the product/variant title, SKU and unit price are
 * copied at payment time so later catalog edits cannot rewrite order history.
 * Column names mirror the live Neon `orders` table exactly.
 */
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id").references(() => products.id, {
      onDelete: "set null",
    }),
    email: text("email").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    checkoutId: uuid("checkout_id").references(() => checkouts.id, {
      onDelete: "set null",
    }),
    variantId: uuid("variant_id").references(() => productVariants.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    variantLabel: text("variant_label").notNull(),
    sku: text("sku").notNull(),
    unitPrice: numeric("unit_price", { precision: 12, scale: 2 }).notNull(),
    quantity: integer("quantity").notNull().default(1),
  },
  (t) => [
    index("orders_product_id_idx").on(t.productId),
    index("orders_checkout_id_idx").on(t.checkoutId),
    index("orders_variant_id_idx").on(t.variantId),
    index("orders_email_idx").on(t.email),
    check(
      "orders_email_format",
      sql`${t.email} ~* '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$'`,
    ),
    check("orders_quantity_positive", sql`${t.quantity} > 0`),
    check("orders_unit_price_non_negative", sql`${t.unitPrice} >= 0`),
  ],
);

export type Order = typeof orders.$inferSelect;
export type NewOrder = typeof orders.$inferInsert;
