"use client";

import { useEffect, useState } from "react";
import {
  useAccount,
  usePublicClient,
  useReadContract,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { BaseError } from "viem";
import type { Address } from "viem";
import { meTestnet } from "@/lib/chain";
import { ADDRESSES, elyMarketAbi } from "@/lib/contracts";
import { feeOverrides } from "@/lib/gas";
import { formatDuration, shortAddress } from "@/lib/market";
import { MIN_VOTES, PANEL_ADDRESS, PANEL_SIZE, panelAbi } from "@/lib/panel";
import { useDealChat } from "@/lib/useDealChat";

const ZERO = "0x0000000000000000000000000000000000000000";

function niceError(err: unknown) {
  if (err instanceof BaseError) {
    const m = err.shortMessage;
    if (m.includes("not been authorized")) {
      return "This account is not connected to the site. In MetaMask, connect this account to MEStation, then try again.";
    }
    if (m.includes("User rejected")) return "You cancelled the request in your wallet.";
    return m;
  }
  return "Something went wrong. Try again.";
}

function roleName(role: string) {
  if (role === "customer") return "Customer";
  if (role === "provider") return "Provider";
  return role.charAt(0).toUpperCase() + role.slice(1);
}

function kindName(kind: string) {
  if (kind === "evidence") return "Evidence";
  if (kind === "details") return "Job details";
  return "Message";
}

// The jury step of a dispute: open the case, jurors vote, anyone settles it.
export default function DisputeCase({
  dealId,
  status,
}: {
  dealId: bigint;
  status: number;
}) {
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: meTestnet.id });

  const configured = PANEL_ADDRESS.toLowerCase() !== ZERO;
  const inDispute = status === 5;
  const closed = status === 6;

  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 10000);
    return () => clearInterval(timer);
  }, []);

  // The panel only matters once it has been made the market's referee.
  const refereeQuery = useReadContract({
    address: ADDRESSES.elyMarket,
    abi: elyMarketAbi,
    functionName: "referee",
    chainId: meTestnet.id,
    query: { enabled: configured && (inDispute || closed) },
  });
  const panelActive =
    configured &&
    !!refereeQuery.data &&
    refereeQuery.data.toLowerCase() === PANEL_ADDRESS.toLowerCase();

  const caseQuery = useReadContract({
    address: PANEL_ADDRESS,
    abi: panelAbi,
    functionName: "getCase",
    args: [dealId],
    chainId: meTestnet.id,
    query: { enabled: panelActive, refetchInterval: 10_000 },
  });

  const data = caseQuery.data;
  const members = (data ? [...data[0]] : []) as Address[];
  const voted = data ? [...data[1]] : [];
  const shares = data ? [...data[2]] : [];
  const votes = data ? Number(data[3]) : 0;
  const deadline = data ? Number(data[4]) : 0;
  const finalized = data ? Boolean(data[5]) : false;
  const open = members.length === PANEL_SIZE && members[0] !== ZERO;

  const me = address?.toLowerCase();
  const slot = open && me ? members.findIndex((m) => m.toLowerCase() === me) : -1;
  const isJuror = slot >= 0;
  const myVoted = slot >= 0 && Boolean(voted[slot]);

  const expired = deadline > 0 && now > deadline;
  const secondsLeft = Math.max(0, deadline - now);
  const canVote = inDispute && isJuror && !myVoted && !expired && !finalized;
  const canSettle =
    inDispute &&
    !finalized &&
    (votes === PANEL_SIZE || (expired && votes >= MIN_VOTES));
  const tooFewVotes = inDispute && !finalized && expired && votes < MIN_VOTES;

  const [percent, setPercent] = useState(50);
  const [localError, setLocalError] = useState("");

  const {
    writeContract,
    data: hash,
    isPending,
    error: writeError,
  } = useWriteContract();
  const {
    data: receipt,
    isLoading: confirming,
    error: receiptError,
  } = useWaitForTransactionReceipt({ hash });
  const busy = isPending || confirming;

  const txHash = receipt?.transactionHash;
  useEffect(() => {
    if (receipt) caseQuery.refetch();
    // Run once for each confirmed transaction.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [txHash]);

  // Jurors can read the evidence of their own case. Everyone else sees nothing.
  const chat = useDealChat(dealId.toString(), isJuror && open && (inDispute || closed));

  async function act(kind: "open" | "vote" | "finalize") {
    setLocalError("");
    if (!publicClient) {
      setLocalError("The network is not ready. Try again in a moment.");
      return;
    }
    try {
      const fees = await feeOverrides(publicClient);
      if (kind === "open") {
        writeContract({
          address: PANEL_ADDRESS,
          abi: panelAbi,
          functionName: "openCase",
          args: [dealId],
          chainId: meTestnet.id,
          ...fees,
        });
      } else if (kind === "vote") {
        writeContract({
          address: PANEL_ADDRESS,
          abi: panelAbi,
          functionName: "vote",
          args: [dealId, percent * 100],
          chainId: meTestnet.id,
          ...fees,
        });
      } else {
        writeContract({
          address: PANEL_ADDRESS,
          abi: panelAbi,
          functionName: "finalize",
          args: [dealId],
          chainId: meTestnet.id,
          ...fees,
        });
      }
    } catch (err) {
      setLocalError(niceError(err));
    }
  }

  const errorText =
    localError ||
    (writeError ? niceError(writeError) : "") ||
    (receiptError ? niceError(receiptError) : "") ||
    (receipt?.status === "reverted"
      ? "The contract rejected that action. Refresh and check the case status."
      : "");

  if (!panelActive || !(inDispute || closed)) return null;

  if (caseQuery.isLoading) {
    return (
      <div className="panel">
        <h2>Dispute panel</h2>
        <p className="hint">Loading the case.</p>
      </div>
    );
  }

  // Settled by someone other than the panel: nothing to show here.
  if (!open && closed) return null;

  if (!open) {
    return (
      <div className="panel">
        <h2>Dispute panel</h2>
        <p className="panel-note">
          Add all your evidence in the chat before the case is opened: jurors can read it but cannot ask questions. This deal is in dispute. Three jurors drawn from the panel will decide
          how the money is split. Opening the case draws them, and anyone can do
          it.
        </p>
        {errorText && (
          <p className="notice" role="alert" style={{ marginTop: 12 }}>
            {errorText}
          </p>
        )}
        <button
          className="btn btn-primary"
          style={{ marginTop: 12 }}
          disabled={busy || !address}
          onClick={() => act("open")}
        >
          {isPending
            ? "Confirm in your wallet"
            : confirming
              ? "Drawing the jurors"
              : "Open the case"}
        </button>
        {!address && (
          <p className="hint" style={{ marginTop: 8 }}>
            Connect your wallet to open the case.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="panel">
      <h2>Dispute panel</h2>
      <p className="panel-note">
        {closed || finalized
          ? "The case is closed. The ruling is in the dispute record."
          : `${votes} of ${PANEL_SIZE} votes are in. A ruling needs at least ${MIN_VOTES}, and the middle vote decides. ${
              expired
                ? "Voting is over."
                : `Voting ends in ${formatDuration(secondsLeft)}.`
            }`}
      </p>

      <div className="svc-list">
        {members.map((m, i) => (
          <div className="svc" key={m}>
            <div>
              <p className="svc-title">
                Juror {i + 1}
                {me === m.toLowerCase() ? " (you)" : ""}
              </p>
              <p className="hint" title={m} style={{ fontFamily: "monospace" }}>
                {shortAddress(m)}
              </p>
            </div>
            <span className={voted[i] ? "status status-live" : "status"}>
              {voted[i] ? `Provider ${Number(shares[i]) / 100}%` : "Waiting"}
            </span>
          </div>
        ))}
      </div>

      {errorText && (
        <p className="notice" role="alert" style={{ marginTop: 12 }}>
          {errorText}
        </p>
      )}

      {canVote && (
        <div style={{ marginTop: 16 }}>
          <h3>Your vote</h3>
          <p className="panel-note">
            How much of the money should the provider get? Read the evidence
            below first.
          </p>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={percent}
            disabled={busy}
            onChange={(e) => setPercent(Number(e.target.value))}
            style={{ width: "100%", margin: "12px 0" }}
            aria-label="Provider share in percent"
          />
          <p>
            <strong>Provider {percent}%</strong> · Customer {100 - percent}%
          </p>
          <button
            className="btn btn-primary"
            style={{ marginTop: 12 }}
            disabled={busy}
            onClick={() => act("vote")}
          >
            {isPending
              ? "Confirm in your wallet"
              : confirming
                ? "Sending your vote"
                : "Submit vote"}
          </button>
        </div>
      )}

      {isJuror && myVoted && inDispute && !finalized && (
        <p className="hint" style={{ marginTop: 12 }}>
          Your vote is in. Waiting for the other jurors.
        </p>
      )}

      {canSettle && (
        <div style={{ marginTop: 16 }}>
          <p className="panel-note">
            {votes === PANEL_SIZE
              ? "All three jurors have voted."
              : "Voting is over and enough jurors voted."}{" "}
            Anyone can settle the case now.
          </p>
          <button
            className="btn btn-primary"
            style={{ marginTop: 8 }}
            disabled={busy || !address}
            onClick={() => act("finalize")}
          >
            {isPending
              ? "Confirm in your wallet"
              : confirming
                ? "Settling the case"
                : "Settle the case"}
          </button>
        </div>
      )}

      {tooFewVotes && (
        <p className="hint" style={{ marginTop: 12 }}>
          Fewer than {MIN_VOTES} jurors voted, so the panel cannot rule. Once the
          dispute window ends, the deal is settled by the automatic 50/50 split,
          and the money is never stuck.
        </p>
      )}

      {isJuror && (inDispute || closed) && (
        <div style={{ marginTop: 20 }}>
          <h3>Evidence</h3>
          {chat.state === "needs_sign" && (
            <>
              <p className="panel-note">
                Sign one free message with your wallet to read the messages and
                files of this deal. It costs no gas and moves no money.
              </p>
              <button
                className="btn btn-secondary"
                style={{ marginTop: 8 }}
                onClick={() => chat.signIn()}
              >
                Sign in to read the evidence
              </button>
            </>
          )}
          {chat.state === "ready" &&
            (chat.messages.length === 0 ? (
              <p className="hint">No messages or files yet.</p>
            ) : (
              <div className="svc-list">
                {chat.messages.map((m) => (
                  <div className="svc" key={m.id}>
                    <div>
                      <p className="svc-title">
                        {roleName(m.role)} · {kindName(m.kind)}
                      </p>
                      {m.body && <p className="svc-price">{m.body}</p>}
                      {m.fileUrl && (
                        <p className="hint">
                          <a href={m.fileUrl} target="_blank" rel="noreferrer">
                            {m.fileName || "Attached file"}
                          </a>
                        </p>
                      )}
                      <p className="hint">
                        {new Date(m.createdAt).toLocaleString("en-US", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          {chat.state === "forbidden" && (
            <p className="hint">You are not allowed to read this case.</p>
          )}
          {chat.state === "not_configured" && (
            <p className="hint">The message service is not set up.</p>
          )}
          {chat.state === "error" && (
            <p className="hint">The messages could not be loaded. Try again.</p>
          )}
          {chat.error && (
            <p className="notice" role="alert" style={{ marginTop: 8 }}>
              {chat.error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}