"use server";

import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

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
  type Product,
} from "@/database";
import { NotAdminError, requireAdmin } from "@/lib/admin/auth";
import {
  CloudinaryUploadError,
  uploadProductImage,
} from "@/lib/admin/cloudinary";
import {
  parseNaira,
  toMoneyString,
  type ProductActionState,
  type ProductInput,
} from "@/lib/admin/types";
import { db } from "@/lib/drizzleconnect";

const MAX_TITLE = 200;
const MAX_TEXT = 5_000;
const MAX_TAGS = 40;
const MAX_TAG_LENGTH = 100;
const MAX_IMAGES = 10;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_OPTIONS = 10;
const MAX_OPTION_NAME = 60;
const MAX_OPTION_VALUES = 40;
const MAX_OPTION_VALUE = 60;
const MAX_VARIANTS = 500;
const MAX_SKU = 64;
const MAX_VARIANT_LABEL_PART = 60;
const MAX_CATEGORIES = 20;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONEY_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;

const revalidateStorefront = (slug?: string): void => {
  revalidatePath("/admin");
  revalidatePath("/admin/products");
  revalidatePath("/products");
  revalidatePath("/");
  if (slug) revalidatePath(`/products/${slug}`);
};

const errorState = (message: string): ProductActionState => ({
  status: "error",
  message,
});

const guardFailure = (error: unknown): ProductActionState | null => {
  if (error instanceof NotAdminError) {
    return errorState("You are not authorized to manage products.");
  }
  return null;
};

const cleanString = (value: unknown, max: number): string =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const cleanList = (value: unknown, maxLength: number, maxItem: number): string[] => {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();
  const result: string[] = [];

  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const item = entry.trim();
    if (!item || item.length > maxItem) continue;
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
    if (result.length >= maxLength) break;
  }

  return result;
};

const cleanImageUrl = (value: unknown): string | null => {
  if (typeof value !== "string") return null;

  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
};

const normalizeMoney = (value: unknown, { allowZero = false } = {}): string | null => {
  const numeric =
    typeof value === "number"
      ? Number.isFinite(value)
        ? value
        : null
      : typeof value === "string"
        ? parseNaira(value)
        : null;

  if (numeric === null) return null;
  if (allowZero ? numeric < 0 : numeric <= 0) return null;

  const money = toMoneyString(numeric);
  return MONEY_PATTERN.test(money) ? money : null;
};

interface ValidatedOption {
  name: string;
  values: string[];
}

interface ValidatedVariant {
  id: string | null;
  sku: string;
  price: string;
  compareAtPrice: string | null;
  isActive: boolean;
  quantity: number;
  lowStockThreshold: number;
  optionValues: string[];
}

interface ValidatedProduct {
  title: string;
  description: string;
  overview: string;
  images: string[];
  tags: string[];
  basePrice: string | null;
  isActive: boolean;
  categoryIds: string[];
  options: ValidatedOption[];
  variants: ValidatedVariant[];
}

type ValidationFailure = {
  ok: false;
  message: string;
  fieldErrors: Record<string, string>;
};

const failure = (field: string | null, message: string): ValidationFailure => ({
  ok: false,
  message,
  fieldErrors: field ? { [field]: message } : {},
});

