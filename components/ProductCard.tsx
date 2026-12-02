import Link from "next/link";

import ProductRatingSummary from "@/components/ProductRatingSummary";

interface Props {
  title: string;
  image: string;
  slug: string;
  /** Cheapest active variant price (naira), or null when nothing is priced. */
  minPrice: number | null;
  /** Most expensive active variant price (naira), or null. */
  maxPrice: number | null;
  category?: string;
  /** Sellable units across active variants; 0 means out of stock. */
  available?: number;
  /** Real review count for this product; 0 when it has none. */
  reviewCount?: number;
  /** Highest star rating (1–5) or null when there are no reviews. */
  highestStars?: number | null;
}

const formatNaira = (value: number): string =>
  `₦${value.toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;

const priceLabel = (minPrice: number | null, maxPrice: number | null): string => {
  if (minPrice === null) return "Price on request";
  if (maxPrice === null || maxPrice === minPrice) return formatNaira(minPrice);
  return `${formatNaira(minPrice)} – ${formatNaira(maxPrice)}`;
};

const ProductCard = ({
  title,
  image,
  slug,
  minPrice,
  maxPrice,
  category,
  available,
  reviewCount = 0,
  highestStars = null,
}: Props) => {
  const isOutOfStock = typeof available === "number" && available <= 0;

  return (
    <div id="product-card" className="relative">
      {/* Overlay keeps the whole card clickable without nesting links. */}
      <Link
        href={`/products/${slug}`}
        className="absolute inset-0 z-0"
        aria-label={`View ${title}`}
      />
      <img src={image} alt={title} className="poster" />
      <h3 className="title">{title}</h3>
      <ProductRatingSummary
        slug={slug}
        count={reviewCount}
        highestStars={highestStars}
        className="relative z-10"
      />
      <p>{category}</p>
      <div className="price-stock">
        <p>{priceLabel(minPrice, maxPrice)}</p>
        {isOutOfStock ? (
          <span className="text-xs text-red-400">Out of stock</span>
        ) : null}
      </div>
    </div>
  );
};

export default ProductCard;
