const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const net = await hre.ethers.provider.getNetwork();
  const chainId = Number(net.chainId);

  const balance = await hre.ethers.provider.getBalance(deployer.address);
  console.log("Network:", hre.network.name, "chainId:", chainId);
  console.log("Deploying with:", deployer.address);
  console.log("Balance:", hre.ethers.formatEther(balance));
  if (balance === 0n) {
    throw new Error("Deployer has no balance. Fund it from the faucet first.");
  }

  const market = JSON.parse(
    fs.readFileSync(`deployments/${hre.network.name}-marketV2.json`, "utf8")
  );
  console.log("Using market at:", market.elyMarketV2);

  const panel = await hre.ethers.deployContract("JurorPanel", [market.elyMarketV2]);
  await panel.waitForDeployment();
  const address = await panel.getAddress();

  const out = {
    network: hre.network.name,
    chainId,
    market: market.elyMarketV2,
    jurorPanel: address,
    deployer: deployer.address,
    deployedAt: new Date().toISOString(),
  };

  fs.writeFileSync(
    `deployments/${hre.network.name}-jurorPanel.json`,
    JSON.stringify(out, null, 2)
  );

  // Tell the web app where the panel is.
  const generated = path.join("..", "web", "src", "lib", "panelAddress.generated.ts");
  fs.writeFileSync(
    generated,
    `// Written by contracts/scripts/deployJurorPanel.js. Do not edit by hand.\nexport const PANEL_ADDRESS_VALUE = "${address}";\n`
  );

  console.log(out);
  console.log("Wrote", generated);
  console.log(
    "The panel is NOT active yet. The deployer is still the referee. See setupJurorPanel.js."
  );
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});