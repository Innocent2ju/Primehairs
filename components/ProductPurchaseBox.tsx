"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, Minus, Plus, ShoppingBag } from "lucide-react";

import { useCart } from "@/context/cart-context";
import type { CatalogOption, CatalogVariant } from "@/lib/catalog";
import { cn } from "@/lib/utils";

interface ProductPurchaseBoxProps {
  /** Product slug; the checkout API accepts a slug or a uuid. */
  productId: string;
  productName: string;
  productImage: string;
  basePrice: number | null;
  options: CatalogOption[];
  variants: CatalogVariant[];
}

const MIN_QUANTITY = 1;
const MAX_QUANTITY = 20;

const formatPrice = (naira: number): string =>
  `₦${naira.toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const variantLabelFor = (variant: CatalogVariant): string =>
  variant.optionValues.length > 0
    ? variant.optionValues.map((entry) => entry.value).join(" / ")
    : "Standard";

export default function ProductPurchaseBox({
  productId,
  productName,
  productImage,
  basePrice,
  options,
  variants,
}: ProductPurchaseBoxProps) {
  const [selection, setSelection] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState(MIN_QUANTITY);
  const [isAdded, setIsAdded] = useState(false);
  const { addItem, openCart } = useCart();

  const activeVariants = useMemo(
    () => variants.filter((variant) => variant.isActive),
    [variants],
  );

  const selectableValueIds = useMemo(() => {
    const result = new Map<string, Set<string>>();

    for (const option of options) {
      const compatible = activeVariants.filter((variant) =>
        options.every((other) => {
          if (other.id === option.id) return true;
          const chosenValueId = selection[other.id];
          if (!chosenValueId) return true;
          return variant.optionValues.some(
            (entry) =>
              entry.optionId === other.id &&
              entry.optionValueId === chosenValueId,
          );
        }),
      );

      result.set(
        option.id,
        new Set(
          compatible.flatMap((variant) =>
            variant.optionValues
              .filter((entry) => entry.optionId === option.id)
              .map((entry) => entry.optionValueId),
          ),
        ),
      );
    }

    return result;
  }, [activeVariants, options, selection]);

  const isSelectionComplete = options.every((option) => selection[option.id]);

  const selectedVariant = useMemo(() => {
    if (!isSelectionComplete) return null;

    return (
      activeVariants.find((variant) =>
        options.every((option) =>
          variant.optionValues.some(
            (entry) =>
              entry.optionId === option.id &&
              entry.optionValueId === selection[option.id],
          ),
        ),
      ) ?? null
    );
  }, [activeVariants, isSelectionComplete, options, selection]);

  const prices = activeVariants.map((variant) => variant.price).filter((price) => price > 0);
  const lowestPrice = prices.length > 0 ? Math.min(...prices) : basePrice;
  const highestPrice = prices.length > 0 ? Math.max(...prices) : basePrice;
  const available = selectedVariant?.available ?? 0;
  const maxSelectable = Math.max(
    MIN_QUANTITY,
    Math.min(MAX_QUANTITY, available || MIN_QUANTITY),
  );
  const safeQuantity = Math.min(quantity, maxSelectable);
  const unitPrice = selectedVariant?.price ?? lowestPrice ?? 0;
  const lineTotal = unitPrice * safeQuantity;
  const canAddToCart = Boolean(selectedVariant) && available >= MIN_QUANTITY;

  const stockCaption = selectedVariant
    ? available <= 0
      ? "Out of stock"
      : selectedVariant.isLowStock
        ? `Only ${available} left`
        : `${available} in stock`
    : isSelectionComplete
      ? "That combination is unavailable"
      : "Select your options to see the price";

  const handleSelect = (optionId: string, optionValueId: string) => {
    setSelection((current) => ({ ...current, [optionId]: optionValueId }));
    setQuantity(MIN_QUANTITY);
  };

  const handleAddToCart = () => {
    if (!selectedVariant || !canAddToCart) return;

    addItem({
      productId,
      variantId: selectedVariant.id,
      variantLabel: variantLabelFor(selectedVariant),
      sku: selectedVariant.sku,
      name: productName,
      image: productImage,
      unitPrice: selectedVariant.price,
      quantity: safeQuantity,
      stock: selectedVariant.available,
    });
    openCart();
    setIsAdded(true);
    window.setTimeout(() => setIsAdded(false), 2000);
  };

  return (
    <div className="flex flex-col gap-5 pb-24 lg:pb-0">
      <div className="hidden items-center justify-between border-b border-white/10 py-3 lg:flex">
        <div>
          <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-gray-400">
            Price
          </span>
          <p className="text-3xl font-bold tracking-tight text-amber-400 sm:text-4xl">
            {formatPrice(lineTotal)}
          </p>
        </div>
        <div className="text-right">
          {lowestPrice !== null &&
          highestPrice !== null &&
          lowestPrice !== highestPrice ? (
            <span className="mb-1 inline-block rounded-full border border-amber-500/20 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-400">
              Price range {formatPrice(lowestPrice)} – {formatPrice(highestPrice)}
            </span>
          ) : null}
          <p className="text-xs text-gray-400">Unit: {formatPrice(unitPrice)}</p>
          <p
            className={cn(
              "mt-0.5 text-[11px] font-medium",
              selectedVariant && available <= 0
                ? "text-red-400"
                : selectedVariant?.isLowStock
                  ? "text-amber-400"
                  : "text-gray-500",
            )}
          >
            {stockCaption}
          </p>
        </div>
      </div>

      {options.length > 0 ? (
        <div className="grid grid-cols-2 gap-2.5">
          {options.map((option) => {
            const selectable = selectableValueIds.get(option.id) ?? new Set<string>();
            const inputId = `option-${option.id}`;

            return (
              <div key={option.id} className="flex flex-col gap-1">
                <label
                  htmlFor={inputId}
                  className="text-[11px] font-bold uppercase tracking-wider text-gray-400"
                >
                  {option.name}
                </label>
                <div className="relative">
                  <select
                    id={inputId}
                    value={selection[option.id] ?? ""}
                    onChange={(event) => handleSelect(option.id, event.target.value)}
                    className="w-full cursor-pointer appearance-none rounded-lg border border-white/15 bg-neutral-900/90 px-2.5 py-1.5 pr-7 text-xs font-medium text-white transition-all focus:border-amber-500 focus:outline-none"
                  >
                    <option value="" disabled className="bg-neutral-900 text-gray-400">
                      Select {option.name}
                    </option>
                    {option.values.map((value) => (
                      <option
                        key={value.id}
                        value={value.id}
                        disabled={!selectable.has(value.id)}
                        className="bg-neutral-900 text-white disabled:text-gray-500"
                      >
                        {value.value}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-gray-400"
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/15 bg-neutral-950/95 px-4 py-3 shadow-[0_-8px_24px_rgba(0,0,0,0.45)] backdrop-blur-md lg:static lg:z-auto lg:border-t lg:border-white/10 lg:bg-transparent lg:px-0 lg:py-0 lg:shadow-none lg:backdrop-blur-none">
        <div className="mx-auto flex max-w-screen-xl flex-col gap-2.5 lg:max-w-none lg:gap-3">
          <div className="flex items-center justify-between px-0.5 lg:hidden">
            <div>
              <span className="text-[11px] font-medium uppercase tracking-wider text-gray-400">
                Total Price
              </span>
              <p
                className={cn(
                  "text-[11px]",
                  selectedVariant && available <= 0
                    ? "text-red-400"
                    : selectedVariant?.isLowStock
                      ? "text-amber-400"
                      : "text-gray-500",
                )}
              >
                {stockCaption}
              </p>
            </div>
            <span className="text-lg font-bold tracking-tight text-amber-400">
              {formatPrice(lineTotal)}
            </span>
          </div>

          <div className="flex flex-row items-center justify-between gap-2.5">
            <div className="flex w-28 items-center justify-between rounded-lg border border-white/15 bg-neutral-900/70 p-1 sm:w-36">
              <button
                type="button"
                onClick={() => setQuantity((current) => Math.max(MIN_QUANTITY, current - 1))}
                disabled={safeQuantity <= MIN_QUANTITY}
                aria-label="Decrease quantity"
                className="flex size-8 cursor-pointer items-center justify-center rounded text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30"
              >
                <Minus className="size-3.5" aria-hidden="true" />
              </button>
              <span aria-live="polite" className="text-sm font-bold tabular-nums text-white">
                {safeQuantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((current) => Math.min(maxSelectable, current + 1))}
                disabled={safeQuantity >= maxSelectable}
                aria-label="Increase quantity"
                className="flex size-8 cursor-pointer items-center justify-center rounded text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30"
              >
                <Plus className="size-3.5" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleAddToCart}
              disabled={!canAddToCart}
              className={cn(
                "flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-bold tracking-wide shadow-md transition-all duration-200 focus:outline-none sm:text-sm",
                !canAddToCart
                  ? "cursor-not-allowed bg-white/10 text-gray-400"
                  : isAdded
                    ? "bg-green-600 text-white"
                    : "bg-amber-400 text-black hover:bg-amber-300 active:scale-[0.98]",
              )}
            >
              {isAdded ? (
                <>
                  <Check className="size-4" aria-hidden="true" />
                  Added!
                </>
              ) : !selectedVariant ? (
                <>
                  <ShoppingBag className="size-4" aria-hidden="true" />
                  {options.length > 0 ? "Select options" : "Unavailable"}
                </>
              ) : available <= 0 ? (
                <>
                  <ShoppingBag className="size-4" aria-hidden="true" />
                  Out of stock
                </>
              ) : (
                <>
                  <ShoppingBag className="size-4" aria-hidden="true" />
                  Add to Cart
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
