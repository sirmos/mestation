const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const attester = process.env.ATTESTER_ADDRESS;
  if (!attester || !hre.ethers.isAddress(attester)) {
    throw new Error('Set the attester first, for example: $env:ATTESTER_ADDRESS="0x..."');
  }

  const [deployer] = await hre.ethers.getSigners();
  const net = await hre.ethers.provider.getNetwork();
  const chainId = Number(net.chainId);

  const balance = await hre.ethers.provider.getBalance(deployer.address);
  console.log("Network:", hre.network.name, "chainId:", chainId);
  console.log("Deploying with:", deployer.address);
  console.log("Attester:", attester);
  if (balance === 0n) {
    throw new Error("Deployer has no balance. Fund it from the faucet first.");
  }

  const identity = await hre.ethers.deployContract("AttestedIdentity", [attester]);
  await identity.waitForDeployment();
  const address = await identity.getAddress();

  const out = {
    network: hre.network.name,
    chainId,
    identity: address,
    attester,
    deployer: deployer.address,
    deployedAt: new Date().toISOString(),
  };

  fs.writeFileSync(
    `deployments/${hre.network.name}-identity.json`,
    JSON.stringify(out, null, 2)
  );

  // Tell the web app where the contract is.
  const generated = path.join("..", "web", "src", "lib", "identityAddress.generated.ts");
  fs.writeFileSync(
    generated,
    `// Written by contracts/scripts/deployIdentity.js. Do not edit by hand.\nexport const IDENTITY_ADDRESS_VALUE = "${address}";\n`
  );

  console.log(out);
  console.log("Wrote", generated);
  console.log("The gate is NOT on yet. See enableIdentityGate.js.");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});