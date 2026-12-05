"use client";

import Link from "next/link";
import { useState } from "react";
import { useAccount, useReadContract } from "wagmi";
import type { Address } from "viem";
import { meTestnet } from "@/lib/chain";
import { ADDRESSES, elyMarketAbi } from "@/lib/contracts";
import { money, shortAddress } from "@/lib/market";
import Avatar from "./Avatar";
import HirePanel from "./HirePanel";
import LocalPrice from "./LocalPrice";
import { ProfileReviews } from "./Reviews";
import { VerifiedFor } from "./VerifiedBadge";

export default function ProfileView({ address }: { address: Address }) {
  const { address: me } = useAccount();
  const [hireIndex, setHireIndex] = useState<number | null>(null);

  const profileQuery = useReadContract({
    address: ADDRESSES.elyMarket,
    abi: elyMarketAbi,
    functionName: "profiles",
    args: [address],
    chainId: meTestnet.id,
  });

  const servicesQuery = useReadContract({
    address: ADDRESSES.elyMarket,
    abi: elyMarketAbi,
    functionName: "getServices",
    args: [address],
    chainId: meTestnet.id,
  });

  const jobsQuery = useReadContract({
    address: ADDRESSES.elyMarket,
    abi: elyMarketAbi,
    functionName: "jobsCompleted",
    args: [address],
    chainId: meTestnet.id,
  });

  const earnedQuery = useReadContract({
    address: ADDRESSES.elyMarket,
    abi: elyMarketAbi,
    functionName: "totalEarned",
    args: [address],
    chainId: meTestnet.id,
  });

  const handleQuery = useReadContract({
    address: ADDRESSES.elyMarket,
    abi: elyMarketAbi,
    functionName: "handleOf",
    args: [address],
    chainId: meTestnet.id,
  });

  const openedQuery = useReadContract({
    address: ADDRESSES.elyMarket,
    abi: elyMarketAbi,
    functionName: "disputesOpened",
    args: [address],
    chainId: meTestnet.id,
  });

  const lostQuery = useReadContract({
    address: ADDRESSES.elyMarket,
    abi: elyMarketAbi,
    functionName: "disputesLost",
    args: [address],
    chainId: meTestnet.id,
  });

  if (profileQuery.isLoading) {
    return (
      <div className="panel">
        <h2>Loading profile</h2>
      </div>
    );
  }

  const profile = profileQuery.data;

  if (profileQuery.error || !profile) {
    return (
      <div className="panel">
        <h2>We could not load this profile</h2>
        <p className="panel-note">Check your connection and refresh the page.</p>
      </div>
    );
  }

  if (profile[6] === BigInt(0)) {
    return (
      <div className="panel">
        <h2>No profile here</h2>
        <p className="panel-note">
          The address {shortAddress(address)} has not created a profile.
        </p>
        <div className="actions">
          <Link className="btn btn-secondary" href="/explore">
            Browse the directory
          </Link>
        </div>
      </div>
    );
  }

  const isOwner = !!me && me.toLowerCase() === address.toLowerCase();
  const services = (servicesQuery.data ?? []).filter((s) => s.active);
  const jobs = jobsQuery.data ?? 0;
  const earned = earnedQuery.data ?? BigInt(0);
  const handle = handleQuery.data ?? "";
  const opened = openedQuery.data ?? 0;
  const lost = lostQuery.data ?? 0;
  const selected = hireIndex !== null ? services[hireIndex] : undefined;

  return (
    <>
      <div className="panel">
        <div className="pcard-top" style={{ marginBottom: 16 }}>
          <Avatar address={address} name={profile[0]} size={56} />
          <div className="pmeta">
            <span className="tag tag-mint">{profile[2]}</span>
            {profile[3] && <span className="tag">{profile[3]}</span>}
          </div>
        </div>

        <div className="pv-head">
          <h1>{profile[0]}</h1>
          <VerifiedFor address={address} />
          <p className="addr" title={address} style={{ marginTop: 4 }}>
            {handle ? `@${handle}` : shortAddress(address)}
          </p>
          {profile[1] && <p className="headline">{profile[1]}</p>}
        </div>

        {profile[4] && <p className="pv-bio">{profile[4]}</p>}

        <div className="stats">
          <div className="stat">
            <strong>{jobs}</strong>
            <span>{jobs === 1 ? "job completed" : "jobs completed"}</span>
          </div>
          <div className="stat">
            <strong>{money(earned)}</strong>
            <span>USDC earned through MEStation</span>
          </div>
          <div className="stat">
            <strong>{lost}</strong>
            <span>{lost === 1 ? "dispute lost" : "disputes lost"}</span>
          </div>
          <div className="stat">
            <strong>{opened}</strong>
            <span>{opened === 1 ? "dispute opened" : "disputes opened"}</span>
          </div>
        </div>
        <p className="hint">These numbers come straight from the chain.</p>
        <ProfileReviews provider={address} />

        <dl className="inv-rows">
          <div className="row">
            <dt>Wallet</dt>
            <dd title={address}>{shortAddress(address)}</dd>
          </div>
          {handle && (
            <div className="row">
              <dt>Profile link</dt>
              <dd>/h/{handle}</dd>
            </div>
          )}
          {profile[5] && (
            <div className="row">
              <dt>Contact</dt>
              <dd>{profile[5]}</dd>
            </div>
          )}
        </dl>

        {isOwner && (
          <div className="actions">
            <Link className="btn btn-secondary btn-sm" href="/profile">
              Edit profile and services
            </Link>
            <Link className="btn btn-secondary btn-sm" href="/dashboard">
              Open dashboard
            </Link>
          </div>
        )}
      </div>

      <div className="panel">
        <h2>Services</h2>
        {services.length === 0 ? (
          <p className="panel-note">No services are listed right now.</p>
        ) : (
          <div className="svc-list">
            {services.map((s, i) => (
              <div className="svc" key={`${s.title}-${i}`}>
                <div>
                  <p className="svc-title">{s.title}</p>
                  <p className="svc-price">
                    {money(s.price)} USDC
                    <LocalPrice value={s.price} />
                  </p>
                </div>
                {!isOwner && (
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => setHireIndex(hireIndex === i ? null : i)}
                  >
                    {hireIndex === i ? "Close" : "Hire"}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {selected && (
          <HirePanel
            key={hireIndex}
            provider={address}
            title={selected.title}
            price={selected.price}
            onClose={() => setHireIndex(null)}
          />
        )}
      </div>
    </>
  );
}