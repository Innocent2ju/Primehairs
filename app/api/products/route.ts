import { NextResponse } from "next/server";

import { getCatalogProducts } from "@/lib/catalog";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const url = new URL(request.url);
    const category = url.searchParams.get("category")?.trim() || undefined;
    const limitParam = Number(url.searchParams.get("limit") ?? "");
    const limit =
      Number.isInteger(limitParam) && limitParam > 0
        ? Math.min(limitParam, 100)
        : undefined;

    const products = await getCatalogProducts({
      categorySlug: category,
      limit,
    });

    return NextResponse.json({ products }, { status: 200 });
  } catch (error) {
    console.error("GET /api/products failed:", error);
    return NextResponse.json(
      { message: "Failed to fetch products" },
      { status: 500 },
    );
  }
}
