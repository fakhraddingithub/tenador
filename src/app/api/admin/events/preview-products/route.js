import { NextResponse } from "next/server";
import connectToDB from "base/configs/db";
import { resolveEventProducts } from "base/services/eventProductResolver";

import { getCachedRate } from "@/lib/Exchangerate";
import requireAdminPermission from "@/lib/requireAdminPermission";

// POST /api/admin/events/preview-products
// Resolves a productSelection payload without needing a saved event — used by
// the collection form and the discount rule page to show which products the rules match.
export async function POST(req) {
  const { denied } = await requireAdminPermission(["collections.view", "discounts.view"], { mode: "any" });
  if (denied) return denied;

  await connectToDB();
  const body = await req.json();
  const productSelection = body?.productSelection || {};

  // No display cap — the admin reviews (and re-orders) the full resolved list.
  const products = await resolveEventProducts(productSelection);
  return NextResponse.json({
    products: products.map((p) => ({
      _id: p._id,
      name: p.name,
      mainImage: p.mainImage,
      basePriceToman: p.basePriceToman,
    })),
    total: products.length,
    rate: await getCachedRate(),
  });
}
