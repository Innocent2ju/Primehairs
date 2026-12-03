"use client";

import { useEffect, useRef, useState } from "react";

import type { CatalogImage } from "@/lib/catalog";

interface ProductGalleryProps {
  name: string;
  /** Rows from product_images, ordered by sort_order. */
  images: CatalogImage[];
}

const ProductGallery = ({ name, images }: ProductGalleryProps) => {
  const galleryImages = images.length > 0 ? images : [];
  const [activeId, setActiveId] = useState(galleryImages[0]?.id ?? "");
  const thumbRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const activeImage =
    galleryImages.find((image) => image.id === activeId) ?? galleryImages[0];

  useEffect(() => {
    if (!activeImage) return;

    const activeIndex = galleryImages.findIndex(
      (image) => image.id === activeImage.id,
    );

    if (activeIndex >= 0) {
      thumbRefs.current[activeIndex]?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
        inline: "center",
      });
    }
  }, [activeImage, galleryImages]);

  if (!activeImage) {
    return (
      <div className="aspect-square w-full rounded-xl border border-white/10 bg-charcoal card-shadow" />
    );
  }

  return (
    <div className="flex flex-col-reverse gap-4 md:flex-row">
      {/* Thumbnails: underneath on small screens, left on md+ screens */}
      <ul className="flex w-full flex-row gap-3 overflow-x-auto scroll-smooth snap-x snap-mandatory pb-2 [scrollbar-width:thin] md:w-24 md:flex-col md:gap-4 md:overflow-visible md:pb-0 md:snap-none">
        {galleryImages.map((image, index) => (
          <li
            key={image.id}
            className="shrink-0 snap-start md:w-full"
          >
            <button
              ref={(el) => {
                thumbRefs.current[index] = el;
              }}
              type="button"
              onClick={() => setActiveId(image.id)}
              aria-label={`${name} view ${index + 1}`}
              aria-pressed={image.id === activeImage.id}
              className={`block w-20 cursor-pointer overflow-hidden rounded-lg border transition-colors sm:w-24 md:w-full ${
                image.id === activeImage.id
                  ? "border-gold"
                  : "border-white/10"
              }`}
            >
              <img
                src={image.url}
                alt={`${name} product photo ${index + 1}`}
                className="aspect-square w-full object-cover"
              />
            </button>
          </li>
        ))}
      </ul>

      {/* Main active image */}
      <div className="aspect-square w-full overflow-hidden rounded-xl border border-white/10 bg-charcoal card-shadow">
        <img
          src={activeImage.url}
          alt={`${name} — selected product photo`}
          className="h-full w-full object-cover"
        />
      </div>
    </div>
  );
};

export default ProductGallery;
