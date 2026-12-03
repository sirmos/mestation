const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

const AMOUNT = 100_000_000n; // 100 test USDC (6 decimals)
const DAY = 24 * 3600;

async function setup(jurorCount = 4) {
  const signers = await ethers.getSigners();
  const [owner, customer, provider, stranger, ...rest] = signers;
  const jurors = rest.slice(0, jurorCount);

  const usdc = await ethers.deployContract("MockUSDC");
  await usdc.waitForDeployment();
  const market = await ethers.deployContract("ElyMarketV2", [
    await usdc.getAddress(),
    owner.address,
    50,
  ]);
  await market.waitForDeployment();
  const panel = await ethers.deployContract("JurorPanel", [await market.getAddress()]);
  await panel.waitForDeployment();

  // The panel is the only account that can rule on disputes.
  await market.setReferee(await panel.getAddress());

  for (const j of jurors) await panel.addJuror(j.address);

  await usdc.connect(customer).faucet();
  await usdc.connect(customer).approve(await market.getAddress(), AMOUNT * 10n);

  return { signers, owner, customer, provider, stranger, jurors, usdc, market, panel };
}

// A delivered deal that the customer has put into dispute.
async function disputedDeal(ctx) {
  const { market, customer, provider } = ctx;
  const id = await market.nextDealId();
  const deadline = BigInt(await time.latest()) + 3600n;
  await market
    .connect(customer)
    .createDeal(provider.address, AMOUNT, "Logo design", deadline, 3600n);
  await market.connect(provider).markDelivered(id);
  await market.connect(customer).openDispute(id, "Not as agreed");
  return id;
}

function signerFor(ctx, address) {
  return ctx.signers.find((s) => s.address === address);
}

