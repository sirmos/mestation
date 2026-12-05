// The roadmap on the home page. Edit this file to change it.
// Only put something under "Live" after you have tested it on ME Hub testnet.

export const roadmap = [
  {
    key: "live",
    phase: "Live on ME Hub testnet",
    status: "Done",
    items: [
      "Payment links, and escrow deals that hold the money until the job is done",
      "Disputes decided by a three-juror panel, with a 50/50 fallback so money never stays stuck",
      "Reviews tied to finished deals, with ratings on every profile",
      "ME ID badge from the Hub's registry (testnet ME ID, a simulation)",
      "On-chain record of every deal, plus an ME address converter and faucet helper",
    ],
  },
  {
    key: "dev",
    phase: "In development",
    status: "Next up",
    items: [
      "Contracts that check ME ID, using a signed attestation",
      "Verified-only reviews and a jury pool that verified people can join",
      "A work passport that sums up a provider's record in one place",
    ],
  },
  {
    key: "plan",
    phase: "Planned",
    status: "After the build",
    items: [
      "ME Pass: run MEStation inside the wallet people already use",
      "Telegram and Discord alerts for deals",
      "Independent security audit before any real money",
    ],
  },
  {
    key: "later",
    phase: "Later",
    status: "Exploring",
    items: [
      "A real stablecoin instead of the test token",
      "Jurors who earn a share of the fee",
      "Local currency to USDC through a licensed partner",
    ],
  },
];