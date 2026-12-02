"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";

import type { Category } from "@/database";
import ImageUpload from "@/components/admin/ImageUpload";
import { useAdminToast } from "@/components/admin/AdminToast";
import { createProduct, updateProduct } from "@/lib/admin/actions/product";
import {
  formatNaira,
  parseNaira,
  slugify,
  type AdminProductDetail,
  type ProductInput,
} from "@/lib/admin/types";
import { cn } from "@/lib/utils";

interface ProductFormProps {
  categories: Category[];
  product?: AdminProductDetail;
}

interface OptionDraft {
  name: string;
  /** Comma-separated values, as typed by the admin. */
  values: string;
}

interface VariantDraft {
  /** Combination identity, e.g. "16 inches | Natural Black". */
  key: string;
  id: string | null;
  optionValues: string[];
  sku: string;
  price: string;
  compareAtPrice: string;
  isActive: boolean;
  quantity: string;
  lowStockThreshold: string;
}

const FIELD_LIMITS = {
  title: 200,
  description: 5000,
  overview: 5000,
} as const;

const splitList = (raw: string): string[] =>
  raw
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((item, index, all) => all.indexOf(item) === index);

const labelless = (text: string): string =>
  text
    .split(/\s+/)
    .map((word) => word.replace(/[^a-z0-9]/gi, ""))
    .filter(Boolean)
    .map((word) => word[0])
    .join("")
    .toUpperCase()
    .slice(0, 4);

const variantKey = (values: readonly string[]): string =>
  values.length === 0 ? "Standard" : values.join(" | ");

const cartesian = (groups: readonly string[][]): string[][] => {
  if (groups.length === 0) return [[]];

  return groups.reduce<string[][]>(
    (acc, group) =>
      acc.flatMap((prefix) => group.map((value) => [...prefix, value])),
    [[]],
  );
};

const labelClassName =
  "block text-[11px] font-semibold uppercase tracking-wider text-light-gray/70";
const inputClassName =
  "w-full rounded-lg border border-white/15 bg-[#1A1A1A] px-3.5 py-2.5 text-sm text-white placeholder:text-light-gray/40 outline-none transition-colors focus:border-gold focus:ring-2 focus:ring-gold/20";

