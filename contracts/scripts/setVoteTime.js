const hre = require("hardhat");
const fs = require("fs");

// Changes how long jurors have to vote. Applies to cases opened from now on.
async function main() {
  const net = hre.network.name;
  const info = JSON.parse(fs.readFileSync(`deployments/${net}-jurorPanel.json`, "utf8"));
  const seconds = Number(process.env.VOTE_SECONDS || 2400);
  const panel = await hre.ethers.getContractAt(
    ["function setVoteSeconds(uint64)", "function voteSeconds() view returns (uint64)"],
    info.jurorPanel
  );
  await (await panel.setVoteSeconds(seconds)).wait();
  console.log("Vote window is now", String(await panel.voteSeconds()), "seconds");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});