const validate = (
  input: ProductInput,
  existingCategoryIds: ReadonlySet<string>,
): { ok: true; data: ValidatedProduct } | ValidationFailure => {
  const title = cleanString(input.title, MAX_TITLE);
  const description = cleanString(input.description, MAX_TEXT);
  const overview = cleanString(input.overview, MAX_TEXT);

  if (title.length < 2) {
    return failure("title", "Give the product a name of at least 2 characters.");
  }
  if (!description) return failure("description", "A description is required.");
  if (!overview) return failure("overview", "An overview is required.");

  const images = (Array.isArray(input.images) ? input.images : [])
    .map(cleanImageUrl)
    .filter((url): url is string => Boolean(url))
    .filter((url, index, all) => all.indexOf(url) === index)
    .slice(0, MAX_IMAGES);

  if (images.length === 0) {
    return failure("images", "Upload at least one product image.");
  }

  const basePrice =
    input.basePrice === null || input.basePrice === ""
      ? null
      : normalizeMoney(input.basePrice);

  if (
    input.basePrice !== null &&
    input.basePrice !== "" &&
    basePrice === null
  ) {
    return failure("basePrice", "The display price must be a valid amount.");
  }

  const categoryIds = (Array.isArray(input.categoryIds) ? input.categoryIds : [])
    .filter(
      (id): id is string =>
        typeof id === "string" && UUID_PATTERN.test(id) && existingCategoryIds.has(id),
    )
    .filter((id, index, all) => all.indexOf(id) === index)
    .slice(0, MAX_CATEGORIES);

  const rawOptions = Array.isArray(input.options) ? input.options : [];

  if (rawOptions.length > MAX_OPTIONS) {
    return failure("options", `Use at most ${MAX_OPTIONS} options.`);
  }

  const options: ValidatedOption[] = [];
  const optionNames = new Set<string>();

  rawOptions.forEach((option, index) => {
    const name = cleanString(option?.name, MAX_OPTION_NAME);

    if (!name) {
      return;
    }

    const key = name.toLowerCase();

    if (optionNames.has(key)) return;
    optionNames.add(key);

    const values = cleanList(
      option.values,
      MAX_OPTION_VALUES,
      MAX_OPTION_VALUE,
    );

    if (values.length === 0) return;

    options.push({ name, values });
  });

  if (options.length !== rawOptions.filter((option) => cleanString(option?.name, MAX_OPTION_NAME)).length) {
    return failure(
      "options",
      "Every option needs a unique name and at least one value.",
    );
  }

  const rawVariants = Array.isArray(input.variants) ? input.variants : [];

  if (rawVariants.length === 0) {
    return failure("variants", "Add at least one purchasable variant.");
  }
  if (rawVariants.length > MAX_VARIANTS) {
    return failure("variants", `Use at most ${MAX_VARIANTS} variants.`);
  }

  const variants: ValidatedVariant[] = [];
  const skus = new Set<string>();
  const signatures = new Set<string>();
  const fieldErrors: Record<string, string> = {};

  rawVariants.forEach((variant, index) => {
    const sku = cleanString(variant?.sku, MAX_SKU);
    const price = normalizeMoney(variant?.price);
    const compareAtRaw =
      variant?.compareAtPrice === null || variant?.compareAtPrice === ""
        ? null
        : variant.compareAtPrice;
    const compareAtPrice =
      compareAtRaw === null ? null : normalizeMoney(compareAtRaw);
    const quantity = Number(variant?.quantity);
    const threshold = Number(variant?.lowStockThreshold);
    const optionValues = Array.isArray(variant?.optionValues)
      ? variant.optionValues.map((value) => cleanString(value, MAX_VARIANT_LABEL_PART))
      : [];

    if (!sku) {
      fieldErrors[`sku-${index}`] = "Every variant needs a SKU.";
    } else if (skus.has(sku.toLowerCase())) {
      fieldErrors[`sku-${index}`] = "This SKU is used twice.";
    } else {
      skus.add(sku.toLowerCase());
    }

    if (price === null) {
      fieldErrors[`price-${index}`] = "Enter a price greater than ₦0.";
    }

    if (compareAtRaw !== null && compareAtPrice === null) {
      fieldErrors[`price-${index}`] ??= "The compare-at price is not valid.";
    }

    if (!Number.isInteger(quantity) || quantity < 0) {
      fieldErrors[`quantity-${index}`] = "Stock must be a whole number.";
    }

    if (!Number.isInteger(threshold) || threshold < 0) {
      fieldErrors[`threshold-${index}`] = "The low-stock level must be a whole number.";
    }

    if (optionValues.length !== options.length) {
      fieldErrors[`options-${index}`] = "Choose one value for every option.";
    } else {
      for (let optionIndex = 0; optionIndex < options.length; optionIndex += 1) {
        if (!options[optionIndex].values.includes(optionValues[optionIndex])) {
          fieldErrors[`options-${index}`] = "Choose a value listed for each option.";
          break;
        }
      }
    }

    const signatureKey = optionValues.join("|");
    if (signatures.has(signatureKey)) {
      fieldErrors[`options-${index}`] = "This combination already exists.";
    }
    signatures.add(signatureKey);

    const id =
      typeof variant?.id === "string" && UUID_PATTERN.test(variant.id)
        ? variant.id
        : null;

    if (price !== null && sku) {
      variants.push({
        id,
        sku,
        price,
        compareAtPrice,
        isActive: variant?.isActive !== false,
        quantity: Number.isInteger(quantity) && quantity >= 0 ? quantity : 0,
        lowStockThreshold:
          Number.isInteger(threshold) && threshold >= 0 ? threshold : 0,
        optionValues,
      });
    }
  });

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      message: "Please fix the highlighted variant fields.",
      fieldErrors,
    };
  }

  return {
    ok: true,
    data: {
      title,
      description,
      overview,
      images,
      tags: cleanList(input.tags, MAX_TAGS, MAX_TAG_LENGTH),
      basePrice,
      isActive: input.isActive !== false,
      categoryIds,
      options,
      variants,
    },
  };
};

