import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { productVariants } from "./product.model";

/**
 * Stock is tracked per variant. `quantity` is the physical count and
 * `reserved` the number held by open checkouts, so sellable stock is
 * `quantity - reserved`.
 */
export const inventory = pgTable(
  "inventory",
  {
    variantId: uuid("variant_id")
      .primaryKey()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    sku: text("sku").notNull(),
    quantity: integer("quantity").notNull().default(0),
    reserved: integer("reserved").notNull().default(0),
    lowStockThreshold: integer("low_stock_threshold").notNull().default(3),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("inventory_quantity_non_negative", sql`${t.quantity} >= 0`),
    check("inventory_reserved_non_negative", sql`${t.reserved} >= 0`),
    check("inventory_reserved_lte_quantity", sql`${t.reserved} <= ${t.quantity}`),
    check(
      "inventory_low_stock_threshold_non_negative",
      sql`${t.lowStockThreshold} >= 0`,
    ),
  ],
);

/**
 * Short-lived holds placed when a Paystack transaction is initialised and
 * released (or converted into a sale) when it is verified.
 */
export const stockReservations = pgTable(
  "stock_reservations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reference: text("reference").notNull(),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("stock_reservations_expires_at_idx").on(t.expiresAt),
    index("stock_reservations_variant_idx").on(t.variantId),
    uniqueIndex("stock_reservations_reference_variant_idx").on(
      t.reference,
      t.variantId,
    ),
    check("stock_reservations_quantity_positive", sql`${t.quantity} > 0`),
  ],
);

export type Inventory = typeof inventory.$inferSelect;
export type NewInventory = typeof inventory.$inferInsert;
export type StockReservation = typeof stockReservations.$inferSelect;
export type NewStockReservation = typeof stockReservations.$inferInsert;
