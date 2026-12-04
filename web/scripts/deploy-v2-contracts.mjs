// Deploys LinaAccountFactory (+ LinaAccount implementation) and LinaShareV2 to Sepolia from the issuer key
// and writes contracts/deployments/sepolia.json. Run `node scripts/compile-contract.mjs` first.
// Does not touch LINA_SHARE_CONTRACT_ADDRESS: the app keeps the v1 contract until integration.
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createPublicClient, createWalletClient, formatEther, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

for (const file of [".env.local", ".env"]) if (existsSync(file)) loadEnvFile(file);
const rpcUrl = process.env.LINA_SEPOLIA_RPC_URL;
const privateKey = process.env.LINA_ISSUER_PRIVATE_KEY;
if (!rpcUrl || !privateKey) throw new Error("Configure LINA_SEPOLIA_RPC_URL e LINA_ISSUER_PRIVATE_KEY.");
const INITIAL_NAV_E6 = 48_500000n; // R$ 48,50 por cota, preço de resgate da demo
const account = privateKeyToAccount(privateKey.startsWith("0x") ? privateKey : `0x${privateKey}`);
const transport = http(rpcUrl);
const publicClient = createPublicClient({ chain: sepolia, transport });
const walletClient = createWalletClient({ account, chain: sepolia, transport });
if (await publicClient.getChainId() !== sepolia.id) throw new Error("O deploy exige Sepolia.");
console.log(`Emissor ${account.address}: ${formatEther(await publicClient.getBalance({ address: account.address }))} ETH`);

const artifact = async name => JSON.parse(await readFile(`contracts/artifacts/${name}.json`, "utf8"));
async function deploy(name, args) {
  const { abi, bytecode } = await artifact(name);
  const hash = await walletClient.deployContract({ abi, bytecode, args });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success" || !receipt.contractAddress) throw new Error(`Deploy de ${name} falhou: ${hash}`);
  console.log(`${name} ${receipt.contractAddress} (bloco ${receipt.blockNumber}, gás ${receipt.gasUsed})`);
  return { address: receipt.contractAddress, deployBlock: Number(receipt.blockNumber), deployTx: hash, gasUsed: Number(receipt.gasUsed) };
}

const factory = await deploy("LinaAccountFactory", [account.address]);
const implementation = await publicClient.readContract({
  address: factory.address, abi: (await artifact("LinaAccountFactory")).abi, functionName: "implementation",
});
const token = await deploy("LinaShareV2", [account.address, factory.address, INITIAL_NAV_E6]);

const deployment = {
  network: "sepolia",
  chainId: sepolia.id,
  explorer: "https://sepolia.etherscan.io",
  issuer: account.address,
  deployedAt: new Date().toISOString(),
  compiler: { solc: "0.8.39 (npm solc)", optimizer: { enabled: true, runs: 200 }, evmVersion: "cancun", openzeppelin: "5.6.1" },
  contracts: {
    LinaAccountFactory: { ...factory, abi: "web/contracts/abi/LinaAccountFactory.json", source: "web/contracts/LinaAccountFactory.sol" },
    LinaAccountImplementation: { address: implementation, deployBlock: factory.deployBlock, deployTx: factory.deployTx, abi: "web/contracts/abi/LinaAccount.json", source: "web/contracts/LinaAccount.sol" },
    LinaShareV2: { ...token, abi: "web/contracts/abi/LinaShareV2.json", source: "web/contracts/LinaShareV2.sol", initialNavE6: INITIAL_NAV_E6.toString() },
  },
};
await mkdir("contracts/deployments", { recursive: true });
await writeFile("contracts/deployments/sepolia.json", `${JSON.stringify(deployment, null, 2)}\n`);
console.log("Escrito contracts/deployments/sepolia.json");