const Section = ({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) => (
  <section className="rounded-2xl border border-white/10 bg-[#1A1A1A]/70 p-5 sm:p-6">
    <header className="mb-5">
      <h2 className="font-playfair text-lg font-bold text-white">{title}</h2>
      {description ? (
        <p className="mt-1 text-xs text-light-gray/60">{description}</p>
      ) : null}
    </header>
    {children}
  </section>
);

const initialOptions = (product?: AdminProductDetail): OptionDraft[] =>
  (product?.options ?? []).map((option) => ({
    name: option.name,
    values: option.values.map((value) => value.value).join(", "),
  }));

const initialVariants = (product?: AdminProductDetail): VariantDraft[] =>
  (product?.variants ?? []).map((variant) => ({
    key: variantKey(variant.optionValues),
    id: variant.id,
    optionValues: variant.optionValues,
    sku: variant.sku,
    price: variant.price,
    compareAtPrice: variant.compareAtPrice ?? "",
    isActive: variant.isActive,
    quantity: String(variant.quantity),
    lowStockThreshold: String(variant.lowStockThreshold),
  }));

const initialImages = (product?: AdminProductDetail): string[] => {
  if (!product) return [];
  const ordered = [...product.images]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((image) => image.url);
  const unique = [product.product.image, ...ordered].filter(
    (url, index, all) => Boolean(url) && all.indexOf(url) === index,
  );
  return unique;
};

export default function ProductForm({ categories, product }: ProductFormProps) {
  const isEditing = Boolean(product);

  const [title, setTitle] = useState(product?.product.title ?? "");
  const [description, setDescription] = useState(
    product?.product.description ?? "",
  );
  const [overview, setOverview] = useState(product?.product.overview ?? "");
  const [basePrice, setBasePrice] = useState(
    product?.product.basePrice ? Number(product.product.basePrice).toFixed(2) : "",
  );
  const [tags, setTags] = useState((product?.product.tags ?? []).join(", "));
  const [isActive, setIsActive] = useState(product?.product.isActive ?? true);
  const [categoryIds, setCategoryIds] = useState<string[]>(
    product?.categoryIds ?? [],
  );
  const [images, setImages] = useState<string[]>(() => initialImages(product));
  const [options, setOptions] = useState<OptionDraft[]>(() =>
    initialOptions(product),
  );
  const [variants, setVariants] = useState<VariantDraft[]>(() =>
    initialVariants(product),
  );

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const toast = useAdminToast();

  const parsedOptions = useMemo(
    () =>
      options
        .map((option) => ({
          name: option.name.trim(),
          values: splitList(option.values),
        }))
        .filter((option) => option.name.length > 0 && option.values.length > 0),
    [options],
  );

  const basePriceValue = basePrice.trim() === "" ? null : parseNaira(basePrice);

  const toggleCategory = (id: string) => {
    setCategoryIds((current) =>
      current.includes(id)
        ? current.filter((categoryId) => categoryId !== id)
        : [...current, id],
    );
  };

  const updateOption = (index: number, patch: Partial<OptionDraft>) => {
    setOptions((current) =>
      current.map((option, position) =>
        position === index ? { ...option, ...patch } : option,
      ),
    );
  };

  const generateVariants = () => {
    if (parsedOptions.some((option) => option.values.length === 0)) {
      toast.show("Give every option at least one value first.", "error");
      return;
    }

    const combos = cartesian(parsedOptions.map((option) => option.values));
    const existing = new Map(variants.map((variant) => [variant.key, variant]));
    const titleInitials = labelless(title) || "ITEM";

    const next = combos.map<VariantDraft>((values) => {
      const key = variantKey(values);
      const match = existing.get(key);

      if (match) {
        return { ...match, key, optionValues: values };
      }

      const sku = ["PH", titleInitials, ...values.map(labelless)]
        .filter(Boolean)
        .join("-")
        .slice(0, 64);

      return {
        key,
        id: null,
        optionValues: values,
        sku,
        price: basePriceValue !== null ? basePriceValue.toFixed(2) : "",
        compareAtPrice: "",
        isActive: true,
        quantity: "0",
        lowStockThreshold: "3",
      };
    });

    setVariants(next);
  };

  const updateVariant = (index: number, patch: Partial<VariantDraft>) => {
    setVariants((current) =>
      current.map((variant, position) =>
        position === index ? { ...variant, ...patch } : variant,
      ),
    );
  };

  const validate = (): { input: ProductInput | null; errors: Record<string, string> } => {
    const errors: Record<string, string> = {};
    const nextTitle = title.trim();
    const nextDescription = description.trim();
    const nextOverview = overview.trim();

    if (nextTitle.length < 2) {
      errors.title = "Enter a product name (at least 2 characters).";
    } else if (nextTitle.length > FIELD_LIMITS.title) {
      errors.title = `Keep the name under ${FIELD_LIMITS.title} characters.`;
    }

    if (!nextDescription) errors.description = "A description is required.";
    if (!nextOverview) errors.overview = "An overview is required.";
    if (images.length === 0) errors.images = "Upload at least one image.";
    if (basePrice.trim() !== "" && basePriceValue === null) {
      errors.basePrice = "Enter a valid amount or leave it blank.";
    }
    if (variants.length === 0) {
      errors.variants = "Add at least one purchasable variant.";
    }

    variants.forEach((variant, index) => {
      if (!variant.sku.trim()) {
        errors[`sku-${index}`] = "Every variant needs a SKU.";
      }
      const price = parseNaira(variant.price);
      if (price === null || price <= 0) {
        errors[`price-${index}`] = "Enter a price greater than ₦0.";
      }
      if (
        variant.compareAtPrice.trim() !== "" &&
        parseNaira(variant.compareAtPrice) === null
      ) {
        errors[`price-${index}`] = "The compare-at price is not valid.";
      }
      const quantity = Number(variant.quantity);
      if (!Number.isInteger(quantity) || quantity < 0) {
        errors[`quantity-${index}`] = "Stock must be a whole number.";
      }
      const threshold = Number(variant.lowStockThreshold);
      if (!Number.isInteger(threshold) || threshold < 0) {
        errors[`threshold-${index}`] = "Low-stock level must be a whole number.";
      }
      if (variant.optionValues.length !== parsedOptions.length) {
        errors[`options-${index}`] = "Refresh variants to match the options.";
      }
    });

    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) return { input: null, errors };

    return {
      errors: {},
      input: {
        title: nextTitle,
        description: nextDescription,
        overview: nextOverview,
        images,
        tags: splitList(tags),
        basePrice: basePriceValue === null ? null : basePriceValue.toFixed(2),
        isActive,
        categoryIds,
        options: parsedOptions.map((option) => ({
          name: option.name,
          values: option.values,
        })),
        variants: variants.map((variant) => ({
          id: variant.id,
          sku: variant.sku.trim(),
          price: (parseNaira(variant.price) ?? 0).toFixed(2),
          compareAtPrice:
            variant.compareAtPrice.trim() === ""
              ? null
              : (parseNaira(variant.compareAtPrice) ?? 0).toFixed(2),
          isActive: variant.isActive,
          quantity: Number(variant.quantity),
          lowStockThreshold: Number(variant.lowStockThreshold),
          optionValues: variant.optionValues,
        })),
      },
    };
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    const { input } = validate();

    if (!input) {
      toast.show("Please fix the highlighted fields.", "error");
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const result = product
        ? await updateProduct(product.product.id, input)
        : await createProduct(input);

      if (result.status === "error") {
        toast.show(
          result.message,
          "error",
          result.fieldErrors && Object.keys(result.fieldErrors).length > 0
            ? "Check the highlighted fields below."
            : undefined,
        );
        if (result.fieldErrors) setFieldErrors(result.fieldErrors);
      }
    } catch (error) {
      // A successful save redirects, which surfaces here as a thrown
      // control-flow signal rather than a real failure.
      const digest = (error as { digest?: unknown })?.digest;

      if (typeof digest !== "string" || !digest.startsWith("NEXT_REDIRECT")) {
        toast.show(
          "Something went wrong while saving the product. Please try again.",
          "error",
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const slugPreview = product?.product.slug ?? (slugify(title) || "auto-generated-slug");
  const maxPrice = variants.reduce((max, variant) => {
    const price = parseNaira(variant.price);
    return price !== null && price > max ? price : max;
  }, 0);
  const totalStock = variants.reduce(
    (total, variant) => total + (Number(variant.quantity) || 0),
    0,
  );

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6" noValidate>
      <Section title="Basics" description="How the product appears across the store.">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="flex flex-col gap-1.5 md:col-span-2">
            <label htmlFor="product-title" className={labelClassName}>
              Product Name
            </label>
            <input
              id="product-title"
              value={title}
              maxLength={FIELD_LIMITS.title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Brazilian Body Wave Wig"
              className={inputClassName}
            />
            <p className="text-[11px] text-light-gray/50">
              URL slug: <span className="text-gold">/{slugPreview}</span>
              {isEditing ? " (unchanged when the title changes)" : null}
            </p>
            {fieldErrors.title ? (
              <p className="text-xs text-red-400">{fieldErrors.title}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5 md:col-span-2">
            <label htmlFor="product-overview" className={labelClassName}>
              Overview
            </label>
            <input
              id="product-overview"
              value={overview}
              maxLength={FIELD_LIMITS.overview}
              onChange={(event) => setOverview(event.target.value)}
              placeholder="A one-line summary shown beside the price"
              className={inputClassName}
            />
            {fieldErrors.overview ? (
              <p className="text-xs text-red-400">{fieldErrors.overview}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5 md:col-span-2">
            <label htmlFor="product-description" className={labelClassName}>
              Description
            </label>
            <textarea
              id="product-description"
              value={description}
              maxLength={FIELD_LIMITS.description}
              rows={6}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Tell customers what makes this piece special."
              className={cn(inputClassName, "resize-y")}
            />
            {fieldErrors.description ? (
              <p className="text-xs text-red-400">{fieldErrors.description}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="product-price" className={labelClassName}>
              Display Price (₦)
            </label>
            <input
              id="product-price"
              inputMode="decimal"
              value={basePrice}
              onChange={(event) => setBasePrice(event.target.value)}
              placeholder="Optional — used for “from ₦…” labels"
              className={inputClassName}
            />
            {fieldErrors.basePrice ? (
              <p className="text-xs text-red-400">{fieldErrors.basePrice}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="product-tags" className={labelClassName}>
              Tags
            </label>
            <input
              id="product-tags"
              value={tags}
              onChange={(event) => setTags(event.target.value)}
              placeholder="best-seller, body-wave"
              className={inputClassName}
            />
            <p className="text-[11px] text-light-gray/50">Comma separated.</p>
          </div>

          <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-white/10 bg-black/20 px-4 py-3 md:col-span-2">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(event) => setIsActive(event.target.checked)}
              className="size-4 accent-[#D4AF37]"
            />
            <span className="text-sm text-white">
              Live on the storefront
              <span className="block text-[11px] text-light-gray/60">
                Inactive products stay in the admin but are hidden from shoppers.
              </span>
            </span>
          </label>
        </div>
      </Section>

      <Section title="Categories" description="Choose every collection this product belongs to.">
        {categories.length === 0 ? (
          <p className="text-sm text-light-gray/60">No categories are configured.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {categories.map((category) => {
              const checked = categoryIds.includes(category.id);

              return (
                <label
                  key={category.id}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors",
                    checked
                      ? "border-gold/60 bg-gold/10 text-white"
                      : "border-white/10 text-light-gray hover:border-white/25",
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleCategory(category.id)}
                    className="size-4 accent-[#D4AF37]"
                  />
                  {category.name}
                </label>
              );
            })}
          </div>
        )}
        {fieldErrors.categories ? (
          <p className="mt-2 text-xs text-red-400">{fieldErrors.categories}</p>
        ) : null}
      </Section>

      <Section
        title="Images"
        description="The first image is the main photo; the rest become the gallery."
      >
        <ImageUpload value={images} onChange={setImages} disabled={isSubmitting} />
        {fieldErrors.images ? (
          <p className="mt-2 text-xs text-red-400">{fieldErrors.images}</p>
        ) : null}
      </Section>

      <Section
        title="Options"
        description="Shoppers pick one value from each option. Values are comma separated."
      >
        {options.length === 0 ? (
          <p className="text-sm text-light-gray/60">
            No options — this product is sold as a single variant.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {options.map((option, index) => (
              <li
                key={index}
                className="grid grid-cols-1 gap-3 rounded-xl border border-white/10 bg-black/20 p-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end"
              >
                <div className="flex flex-col gap-1.5">
                  <label className={labelClassName}>Option name</label>
                  <input
                    aria-label={`Option ${index + 1} name`}
                    value={option.name}
                    onChange={(event) =>
                      updateOption(index, { name: event.target.value })
                    }
                    placeholder="Length"
                    className={inputClassName}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className={labelClassName}>Values</label>
                  <input
                    aria-label={`Option ${index + 1} values`}
                    value={option.values}
                    onChange={(event) =>
                      updateOption(index, { values: event.target.value })
                    }
                    placeholder="16 inches, 18 inches, 20 inches"
                    className={inputClassName}
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setOptions((current) =>
                      current.filter((_, position) => position !== index),
                    )
                  }
                  aria-label="Remove option"
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-white/10 text-light-gray transition-colors hover:border-red-500/40 hover:text-red-400"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() =>
              setOptions((current) => [...current, { name: "", values: "" }])
            }
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-white/5"
          >
            <Plus className="size-4" aria-hidden="true" />
            Add option
          </button>
          <button
            type="button"
            onClick={generateVariants}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-gold/40 px-4 py-2 text-sm font-semibold text-gold transition-colors hover:bg-gold/10"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Generate variants
          </button>
        </div>
        {fieldErrors.options ? (
          <p className="mt-2 text-xs text-red-400">{fieldErrors.options}</p>
        ) : null}
      </Section>

      <Section
        title="Variants & Inventory"
        description="One row per purchasable combination. Stock is per variant."
      >
        <div className="mb-4 flex flex-wrap gap-4 text-xs text-light-gray/60">
          <span>
            {variants.length} variant{variants.length === 1 ? "" : "s"}
          </span>
          <span>{totalStock} unit{totalStock === 1 ? "" : "s"} in stock</span>
          {maxPrice > 0 ? <span>Top price {formatNaira(maxPrice)}</span> : null}
        </div>

        {fieldErrors.variants ? (
          <p className="text-xs text-red-400">{fieldErrors.variants}</p>
        ) : null}

        {variants.length === 0 ? (
          <p className="text-sm text-light-gray/60">
            Add options and generate variants, or add a single variant for a
            one-size product.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="text-[10px] uppercase tracking-[0.16em] text-light-gray/50">
                <tr>
                  <th scope="col" className="px-2 py-2 font-semibold">Combination</th>
                  <th scope="col" className="px-2 py-2 font-semibold">SKU</th>
                  <th scope="col" className="px-2 py-2 font-semibold">Price (₦)</th>
                  <th scope="col" className="px-2 py-2 font-semibold">Compare at</th>
                  <th scope="col" className="px-2 py-2 font-semibold">Stock</th>
                  <th scope="col" className="px-2 py-2 font-semibold">Low at</th>
                  <th scope="col" className="px-2 py-2 font-semibold">Active</th>
                  <th scope="col" className="px-2 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {variants.map((variant, index) => (
                  <tr key={variant.key} className="align-top">
                    <td className="px-2 py-2 text-xs text-light-gray">
                      {variant.key}
                      {variant.id ? null : (
                        <span className="ml-2 rounded bg-gold/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-gold">
                          New
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      <input
                        aria-label={`Variant ${index + 1} SKU`}
                        value={variant.sku}
                        onChange={(event) =>
                          updateVariant(index, { sku: event.target.value })
                        }
                        className={cn(inputClassName, "px-2 py-1.5 text-xs")}
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        aria-label={`Variant ${index + 1} price`}
                        inputMode="decimal"
                        value={variant.price}
                        onChange={(event) =>
                          updateVariant(index, { price: event.target.value })
                        }
                        className={cn(inputClassName, "w-24 px-2 py-1.5 text-xs")}
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        aria-label={`Variant ${index + 1} compare-at price`}
                        inputMode="decimal"
                        value={variant.compareAtPrice}
                        onChange={(event) =>
                          updateVariant(index, {
                            compareAtPrice: event.target.value,
                          })
                        }
                        className={cn(inputClassName, "w-24 px-2 py-1.5 text-xs")}
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        aria-label={`Variant ${index + 1} stock`}
                        inputMode="numeric"
                        value={variant.quantity}
                        onChange={(event) =>
                          updateVariant(index, { quantity: event.target.value })
                        }
                        className={cn(inputClassName, "w-20 px-2 py-1.5 text-xs")}
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        aria-label={`Variant ${index + 1} low-stock level`}
                        inputMode="numeric"
                        value={variant.lowStockThreshold}
                        onChange={(event) =>
                          updateVariant(index, {
                            lowStockThreshold: event.target.value,
                          })
                        }
                        className={cn(inputClassName, "w-16 px-2 py-1.5 text-xs")}
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="checkbox"
                        aria-label={`Variant ${index + 1} active`}
                        checked={variant.isActive}
                        onChange={(event) =>
                          updateVariant(index, { isActive: event.target.checked })
                        }
                        className="mt-2 size-4 accent-[#D4AF37]"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <button
                        type="button"
                        onClick={() =>
                          setVariants((current) =>
                            current.filter((_, position) => position !== index),
                          )
                        }
                        aria-label="Remove variant"
                        className="mt-1 cursor-pointer rounded-md border border-white/10 p-1.5 text-light-gray transition-colors hover:border-red-500/40 hover:text-red-400"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {(Object.entries(fieldErrors) as Array<[string, string]>).filter(
          ([key]) =>
            key.startsWith("sku-") ||
            key.startsWith("price-") ||
            key.startsWith("quantity-") ||
            key.startsWith("threshold-") ||
            key.startsWith("options-"),
        ).length > 0 ? (
          <ul className="mt-3 flex flex-col gap-1">
            {(Object.entries(fieldErrors) as Array<[string, string]>)
              .filter(
                ([key]) =>
                  key.startsWith("sku-") ||
                  key.startsWith("price-") ||
                  key.startsWith("quantity-") ||
                  key.startsWith("threshold-") ||
                  key.startsWith("options-"),
              )
              .map(([key, message]) => (
                <li key={key} className="text-xs text-red-400">
                  Row {Number(key.split("-")[1]) + 1}: {message}
                </li>
              ))}
          </ul>
        ) : null}
      </Section>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Link
          href="/admin/products"
          className="flex items-center justify-center rounded-lg border border-white/15 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/5"
        >
          Cancel
        </Link>
        <button
          type="submit"
          disabled={isSubmitting}
          className="flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-gold px-6 py-2.5 text-sm font-bold text-black transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : null}
          {isEditing ? "Save changes" : "Create product"}
        </button>
      </div>
    </form>
  );
}
