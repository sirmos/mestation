"use client";

import type { MeIdStatus } from "@/lib/meidTypes";
import { useVerified } from "@/lib/useVerified";

const NOTE =
  "This wallet has an active ME ID on the Hub testnet. The testnet ME ID is a simulation for developers, not a real identity check.";

export default function VerifiedBadge({ status }: { status?: MeIdStatus }) {
  if (!status || !status.verified) return null;
  return (
    <span
      className="status status-live"
      title={NOTE}
      style={{ marginLeft: 8, whiteSpace: "nowrap" }}
    >
      {"\u2713"} ME ID{status.tier >= 2 ? " advanced" : ""}
    </span>
  );
}

// Looks the wallet up and shows the badge if it has an ME ID. Shows nothing
// otherwise, including when the registry cannot be reached.
export function VerifiedFor({ address }: { address?: string | null }) {
  const results = useVerified([address]);
  return <VerifiedBadge status={address ? results[address.toLowerCase()] : undefined} />;
}