import { keccak256, toBytes } from "viem";
import type { Address, Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { meTestnet } from "@/lib/chain";
import {
  ATTESTATION_DOMAIN_NAME,
  ATTESTATION_DOMAIN_VERSION,
  IDENTITY_ADDRESS,
  attestationTypes,
} from "@/lib/identity";
import { isEvmAddress } from "@/lib/meAddress";
import { lookupMeIdFull } from "@/lib/meid";

export const dynamic = "force-dynamic";

const LIFETIME_SECONDS = 24 * 3600;
const ZERO = "0x0000000000000000000000000000000000000000";

// A soft limit per visitor, enough to stop a loop from hammering the registry.
const hits = new Map<string, number[]>();
function limited(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 10;
}

// POST { address }: if the wallet has an active ME ID on the Hub testnet,
// sign a 24 hour statement for it. The wallet then submits that statement to
// the AttestedIdentity contract, which checks the signature.
export async function POST(req: Request) {
  const key = process.env.ATTESTER_PRIVATE_KEY;
  if (!key || IDENTITY_ADDRESS.toLowerCase() === ZERO) {
    return Response.json(
      { error: "not_configured", message: "On-chain verification is not set up yet." },
      { status: 503 }
    );
  }
  if (limited(req)) {
    return Response.json(
      { error: "slow_down", message: "Too many requests. Wait a minute and try again." },
      { status: 429 }
    );
  }

  const body = await req.json().catch(() => null);
  const wallet = String(body?.address ?? "").trim();
  if (!isEvmAddress(wallet)) {
    return Response.json({ error: "bad_address", message: "Not a wallet address." }, { status: 400 });
  }

  const { status, did } = await lookupMeIdFull(wallet);
  if (!status.checked) {
    return Response.json(
      { error: "registry_unavailable", message: "The ME ID registry did not answer. Try again in a moment." },
      { status: 503 }
    );
  }
  if (!status.verified || !did) {
    return Response.json(
      { error: "no_me_id", message: "This wallet has no active ME ID on the Hub testnet yet." },
      { status: 404 }
    );
  }

  const account = privateKeyToAccount(key as Hex);
  const expiry = BigInt(Math.floor(Date.now() / 1000) + LIFETIME_SECONDS);
  const meIdHash = keccak256(toBytes(did));

  const signature = await account.signTypedData({
    domain: {
      name: ATTESTATION_DOMAIN_NAME,
      version: ATTESTATION_DOMAIN_VERSION,
      chainId: meTestnet.id,
      verifyingContract: IDENTITY_ADDRESS,
    },
    types: attestationTypes,
    primaryType: "Attestation",
    message: { wallet: wallet as Address, meIdHash, tier: status.tier, expiry },
  });

  return Response.json({
    wallet,
    meIdHash,
    tier: status.tier,
    expiry: expiry.toString(),
    signature,
  });
}