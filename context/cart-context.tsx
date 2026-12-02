"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

/**
 * A cart line is exactly one product variant, because price and stock live on
 * `product_variants` / `inventory` rather than on the product.
 */
export interface CartItem {
  lineKey: string;
  /** Product slug — the checkout API accepts a slug or a uuid. */
  productId: string;
  variantId: string;
  /** e.g. "20 inches / Transparent Lace", the same label the server stores. */
  variantLabel: string;
  sku: string;
  name: string;
  image: string;
  unitPrice: number;
  quantity: number;
  /** Sellable units (quantity - reserved) when the line was added. */
  stock: number;
}

export interface AddItemInput {
  productId: string;
  variantId: string;
  variantLabel: string;
  sku: string;
  name: string;
  image: string;
  unitPrice: number;
  quantity: number;
  stock: number;
}

interface CartContextValue {
  items: CartItem[];
  isOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
  toggleCart: () => void;
  addItem: (input: AddItemInput) => void;
  removeItem: (lineKey: string) => void;
  updateQuantity: (lineKey: string, quantity: number) => void;
  clearCart: () => void;
  totalItems: number;
  subtotal: number;
}

const STORAGE_KEY = "primehairs:cart:v2";
const MIN_QUANTITY = 1;
const MAX_QUANTITY = 99;

const CartContext = createContext<CartContextValue | null>(null);

const maxQuantityFor = (stock: number): number => {
  const limit = Number.isFinite(stock) ? Math.floor(stock) : MAX_QUANTITY;
  return Math.max(MIN_QUANTITY, Math.min(MAX_QUANTITY, limit));
};

const clampQuantity = (value: number, stock: number): number => {
  if (!Number.isFinite(value)) return MIN_QUANTITY;
  return Math.min(
    maxQuantityFor(stock),
    Math.max(MIN_QUANTITY, Math.round(value)),
  );
};

const isStoredCartItem = (value: unknown): value is CartItem => {
  if (!value || typeof value !== "object") return false;

  const item = value as Record<string, unknown>;

  return (
    typeof item.lineKey === "string" &&
    typeof item.productId === "string" &&
    typeof item.variantId === "string" &&
    typeof item.variantLabel === "string" &&
    typeof item.sku === "string" &&
    typeof item.name === "string" &&
    typeof item.image === "string" &&
    typeof item.unitPrice === "number" &&
    Number.isFinite(item.unitPrice) &&
    item.unitPrice >= 0 &&
    typeof item.quantity === "number" &&
    Number.isInteger(item.quantity) &&
    item.quantity >= MIN_QUANTITY &&
    typeof item.stock === "number" &&
    Number.isFinite(item.stock) &&
    item.stock >= 0
  );
};

export const CartProvider = ({ children }: { children: ReactNode }) => {
  const [items, setItems] = useState<CartItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setItems(parsed.filter(isStoredCartItem));
        }
      }
    } catch {
      // Corrupt or legacy storage must never block the app from mounting.
    } finally {
      setIsHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!isHydrated) return;

    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Private mode or quota errors leave the in-memory cart usable.
    }
  }, [items, isHydrated]);

  const openCart = useCallback(() => setIsOpen(true), []);
  const closeCart = useCallback(() => setIsOpen(false), []);
  const toggleCart = useCallback(() => setIsOpen((current) => !current), []);

  const addItem = useCallback((input: AddItemInput) => {
    const stock = Math.max(0, Math.floor(input.stock));
    if (stock < MIN_QUANTITY) return;

    const unitPrice =
      Number.isFinite(input.unitPrice) && input.unitPrice > 0
        ? input.unitPrice
        : 0;

    if (unitPrice <= 0) return;

    const lineKey = input.variantId;
    const quantity = clampQuantity(input.quantity, stock);

    setItems((current) => {
      const index = current.findIndex((item) => item.lineKey === lineKey);

      if (index === -1) {
        return [
          ...current,
          {
            lineKey,
            productId: input.productId,
            variantId: input.variantId,
            variantLabel: input.variantLabel,
            sku: input.sku,
            name: input.name,
            image: input.image,
            unitPrice,
            quantity,
            stock,
          },
        ];
      }

      const next = [...current];
      const existing = next[index];
      next[index] = {
        ...existing,
        stock,
        quantity: clampQuantity(existing.quantity + quantity, stock),
      };
      return next;
    });
  }, []);

  const removeItem = useCallback((lineKey: string) => {
    setItems((current) => current.filter((item) => item.lineKey !== lineKey));
  }, []);

  const updateQuantity = useCallback((lineKey: string, quantity: number) => {
    setItems((current) =>
      current.map((item) =>
        item.lineKey === lineKey
          ? { ...item, quantity: clampQuantity(quantity, item.stock) }
          : item,
      ),
    );
  }, []);

  const clearCart = useCallback(() => setItems([]), []);

  const { totalItems, subtotal } = useMemo(
    () =>
      items.reduce(
        (totals, item) => ({
          totalItems: totals.totalItems + item.quantity,
          subtotal: totals.subtotal + item.unitPrice * item.quantity,
        }),
        { totalItems: 0, subtotal: 0 },
      ),
    [items],
  );

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      isOpen,
      openCart,
      closeCart,
      toggleCart,
      addItem,
      removeItem,
      updateQuantity,
      clearCart,
      totalItems,
      subtotal: Math.round(subtotal * 100) / 100,
    }),
    [
      items,
      isOpen,
      openCart,
      closeCart,
      toggleCart,
      addItem,
      removeItem,
      updateQuantity,
      clearCart,
      totalItems,
      subtotal,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

export const useCart = (): CartContextValue => {
  const context = useContext(CartContext);

  if (!context) {
    throw new Error("useCart must be used within a CartProvider");
  }

  return context;
};
