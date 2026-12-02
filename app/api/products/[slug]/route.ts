import { NextResponse } from "next/server";

import { getCatalogProductBySlug } from "@/lib/catalog";

type RouteContext = { params: Promise<{ slug: string }> };

export async function GET(
  _request: Request,
  { params }: RouteContext,
): Promise<NextResponse> {
  try {
    const { slug } = await params;

    if (!slug?.trim()) {
      return NextResponse.json({ message: "Slug is required" }, { status: 400 });
    }

    const product = await getCatalogProductBySlug(slug);

    if (!product) {
      return NextResponse.json(
        { message: `Product with slug "${slug}" not found` },
        { status: 404 },
      );
    }

    return NextResponse.json(product, { status: 200 });
  } catch (error) {
    // Never leak driver internals to the client.
    console.error("GET /api/products/[slug] failed:", error);
    return NextResponse.json(
      { message: "Failed to fetch product" },
      { status: 500 },
    );
  }
}
