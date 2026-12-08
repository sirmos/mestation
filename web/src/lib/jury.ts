import { parseAbi } from "viem";
import type { Address } from "viem";
import { ADDRESSES, elyMarketAbi } from "./contracts";
import { PANEL_ADDRESS, panelAbi } from "./panel";
import { chainClient } from "./server";

const ZERO = "0x0000000000000000000000000000000000000000";
const counterAbi = parseAbi(["function nextDealId() view returns (uint256)"]);

// How many of the most recent deals to look through.
const LOOKBACK = 60;

export type JuryCase = {
  dealId: string;
  title: string;
  amount: string;
  status: number; // the deal's status in the market contract
  voteDeadline: number; // seconds
  votes: number;
  voted: boolean; // has this wallet voted
  finalized: boolean;
};

const cache = new Map<string, { at: number; value: JuryCase[] }>();

// Finds the dispute cases in which this wallet was drawn as a juror.
export async function juryCasesFor(address: Address): Promise<JuryCase[]> {
  if (PANEL_ADDRESS.toLowerCase() === ZERO) return [];

  const key = address.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 10_000) return hit.value;

  const next = await chainClient.readContract({
    address: ADDRESSES.elyMarket,
    abi: counterAbi,
    functionName: "nextDealId",
  });
  const from = next > BigInt(LOOKBACK) ? next - BigInt(LOOKBACK) : BigInt(1);
  const ids: bigint[] = [];
  for (let i = from; i < next; i++) ids.push(i);

  const found = await Promise.all(
    ids.map(async (id) => {
      try {
        const c = await chainClient.readContract({
          address: PANEL_ADDRESS,
          abi: panelAbi,
          functionName: "getCase",
          args: [id],
        });
        const slot = c[0].findIndex((j) => j.toLowerCase() === key);
        if (slot < 0) return null;
        return {
          id,
          votes: Number(c[3]),
          deadline: Number(c[4]),
          finalized: Boolean(c[5]),
          voted: Boolean(c[1][slot]),
        };
      } catch {
        return null;
      }
    })
  );
  const mine = found.filter((c): c is NonNullable<typeof c> => c !== null);

  const out: JuryCase[] = await Promise.all(
    mine.map(async (c) => {
      const d = await chainClient.readContract({
        address: ADDRESSES.elyMarket,
        abi: elyMarketAbi,
        functionName: "deals",
        args: [c.id],
      });
      return {
        dealId: c.id.toString(),
        title: d[8],
        amount: d[2].toString(),
        status: Number(d[7]),
        voteDeadline: c.deadline,
        votes: c.votes,
        voted: c.voted,
        finalized: c.finalized,
      };
    })
  );

  out.sort((a, b) => Number(b.dealId) - Number(a.dealId));
  cache.set(key, { at: Date.now(), value: out });
  return out;
}