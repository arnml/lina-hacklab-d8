import { createPublicClient, createWalletClient, encodeEventTopics, http, isAddress, keccak256, parseEther, parseUnits, stringToHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

const abi = [
  { type: "function", name: "issuedOrders", stateMutability: "view", inputs: [{ name: "orderId", type: "bytes32" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "totalSupply", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "MAX_SUPPLY", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "mintOrder", stateMutability: "nonpayable", inputs: [{ name: "orderId", type: "bytes32" }, { name: "recipient", type: "address" }, { name: "quantity", type: "uint256" }], outputs: [] },
  { type: "event", name: "OrderIssued", anonymous: false, inputs: [{ name: "orderId", type: "bytes32", indexed: true }, { name: "recipient", type: "address", indexed: true }, { name: "quantity", type: "uint256", indexed: false }] },
];

function config() {
  const rpcUrl = process.env.LINA_SEPOLIA_RPC_URL;
  const privateKey = process.env.LINA_ISSUER_PRIVATE_KEY;
  const contractAddress = process.env.LINA_SHARE_CONTRACT_ADDRESS;
  const recipient = process.env.LINA_DEMO_WALLET_ADDRESS;
  const deployBlock = process.env.LINA_CONTRACT_DEPLOY_BLOCK;
  const logBlockRange = BigInt(process.env.LINA_RPC_LOG_BLOCK_RANGE ?? "100");
  if (!rpcUrl || !privateKey || !contractAddress || !recipient || !deployBlock || !/^\d+$/.test(deployBlock) || !isAddress(contractAddress) || !isAddress(recipient)) {
    throw new Error("Emissão Sepolia indisponível: configure RPC, emissor, contrato, bloco de deploy e carteira demo.");
  }
  if (logBlockRange < 1n || logBlockRange > 5_000n) throw new Error("LINA_RPC_LOG_BLOCK_RANGE deve estar entre 1 e 5000.");
  const account = privateKeyToAccount(privateKey.startsWith("0x") ? privateKey : `0x${privateKey}`);
  const transport = http(rpcUrl, { timeout: 20_000, retryCount: 1 });
  return {
    account,
    contractAddress,
    fromBlock: BigInt(deployBlock),
    logBlockRange,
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

async function getLogPage(client, orderKey, start, maxRange) {
  let range = maxRange;
  while (true) {
    const end = start + range - 1n;
    try {
      const logs = await client.publicClient.getLogs({
        address: client.contractAddress, event: abi[4], args: { orderId: orderKey }, fromBlock: start, toBlock: end,
      });
      return { logs, end };
    } catch (error) {
      if (range <= 1n) throw error;
      range = range / 2n;
    }
  }
}

async function findOrderLog(client, orderKey, recipient, amount) {
  const latest = await client.publicClient.getBlockNumber();
  const maxRange = client.logBlockRange;
  const safeHead = latest > 20n ? latest - 20n : latest;
  let cursor = client.recoveryCursor && client.recoveryCursor > client.fromBlock ? client.recoveryCursor : client.fromBlock;
  // Restart a complete bounded scan after reaching a safe head, and retain 20 blocks of overlap
  // so an RPC node that indexed the contract state before its logs cannot skip the mint event.
  if (cursor > safeHead) cursor = client.fromBlock;
  // Scan enough small pages to reach a freshly mined transaction in one retry.
  // Free Alchemy RPC plans cap eth_getLogs requests at a 10-block range.
  for (let page = 0; page < 12 && cursor <= safeHead; page++) {
    const { logs, end } = await getLogPage(client, orderKey, cursor, endOfRange(maxRange, safeHead, cursor));
    const event = logs.find(log => log.args.recipient?.toLowerCase() === recipient.toLowerCase() && log.args.quantity === amount);
    if (event) return { event, nextCursor: cursor };
    cursor = end + 1n;
  }
  return { event: null, nextCursor: cursor > safeHead ? client.fromBlock : cursor };
}

const endOfRange = (range, latest, start) => range < latest - start + 1n ? range : latest - start + 1n;

function recoveryPending() {
  return Object.assign(new Error("A recuperação do recibo on-chain continua em andamento."), { code: "CHAIN_RECOVERY_PENDING" });
}

async function recoverReceipt(client, orderKey, amount, args, onRecoveryCursor) {
  const result = await findOrderLog(client, orderKey, client.recipient, amount);
  await onRecoveryCursor(result.nextCursor);
  if (result.event) return receiptForHash(client, result.event.transactionHash, args);
  throw recoveryPending();
}

async function receiptForHash(client, hash, args) {
  const receipt = await client.publicClient.waitForTransactionReceipt({ hash, confirmations: 1, timeout: 45_000 });
  return eventFromReceipt(receipt, args);
}

/** Mints once per order, saves the broadcast hash, and recovers after a lost response. */
export async function issueOrderOnSepolia(orderId, quantity, { existingHash, submittedAt, recoveryCursor, onBroadcast, onRecoveryCursor }) {
  const client = config();
  client.recoveryCursor = recoveryCursor === null || recoveryCursor === undefined ? client.fromBlock : BigInt(recoveryCursor);
  const chainId = await client.publicClient.getChainId();
  if (chainId !== sepolia.id) throw new Error(`RPC configurado para a rede ${chainId}, mas a emissão exige Sepolia.`);
  const orderKey = keccak256(stringToHex(orderId));
  const amount = parseUnits(String(quantity), 18);
  const args = { contractAddress: client.contractAddress, orderKey, recipient: client.recipient, amount };

  if (existingHash) {
    try {
      return await receiptForHash(client, existingHash, args);
    } catch (error) {
      const receipt = await client.publicClient.getTransactionReceipt({ hash: existingHash }).catch(() => null);
      if (receipt?.status === "success") return eventFromReceipt(receipt, args);
      if (receipt?.status === "reverted") await onBroadcast(null);
      const issued = await client.publicClient.readContract({ address: client.contractAddress, abi, functionName: "issuedOrders", args: [orderKey] }).catch(() => false);
      if (issued) return recoverReceipt(client, orderKey, amount, args, onRecoveryCursor);
      if (!receipt && (!submittedAt || Date.now() - new Date(submittedAt).getTime() > 120_000)) {
        const transaction = await client.publicClient.getTransaction({ hash: existingHash }).catch(() => null);
        if (!transaction) {
          await onBroadcast(null);
          // The old transaction is absent from the provider and the contract did not record this order.
          return issueOrderOnSepolia(orderId, quantity, { onBroadcast, onRecoveryCursor });
        }
      }
      throw error;
    }
  }

  const issued = await client.publicClient.readContract({ address: client.contractAddress, abi, functionName: "issuedOrders", args: [orderKey] });
  if (issued) {
    return recoverReceipt(client, orderKey, amount, args, onRecoveryCursor);
  }

  const [balance, totalSupply, maxSupply] = await Promise.all([
    client.publicClient.getBalance({ address: client.account.address }),
    client.publicClient.readContract({ address: client.contractAddress, abi, functionName: "totalSupply" }),
    client.publicClient.readContract({ address: client.contractAddress, abi, functionName: "MAX_SUPPLY" }),
  ]);
  if (totalSupply + amount > maxSupply) {
    throw Object.assign(new Error("A emissão da demonstração chegou ao limite de cotas."), { code: "CHAIN_DEMO_SOLD_OUT" });
  }
  const [gas, fees] = await Promise.all([
    client.publicClient.estimateContractGas({ address: client.contractAddress, abi, functionName: "mintOrder", args: [orderKey, client.recipient, amount], account: client.account }),
    client.publicClient.estimateFeesPerGas(),
  ]);
  const reserve = process.env.LINA_ISSUER_MIN_BALANCE_WEI
    ? BigInt(process.env.LINA_ISSUER_MIN_BALANCE_WEI)
    : parseEther("0.002");
  const maxFeePerGas = fees.maxFeePerGas ?? fees.gasPrice;
  if (!maxFeePerGas || balance < reserve + gas * maxFeePerGas) {
    throw new Error("O emissor está sem ETH de teste suficiente para pagar esta emissão e manter a reserva.");
  }

  if (recoveryCursor === null || recoveryCursor === undefined) {
    client.recoveryCursor = await client.publicClient.getBlockNumber();
    await onRecoveryCursor(client.recoveryCursor);
  }

  let hash;
  try {
    hash = await client.walletClient.writeContract({ address: client.contractAddress, abi, functionName: "mintOrder", args: [orderKey, client.recipient, amount] });
    await onBroadcast(hash);
    return await receiptForHash(client, hash, args);
  } catch (error) {
    if (hash) {
      const receipt = await client.publicClient.getTransactionReceipt({ hash }).catch(() => null);
      if (receipt?.status === "success") return eventFromReceipt(receipt, args);
      if (receipt?.status === "reverted") await onBroadcast(null);
    }
    // A prior request may have mined while its response was lost.
    const nowIssued = await client.publicClient.readContract({ address: client.contractAddress, abi, functionName: "issuedOrders", args: [orderKey] }).catch(() => false);
    if (nowIssued) return recoverReceipt(client, orderKey, amount, args, onRecoveryCursor);
    throw error;
  }
}

export async function getSepoliaRemainingSupply() {
  const client = config();
  const chainId = await client.publicClient.getChainId();
  if (chainId !== sepolia.id) throw new Error(`RPC configurado para a rede ${chainId}, mas a emissão exige Sepolia.`);
  const [totalSupply, maxSupply] = await Promise.all([
    client.publicClient.readContract({ address: client.contractAddress, abi, functionName: "totalSupply" }),
    client.publicClient.readContract({ address: client.contractAddress, abi, functionName: "MAX_SUPPLY" }),
  ]);
  return maxSupply > totalSupply ? maxSupply - totalSupply : 0n;
}

export function sepoliaEnabled() {
  const mode = process.env.LINA_CHAIN_MODE ?? "simulation";
  if (mode !== "simulation" && mode !== "sepolia") throw new Error("LINA_CHAIN_MODE deve ser simulation ou sepolia.");
  return mode === "sepolia";
}
