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
import { meTestnet } from "@/lib/chain";
import { feeOverrides } from "@/lib/gas";
import { IDENTITY_ADDRESS, identityAbi } from "@/lib/identity";
import { OFFICIAL_FAUCET } from "@/lib/links";
import { shortAddress } from "@/lib/market";
import { PANEL_ADDRESS, panelAbi } from "@/lib/panel";
import { useVerified } from "@/lib/useVerified";

const ZERO = "0x0000000000000000000000000000000000000000" as const;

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

function when(seconds: number) {
  return new Date(seconds * 1000).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function VerifyView() {
  const { address, isConnected } = useAccount();
  const publicClient = usePublicClient({ chainId: meTestnet.id });
  const configured = IDENTITY_ADDRESS.toLowerCase() !== ZERO;
  const panelConfigured = PANEL_ADDRESS.toLowerCase() !== ZERO;

  const registry = useVerified([address]);
  const meId = address ? registry[address.toLowerCase()] : undefined;

  const recordQuery = useReadContract({
    address: IDENTITY_ADDRESS,
    abi: identityAbi,
    functionName: "records",
    args: [address ?? ZERO],
    chainId: meTestnet.id,
    query: { enabled: configured && !!address },
  });
  const expiry = recordQuery.data ? Number(recordQuery.data[0]) : 0;
  const attested = expiry > Math.floor(Date.now() / 1000);

  const gateQuery = useReadContract({
    address: PANEL_ADDRESS,
    abi: panelAbi,
    functionName: "identityGate",
    chainId: meTestnet.id,
    query: { enabled: panelConfigured },
  });
  const registrationOpen =
    !!gateQuery.data && gateQuery.data.toLowerCase() === IDENTITY_ADDRESS.toLowerCase();

  const jurorQuery = useReadContract({
    address: PANEL_ADDRESS,
    abi: panelAbi,
    functionName: "isJuror",
    args: [address ?? ZERO],
    chainId: meTestnet.id,
    query: { enabled: panelConfigured && !!address },
  });
  const isJuror = Boolean(jurorQuery.data);

  const [fetching, setFetching] = useState(false);
  const [localError, setLocalError] = useState("");
  const {
    writeContract,
    data: hash,
    isPending: signing,
    error: writeError,
  } = useWriteContract();
  const {
    data: receipt,
    isLoading: confirming,
    error: receiptError,
  } = useWaitForTransactionReceipt({ hash });
  const working = fetching || signing || confirming;

  const txHash = receipt?.transactionHash;
  useEffect(() => {
    if (!receipt) return;
    recordQuery.refetch();
    jurorQuery.refetch();
    // Run once for each confirmed transaction.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [txHash]);

  const errorText =
    localError ||
    (writeError ? niceError(writeError) : "") ||
    (receiptError ? niceError(receiptError) : "") ||
    (receipt?.status === "reverted" ? "The contract rejected that. Refresh and try again." : "");

  async function verifyOnChain() {
    setLocalError("");
    if (!address || !publicClient) return;
    setFetching(true);
    try {
      const res = await fetch("/api/meid/attest", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address }),
      });
      const json = await res.json();
      if (!res.ok) {
        setLocalError(json.message ?? "Could not get a signed statement.");
        return;
      }
      const fees = await feeOverrides(publicClient);
      writeContract({
        address: IDENTITY_ADDRESS,
        abi: identityAbi,
        functionName: "attest",
        args: [json.wallet, json.meIdHash, json.tier, BigInt(json.expiry), json.signature],
        chainId: meTestnet.id,
        ...fees,
      });
    } catch (err) {
      setLocalError(niceError(err));
    } finally {
      setFetching(false);
    }
  }

  async function joinPanel() {
    setLocalError("");
    if (!publicClient) return;
    try {
      const fees = await feeOverrides(publicClient);
      writeContract({
        address: PANEL_ADDRESS,
        abi: panelAbi,
        functionName: "joinPanel",
        chainId: meTestnet.id,
        ...fees,
      });
    } catch (err) {
      setLocalError(niceError(err));
    }
  }

  return (
    <>
      <div className="panel">
        <h1 className="deal-title">Verify your ME ID on-chain</h1>
        <p className="panel-note">
          The page can show a badge, but a badge can be bypassed. This makes the
          contracts check it. MEStation reads the ME ID registry on the Hub, and
          a signer run by MEStation signs a short statement: this wallet has an
          active ME ID until a given time. You send that statement to a
          contract, which checks the signature. Reviews and self-registered
          jurors can then require a verified wallet, enforced on the chain.
        </p>

        {!configured ? (
          <p className="notice">On-chain verification is not switched on yet.</p>
        ) : !isConnected ? (
          <p className="hint">Connect your wallet to start.</p>
        ) : (
          <>
            <dl className="inv-rows">
              <div className="row">
                <dt>Wallet</dt>
                <dd title={address}>{address ? shortAddress(address) : ""}</dd>
              </div>
              <div className="row">
                <dt>1. ME ID on the Hub</dt>
                <dd>
                  {!meId || !meId.checked
                    ? "Checking"
                    : meId.verified
                      ? `Active (${meId.level ?? "verified"})`
                      : "None yet"}
                </dd>
              </div>
              <div className="row">
                <dt>2. Checked by a contract</dt>
                <dd>{attested ? `Yes, until ${when(expiry)}` : "Not yet"}</dd>
              </div>
              <div className="row">
                <dt>3. Juror panel</dt>
                <dd>
                  {isJuror
                    ? "You are on the panel"
                    : registrationOpen
                      ? "Open to verified wallets"
                      : "Closed. The owner adds jurors."}
                </dd>
              </div>
            </dl>

            {errorText && (
              <p className="notice" role="alert" style={{ marginTop: 12 }}>
                {errorText}
              </p>
            )}

            <div className="pay-actions" style={{ marginTop: 12 }}>
              {meId?.checked && !meId.verified && (
                <>
                  <p className="notice">
                    This wallet has no ME ID on the Hub testnet yet. Request one on
                    the Testnet ME ID tab of the ME faucet page, using this
                    wallet&apos;s ME address (the Get test MEC page shows it).
                  </p>
                  <a
                    className="btn btn-secondary btn-block"
                    href={OFFICIAL_FAUCET}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open the ME faucet page
                  </a>
                </>
              )}

              {meId?.verified && (
                <button
                  className="btn btn-primary btn-block"
                  disabled={working}
                  onClick={verifyOnChain}
                >
                  {fetching
                    ? "Getting a signed statement"
                    : signing
                      ? "Confirm in your wallet"
                      : confirming
                        ? "Recording it on the chain"
                        : attested
                          ? "Renew the on-chain check"
                          : "Verify on-chain"}
                </button>
              )}

              {attested && registrationOpen && !isJuror && (
                <button
                  className="btn btn-secondary btn-block"
                  disabled={working}
                  onClick={joinPanel}
                >
                  Join the juror panel
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <div className="panel">
        <h2>What you are trusting</h2>
        <p className="panel-note">
          Contracts cannot read the Hub&apos;s ME ID registry yet, so you trust
          MEStation&apos;s signing key to report it honestly. The statement lasts 24
          hours and can be renewed. Each ME ID can back one wallet at a time. The
          ME ID used here is the testnet ME ID, a simulation for developers, not a
          real identity check. If ME offers a way for contracts to read ME ID
          directly, this signer can go.
        </p>
      </div>
    </>
  );
}