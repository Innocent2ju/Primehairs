import { getCatalogProducts } from "@/lib/catalog";
import { getProductRatingStatsMap } from "@/lib/reviews";
import ProductCard from "@/components/ProductCard";

export async function Popular() {
  const [products, ratingStats] = await Promise.all([
    getCatalogProducts({ categorySlug: "popular", limit: 8 }),
    getProductRatingStatsMap(),
  ]);

  return (
    <section className="mt-12 space-y-5 sm:mt-20 sm:space-y-7" aria-labelledby="popular">
      <h2 id="Popular">Popular</h2>

      {products.length === 0 ? (
        <p className="text-sm text-light-gray">
          No popular products right now. Check back soon.
        </p>
      ) : (
        <div className="flex flex-row gap-3 overflow-x-auto px-4 pb-1 sm:gap-4 sm:px-0 [scrollbar-width:thin] [scrollbar-color:rgba(115,115,115,0.18)_transparent] [&::-webkit-scrollbar]:h-[2px] [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-neutral-500/20 hover:[&::-webkit-scrollbar-thumb]:bg-neutral-400/50">
          {products.map((product) => (
            <div
              key={product.id}
              className="w-40 shrink-0 sm:w-56 md:w-64"
            >
              <ProductCard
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
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
