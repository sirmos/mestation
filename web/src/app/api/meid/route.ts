import { lookupMeId } from "@/lib/meid";
import type { MeIdStatus } from "@/lib/meidTypes";

export const dynamic = "force-dynamic";

// GET /api/meid?addresses=0xabc...,0xdef...  (or ?address=...)
// Tells the app which wallets have an active ME ID on the Hub testnet.
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const raw = params.get("addresses") ?? params.get("address") ?? "";
  const list = Array.from(
    new Set(raw.split(",").map((a) => a.trim()).filter(Boolean))
  ).slice(0, 50);

  if (list.length === 0) {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }

  const results: Record<string, MeIdStatus> = {};
  await Promise.all(
    list.map(async (a) => {
      results[a.toLowerCase()] = await lookupMeId(a);
    })
  );

  return Response.json(
    { results },
    { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120" } }
  );
}