"use client";

import Link from "next/link";
import { useAccount, useReadContract } from "wagmi";
import type { Address } from "viem";
import { meTestnet } from "@/lib/chain";
import { identityAbi } from "@/lib/identity";
import { REPUTATION_ADDRESS, reputationAbi } from "@/lib/reputation";

const ZERO = "0x0000000000000000000000000000000000000000" as const;

// Shown above the review form when the registry requires a verified reviewer.
export default function ReviewGateNotice() {
  const { address } = useAccount();

  const gate = useReadContract({
    address: REPUTATION_ADDRESS,
    abi: reputationAbi,
    functionName: "identityGate",
    chainId: meTestnet.id,
  });
  const gateAddress = gate.data as Address | undefined;
  const gateOn = !!gateAddress && gateAddress !== ZERO;

  const verified = useReadContract({
    address: gateAddress ?? ZERO,
    abi: identityAbi,
    functionName: "isVerified",
    args: [address ?? ZERO],
    chainId: meTestnet.id,
    query: { enabled: gateOn && !!address, refetchInterval: 15_000 },
  });

  if (!gateOn) return null;

  if (verified.data) {
    return (
      <p className="hint" style={{ marginTop: 8 }}>
        Your ME ID is verified on-chain, so you can review.
      </p>
    );
  }

  return (
    <p className="notice" style={{ marginTop: 12 }}>
      Reviews here need a wallet with a verified ME ID, and the contract checks
      it. <Link href="/verify" style={{ textDecoration: "underline" }}>Verify on-chain</Link>{" "}
      first, then come back.
    </p>
  );
}