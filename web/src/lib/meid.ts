import { isEvmAddress, toMeAddress } from "./meAddress";
import type { MeIdStatus } from "./meidTypes";

const REST = (
  process.env.ME_REST_URL || "https://beta-hub-1317.explorer-testnet.me"
).replace(/\/$/, "");
const TTL_MS = 60_000;

export type MeIdFull = { status: MeIdStatus; did: string | null };
const cache = new Map<string, { at: number; value: MeIdFull }>();

const NONE: MeIdFull = {
  status: { verified: false, tier: 0, level: null, checked: true },
  did: null,
};
const UNKNOWN: MeIdFull = {
  status: { verified: false, tier: 0, level: null, checked: false },
  did: null,
};

// The registry knows accounts by their me1... address.
function registryAddress(input: string): string | null {
  const v = input.trim();
  if (isEvmAddress(v)) return toMeAddress(v);
  const lower = v.toLowerCase();
  return /^me1[0-9a-z]{38}$/.test(lower) ? lower : null;
}

function tierOf(level: string): 1 | 2 {
  return /TWO|THREE|ADVANCED/i.test(level) ? 2 : 1;
}

type Answer = { notFound: boolean; info: Record<string, unknown> | null };

async function ask(path: string): Promise<Answer | null> {
  try {
    const res = await fetch(`${REST}${path}`, {
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    const text = await res.text();
    let json: { info?: Record<string, unknown>; message?: string } | null = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    if (res.ok && json?.info) return { notFound: false, info: json.info };
    // The registry answers "DID not found" with an error status. That is a
    // normal answer, not a failure.
    if (/not found|failed to get DID/i.test(String(json?.message ?? ""))) {
      return { notFound: true, info: null };
    }
    return null;
  } catch {
    return null;
  }
}

function fromInfo(info: Record<string, unknown>): MeIdFull {
  if (String(info.status ?? "") !== "DID_STATUS_ACTIVE") return NONE;
  const level = String(info.kycLevel ?? "");
  return {
    status: { verified: true, tier: tierOf(level), level: level || null, checked: true },
    did: info.did ? String(info.did) : null,
  };
}

export async function lookupMeIdFull(input: string): Promise<MeIdFull> {
  const me = registryAddress(input);
  if (!me) return NONE;

  const hit = cache.get(me);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;

  let value: MeIdFull;

  // 1. The wallet is itself registered.
  const direct = await ask(`/metaearth/did/did?address=${me}`);
  if (direct?.info) {
    value = fromInfo(direct.info);
  } else if (direct?.notFound) {
    // 2. The wallet may be bound to an ME ID as a sub-account.
    const sub = await ask(`/metaearth/kyc/QuerySubAccountDidResponse?sub_account=${me}`);
    value = sub?.info ? fromInfo(sub.info) : sub?.notFound ? NONE : UNKNOWN;
  } else {
    value = UNKNOWN;
  }

  if (value.status.checked) cache.set(me, { at: Date.now(), value });
  return value;
}

export async function lookupMeId(input: string): Promise<MeIdStatus> {
  return (await lookupMeIdFull(input)).status;
}