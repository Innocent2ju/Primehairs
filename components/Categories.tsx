import Link from "next/link";
import { getCategories } from "@/lib/catalog";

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

const IMAGE_ORDER_BY_SLUG = new Map<string, number>([
  ["popular", 0],
  ["lifestyle", 1],
  ["luxurious", 2],
  ["business", 3],
  ["kids", 4],
  ["seasonal", 5],
  ["classic", 6],
  ["students", 7],
]);

export async function Categories() {
  const rows = await getCategories();

  const orderedCategories = [...rows].sort((a, b) => {
    const orderA =
      IMAGE_ORDER_BY_SLUG.get(a.slug.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
    const orderB =
      IMAGE_ORDER_BY_SLUG.get(b.slug.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
    return orderA - orderB;
  });

  return (
    <section className="mt-12 space-y-5 sm:mt-20 sm:space-y-7" aria-labelledby="categories">
         <h2 id="Categories">Categories</h2>
<div className="flex flex-row gap-3 overflow-x-auto px-4 pb-1 sm:gap-4 sm:px-0 [scrollbar-width:thin] [scrollbar-color:rgba(115,115,115,0.18)_transparent] [&::-webkit-scrollbar]:h-[2px] [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-neutral-500/20 hover:[&::-webkit-scrollbar-thumb]:bg-neutral-400/50">
{orderedCategories.map(({ id, name, slug }) => {
          const imageSrc =
            CATEGORY_IMAGE_BY_SLUG[slug.toLowerCase()] ??
            "/category_images/placeholder.jpg";

          return (
            <div
              key={id}
              className="w-36 shrink-0 sm:w-48 md:w-56 lg:max-w-sm flex-wrap"
            >
              <Link href={`/categories/${slug}`} className="block">
                <div className="relative flex flex-col gap-3">
                  <img
                    src={imageSrc}
                    alt={name}
                    loading="lazy"
                    decoding="async"
                    className="aspect-[7/4] w-full rounded-xl object-cover"
                  />
                  <p className="mt-2 truncate text-xs font-medium sm:text-sm text-center">
                    {name}
                  </p>
                </div>
              </Link>
            </div>
          );
        })}
      </div>
    </section>
  );
}