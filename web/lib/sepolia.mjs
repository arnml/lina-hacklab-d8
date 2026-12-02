import { readFile } from "node:fs/promises";
import { createPublicClient, createWalletClient, encodeEventTopics, http, isAddress, keccak256, parseUnits, stringToHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

const abi = [
  { type: "function", name: "issuedOrders", stateMutability: "view", inputs: [{ name: "orderId", type: "bytes32" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "mintOrder", stateMutability: "nonpayable", inputs: [{ name: "orderId", type: "bytes32" }, { name: "recipient", type: "address" }, { name: "quantity", type: "uint256" }], outputs: [] },
  { type: "event", name: "OrderIssued", anonymous: false, inputs: [{ name: "orderId", type: "bytes32", indexed: true }, { name: "recipient", type: "address", indexed: true }, { name: "quantity", type: "uint256", indexed: false }] },
];

function config() {
  const rpcUrl = process.env.LINA_SEPOLIA_RPC_URL;
  const privateKey = process.env.LINA_ISSUER_PRIVATE_KEY;
  const contractAddress = process.env.LINA_SHARE_CONTRACT_ADDRESS;
  const recipient = process.env.LINA_DEMO_WALLET_ADDRESS;
  const deployBlock = process.env.LINA_CONTRACT_DEPLOY_BLOCK;
  if (!rpcUrl || !privateKey || !contractAddress || !recipient || !deployBlock || !/^\d+$/.test(deployBlock) || !isAddress(contractAddress) || !isAddress(recipient)) {
    throw new Error("Emissão Sepolia indisponível: configure RPC, emissor, contrato, bloco de deploy e carteira demo.");
  }
  const account = privateKeyToAccount(privateKey);
  const transport = http(rpcUrl, { timeout: 20_000, retryCount: 1 });
  return {
    account,
    contractAddress,
    fromBlock: BigInt(deployBlock),
    recipient,
    publicClient: createPublicClient({ chain: sepolia, transport }),
    walletClient: createWalletClient({ account, chain: sepolia, transport }),
  };
}

function eventFromReceipt(receipt, { contractAddress, orderKey, recipient, amount }) {
  if (receipt.status !== "success") throw new Error("A transação de emissão foi revertida.");
  const eventTopic = encodeEventTopics({ abi, eventName: "OrderIssued", args: { orderId: orderKey } })[0];
  const matching = receipt.logs.filter(log => log.address.toLowerCase() === contractAddress.toLowerCase() && log.topics[0] === eventTopic);
  const entry = matching.find(log => log.topics[1]?.toLowerCase() === orderKey.toLowerCase()
    && log.topics[2]?.toLowerCase() === `0x${recipient.slice(2).toLowerCase().padStart(64, "0")}`
    && BigInt(log.data) === amount);
  if (!entry) throw new Error("O recibo não contém o evento de emissão esperado.");
  return receipt.transactionHash;
}

/** Mints once per order and recovers the original event after a lost API response. */
export async function issueOrderOnSepolia(orderId, quantity) {
  const client = config();
  const chainId = await client.publicClient.getChainId();
  if (chainId !== sepolia.id) throw new Error(`RPC configurado para a rede ${chainId}, mas a emissão exige Sepolia.`);
  const orderKey = keccak256(stringToHex(orderId));
  const amount = parseUnits(String(quantity), 18);
  const args = { contractAddress: client.contractAddress, orderKey, recipient: client.recipient, amount };
  const issued = await client.publicClient.readContract({ address: client.contractAddress, abi, functionName: "issuedOrders", args: [orderKey] });
  if (issued) {
    const logs = await client.publicClient.getLogs({ address: client.contractAddress, event: abi[2], args: { orderId: orderKey }, fromBlock: client.fromBlock });
    const event = logs.find(log => log.args.recipient?.toLowerCase() === client.recipient.toLowerCase() && log.args.quantity === amount);
    if (!event) throw new Error("O pedido já foi emitido on-chain com dados diferentes.");
    const receipt = await client.publicClient.getTransactionReceipt({ hash: event.transactionHash });
    return eventFromReceipt(receipt, args);
  }

  try {
    const hash = await client.walletClient.writeContract({ address: client.contractAddress, abi, functionName: "mintOrder", args: [orderKey, client.recipient, amount] });
    const receipt = await client.publicClient.waitForTransactionReceipt({ hash, confirmations: 1 });
    return eventFromReceipt(receipt, args);
  } catch (error) {
    // A prior request may have mined while this request timed out or hit the unique-order guard.
    const nowIssued = await client.publicClient.readContract({ address: client.contractAddress, abi, functionName: "issuedOrders", args: [orderKey] }).catch(() => false);
    if (!nowIssued) throw error;
    const logs = await client.publicClient.getLogs({ address: client.contractAddress, event: abi[2], args: { orderId: orderKey }, fromBlock: client.fromBlock });
    const event = logs.find(log => log.args.recipient?.toLowerCase() === client.recipient.toLowerCase() && log.args.quantity === amount);
    if (!event) throw new Error("O pedido consta como emitido, mas o evento esperado não foi encontrado.");
    const receipt = await client.publicClient.getTransactionReceipt({ hash: event.transactionHash });
    return eventFromReceipt(receipt, args);
  }
}

export function sepoliaEnabled() {
  return process.env.LINA_CHAIN_MODE === "sepolia";
}
