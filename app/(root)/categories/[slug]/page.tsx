import { cacheLife } from "next/cache";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { Metadata } from "next";

import ProductCard from "@/components/ProductCard";
import {
  getCatalogProducts,
  getCategories,
  getCategoryBySlug,
  type CatalogCategory,
  type CatalogProductSummary,
} from "@/lib/catalog";
import {
  getProductRatingStatsMap,
  type ProductRatingStats,
} from "@/lib/reviews";
import { buildPageMetadata } from "@/lib/seo";

interface CategoryPageProps {
  params: Promise<{ slug: string }>;
}

/**
 * Category artwork lives in /public/category_images and is keyed by the same
 * slug stored in the `categories` table, so a category always resolves to one
 * image and one route.
 */
const CATEGORY_IMAGE_BY_SLUG: Record<string, string> = {
  popular: "/category_images/popular.png",
  lifestyle: "/category_images/lifestyle.jpg",
  luxurious: "/category_images/luxurious.png",
  business: "/category_images/business.jpg",
  kids: "/category_images/kids.jpg",
  seasonal: "/category_images/seasonal.jpg",
  classic: "/category_images/classic.png",
  students: "/category_images/students.png",
};

const categoryImageFor = (slug: string): string | null =>
  CATEGORY_IMAGE_BY_SLUG[slug.trim().toLowerCase()] ?? null;

export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
  const allCategories = await getCategories();

  return allCategories.map((category) => ({ slug: category.slug }));
}

export async function generateMetadata({
  params,
}: CategoryPageProps): Promise<Metadata> {
  "use cache";
  cacheLife({ stale: 10800, revalidate: 10800 });

  const { slug } = await params;
  const category = await getCategoryBySlug(slug);

  if (!category) {
    return buildPageMetadata({
      title: "Category Not Found",
      description:
        "This category is no longer available. Browse raw human hair wigs, bundles and extensions at PrimeHairs.",
      path: `/categories/${slug}`,
      robots: { index: false, follow: false },
    });
  }

  return buildPageMetadata({
    title: `${category.name} Hair & Wigs`,
    description: `Shop ${category.name.toLowerCase()} raw human hair wigs, bundles and extensions at PrimeHairs. Quality-checked and delivered across Nigeria.`,
    path: `/categories/${category.slug}`,
    image: categoryImageFor(category.slug),
    imageAlt: `${category.name} — PrimeHairs`,
    keywords: [
      category.name,
      `${category.name} wigs`,
      `${category.name} hair`,
      "raw human hair",
      "human hair bundles",
    ],
  });
}

interface CategoryPageData {
  category: CatalogCategory | null;
  allCategories: CatalogCategory[];
  products: CatalogProductSummary[];
  ratingStats: Record<string, ProductRatingStats>;
}

/**
 * Reads from the live catalogue once per slug and caches the result. The slug
 * is read from `params` outside this scope and passed in, as required by
 * `use cache`.
 */
async function getCategoryPageData(slug: string): Promise<CategoryPageData> {
  "use cache";
  cacheLife({ stale: 10800, revalidate: 10800 });

  const [category, allCategories, products, ratingStats] = await Promise.all([
    getCategoryBySlug(slug),
    getCategories(),
    getCatalogProducts({ categorySlug: slug }),
    getProductRatingStatsMap(),
  ]);

  return { category, allCategories, products, ratingStats };
}

function CategoryPageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading category">
      <div className="h-56 w-full animate-pulse rounded-2xl bg-charcoal sm:h-72" />
      <div className="mt-8 flex gap-2 overflow-hidden">
        {Array.from({ length: 6 }, (_, index) => (
          <div
            key={index}
            className="h-9 w-24 shrink-0 animate-pulse rounded-full bg-charcoal"
          />
        ))}
      </div>
      <div className="products-grid mt-8">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="flex flex-col gap-3 animate-pulse">
            <div className="h-[180px] w-full rounded-lg bg-charcoal sm:h-[240px] md:h-[300px]" />
            <div className="h-4 w-3/4 rounded bg-charcoal" />
            <div className="h-3 w-1/2 rounded bg-charcoal" />
            <div className="h-4 w-1/3 rounded bg-charcoal" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function CategoryPage({ params }: CategoryPageProps) {
  return (
    <Suspense fallback={<CategoryPageSkeleton />}>
      <CategoryContent params={params} />
    </Suspense>
  );
}