const uniqueSlug = async (title: string): Promise<string> => {
  const base =
    title
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 180) || "product";

  const existing = await db
    .select({ slug: products.slug })
    .from(products)
    .where(sql`${products.slug} = ${base} or ${products.slug} like ${`${base}-%`}`);

  const taken = new Set(existing.map((row) => row.slug));

  if (!taken.has(base)) return base;

  for (let suffix = 2; suffix < 1000; suffix += 1) {
    const candidate = `${base}-${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }

  return `${base}-${Date.now()}`;
};

const signatureFor = (optionValueIds: readonly string[]): string =>
  [...optionValueIds].sort().join("|");

const assertSkusFree = async (
  skus: readonly string[],
  productId: string | null,
): Promise<string | null> => {
  if (skus.length === 0) return null;

  const rows = await db
    .select({ sku: productVariants.sku, productId: productVariants.productId })
    .from(productVariants)
    .where(inArray(productVariants.sku, skus));

  for (const row of rows) {
    if (productId && row.productId === productId) continue;
    return `SKU "${row.sku}" is already used by another product.`;
  }

  return null;
};

export async function createProduct(
  input: ProductInput,
): Promise<ProductActionState> {
  try {
    await requireAdmin();
  } catch (error) {
    const guarded = guardFailure(error);
    if (guarded) return guarded;
    throw error;
  }

  const existingCategories = await db
    .select({ id: categories.id })
    .from(categories);

  const validated = validate(input, new Set(existingCategories.map((row) => row.id)));
  if (!validated.ok) {
    return {
      status: "error",
      message: validated.message,
      fieldErrors: validated.fieldErrors,
    };
  }

  const skuConflict = await assertSkusFree(
    validated.data.variants.map((variant) => variant.sku),
    null,
  );
  if (skuConflict) return errorState(skuConflict);

  try {
    const slug = await uniqueSlug(validated.data.title);

    const [product] = await db
      .insert(products)
      .values({
        title: validated.data.title,
        slug,
        description: validated.data.description,
        overview: validated.data.overview,
        image: validated.data.images[0],
        tags: validated.data.tags,
        basePrice: validated.data.basePrice,
        isActive: validated.data.isActive,
        updatedAt: new Date(),
      })
      .returning({ id: products.id, slug: products.slug });

    await writeProductRelations(product.id, validated.data, []);
  } catch (error) {
    console.error("createProduct failed:", error);
    return errorState("Could not save the product. Please try again.");
  }

  revalidateStorefront();
  redirect("/admin/products?created=1");
}

export async function updateProduct(
  id: string,
  input: ProductInput,
): Promise<ProductActionState> {
  try {
    await requireAdmin();
  } catch (error) {
    const guarded = guardFailure(error);
    if (guarded) return guarded;
    throw error;
  }

  if (!UUID_PATTERN.test(id)) return errorState("Invalid product id.");

  const existing = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.id, id))
    .limit(1);

  if (existing.length === 0) {
    return errorState(
      "This product no longer exists. Refresh the page and try again.",
    );
  }

  const existingCategories = await db.select({ id: categories.id }).from(categories);

  const validated = validate(input, new Set(existingCategories.map((row) => row.id)));
  if (!validated.ok) {
    return {
      status: "error",
      message: validated.message,
      fieldErrors: validated.fieldErrors,
    };
  }

  const skuConflict = await assertSkusFree(
    validated.data.variants.map((variant) => variant.sku),
    id,
  );
  if (skuConflict) return errorState(skuConflict);

  const existingVariants = await db
    .select({ id: productVariants.id })
    .from(productVariants)
    .where(eq(productVariants.productId, id));

  const heldByVariant = new Map<string, number>();

  if (existingVariants.length > 0) {
    const rows = await db
      .select({ variantId: inventory.variantId, reserved: inventory.reserved })
      .from(inventory)
      .where(
        inArray(
          inventory.variantId,
          existingVariants.map((variant) => variant.id),
        ),
      );

    for (const row of rows) heldByVariant.set(row.variantId, row.reserved);
  }

  for (const variant of validated.data.variants) {
    if (!variant.id) continue;
    const reserved = heldByVariant.get(variant.id) ?? 0;

    if (variant.quantity < reserved) {
      return errorState(
        `${reserved} unit${reserved === 1 ? " is" : "s are"} reserved by unpaid checkouts. Set stock to at least ${reserved}.`,
      );
    }
  }

  try {
    const [updated] = await db
      .update(products)
      .set({
        title: validated.data.title,
        description: validated.data.description,
        overview: validated.data.overview,
        image: validated.data.images[0],
        tags: validated.data.tags,
        basePrice: validated.data.basePrice,
        isActive: validated.data.isActive,
        updatedAt: new Date(),
      })
      .where(eq(products.id, id))
      .returning({ id: products.id, slug: products.slug });

    if (!updated) {
      return errorState(
        "This product no longer exists. Refresh the page and try again.",
      );
    }

    await writeProductRelations(
      id,
      validated.data,
      existingVariants.map((variant) => variant.id),
    );
  } catch (error) {
    console.error("updateProduct failed:", error);
    return errorState("Could not update the product. Please try again.");
  }

  revalidateStorefront();
  redirect("/admin/products?updated=1");
}

/**
 * Rewrites images, categories, options, variants and inventory for a product.
 * Existing variants are reconciled by id so stock history survives edits that
 * do not remove the combination.
 */
async function writeProductRelations(
  productId: string,
  data: ValidatedProduct,
  existingVariantIds: readonly string[],
): Promise<void> {
  await db.delete(productImages).where(eq(productImages.productId, productId));
  await db.insert(productImages).values(
    data.images.map((url, index) => ({
      productId,
      url,
      sortOrder: index,
      mediaType: "image" as const,
    })),
  );

  await db
    .delete(productCategories)
    .where(eq(productCategories.productId, productId));

  if (data.categoryIds.length > 0) {
    await db.insert(productCategories).values(
      data.categoryIds.map((categoryId) => ({ productId, categoryId })),
    );
  }

  // 1. Options and values: match by name/value, create what is missing.
  const existingOptions = await db
    .select()
    .from(productOptions)
    .where(eq(productOptions.productId, productId));

  const existingOptionIds = existingOptions.map((option) => option.id);

  const existingValues =
    existingOptionIds.length > 0
      ? await db
          .select()
          .from(productOptionValues)
          .where(inArray(productOptionValues.optionId, existingOptionIds))
      : [];

  const keptOptionIds = new Set<string>();
  const keptValueIds = new Set<string>();
  /** optionIndex -> value -> optionValueId */
  const valueIdByOption = new Map<number, Map<string, string>>();

  for (let optionIndex = 0; optionIndex < data.options.length; optionIndex += 1) {
    const option = data.options[optionIndex];
    const match = existingOptions.find(
      (row) => row.name.toLowerCase() === option.name.toLowerCase(),
    );

    let optionId: string;

    if (match) {
      optionId = match.id;
      await db
        .update(productOptions)
        .set({ name: option.name, sortOrder: optionIndex })
        .where(eq(productOptions.id, optionId));
    } else {
      const [inserted] = await db
        .insert(productOptions)
        .values({ productId, name: option.name, sortOrder: optionIndex })
        .returning({ id: productOptions.id });
      optionId = inserted.id;
    }

    keptOptionIds.add(optionId);

    const byValue = new Map<string, string>();
    const valuesForOption = existingValues.filter(
      (row) => row.optionId === optionId,
    );

    for (let valueIndex = 0; valueIndex < option.values.length; valueIndex += 1) {
      const value = option.values[valueIndex];
      const matchValue = valuesForOption.find((row) => row.value === value);

      let valueId: string;

      if (matchValue) {
        valueId = matchValue.id;
        await db
          .update(productOptionValues)
          .set({ value, sortOrder: valueIndex })
          .where(eq(productOptionValues.id, valueId));
      } else {
        const [inserted] = await db
          .insert(productOptionValues)
          .values({ optionId, value, sortOrder: valueIndex })
          .returning({ id: productOptionValues.id });
        valueId = inserted.id;
      }

      keptValueIds.add(valueId);
      byValue.set(value, valueId);
    }

    valueIdByOption.set(optionIndex, byValue);
  }

  // 2. Variants: remove stale ones first so their signatures free up.
  const inputVariantIds = data.variants
    .map((variant) => variant.id)
    .filter((id): id is string => Boolean(id));

  const staleVariantIds = existingVariantIds.filter(
    (id) => !inputVariantIds.includes(id),
  );

  if (staleVariantIds.length > 0) {
    await db
      .delete(productVariants)
      .where(inArray(productVariants.id, staleVariantIds));
  }

  // Park the signatures of variants we are about to rewrite, so swapping two
  // combinations cannot collide on the unique (product, signature) index.
  if (inputVariantIds.length > 0) {
    await db
      .update(productVariants)
      .set({
        optionSignature: sql`'__pending__' || ${productVariants.id}::text`,
      })
      .where(
        and(
          eq(productVariants.productId, productId),
          inArray(productVariants.id, inputVariantIds),
        ),
      );
  }

  for (const variant of data.variants) {
    const optionValueIds = variant.optionValues.map(
      (value, optionIndex) => valueIdByOption.get(optionIndex)?.get(value) ?? "",
    );

    if (optionValueIds.some((id) => !id)) {
      throw new Error("A variant points at an option value that was not saved.");
    }

    const signature = signatureFor(optionValueIds);
    let variantId = variant.id;

    if (variantId) {
      await db
        .update(productVariants)
        .set({
          sku: variant.sku,
          price: variant.price,
          compareAtPrice: variant.compareAtPrice,
          isActive: variant.isActive,
          optionSignature: signature,
        })
        .where(
          and(
            eq(productVariants.id, variantId),
            eq(productVariants.productId, productId),
          ),
        );

      await db
        .delete(variantOptionValues)
        .where(eq(variantOptionValues.variantId, variantId));
    } else {
      const [inserted] = await db
        .insert(productVariants)
        .values({
          productId,
          sku: variant.sku,
          price: variant.price,
          compareAtPrice: variant.compareAtPrice,
          isActive: variant.isActive,
          optionSignature: signature,
        })
        .returning({ id: productVariants.id });
      variantId = inserted.id;
    }

    if (optionValueIds.length > 0) {
      await db.insert(variantOptionValues).values(
        optionValueIds.map((optionValueId) => ({ variantId, optionValueId })),
      );
    }

    await db
      .insert(inventory)
      .values({
        variantId,
        sku: variant.sku,
        quantity: variant.quantity,
        lowStockThreshold: variant.lowStockThreshold,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: inventory.variantId,
        set: {
          sku: variant.sku,
          quantity: variant.quantity,
          lowStockThreshold: variant.lowStockThreshold,
          updatedAt: new Date(),
        },
      });
  }

  // 3. Drop option values/options the admin removed, now that variants are clean.
  const staleValueIds = existingValues
    .map((row) => row.id)
    .filter((id) => !keptValueIds.has(id));

  if (staleValueIds.length > 0) {
    await db
      .delete(productOptionValues)
      .where(inArray(productOptionValues.id, staleValueIds));
  }

  const staleOptionIds = existingOptionIds.filter((id) => !keptOptionIds.has(id));

  if (staleOptionIds.length > 0) {
    await db
      .delete(productOptions)
      .where(inArray(productOptions.id, staleOptionIds));
  }
}

export async function deleteProduct(id: string): Promise<ProductActionState> {
  try {
    await requireAdmin();
  } catch (error) {
    const guarded = guardFailure(error);
    if (guarded) return guarded;
    throw error;
  }

  if (!UUID_PATTERN.test(id)) return errorState("Invalid product id.");

  try {
    const [deleted] = await db
      .delete(products)
      .where(eq(products.id, id))
      .returning({ id: products.id });

    if (!deleted) {
      return errorState(
        "This product no longer exists. Refresh the page and try again.",
      );
    }
  } catch (error) {
    console.error("deleteProduct failed:", error);
    return errorState(
      "Could not delete the product. It may be referenced by existing orders.",
    );
  }

  revalidateStorefront();
  return { status: "success", message: "Product deleted." };
}

export async function getAdminProduct(id: string): Promise<Product | null> {
  await requireAdmin();
  return findProduct(id);
}

const findProduct = async (id: string): Promise<Product | null> => {
  if (!UUID_PATTERN.test(id)) return null;

  const [product] = await db
    .select()
    .from(products)
    .where(eq(products.id, id))
    .limit(1);

  return product ?? null;
};

/**
 * Uploads one image (or many) to Cloudinary from the admin form. Files arrive
 * as raw `File` parts of FormData; the result URLs are returned in order.
 */
export async function uploadImages(
  formData: FormData,
): Promise<{ status: "success"; urls: string[] } | { status: "error"; message: string }> {
  try {
    await requireAdmin();
  } catch (error) {
    const guarded = guardFailure(error);
    if (guarded) {
      return {
        status: "error",
        message: guarded.status === "error" ? guarded.message : "Unauthorized.",
      };
    }
    throw error;
  }

  const files = formData
    .getAll("files")
    .filter((entry): entry is File => entry instanceof File);

  if (files.length === 0) {
    return { status: "error", message: "Select at least one image." };
  }

  if (files.length > MAX_IMAGES) {
    return { status: "error", message: `Upload at most ${MAX_IMAGES} images at once.` };
  }

  for (const file of files) {
    if (!file.type.startsWith("image/")) {
      return { status: "error", message: `${file.name} is not an image.` };
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return { status: "error", message: `${file.name} is larger than 10 MB.` };
    }
  }

  try {
    const results = await Promise.all(files.map(uploadProductImage));
    return { status: "success", urls: results.map((result) => result.url) };
  } catch (error) {
    if (error instanceof CloudinaryUploadError) {
      return { status: "error", message: error.message };
    }
    console.error("uploadImages failed:", error);
    return { status: "error", message: "Image upload failed. Please try again." };
  }
}
