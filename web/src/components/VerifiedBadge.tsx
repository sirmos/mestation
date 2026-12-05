"use client";

import type { MeIdStatus } from "@/lib/meidTypes";
import { useVerified } from "@/lib/useVerified";

const NOTE =
  "This wallet has an active ME ID on the Hub testnet. The testnet ME ID is a simulation for developers, not a real identity check.";

export function VerifiedPill({ tier = 1 }: { tier?: number }) {
  return (
    <span
      className="status status-live"
      title={NOTE}
      style={{ marginLeft: 8, whiteSpace: "nowrap" }}
    >
      {"\u2713"} ME ID{tier >= 2 ? " advanced" : ""}
    </span>
  );
}

export default function VerifiedBadge({ status }: { status?: MeIdStatus }) {
  if (!status || !status.verified) return null;
  return <VerifiedPill tier={status.tier} />;
}

// Looks the wallet up and shows the badge if it has an ME ID. Shows nothing
// otherwise, including when the registry cannot be reached.
export function VerifiedFor({ address }: { address?: string | null }) {
  const results = useVerified([address]);
  return <VerifiedBadge status={address ? results[address.toLowerCase()] : undefined} />;
}

// A plain sentence for the hire screen: does this provider have an ME ID?
export function MeIdNote({ address }: { address?: string | null }) {
  const results = useVerified([address]);
  const s = address ? results[address.toLowerCase()] : undefined;
  if (!s || !s.checked) return null;
  return s.verified ? (
    <p className="hint">This provider has an active ME ID (testnet).</p>
  ) : (
    <p className="hint">This provider has no ME ID on the Hub testnet yet.</p>
  );
}