async function CategoryContent({ params }: CategoryPageProps) {
  const { slug } = await params;

  let data: CategoryPageData;

  try {
    data = await getCategoryPageData(slug);
  } catch {
    return (
      <section className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-center">
        <h1>Category Unavailable</h1>
        <p className="text-light-gray">
          We couldn&apos;t load this category right now. Please try again
          shortly.
        </p>
        <Link
          href="/products"
          className="text-sm text-gold transition-colors hover:text-amber-300"
        >
          Browse all products
        </Link>
      </section>
    );
  }

  const { category, allCategories, products, ratingStats } = data;

  if (!category) {
    notFound();
  }

  const heroImage = categoryImageFor(category.slug);
  const itemLabel = `${products.length} ${
    products.length === 1 ? "item" : "items"
  }`;

  return (
    <section aria-labelledby="category-heading">
      {/* Category hero: the slug-keyed image doubles as the page banner. */}
      <header className="relative isolate flex h-56 items-end overflow-hidden rounded-2xl border border-white/10 bg-charcoal sm:h-72">
        {heroImage ? (
          <Image
            src={heroImage}
            alt={`${category.name} — raw human hair collection`}
            fill
            preload
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 90vw, 1152px"
            className="object-cover object-[center_25%]"
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/55 to-black/10" />
        <div className="relative z-10 w-full p-5 sm:p-8">
          <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-gold">
            Category
          </p>
          <h1 id="category-heading" className="mt-2 text-4xl max-sm:text-3xl">
            {category.name}
          </h1>
          <p className="mt-2 max-w-2xl text-sm font-light text-light-gray">
            {itemLabel} of quality-checked raw human hair wigs, bundles and
            extensions.
          </p>
        </div>
      </header>

      {/* Category switcher — every link uses the category's own slug. */}
      <nav
        aria-label="Categories"
        className="mt-8 flex gap-2 overflow-x-auto pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <Link
          href="/products"
          className="shrink-0 rounded-full border border-gold/30 bg-black px-4 py-2 text-sm font-medium text-gold transition-colors hover:border-gold"
        >
          All Products
        </Link>
        {allCategories.map((item) => {
          const isActive = item.slug === category.slug;

          return (
            <Link
              key={item.id}
              href={`/categories/${item.slug}`}
              aria-current={isActive ? "page" : undefined}
              className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? "border-gold bg-gold text-black"
                  : "border-gold/30 bg-black text-gold hover:border-gold"
              }`}
            >
              {item.name}
            </Link>
          );
        })}
      </nav>

      {/* Products grid */}
      {products.length === 0 ? (
        <div className="mt-8 flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-charcoal/60 p-10 text-center">
          <p className="text-light-gray">
            No {category.name.toLowerCase()} products are listed yet.
          </p>
          <Link
            href="/products"
            className="text-sm text-gold transition-colors hover:text-amber-300"
          >
            Browse all products
          </Link>
        </div>
      ) : (
        <div className="products-grid mt-8">
          {products.map((product) => (
            <ProductCard
              key={product.id}
              title={product.title}
              image={product.image}
              slug={product.slug}
              minPrice={product.minPrice}
              maxPrice={product.maxPrice}
              available={product.totalAvailable}
              category={product.categories[0]?.name}
              reviewCount={ratingStats[product.id]?.count ?? 0}
              highestStars={ratingStats[product.id]?.highestStars ?? null}
            />
          ))}
        </div>
      )}
    </section>
  );
}
