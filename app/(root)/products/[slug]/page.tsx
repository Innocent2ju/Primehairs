import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import ProductGallery from "@/components/ProductGallery";
import ProductPurchaseBox from "@/components/ProductPurchaseBox";
import ProductRatingSummary from "@/components/ProductRatingSummary";
import { getCatalogProductBySlug, type CatalogImage } from "@/lib/catalog";
import { getProductRatingStatsBySlug } from "@/lib/reviews";
import { buildPageMetadata } from "@/lib/seo";

interface ProductPageProps {
  params: Promise<{ slug: string }>;
}

interface ProductDetailsProps {
  slug: string;
}

export async function generateMetadata({
  params,
}: ProductPageProps): Promise<Metadata> {
  const { slug: rawSlug } = await params;
  const slug = rawSlug.trim().toLowerCase();
  const product = await getCatalogProductBySlug(slug);

  if (!product) {
    return buildPageMetadata({
      title: "Product Not Found",
      description:
        "This product is no longer available at PrimeHairs. Browse raw hair wigs, bundles and extensions in our shop.",
      path: `/products/${slug}`,
    });
  }

  return buildPageMetadata({
    title: product.title,
    description: product.description,
    path: `/products/${slug}`,
    image: product.image,
    imageAlt: `${product.title} — raw human hair wig from PrimeHairs`,
    keywords: [
      product.title,
      slug.replace(/-/g, " "),
      "raw hair wig",
      "human hair bundles",
      "hair extensions",
    ],
  });
}

const ProductDetails = async ({ slug }: ProductDetailsProps) => {
  const product = await getCatalogProductBySlug(slug);

  if (!product) {
    notFound();
  }

  const ratingStats = await getProductRatingStatsBySlug(slug);
  const galleryImages: CatalogImage[] =
    product.images.length > 0
      ? product.images
      : [
          {
            id: `${product.id}-primary`,
            url: product.image,
            sortOrder: 0,
            mediaType: "image",
            optionValueId: null,
          },
        ];

  return (
    <>
      <article className="mx-auto grid w-full max-w-7xl grid-cols-1 items-start gap-12 lg:grid-cols-12 lg:gap-16">
        <div className="flex flex-col gap-8 lg:col-span-7">
          <ProductGallery name={product.title} images={galleryImages} />

          <div className="hidden flex-col gap-7 border-t border-white/[0.06] pt-6 lg:flex">
            <div className="space-y-2.5">
              <h2 className="mb-2 text-xs uppercase text-neutral-400">
                Description
              </h2>
              <p className="text-sm leading-7 text-neutral-300/85">
                {product.description}
              </p>
            </div>
            {product.overview && (
              <div className="space-y-2.5 border-t border-white/[0.06] pt-6">
                <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-400">
                  Overview
                </h2>
                <p className="text-sm leading-7 text-neutral-300/85">
                  {product.overview}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-6 lg:col-span-5">
          <div className="flex flex-col justify-center gap-3">
            <span className="text-xs font-semibold uppercase tracking-widest text-amber-400">
              100% Raw Human Hair
            </span>
            <h1 className="text-3xl font-bold tracking-tight text-white md:text-4xl">
              {product.title}
            </h1>
            <ProductRatingSummary
              slug={slug}
              count={ratingStats.count}
              highestStars={ratingStats.highestStars}
            />
          </div>

          <div className="flex flex-col gap-5 border-y border-white/[0.06] py-5 text-sm text-neutral-300/85 lg:hidden">
            <p className="leading-7">{product.description}</p>
            {product.overview && (
              <p className="leading-7 text-neutral-400">{product.overview}</p>
            )}
          </div>

          <ProductPurchaseBox
            productId={product.slug}
            productName={product.title}
            productImage={galleryImages[0]?.url ?? product.image}
            basePrice={product.basePrice}
            options={product.options}
            variants={product.variants}
          />
        </div>
      </article>
    </>
  );
};

const ProductLoader = async ({ params }: ProductPageProps) => {
  const { slug } = await params;
  return <ProductDetails slug={slug.trim().toLowerCase()} />;
};

const ProductDetailsPage = ({ params }: ProductPageProps) => (
  <div className="min-h-screen px-5 py-8 text-white sm:px-8 md:px-12 lg:px-16">
    <div className="mx-auto w-full max-w-7xl">
      <Suspense
        fallback={
          <div
            role="status"
            aria-busy="true"
            className="mt-8 grid animate-pulse grid-cols-1 gap-8 lg:grid-cols-2 lg:gap-12"
          >
            <div className="space-y-4">
              <div className="aspect-square w-full rounded-2xl bg-neutral-800/80" />
              <div className="grid grid-cols-4 gap-4">
                {Array.from({ length: 4 }, (_, index) => (
                  <div
                    key={index}
                    className="aspect-square rounded-lg bg-neutral-800/80"
                  />
                ))}
              </div>
            </div>
            <div className="flex flex-col space-y-6">
              <div className="h-4 w-24 rounded bg-neutral-800/80" />
              <div className="space-y-3">
                <div className="h-8 w-3/4 rounded-lg bg-neutral-800/80" />
                <div className="h-8 w-1/2 rounded-lg bg-neutral-800/80" />
              </div>
              <div className="flex items-center space-x-4 pt-2">
                <div className="h-7 w-28 rounded-md bg-neutral-800/80" />
                <div className="h-5 w-32 rounded-md bg-neutral-800/80" />
              </div>
              <div className="space-y-2.5 pt-4">
                <div className="h-4 w-full rounded bg-neutral-800/80" />
                <div className="h-4 w-full rounded bg-neutral-800/80" />
                <div className="h-4 w-5/6 rounded bg-neutral-800/80" />
                <div className="h-4 w-2/3 rounded bg-neutral-800/80" />
              </div>
              <div className="space-y-3 pt-4">
                <div className="h-4 w-20 rounded bg-neutral-800/80" />
                <div className="flex gap-3">
                  <div className="h-10 w-14 rounded-lg bg-neutral-800/80" />
                  <div className="h-10 w-14 rounded-lg bg-neutral-800/80" />
                  <div className="h-10 w-14 rounded-lg bg-neutral-800/80" />
                </div>
              </div>
              <div className="flex gap-4 pt-6">
                <div className="h-12 flex-1 rounded-xl bg-neutral-800/80" />
                <div className="h-12 w-12 rounded-xl bg-neutral-800/80" />
              </div>
            </div>
          </div>
        }
      >
        <ProductLoader params={params} />
      </Suspense>
    </div>
  </div>
);

export default ProductDetailsPage;
export default ProductDetailsPage;
