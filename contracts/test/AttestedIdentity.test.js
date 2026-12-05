const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

const DAY = 24 * 3600;
const ME_ID = ethers.id("2612037626363");
const OTHER_ME_ID = ethers.id("2611299652852");

const types = {
  Attestation: [
    { name: "wallet", type: "address" },
    { name: "meIdHash", type: "bytes32" },
    { name: "tier", type: "uint8" },
    { name: "expiry", type: "uint64" },
  ],
};

async function setup() {
  const [owner, attester, alice, bob, stranger, customer, provider] = await ethers.getSigners();
  const identity = await ethers.deployContract("AttestedIdentity", [attester.address]);
  await identity.waitForDeployment();

  const net = await ethers.provider.getNetwork();
  const domain = {
    name: "MEStation ME ID",
    version: "1",
    chainId: net.chainId,
    verifyingContract: await identity.getAddress(),
  };

  const sign = (signer, wallet, meIdHash, tier, expiry) =>
    signer.signTypedData(domain, types, { wallet, meIdHash, tier, expiry });
  const future = async (seconds = DAY) => BigInt(await time.latest()) + BigInt(seconds);

  return { owner, attester, alice, bob, stranger, customer, provider, identity, sign, future };
}

describe("AttestedIdentity", function () {
  it("records an attestation signed by the attester", async function () {
    const { identity, attester, alice, stranger, sign, future } = await setup();
    const expiry = await future();
    const sig = await sign(attester, alice.address, ME_ID, 1, expiry);

    // Anyone can submit it, not only the wallet.
    await expect(identity.connect(stranger).attest(alice.address, ME_ID, 1, expiry, sig))
      .to.emit(identity, "Attested")
      .withArgs(alice.address, ME_ID, 1, expiry);

    expect(await identity.isVerified(alice.address)).to.equal(true);
    expect(await identity.tierOf(alice.address)).to.equal(1n);
    expect(await identity.isVerified(stranger.address)).to.equal(false);
  });

  it("rejects a signature from anyone else", async function () {
    const { identity, alice, stranger, sign, future } = await setup();
    const expiry = await future();
    const sig = await sign(stranger, alice.address, ME_ID, 1, expiry);
    await expect(
      identity.attest(alice.address, ME_ID, 1, expiry, sig)
    ).to.be.revertedWith("Bad signature");
  });

  it("rejects tampered values", async function () {
    const { identity, attester, alice, bob, sign, future } = await setup();
    const expiry = await future();
    const sig = await sign(attester, alice.address, ME_ID, 1, expiry);

    // The same signature cannot be used for another wallet, tier or time.
    await expect(identity.attest(bob.address, ME_ID, 1, expiry, sig)).to.be.revertedWith("Bad signature");
    await expect(identity.attest(alice.address, ME_ID, 2, expiry, sig)).to.be.revertedWith("Bad signature");
    await expect(identity.attest(alice.address, ME_ID, 1, expiry + 60n, sig)).to.be.revertedWith("Bad signature");
  });

  it("rejects expired and over-long attestations", async function () {
    const { identity, attester, alice, sign, future } = await setup();

    const past = BigInt(await time.latest()) - 10n;
    await expect(
      identity.attest(alice.address, ME_ID, 1, past, await sign(attester, alice.address, ME_ID, 1, past))
    ).to.be.revertedWith("Attestation expired");

    const tooLong = await future(8 * DAY);
    await expect(
      identity.attest(alice.address, ME_ID, 1, tooLong, await sign(attester, alice.address, ME_ID, 1, tooLong))
    ).to.be.revertedWith("Attestation lasts too long");
  });

  it("stops counting once the attestation has expired", async function () {
    const { identity, attester, alice, sign, future } = await setup();
    const expiry = await future(3600);
    await identity.attest(alice.address, ME_ID, 1, expiry, await sign(attester, alice.address, ME_ID, 1, expiry));
    expect(await identity.isVerified(alice.address)).to.equal(true);

    await time.increase(3601);
    expect(await identity.isVerified(alice.address)).to.equal(false);
    expect(await identity.tierOf(alice.address)).to.equal(0n);
  });

  it("does not let an older attestation replace a newer one", async function () {
    const { identity, attester, alice, sign, future } = await setup();
    const later = await future(2 * DAY);
    const sooner = await future(DAY);

    await identity.attest(alice.address, ME_ID, 1, later, await sign(attester, alice.address, ME_ID, 1, later));
    await expect(
      identity.attest(alice.address, ME_ID, 1, sooner, await sign(attester, alice.address, ME_ID, 1, sooner))
    ).to.be.revertedWith("Newer attestation already stored");
  });

  it("lets one ME ID back only one wallet at a time", async function () {
    const { identity, attester, alice, bob, sign, future } = await setup();
    const first = await future(3600);
    await identity.attest(alice.address, ME_ID, 1, first, await sign(attester, alice.address, ME_ID, 1, first));

    const second = await future(DAY);
    await expect(
      identity.attest(bob.address, ME_ID, 1, second, await sign(attester, bob.address, ME_ID, 1, second))
    ).to.be.revertedWith("ME ID in use by another wallet");

    // Another ME ID is fine, and the first one frees up when it expires.
    await identity.attest(bob.address, OTHER_ME_ID, 1, second, await sign(attester, bob.address, OTHER_ME_ID, 1, second));
    expect(await identity.isVerified(bob.address)).to.equal(true);

    await time.increase(3601);
    const third = await future(DAY);
    const sigThird = await sign(attester, bob.address, ME_ID, 1, third);
    await expect(identity.attest(bob.address, ME_ID, 1, third, sigThird)).to.not.be.reverted;
  });

  it("lets only the owner revoke and change settings", async function () {
    const { identity, attester, alice, stranger, sign, future } = await setup();
    const expiry = await future();
    await identity.attest(alice.address, ME_ID, 1, expiry, await sign(attester, alice.address, ME_ID, 1, expiry));

    await expect(identity.connect(stranger).revoke(alice.address)).to.be.revertedWithCustomError(
      identity,
      "OwnableUnauthorizedAccount"
    );
    await expect(identity.connect(stranger).setAttester(stranger.address)).to.be.revertedWithCustomError(
      identity,
      "OwnableUnauthorizedAccount"
    );

    await identity.revoke(alice.address);
    expect(await identity.isVerified(alice.address)).to.equal(false);

    await expect(identity.setMaxLifetime(60)).to.be.revertedWith("Bad time");
    await identity.setMaxLifetime(2 * DAY);
    expect(await identity.maxLifetime()).to.equal(BigInt(2 * DAY));

    // A new attester takes over.
    await identity.setAttester(stranger.address);
    const next = await future();
    const sig = await sign(stranger, alice.address, ME_ID, 1, next);
    await expect(identity.attest(alice.address, ME_ID, 1, next, sig)).to.not.be.reverted;
  });

  it("works as the identity gate for reviews and the juror panel", async function () {
    const { identity, owner, attester, stranger, customer, provider, sign, future } = await setup();

    const usdc = await ethers.deployContract("MockUSDC");
    await usdc.waitForDeployment();
    const market = await ethers.deployContract("ElyMarketV2", [await usdc.getAddress(), owner.address, 50]);
    await market.waitForDeployment();
    const registry = await ethers.deployContract("ReputationRegistry", [await market.getAddress()]);
    await registry.waitForDeployment();
    const panel = await ethers.deployContract("JurorPanel", [await market.getAddress()]);
    await panel.waitForDeployment();

    await registry.setIdentityGate(await identity.getAddress());
    await panel.setIdentityGate(await identity.getAddress());

    // A finished deal that the customer can review.
    await usdc.connect(customer).faucet();
    await usdc.connect(customer).approve(await market.getAddress(), 100_000_000n);
    const id = await market.nextDealId();
    const deadline = BigInt(await time.latest()) + 3600n;
    await market.connect(customer).createDeal(provider.address, 10_000_000n, "Logo design", deadline, 3600n);
    await market.connect(provider).markDelivered(id);
    await market.connect(customer).release(id);

    // Reviews need a verified customer.
    await expect(registry.connect(customer).postReview(id, 5, "Great")).to.be.revertedWith("Not verified");
    const e1 = await future();
    await identity.attest(customer.address, ME_ID, 1, e1, await sign(attester, customer.address, ME_ID, 1, e1));
    await registry.connect(customer).postReview(id, 5, "Great");
    expect(await registry.reviewed(id)).to.equal(true);

    // Jurors can join themselves once verified.
    await expect(panel.connect(stranger).joinPanel()).to.be.revertedWith("Not verified");
    const e2 = await future();
    await identity.attest(stranger.address, OTHER_ME_ID, 1, e2, await sign(attester, stranger.address, OTHER_ME_ID, 1, e2));
    await panel.connect(stranger).joinPanel();
    expect(await panel.isJuror(stranger.address)).to.equal(true);
  });
});