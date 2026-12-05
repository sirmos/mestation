"use client";

import { useEffect, useState } from "react";
import type { MeIdStatus } from "./meidTypes";

export type MeIdMap = Record<string, MeIdStatus>;

// Asks our own server which of these wallets have an active ME ID.
export async function fetchMeIds(addresses: string[]): Promise<MeIdMap> {
  const unique = Array.from(new Set(addresses.map((a) => a.toLowerCase())));
  const out: MeIdMap = {};
  for (let i = 0; i < unique.length; i += 40) {
    const chunk = unique.slice(i, i + 40);
    try {
      const res = await fetch(`/api/meid?addresses=${chunk.join(",")}`);
      if (!res.ok) continue;
      const json = await res.json();
      Object.assign(out, json.results);
    } catch {
      // The registry could not be reached. No badge is shown.
    }
  }
  return out;
}

export function useVerified(addresses: (string | null | undefined)[]) {
  const key = Array.from(
    new Set(addresses.filter((a): a is string => !!a).map((a) => a.toLowerCase()))
  )
    .sort()
    .join(",");
  const [results, setResults] = useState<MeIdMap>({});

  useEffect(() => {
    if (!key) return;
    let cancelled = false;

    async function load() {
      const found = await fetchMeIds(key.split(","));
      if (!cancelled) setResults((prev) => ({ ...prev, ...found }));
    }

    load();
    const timer = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [key]);

  return results;
}