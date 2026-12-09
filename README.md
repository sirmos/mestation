# MEStation

Pay and get paid safely, with escrow, disputes and reviews tied to real jobs. Built on the Meta Earth Hub testnet.

- **Live demo:** https://mestation.vercel.app
- **Network:** ME Hub testnet (EVM chain ID `400`). Testnet only, no real funds.

## What it is

Freelancers and small businesses working across borders or informally face a trust gap. Clients fear paying for work that never arrives. Workers fear never being paid. Reviews are easy to fake with throwaway accounts, and a good record on one platform cannot be taken to another.

MEStation closes that gap with three pieces:

1. **Payment links.** A person creates a link with an amount and a note, shares it as a URL or QR code, and is paid straight to their wallet. The links never hold funds.
2. **Pay-when-done deals.** A customer hires someone from the directory. The payment waits in a contract until the customer releases it, the review time ends after delivery, or it is refunded. If there is a disagreement, both sides add evidence and a referee decides. If the referee does not answer in time, anyone can split the money in half, so funds never stay stuck.
3. **Reviews tied to finished deals.** Only the customer of a deal that ended in payout or a resolved dispute can review it, and only once. Ratings and comments are stored on the chain and shown on the provider's profile.

## Existing foundation and what is new

This project grew out of an earlier prototype of the same product, built before the hackathon on a different testnet. It is imported into this repository as the commit tagged `baseline-pre-hackathon`. Everything after that tag is new work for this event. See the difference yourself:

```
git log baseline-pre-hackathon..main --oneline
```

| Area | Before the hackathon (baseline) | New in this hackathon |
|---|---|---|
| Contracts | Payment links, escrow with disputes, profiles and handles, 46 tests | Deployed and run on ME Hub testnet; new **ReputationRegistry** contract with 10 tests and a pluggable identity-gate hook |
| Network | Another EVM testnet | ME Hub testnet configuration, env-driven deployment scripts, official HTTPS node with automatic fallback |
| Web app | Pages for links, directory, profiles, deals, dashboard, referee | Review screens, on-chain record of every deal step, ME address converter and faucet helper, redesigned home page and branding |
| Wallet access | Direct RPC calls from the browser | Same-origin HTTPS RPC proxy with a method allow-list, because browsers block the HTTP node from an HTTPS site |
| Sign-in for deal chat | Free-form signed text | Sign-In with Ethereum (EIP-4361) message bound to the site domain, 4-hour lifetime, cleared on disconnect |
| Event index | Indexed two contracts | Also indexes review events; reads the chain in chunks within the ME node's 10,000-block query limit |
| Cleanup | Token and launch features for another ecosystem | Removed; plain-language wallet errors; security updates to Next.js and React |

Contract names keep the `Ely` prefix from the baseline so that history and deployments stay traceable. A fee-discount hook inherited from the baseline remains in the market contract but is switched off (zero address).

## How it uses ME Network

Done today:

- All contracts run on the **ME Hub testnet EVM**. Deployment scripts read the chain ID from the node.
- The app reaches the node through the **official HTTPS endpoint** published by the ME team, with the earlier HTTP node as a fallback.
- A **0x to me1 address converter** (`/get-mec`) lets users claim test MEC from the official faucet, which asks for the Bech32 form.
- Every step of a deal is listed on the deal page with its transaction hash.
- Wallets with an active ME ID on the Hub testnet show an ME ID badge on profiles, deals and the directory. The app reads the Hub's ME ID registry (see below).
- On-chain ME ID checks: a signed statement from MEStation's signer is verified by the `AttestedIdentity` contract.
- Verified-only reviews: the review contract refuses a wallet without a current check.
- Verified juror self-registration: a wallet with a current check can join the juror panel from the Verify page.
- A Jury page that lists the dispute cases a juror was drawn for.

In progress, not built yet:

- **ME ID without our signer**: contracts cannot read the Hub's registry, so the on-chain check trusts a signer we run. If ME offers an on-chain read, the signer can go.
- **Jury rewards**: jurors earn nothing yet. A share of the fee could pay them.
- **An ME Pass mini-program**, and possibly its own RollApp.

