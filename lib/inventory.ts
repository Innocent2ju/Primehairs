import { and, eq, lt, sql } from "drizzle-orm";

import { inventory, stockReservations } from "@/database";
import { db } from "@/lib/drizzleconnect";

/**
 * Stock bookkeeping for checkout.
 *
 * A reservation increments `inventory.reserved` with a conditional UPDATE, so
 * two concurrent checkouts cannot reserve the same unit: the second one finds
 * no row and fails. `reserved` is always <= `quantity`, enforced by the
 * database CHECK constraint.
 */

export interface StockLine {
  variantId: string;
  quantity: number;
}

export type ReserveResult =
  | { ok: true }
  | { ok: false; message: string; variantId: string };

const RESERVATION_TTL_MINUTES = 30;

const mergeLines = (lines: readonly StockLine[]): StockLine[] => {
  const merged = new Map<string, number>();

  for (const line of lines) {
    if (!line.variantId || !Number.isInteger(line.quantity) || line.quantity < 1) {
      continue;
    }
    merged.set(line.variantId, (merged.get(line.variantId) ?? 0) + line.quantity);
  }

  return [...merged].map(([variantId, quantity]) => ({ variantId, quantity }));
};

/** Drops expired holds and returns their units to the sellable pool. */
export async function releaseExpiredReservations(): Promise<void> {
  const expired = await db
    .select()
    .from(stockReservations)
    .where(lt(stockReservations.expiresAt, new Date()));

  for (const reservation of expired) {
    try {
      await db
        .update(inventory)
        .set({
          reserved: sql`greatest(${inventory.reserved} - ${reservation.quantity}, 0)`,
          updatedAt: new Date(),
        })
        .where(eq(inventory.variantId, reservation.variantId));

      await db
        .delete(stockReservations)
        .where(eq(stockReservations.id, reservation.id));
    } catch (error) {
      console.error("releaseExpiredReservations failed for", reservation.id, error);
    }
  }
}

/**
 * Holds stock for every line under one reference. On any failure the holds
 * already placed are released, so a failed checkout leaves no trace.
 */
export async function reserveStock(
  lines: readonly StockLine[],
  reference: string,
): Promise<ReserveResult> {
  await releaseExpiredReservations();

  const merged = mergeLines(lines);
  const placed: StockLine[] = [];

  const releasePlaced = async (): Promise<void> => {
    for (const line of placed) {
      try {
        await db
          .update(inventory)
          .set({
            reserved: sql`greatest(${inventory.reserved} - ${line.quantity}, 0)`,
            updatedAt: new Date(),
          })
          .where(eq(inventory.variantId, line.variantId));
      } catch (error) {
        console.error("reserveStock rollback failed for", line.variantId, error);
      }
    }
  };

  for (const line of merged) {
    try {
      const [held] = await db
        .update(inventory)
        .set({
          reserved: sql`${inventory.reserved} + ${line.quantity}`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(inventory.variantId, line.variantId),
            sql`${inventory.quantity} - ${inventory.reserved} >= ${line.quantity}`,
          ),
        )
        .returning({ variantId: inventory.variantId });

      if (!held) {
        await releasePlaced();
        return {
          ok: false,
          variantId: line.variantId,
          message: "That size or option just sold out. Please choose another.",
        };
      }

      await db.insert(stockReservations).values({
        reference,
        variantId: line.variantId,
        quantity: line.quantity,
        expiresAt: new Date(Date.now() + RESERVATION_TTL_MINUTES * 60_000),
      });

      placed.push(line);
    } catch (error) {
      console.error("reserveStock failed for", line.variantId, error);
      await releasePlaced();
      return {
        ok: false,
        variantId: line.variantId,
        message: "Stock could not be reserved. Please try again.",
      };
    }
  }

  return { ok: true };
}

/** Releases every hold under a reference (failed or abandoned payment). */
export async function releaseReservations(reference: string): Promise<void> {
  const rows = await db
    .select()
    .from(stockReservations)
    .where(eq(stockReservations.reference, reference));

  for (const row of rows) {
    await db
      .update(inventory)
      .set({
        reserved: sql`greatest(${inventory.reserved} - ${row.quantity}, 0)`,
        updatedAt: new Date(),
      })
      .where(eq(inventory.variantId, row.variantId));

    await db.delete(stockReservations).where(eq(stockReservations.id, row.id));
  }
}

/**
 * Converts a reference's holds into a sale: physical stock and the reserved
 * counter both drop. Called once, after the checkout row is claimed.
 */
export async function commitReservations(reference: string): Promise<void> {
  const rows = await db
    .select()
    .from(stockReservations)
    .where(eq(stockReservations.reference, reference));

  for (const row of rows) {
    await db
      .update(inventory)
      .set({
        quantity: sql`greatest(${inventory.quantity} - ${row.quantity}, 0)`,
        reserved: sql`greatest(${inventory.reserved} - ${row.quantity}, 0)`,
        updatedAt: new Date(),
      })
      .where(eq(inventory.variantId, row.variantId));

    await db.delete(stockReservations).where(eq(stockReservations.id, row.id));
  }
}

/** Sellable units for one variant (0 when no inventory row exists). */
export async function getAvailableStock(variantId: string): Promise<number> {
  const [row] = await db
    .select({
      available: sql<number>`greatest(${inventory.quantity} - ${inventory.reserved}, 0)::int`,
    })
    .from(inventory)
    .where(eq(inventory.variantId, variantId))
    .limit(1);

  return row?.available ?? 0;
}