describe("JurorPanel", function () {
  it("lets the owner add and remove jurors", async function () {
    const { panel, stranger } = await setup(0);
    const [a, b] = await ethers.getSigners().then((s) => s.slice(5, 7));

    await panel.addJuror(a.address);
    await panel.addJuror(b.address);
    expect(await panel.jurorCount()).to.equal(2n);

    await expect(panel.addJuror(a.address)).to.be.revertedWith("Already on the panel");
    await expect(
      panel.connect(stranger).addJuror(stranger.address)
    ).to.be.revertedWithCustomError(panel, "OwnableUnauthorizedAccount");

    await panel.removeJuror(a.address);
    expect(await panel.jurorCount()).to.equal(1n);
    expect(await panel.isJuror(a.address)).to.equal(false);
    expect(await panel.isJuror(b.address)).to.equal(true);
  });

  it("lets a verified person join only when an identity gate is set", async function () {
    const { panel, stranger } = await setup(0);

    await expect(panel.connect(stranger).joinPanel()).to.be.revertedWith(
      "Self-registration is off"
    );

    const gate = await ethers.deployContract("MockIdentityGate");
    await gate.waitForDeployment();
    await panel.setIdentityGate(await gate.getAddress());

    await expect(panel.connect(stranger).joinPanel()).to.be.revertedWith("Not verified");

    await gate.setVerified(stranger.address, true);
    await panel.connect(stranger).joinPanel();
    expect(await panel.isJuror(stranger.address)).to.equal(true);
  });

  it("opens a case with three distinct jurors who are not the sides of the deal", async function () {
    const ctx = await setup(4);
    const { panel, customer, provider } = ctx;
    // Put both sides on the panel too, to show they are never picked.
    await panel.addJuror(customer.address);
    await panel.addJuror(provider.address);

    const id = await disputedDeal(ctx);
    await expect(panel.openCase(id)).to.emit(panel, "CaseOpened");

    const c = await panel.getCase(id);
    const picked = [...c.panel];
    expect(new Set(picked).size).to.equal(3);
    for (const p of picked) {
      expect(p).to.not.equal(customer.address);
      expect(p).to.not.equal(provider.address);
      expect(await panel.isJuror(p)).to.equal(true);
    }
  });

  it("does not open a case without an open dispute", async function () {
    const ctx = await setup(4);
    const { market, panel, customer, provider } = ctx;
    const id = await market.nextDealId();
    const deadline = BigInt(await time.latest()) + 3600n;
    await market
      .connect(customer)
      .createDeal(provider.address, AMOUNT, "Logo design", deadline, 3600n);

    await expect(panel.openCase(id)).to.be.revertedWith("No open dispute");
  });

  it("needs three eligible jurors", async function () {
    const ctx = await setup(2);
    const { panel, customer, provider } = ctx;
    await panel.addJuror(customer.address);
    await panel.addJuror(provider.address);

    const id = await disputedDeal(ctx);
    await expect(panel.openCase(id)).to.be.revertedWith("Not enough jurors");
  });

  it("opens a case only once", async function () {
    const ctx = await setup(4);
    const { panel } = ctx;
    const id = await disputedDeal(ctx);
    await panel.openCase(id);
    await expect(panel.openCase(id)).to.be.revertedWith("Case already open");
  });

  it("lets only the selected jurors vote, once, within the limits", async function () {
    const ctx = await setup(5);
    const { panel, stranger } = ctx;
    const id = await disputedDeal(ctx);
    await panel.openCase(id);

    const [first] = (await panel.getCase(id)).panel;
    const juror = signerFor(ctx, first);

    await expect(panel.connect(stranger).vote(id, 5000)).to.be.revertedWith(
      "Not on the panel"
    );
    await expect(panel.connect(juror).vote(id, 10001)).to.be.revertedWith("Bad share");

    await expect(panel.connect(juror).vote(id, 5000))
      .to.emit(panel, "Voted")
      .withArgs(id, juror.address, 5000);
    await expect(panel.connect(juror).vote(id, 5000)).to.be.revertedWith("Already voted");
  });

  it("settles with the median of three votes and pays out", async function () {
    const ctx = await setup(4);
    const { panel, market, usdc, customer, provider } = ctx;
    const id = await disputedDeal(ctx);
    await panel.openCase(id);

    const picked = [...(await panel.getCase(id)).panel].map((a) => signerFor(ctx, a));
    await panel.connect(picked[0]).vote(id, 10000);
    await panel.connect(picked[1]).vote(id, 0);

    await expect(panel.finalize(id)).to.be.revertedWith("Waiting for votes");

    await panel.connect(picked[2]).vote(id, 6000);

    const providerBefore = await usdc.balanceOf(provider.address);
    const customerBefore = await usdc.balanceOf(customer.address);

    await expect(panel.finalize(id))
      .to.emit(panel, "CaseFinalized")
      .withArgs(id, 6000, 3);

    // The median is 6000: 60 USDC for the provider, minus the 0.5% fee. The
    // other 40 USDC goes back to the customer.
    expect((await usdc.balanceOf(provider.address)) - providerBefore).to.equal(59_700_000n);
    expect((await usdc.balanceOf(customer.address)) - customerBefore).to.equal(40_000_000n);

    const d = await market.deals(id);
    expect(d.status).to.equal(6n); // Resolved
    expect(await market.jobsCompleted(provider.address)).to.equal(1n);

    await expect(panel.finalize(id)).to.be.revertedWith("Already finalized");
  });

  it("settles on two votes once the deadline has passed", async function () {
    const ctx = await setup(4);
    const { panel, usdc, customer, provider } = ctx;
    const id = await disputedDeal(ctx);
    await panel.openCase(id);

    expect(await panel.MIN_VOTES()).to.equal(2n);

    const picked = [...(await panel.getCase(id)).panel].map((a) => signerFor(ctx, a));
    await panel.connect(picked[0]).vote(id, 2000);
    await panel.connect(picked[1]).vote(id, 3000);

    // Two of three votes are in, but the deadline has not passed.
    await expect(panel.finalize(id)).to.be.revertedWith("Waiting for votes");

    await time.increase(DAY + 1);

    const providerBefore = await usdc.balanceOf(provider.address);
    const customerBefore = await usdc.balanceOf(customer.address);
    await panel.finalize(id);

    // The average of 2000 and 3000 is 2500: 25 USDC for the provider minus the
    // 0.5% fee, 75 USDC back to the customer.
    expect((await usdc.balanceOf(provider.address)) - providerBefore).to.equal(24_875_000n);
    expect((await usdc.balanceOf(customer.address)) - customerBefore).to.equal(75_000_000n);
  });

  it("does not let one juror decide alone", async function () {
    const ctx = await setup(4);
    const { panel, market, usdc, customer, provider } = ctx;
    const id = await disputedDeal(ctx);
    await panel.openCase(id);

    const [first] = (await panel.getCase(id)).panel;
    await panel.connect(signerFor(ctx, first)).vote(id, 9000);

    await time.increase(DAY + 1);
    await expect(panel.finalize(id)).to.be.revertedWith("Waiting for votes");

    // The market's own timeout split still protects the money.
    await time.increase(14 * DAY);
    const providerBefore = await usdc.balanceOf(provider.address);
    const customerBefore = await usdc.balanceOf(customer.address);
    await market.resolveAfterTimeout(id);

    expect((await usdc.balanceOf(provider.address)) - providerBefore).to.equal(49_750_000n);
    expect((await usdc.balanceOf(customer.address)) - customerBefore).to.equal(50_000_000n);
    const d = await market.deals(id);
    expect(d.status).to.equal(6n); // Resolved
  });

  it("blocks voting after the deadline", async function () {
    const ctx = await setup(4);
    const { panel } = ctx;
    const id = await disputedDeal(ctx);
    await panel.openCase(id);

    const [first] = (await panel.getCase(id)).panel;
    await time.increase(DAY + 1);
    await expect(
      panel.connect(signerFor(ctx, first)).vote(id, 5000)
    ).to.be.revertedWith("Voting is over");
  });

  it("never locks the money when nobody votes", async function () {
    const ctx = await setup(4);
    const { panel, market } = ctx;
    const id = await disputedDeal(ctx);
    await panel.openCase(id);

    await time.increase(DAY + 1);
    await expect(panel.finalize(id)).to.be.revertedWith("Waiting for votes");

    await time.increase(14 * DAY);
    await market.resolveAfterTimeout(id);
    const d = await market.deals(id);
    expect(d.status).to.equal(6n); // Resolved
  });

  it("lets only the owner change settings", async function () {
    const { panel, stranger } = await setup(0);
    await expect(
      panel.connect(stranger).setVoteSeconds(600)
    ).to.be.revertedWithCustomError(panel, "OwnableUnauthorizedAccount");
    await expect(panel.setVoteSeconds(10)).to.be.revertedWith("Bad time");
    await panel.setVoteSeconds(1200);
    expect(await panel.voteSeconds()).to.equal(1200n);
  });
});