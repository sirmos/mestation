import { parseAbi } from "viem";
import type { Address } from "viem";
import { IDENTITY_ADDRESS_VALUE } from "./identityAddress.generated";

// The AttestedIdentity contract on ME Hub testnet. The address is written by
// the deploy script. Set NEXT_PUBLIC_IDENTITY to use another one.
export const IDENTITY_ADDRESS = (process.env.NEXT_PUBLIC_IDENTITY ||
  IDENTITY_ADDRESS_VALUE) as Address;

export const identityAbi = parseAbi([
  "function isVerified(address account) view returns (bool)",
  "function tierOf(address account) view returns (uint8)",
  "function records(address) view returns (uint64 expiry, uint8 tier, bytes32 meIdHash)",
  "function attest(address wallet, bytes32 meIdHash, uint8 tier, uint64 expiry, bytes signature)",
  "function attester() view returns (address)",
  "event Attested(address indexed wallet, bytes32 meIdHash, uint8 tier, uint64 expiry)",
]);

// The signed statement. These must match AttestedIdentity.sol exactly.
export const ATTESTATION_DOMAIN_NAME = "MEStation ME ID";
export const ATTESTATION_DOMAIN_VERSION = "1";

export const attestationTypes = {
  Attestation: [
    { name: "wallet", type: "address" },
    { name: "meIdHash", type: "bytes32" },
    { name: "tier", type: "uint8" },
    { name: "expiry", type: "uint64" },
  ],
} as const;