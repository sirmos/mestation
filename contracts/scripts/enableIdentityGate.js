const hre = require("hardhat");
const fs = require("fs");

async function main() {
  const net = hre.network.name;
  const read = (name) => JSON.parse(fs.readFileSync(`deployments/${net}-${name}.json`, "utf8"));
  const identity = read("identity").identity;
  const registry = read("reputation").reputationRegistry;
  const panel = read("jurorPanel").jurorPanel;

  const target = process.env.GATE === "off" ? hre.ethers.ZeroAddress : identity;
  const abi = ["function setIdentityGate(address)", "function identityGate() view returns (address)"];

  for (const [name, address] of [
    ["ReputationRegistry", registry],
    ["JurorPanel", panel],
  ]) {
    const c = await hre.ethers.getContractAt(abi, address);
    await (await c.setIdentityGate(target)).wait();
    console.log(name, "identity gate is now:", await c.identityGate());
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});