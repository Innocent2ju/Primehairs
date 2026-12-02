"use client";

import { useMemo, useState } from "react";
import { Minus, Plus, ShoppingBag, Check, ChevronDown } from "lucide-react";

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

/** The label the server stores on the order line: option values in option order. */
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

  const prices = useMemo(
    () =>
      activeVariants
        .map((variant) => variant.price)
        .filter((price) => price > 0),
    [activeVariants],
  );

  const lowestPrice =
    prices.length > 0 ? Math.min(...prices) : (basePrice ?? null);
  const highestPrice =
    prices.length > 0 ? Math.max(...prices) : (basePrice ?? null);

  // A value stays selectable only while some active variant still carries it
  // together with the choices already made for the other options.
  const selectableValueIds = useMemo(() => {
    const result = new Map<string, Set<string>>();

    for (const option of options) {
      const compatible = activeVariants.filter((variant) =>
        options.every((other) => {
          if (other.id === option.id) return true;
          const chosen = selection[other.id];
          if (!chosen) return true;
          return variant.optionValues.some(
            (entry) =>
              entry.optionId === other.id && entry.optionValueId === chosen,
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

  const available = selectedVariant?.available ?? 0;
  const canAddToCart = Boolean(selectedVariant) && available >= MIN_QUANTITY;

  const maxSelectable = Math.max(
    MIN_QUANTITY,
    Math.min(MAX_QUANTITY, available || MIN_QUANTITY),
  );
  const safeQuantity = Math.min(quantity, maxSelectable);

  const unitPrice = selectedVariant
    ? selectedVariant.price
    : (lowestPrice ?? 0);
  const lineTotal = unitPrice * safeQuantity;

  const handleSelect = (optionId: string, optionValueId: string) => {
    setSelection((current) => ({
      ...current,
      [optionId]: optionValueId,
    }));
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
    setTimeout(() => setIsAdded(false), 2000);
  };

  const priceCaption = selectedVariant
    ? selectedVariant.compareAtPrice &&
      selectedVariant.compareAtPrice > selectedVariant.price
      ? `Was ${formatPrice(selectedVariant.compareAtPrice)}`
      : null
    : lowestPrice !== null && highestPrice !== null && lowestPrice !== highestPrice
      ? `Price range ${formatPrice(lowestPrice)} – ${formatPrice(highestPrice)}`
      : null;

  const stockCaption = selectedVariant
    ? available <= 0
      ? "Out of stock"
      : selectedVariant.isLowStock
        ? `Only ${available} left`
        : `${available} in stock`
    : isSelectionComplete
      ? "That combination is unavailable"
      : "Select your options to see the price";

  return (
<<<<<<< HEAD
    <div className="flex flex-col gap-5 pb-24 lg:pb-0">
      
=======
    <div className="flex flex-col gap-5">
>>>>>>> b6b4f76 (new product design)
      {/* 1. DESKTOP PRICE AT THE TOP (Hidden on mobile) */}
      <div className="hidden lg:flex items-center justify-between py-3 border-b border-white/10">
        <div>
          <span className="text-xs uppercase tracking-wider text-gray-400 font-bold block mb-1">
            Price
          </span>
<<<<<<< HEAD
          <p className="text-3xl sm:text-4xl font-bold text-amber-400 tracking-tight">
            {formatPrice(unitPriceCents * quantity)}
          </p>
        </div>

        
=======
          <p className="text-3xl sm:text-4xl font-extrabold text-amber-400 tracking-tight">
            {formatPrice(lineTotal)}
          </p>
        </div>

        <div className="text-right">
          {priceCaption ? (
            <span className="inline-block text-[11px] bg-amber-500/10 text-amber-400 border border-amber-500/20 px-2.5 py-1 rounded-full font-medium mb-1">
              {priceCaption}
            </span>
          ) : null}
          <p className="text-xs text-gray-400">
            Unit: {formatPrice(unitPrice)}
          </p>
          <p
            className={cn(
              "text-[11px] font-medium mt-0.5",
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
>>>>>>> b6b4f76 (new product design)
      </div>

      {/* 2. OPTION VALUE DROPDOWNS (from product_options / product_option_values) */}
      {options.length > 0 ? (
        <div className="grid grid-cols-2 gap-2.5">
          {options.map((option) => {
            const selectable = selectableValueIds.get(option.id) ?? new Set();
            const inputId = `option-${option.id}`;

<<<<<<< HEAD
          return (
            <div key={key} className="flex flex-col gap-1">
              <label
                htmlFor={key}
                className="text-[11px] font-bold uppercase tracking-wider text-gray-400"
              >
                {label}
              </label>

              <div className="relative">
                <select
                  id={key}
                  value={selection[key] || ""}
                  onChange={(e) => handleSelectChange(key, e.target.value)}
                  className="w-full appearance-none rounded-lg border border-white/15 bg-neutral-900/90 px-2.5 py-1.5 text-xs text-white font-medium focus:border-amber-500 focus:outline-none transition-all cursor-pointer pr-7"
                >
                  <option
                    value=""
                    disabled
                    className="bg-neutral-900 text-gray-400"
                  >
                    Select {label}
                  </option>
                  {options.map((option) => (
                    <option
                      key={option}
                      value={option}
                      className="bg-neutral-900 text-white"
                    >
                      {option}
=======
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
                    onChange={(event) =>
                      handleSelect(option.id, event.target.value)
                    }
                    className="w-full appearance-none rounded-lg border border-white/15 bg-neutral-900/90 px-2.5 py-1.5 text-xs text-white font-medium focus:border-amber-500 focus:outline-none transition-all cursor-pointer pr-7"
                  >
                    <option value="" disabled className="bg-neutral-900 text-gray-400">
                      Select {option.name}
>>>>>>> b6b4f76 (new product design)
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
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 size-3.5 text-gray-400 pointer-events-none"
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

<<<<<<< HEAD
      {/* 3. PRICE & QUANTITY / ADD TO CART (Fixed bottom bar on < lg, normal flow on lg+) */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/15 bg-neutral-950/95 px-4 py-3 backdrop-blur-md shadow-[0_-8px_24px_rgba(0,0,0,0.45)] lg:static lg:inset-auto lg:z-auto lg:border-t lg:border-white/10 lg:bg-transparent lg:px-0 lg:pt-3 lg:pb-0 lg:backdrop-blur-none lg:shadow-none">
        <div className="mx-auto flex max-w-screen-xl flex-col gap-2.5 lg:max-w-none lg:gap-3">
          {/* Mobile Price Row */}
          <div className="flex lg:hidden items-center justify-between px-0.5">
            <span className="text-[11px] uppercase tracking-wider text-gray-400 font-medium">
              Total Price
            </span>
            <span className="text-lg font-bold text-amber-400 tabular-nums tracking-tight">
              {formatPrice(unitPriceCents * quantity)}
            </span>
          </div>

          {/* Quantity & Add to Cart Row */}
          <div className="flex flex-row items-center justify-between gap-2.5">
            {/* Quantity Selector */}
            <div className="flex items-center justify-between rounded-lg border border-white/15 p-1 w-28 sm:w-36 bg-neutral-900/70">
              <button
                type="button"
                onClick={() =>
                  setQuantity((current) => Math.max(MIN_QUANTITY, current - 1))
                }
                disabled={quantity <= MIN_QUANTITY}
                aria-label="Decrease quantity"
                className="flex items-center justify-center size-8 cursor-pointer rounded text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30"
              >
                <Minus className="size-3.5" aria-hidden="true" />
              </button>

              <span
                aria-live="polite"
                className="text-sm font-bold text-white tabular-nums"
              >
                {quantity}
              </span>

              <button
                type="button"
                onClick={() =>
                  setQuantity((current) => Math.min(MAX_QUANTITY, current + 1))
                }
                disabled={quantity >= MAX_QUANTITY}
                aria-label="Increase quantity"
                className="flex items-center justify-center size-8 cursor-pointer rounded text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30"
              >
                <Plus className="size-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Add to Cart Button */}
            <button
              type="button"
              onClick={handleAddToCart}
              className={cn(
                "w-36 sm:w-44 lg:flex-1 flex items-center justify-center gap-2 cursor-pointer rounded-lg px-4 py-2.5 text-xs sm:text-sm font-bold tracking-wide transition-all duration-200 focus:outline-none shadow-md",
                isAdded
                  ? "bg-green-600 text-white"
                  : "bg-amber-400 text-black hover:bg-amber-300 active:scale-[0.98]",
              )}
            >
              {isAdded ? (
                <>
                  <Check className="size-4" aria-hidden="true" />
                  Added!
                </>
              ) : (
                <>
                  <ShoppingBag className="size-4" aria-hidden="true" />
                  Add to Cart
                </>
              )}
            </button>
          </div>
=======
      {/* 3. PRICE (Mobile Only) & QUANTITY/ADD TO CART AT THE BOTTOM */}
      <div className="flex flex-col gap-3 pt-3 border-t border-white/10">
        {/* Mobile Price at the Bottom (Light, un-bulky, visible) */}
        <div className="flex lg:hidden items-center justify-between px-1">
          <div className="flex flex-col">
            <span className="text-xs uppercase tracking-wider text-gray-400 font-medium">
              Total Price
            </span>
            <span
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
            </span>
          </div>
          <span className="text-xl font-semibold text-amber-400 tracking-tight">
            {formatPrice(lineTotal)}
          </span>
        </div>

        {/* Quantity & Add to Cart Row */}
        <div className="flex flex-row gap-2.5">
          {/* Quantity Selector */}
          <div className="flex items-center justify-between rounded-lg border border-white/15 p-1 w-28 sm:w-36 bg-neutral-900/50">
            <button
              type="button"
              onClick={() =>
                setQuantity((current) => Math.max(MIN_QUANTITY, current - 1))
              }
              disabled={safeQuantity <= MIN_QUANTITY}
              aria-label="Decrease quantity"
              className="flex items-center justify-center size-8 cursor-pointer rounded text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <Minus className="size-3.5" aria-hidden="true" />
            </button>

            <span
              aria-live="polite"
              className="text-sm font-bold text-white"
            >
              {safeQuantity}
            </span>

            <button
              type="button"
              onClick={() =>
                setQuantity((current) => Math.min(maxSelectable, current + 1))
              }
              disabled={safeQuantity >= maxSelectable}
              aria-label="Increase quantity"
              className="flex items-center justify-center size-8 cursor-pointer rounded text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <Plus className="size-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Add to Cart Button */}
          <button
            type="button"
            onClick={handleAddToCart}
            disabled={!canAddToCart}
            className={cn(
              "flex-1 flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs sm:text-sm font-bold tracking-wide transition-all duration-200 focus:outline-none shadow-md",
              !canAddToCart
                ? "cursor-not-allowed bg-white/10 text-gray-400"
                : isAdded
                  ? "cursor-pointer bg-green-600 text-white"
                  : "cursor-pointer bg-amber-400 text-black hover:bg-amber-300 active:scale-[0.98]"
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
>>>>>>> b6b4f76 (new product design)
        </div>
      </div>
    </div>
  );
}
