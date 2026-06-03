import { ethers } from "hardhat";

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("🚀 TxRelay Pro 合约部署");
  console.log("📡 部署者:", deployer.address);
  console.log("💰 余额:", ethers.formatEther(await ethers.provider.getBalance(deployer.address)), "ETH\n");

  // 1. 部署 FeeCollector
  const FeeCollector = await ethers.getContractFactory("FeeCollector");
  const feeCollector = await FeeCollector.deploy(deployer.address);
  await feeCollector.waitForDeployment();
  console.log("✅ FeeCollector:", await feeCollector.getAddress());

  // 2. 部署 MEVProtection
  const MEVProtection = await ethers.getContractFactory("MEVProtection");
  const mevProtection = await MEVProtection.deploy();
  await mevProtection.waitForDeployment();
  console.log("✅ MEVProtection:", await mevProtection.getAddress());

  // 3. 部署 TxRelay
  const TxRelay = await ethers.getContractFactory("TxRelay");
  const txRelay = await TxRelay.deploy(await feeCollector.getAddress());
  await txRelay.waitForDeployment();
  console.log("✅ TxRelay:", await txRelay.getAddress());

  // 4. 授权
  const relayAddr = await txRelay.getAddress();
  await feeCollector.setAuthorizedCollector(relayAddr, true);
  await txRelay.registerRelayer(deployer.address, "Primary Relayer");
  console.log("✅ 中继器已注册\n");

  // 5. 设置收益分配
  await feeCollector.setRevenueRecipients(
    [deployer.address],
    [10000] // 100% 归部署者
  );

  console.log("📊 部署摘要:");
  console.log("  TxRelay:", await txRelay.getAddress());
  console.log("  FeeCollector:", await feeCollector.getAddress());
  console.log("  MEVProtection:", await mevProtection.getAddress());
  console.log("\n🎉 部署完成！");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
