import { meTestnet } from "./chain";
import { toMeAddress } from "./meAddress";

export const OFFICIAL_FAUCET = "https://www.mec.me/en-US/faucet";

const base = meTestnet.blockExplorers.default.url.replace(/\/$/, "");

// The ME explorer only knows the Cosmos form of a transaction hash, so links
// go through our own /go/tx lookup, which redirects to the right page.
export function explorerTx(hash: string) {
  return `/go/tx/${hash}`;
}

// The explorer shows accounts and contracts by their me1... address.
export function explorerAddress(address: string) {
  let me = address;
  try {
    me = toMeAddress(address);
  } catch {
    // Already in me1 form, or not an address. Use it as given.
  }
  return `${base}/en-US/accountDetails/${me}`;
}

export const LINKS = {
  github: "https://github.com/sirmos/mestation",
  // Our own page: shows your ME address and a converter, then links to the faucet.
  faucet: "/get-mec",
  explorer: base,
};