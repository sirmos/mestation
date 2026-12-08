"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount, useReadContract } from "wagmi";
import { meTestnet } from "@/lib/chain";
import { formatDuration, money } from "@/lib/market";
import { PANEL_ADDRESS, panelAbi } from "@/lib/panel";

const ZERO = "0x0000000000000000000000000000000000000000" as const;

type JuryCase = {
  dealId: string;
  title: string;
  amount: string;
  status: number;
  voteDeadline: number;
  votes: number;
  voted: boolean;
  finalized: boolean;
};

function describe(c: JuryCase, now: number) {
  const over = now > c.voteDeadline;
  if (c.finalized || c.status !== 5) return { text: "Case closed", live: false };
  if (c.voted) return { text: "Your vote is in", live: false };
  if (!over) {
    return {
      text: `Your vote is needed. ${formatDuration(c.voteDeadline - now)} left`,
      live: true,
    };
  }
  return { text: "Voting is over", live: false };
}

// The dispute cases in which the connected wallet was drawn as a juror.
export function JuryDuty() {
  const { address, isConnected } = useAccount();
  const [cases, setCases] = useState<JuryCase[] | null>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  const onPanel = useReadContract({
    address: PANEL_ADDRESS,
    abi: panelAbi,
    functionName: "isJuror",
    args: [address ?? ZERO],
    chainId: meTestnet.id,
    query: { enabled: !!address && PANEL_ADDRESS !== ZERO },
  });

  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 10000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!address) return;
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch(`/api/jury?address=${address}`, { cache: "no-store" });
        if (!res.ok) throw new Error("bad answer");
        const json = await res.json();
        if (!cancelled) {
          setCases(json.cases as JuryCase[]);
          setError("");
        }
      } catch {
        if (!cancelled) setError("The cases could not be loaded. Try again in a moment.");
      }
    }

    load();
    const timer = setInterval(load, 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [address]);

  const needsVote = (cases ?? []).filter((c) => describe(c, now).live).length;

  return (
    <div className="panel">
      <h1 className="deal-title">Jury duty</h1>
      <p className="panel-note">
        When a deal is disputed, three jurors are drawn from the panel. If you are
        one of them, the case shows up here. Open it, read the evidence, and vote
        on how the money should be split.
      </p>

      {!isConnected ? (
        <p className="hint">Connect your wallet to see your cases.</p>
      ) : (
        <>
          <p className="hint" style={{ marginTop: 8 }}>
            {onPanel.data
              ? "This wallet is on the juror panel."
              : "This wallet is not on the juror panel. Verified wallets can join from the Verify page."}
          </p>

          {error && (
            <p className="notice" role="alert" style={{ marginTop: 12 }}>
              {error}
            </p>
          )}

          {cases === null && !error ? (
            <p className="hint" style={{ marginTop: 12 }}>
              Looking for your cases.
            </p>
          ) : cases && cases.length === 0 ? (
            <p className="hint" style={{ marginTop: 12 }}>
              No cases for this wallet yet. One appears here when a dispute is
              opened and this wallet is drawn.
            </p>
          ) : (
            cases && (
              <>
                {needsVote > 0 && (
                  <p className="notice" style={{ marginTop: 12 }}>
                    {needsVote} {needsVote === 1 ? "case needs" : "cases need"} your vote.
                  </p>
                )}
                <div className="svc-list" style={{ marginTop: 12 }}>
                  {cases.map((c) => {
                    const d = describe(c, now);
                    return (
                      <div className="svc" key={c.dealId}>
                        <div>
                          <p className="svc-title">
                            Deal {c.dealId}: {c.title || "Service"}
                          </p>
                          <p className="svc-price">
                            {money(BigInt(c.amount))} USDC, {c.votes} of 3 votes in
                          </p>
                          <p className="hint">{d.text}</p>
                        </div>
                        <Link
                          className={d.live ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
                          href={`/deal/${c.dealId}`}
                        >
                          {d.live ? "Open and vote" : "Open the case"}
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </>
            )
          )}
        </>
      )}
    </div>
  );
}