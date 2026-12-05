// Shared by the server route and the browser.
export type MeIdStatus = {
  verified: boolean; // an active ME ID exists for this wallet
  tier: 0 | 1 | 2; // 0 none, 1 real person, 2 advanced
  level: string | null; // the registry's own label, for example KYC_LEVEL_ONE
  checked: boolean; // false when the registry could not be reached
};