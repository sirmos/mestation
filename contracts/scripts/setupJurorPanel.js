const hre = require("hardhat");
const fs = require("fs");

// Makes the juror panel the market's referee and adds jurors listed in the
// JURORS environment variable (comma separated addresses).
async function main() {
  const net = hre.network.name;
  const market = JSON.parse(fs.readFileSync(`deployments/${net}-marketV2.json`, "utf8"));
  const panelInfo = JSON.parse(fs.readFileSync(`deployments/${net}-jurorPanel.json`, "utf8"));

  const marketContract = await hre.ethers.getContractAt(
    [
      "function setReferee(address)",
      "function setResolveWindow(uint64)",
      "function referee() view returns (address)",
    ],
    market.elyMarketV2
  );
  const panel = await hre.ethers.getContractAt(
    [
      "function addJuror(address)",
      "function isJuror(address) view returns (bool)",
      "function setVoteSeconds(uint64)",
      "function jurorCount() view returns (uint256)",
    ],
    panelInfo.jurorPanel
  );

  const list = (process.env.JURORS || "")
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean);
  for (const juror of list) {
    if (await panel.isJuror(juror)) {
      console.log("Already a juror:", juror);
      continue;
    }
    await (await panel.addJuror(juror)).wait();
    console.log("Added juror:", juror);
  }

  // Demo timings: jurors have 20 minutes, the market's timeout split comes
  // after 1 hour. Use longer windows for real use.
  await (await panel.setVoteSeconds(1200)).wait();
  await (await marketContract.setResolveWindow(3600)).wait();
  await (await marketContract.setReferee(panelInfo.jurorPanel)).wait();

  console.log("Referee is now:", await marketContract.referee());
  console.log("Jurors on the panel:", String(await panel.jurorCount()));
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});