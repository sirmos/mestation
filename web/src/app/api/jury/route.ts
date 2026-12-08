import { juryCasesFor } from "@/lib/jury";
import { isEvmAddress } from "@/lib/meAddress";

export const dynamic = "force-dynamic";

// GET /api/jury?address=0x...  The dispute cases where this wallet is a juror.
export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address") ?? "";
  if (!isEvmAddress(address)) {
    return Response.json({ error: "bad_address" }, { status: 400 });
  }
  try {
    const cases = await juryCasesFor(address as `0x${string}`);
    return Response.json({ cases }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "chain_unavailable" }, { status: 503 });
  }
}