import { parseAbi } from "viem";
import type { Address } from "viem";
import { PANEL_ADDRESS_VALUE } from "./panelAddress.generated";

// The JurorPanel on ME Hub testnet. The address is written by the deploy
// script. Set NEXT_PUBLIC_JUROR_PANEL to use another one.
export const PANEL_ADDRESS = (process.env.NEXT_PUBLIC_JUROR_PANEL ||
  PANEL_ADDRESS_VALUE) as Address;

// These match the constants in JurorPanel.sol.
export const PANEL_SIZE = 3;
export const MIN_VOTES = 2;

export const panelAbi = parseAbi([
  "function jurorCount() view returns (uint256)",
  "function isJuror(address) view returns (bool)",
  "function identityGate() view returns (address)",
  "function joinPanel()",
  "function voteSeconds() view returns (uint64)",
  "function getCase(uint256 dealId) view returns (address[3] panel, bool[3] voted, uint16[3] shares, uint8 votes, uint64 voteDeadline, bool finalized)",
  "function openCase(uint256 dealId)",
  "function vote(uint256 dealId, uint16 providerShareBps)",
  "function finalize(uint256 dealId)",
  "event CaseOpened(uint256 indexed dealId, address[3] panel, uint64 voteDeadline)",
  "event Voted(uint256 indexed dealId, address indexed juror, uint16 providerShareBps)",
  "event CaseFinalized(uint256 indexed dealId, uint16 providerShareBps, uint8 votes)",
]);