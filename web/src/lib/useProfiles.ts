"use client";

import { useEffect, useState } from "react";
import type { Address } from "viem";
import { fetchMeIds } from "./useVerified";

export type ProfileCard = {
  address: Address;
  name: string;
  handle: string;
  headline: string;
  category: string;
  city: string;
  jobs: number;
  fromPrice: bigint | null;
  verified: boolean;
  meIdTier: number;
};

// The directory comes ready-made from our own server, in one request, with the
// ME ID status of each wallet added. If a refresh fails it keeps the last good list.
export function useProfiles() {
  const [profiles, setProfiles] = useState<ProfileCard[] | null>(null);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch("/api/profiles");
        if (!res.ok) throw new Error(`The directory service answered ${res.status}`);
        const json = await res.json();
        if (cancelled) return;

        const base: ProfileCard[] = (json.profiles ?? []).map(
          (p: Record<string, string | number | null>) => ({
            address: String(p.address) as Address,
            name: String(p.name),
            handle: String(p.handle ?? ""),
            headline: String(p.headline ?? ""),
            category: String(p.category ?? ""),
            city: String(p.city ?? ""),
            jobs: Number(p.jobs ?? 0),
            fromPrice: p.from_price ? BigInt(String(p.from_price)) : null,
            verified: false,
            meIdTier: 0,
          })
        );

        const behind = Number(json.latest) - Number(json.indexedTo);
        if (base.length === 0 && behind > 5000) {
          setError("The directory is catching up with the chain. Try again in a minute.");
          return;
        }

        // Ask the ME ID registry which wallets are verified. If it cannot be
        // reached, the cards simply show no badge.
        const ids = await fetchMeIds(base.map((p) => p.address));
        if (cancelled) return;
        const list = base.map((p) => {
          const s = ids[p.address.toLowerCase()];
          return { ...p, verified: !!s?.verified, meIdTier: s?.tier ?? 0 };
        });

        setProfiles(list);
        setError("");
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message.slice(0, 200) : "Unknown error");
      }
    }

    load();
    const timer = setInterval(load, 30000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [tick]);

  return { profiles, error, retry: () => setTick((t) => t + 1) };
}