## Contracts on ME Hub testnet

Deployed on 2026-11-27 (UTC) from `0x8906Ea5ed7C01a80CcF3092dC69B81a8B702e13a`. The records are also in `contracts/deployments/`.

| Contract | Address |
|---|---|
| MockUSDC (6-decimal test token, public faucet) | `0x48294347890FBec0E83aF96013C0693Bf061D672` |
| ElyPay (payment links) | `0x40Eb540D95F56FBb03d8d08042fc34A7700f79F1` |
| ElyMarketV2 (profiles, escrow deals, disputes) | `0x9dC04C90e6A3A0b6689B4238d9808311D2215738` |
| ReputationRegistry (reviews) | `0xAdf9FbD78865292DF35970182F62FEe19ee265e5` |
| JurorPanel (three-juror dispute panel) | `0x23A7D30cC15791567B124A92976DaD1B6800e639` |
| AttestedIdentity (ME ID statements that contracts can check) | `0x184416A1C7579e89326270b6Ce20bAF448151f77` |

Network details: chain ID `400`, HTTPS RPC `https://beta-hub-8545.explorer-testnet.me`, explorer https://www.explorer-testnet.me/, native token MEC (18 decimals on the EVM side).

The payments use a **test token we deployed ourselves**. It is not Circle's USDC and has no value. For any real use, one setting points the app at a real stablecoin.

## Try it

1. Open https://mestation.vercel.app with MetaMask and press **Connect wallet**, then **Switch to ME Hub**. MetaMask asks once to add the network.
2. Open `/get-mec`. It shows your ME address (me1...) and links to the official faucet. Choose the Hub tab. Claimed MEC arrives within about two hours.
3. Create a profile and a service under **Offer a service**.
4. With a second wallet, open the profile, press **Get 1,000 test USDC**, and hire the service. Approve, then confirm the hire. The money is now held by the contract.
5. As the provider, open the deal from the dashboard and mark it delivered. As the customer, release the payment.
6. The customer sees a **Review** panel. Reviews need a wallet with a current ME ID check: request a testnet ME ID for the wallet on the Testnet ME ID tab of the ME faucet page, open **Verify** and press **Verify on-chain**, then post the rating. It appears on the provider's profile.
7. Every step is listed under **On-chain record** on the deal page, with its transaction hash.

## Architecture

```
Browser (wallet)
   |  reads and writes through   /api/rpc  (HTTPS, method allow-list)
   v
Next.js app on Vercel  ------------------------>  ME Hub node (HTTPS, HTTP fallback)
   |                                                    ^
   |  signed sign-in, chat, files                       |  getLogs in chunks
   v                                                    |
Supabase (events, directory, chat, files)  <-- indexer --+
```

- **contracts/**: Solidity 0.8.24, Hardhat, OpenZeppelin. The market contract holds deal funds; the owner can change settings (fee up to 1%, review limits, referee) but cannot move money held in a deal.
- **web/**: Next.js, React, TypeScript, wagmi and viem.
- **Supabase**: an index of chain events for the directory and dashboard, plus private chat messages and evidence files. Data on the chain is the source of truth; the index can be rebuilt.

## Run it yourself

Requirements: Node.js 22 or newer, a wallet, and test MEC for gas.

### Contracts

```
cd contracts
npm install
npx hardhat test
```

To deploy, copy `example.env` to `.env`, set a throwaway `DEPLOYER_PRIVATE_KEY` and fund its address from the faucet, then:

```
npx hardhat run scripts/deploy.js --network meTestnet
npx hardhat run scripts/deployMarketV2.js --network meTestnet
npx hardhat run scripts/deployReputation.js --network meTestnet
```

### Web app

```
cd web
npm install
cp example.env .env.local     (then fill in the values)
npm run dev
```

Create a Supabase project, run `supabase/schema.sql` in its SQL Editor, and put the project URL and keys into `.env.local`. Open `http://localhost:3000`. To fill the directory, open `/api/cron/scan?secret=<CRON_SECRET>` a few times until it reports `"behind":0`.

## Tests

`npx hardhat test` runs 78 tests: payment links and fees, the first market, escrow deals, disputes and referee rules, handles, safety checks (double release, refunds, bad amounts and deadlines, owner-only settings, fee limits), the reputation registry (one review per finished deal, customer only, rating limits, identity gate, minimum amount), and the juror panel (distinct jurors who are not the sides of the deal, one vote each, at least two votes to rule, median ruling, deadlines, funds never stuck), and the attested ME ID contract (signature checks, expiry, one wallet per ME ID, and its use as the gate for reviews and the jury).

## ME ID (testnet-simulated)

The app asks the Hub's REST endpoint whether a wallet has an active ME ID (`GET /metaearth/did/did?address=<me1 address>`, with a fallback lookup for bound sub-accounts) and shows an **ME ID** badge for wallets that do. The lookup runs on our server (`/api/meid`), is cached for a minute and never blocks a page: if the registry cannot be reached, no badge is shown.

**This is the testnet ME ID.** ME describes it as a simulation for developers: it does not involve real legal identity verification. A badge here means "this wallet has an active testnet ME ID", not "this person was identified". Wallets get one from the Testnet ME ID tab of the ME faucet page.

**On-chain check.** Contracts cannot read the Hub's registry, so a signer run by MEStation checks it and signs a 24-hour statement (EIP-712) for a wallet. The wallet records that statement in the `AttestedIdentity` contract from the **Verify** page, and the contract verifies the signature. The reputation registry then refuses reviews from wallets without a current check, and the juror panel lets wallets with a check join the pool themselves. One ME ID can back only one wallet at a time.

The honest limit: you trust the signing key until ME offers a way for contracts to read ME ID directly. The contract owner can rotate the key (`setAttester`), and a statement lasts 24 hours.

## Fees and roles

- A **0.5% fee** is taken from payments (the contracts cap it at 1%). It is the project's revenue, and it is paid in the test token, so it has no value on this testnet.
- The fee goes to a **treasury address** set at deployment. Today that is the deployer wallet, `0x8906Ea5ed7C01a80CcF3092dC69B81a8B702e13a`, which is also the contract **owner**. Disputes are decided by the juror panel, whose jurors the owner adds for now. The owner can change the fee (up to 1%), the treasury, the referee and the review limits. It cannot move money held in a deal.
- The juror pool is a trust assumption while the owner picks the jurors. ME ID is meant to open it up.

## Security and privacy

- **Not audited.** The contracts have automated tests but no independent audit. Use test funds only.
- **Non-custodial.** Payment links never hold funds. Deals hold funds in the contract under fixed rules.
- **Sign-in for chat** is a free message that moves no money. It names the website, expires after 4 hours, and is kept only in the browser tab.
- **The RPC proxy** only forwards a fixed list of read methods and transaction broadcasting, and limits request size.
- **The ME ID signer.** A key held by MEStation signs the ME ID statements. It can only vouch for ME ID status, the contract owner can rotate it (`setAttester`), and a statement lasts 24 hours.
- **Jurors read, they do not write.** A drawn juror can read the evidence of their case but cannot message either side, so the parties cannot lobby the jury. The flip side is that a juror cannot ask for missing evidence, so both sides should add everything before the case is opened.
- **Public by design:** profile fields (name, city, headline, bio, contact), handles, deals, payments and reviews are on the blockchain and cannot be deleted.
- **Chat and files are private from other users but not end-to-end encrypted.** They are stored in Supabase, so the operator of the project can read them.

## Roadmap

Contracts that read ME ID without a signer we run, a work passport that sums up a provider's record, lower fees for ME ID-verified providers and MEC holders, an ME Pass test, jury rewards, an independent audit before any real money, and swapping the test token for a real stablecoin.

## Repository layout

```
contracts/    Solidity contracts, tests, deployment scripts and records
web/          Next.js app, API routes and the event indexer
supabase/     Database schema
```