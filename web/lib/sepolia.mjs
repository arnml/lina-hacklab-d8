import { createPublicClient, createWalletClient, encodeEventTopics, getAddress, http, isAddress, keccak256, parseEther, parseEventLogs, parseUnits, stringToHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

const abi = [
  { type: "function", name: "issuedOrders", stateMutability: "view", inputs: [{ name: "orderId", type: "bytes32" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "totalSupply", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "MAX_SUPPLY", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "mintOrder", stateMutability: "nonpayable", inputs: [{ name: "orderId", type: "bytes32" }, { name: "recipient", type: "address" }, { name: "quantity", type: "uint256" }], outputs: [] },
  { type: "function", name: "redeemedOrders", stateMutability: "view", inputs: [{ name: "redemptionId", type: "bytes32" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "redeemOrder", stateMutability: "nonpayable", inputs: [{ name: "redemptionId", type: "bytes32" }, { name: "holder", type: "address" }, { name: "quantity", type: "uint256" }], outputs: [] },
  { type: "function", name: "transferredOrders", stateMutability: "view", inputs: [{ name: "transferId", type: "bytes32" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "dailyOutflowRemaining", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "transferOrder", stateMutability: "nonpayable", inputs: [{ name: "transferId", type: "bytes32" }, { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "quantity", type: "uint256" }], outputs: [] },
  { type: "event", name: "OrderTransferred", anonymous: false, inputs: [{ name: "transferId", type: "bytes32", indexed: true }, { name: "from", type: "address", indexed: true }, { name: "to", type: "address", indexed: true }, { name: "quantity", type: "uint256", indexed: false }] },
  { type: "event", name: "OrderRedeemed", anonymous: false, inputs: [{ name: "redemptionId", type: "bytes32", indexed: true }, { name: "holder", type: "address", indexed: true }, { name: "quantity", type: "uint256", indexed: false }] },
  { type: "event", name: "OrderIssued", anonymous: false, inputs: [{ name: "orderId", type: "bytes32", indexed: true }, { name: "recipient", type: "address", indexed: true }, { name: "quantity", type: "uint256", indexed: false }] },
];

function config() {
  const rpcUrl = process.env.LINA_SEPOLIA_RPC_URL;
  const privateKey = process.env.LINA_ISSUER_PRIVATE_KEY;
  const contractAddress = process.env.LINA_SHARE_CONTRACT_ADDRESS;
  const recipient = process.env.LINA_DEMO_WALLET_ADDRESS ?? null;
  const deployBlock = process.env.LINA_CONTRACT_DEPLOY_BLOCK;
  const logBlockRange = BigInt(process.env.LINA_RPC_LOG_BLOCK_RANGE ?? "100");
  const invalid = [
    !rpcUrl && "LINA_SEPOLIA_RPC_URL",
    !privateKey && "LINA_ISSUER_PRIVATE_KEY",
    !contractAddress ? "LINA_SHARE_CONTRACT_ADDRESS" : !isAddress(contractAddress) && "LINA_SHARE_CONTRACT_ADDRESS (formato inválido)",
    !deployBlock ? "LINA_CONTRACT_DEPLOY_BLOCK" : !/^\d+$/.test(deployBlock) && "LINA_CONTRACT_DEPLOY_BLOCK (use só dígitos)",
  ].filter(Boolean);
  if (invalid.length) {
    throw new Error(`Emissão Sepolia indisponível: configure ${invalid.join(", ")}.`);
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
        address: client.contractAddress, event: abi.find(item => item.type === "event" && item.name === "OrderIssued"), args: { orderId: orderKey }, fromBlock: start, toBlock: end,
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
export async function issueOrderOnSepolia(orderId, quantity, { recipient, existingHash, submittedAt, recoveryCursor, onBroadcast, onRecoveryCursor }) {
  const client = config();
  client.recipient = recipient;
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
          return issueOrderOnSepolia(orderId, quantity, { recipient, onBroadcast, onRecoveryCursor });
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

/**
 * Runs one owner-only, idempotent contract operation (burn or transfer): saves the broadcast hash,
 * resumes the same operation after a lost response, and checks the event before returning the hash.
 * `spec.done` is the contract mapping that marks the ID as used.
 */
async function runIdempotentOperation(spec, { existingHash, submittedAt, recoveryCursor, onBroadcast, onRecoveryCursor }) {
  const client = config();
  client.recoveryCursor = recoveryCursor === null || recoveryCursor === undefined ? client.fromBlock : BigInt(recoveryCursor);
  const chainId = await client.publicClient.getChainId();
  if (chainId !== sepolia.id) throw new Error(`RPC configurado para a rede ${chainId}, mas esta operação exige Sepolia.`);
  const key = keccak256(stringToHex(`${spec.namespace}:${spec.id}`));
  const writeArgs = spec.writeArgs(key);
  const eventAbi = abi.find(item => item.type === "event" && item.name === spec.eventName);
  const isDone = () => client.publicClient.readContract({ address: client.contractAddress, abi, functionName: spec.done, args: [key] });
  const matches = args => args[spec.idArg]?.toLowerCase() === key.toLowerCase() && spec.matches(args);
  const hashFromReceipt = receipt => {
    if (receipt.status !== "success") throw new Error("A transação foi revertida.");
    const logs = parseEventLogs({ abi, eventName: spec.eventName, logs: receipt.logs.filter(log => log.address.toLowerCase() === client.contractAddress.toLowerCase()) });
    if (!logs.some(log => matches(log.args))) throw new Error("O recibo não contém o evento esperado.");
    return receipt.transactionHash;
  };
  const confirm = hash => client.publicClient.waitForTransactionReceipt({ hash, confirmations: 1, timeout: 45_000 }).then(hashFromReceipt);
  const recover = async () => {
    const latest = await client.publicClient.getBlockNumber();
    const safeHead = latest > 20n ? latest - 20n : latest;
    let cursor = client.recoveryCursor > client.fromBlock ? client.recoveryCursor : client.fromBlock;
    if (cursor > safeHead) cursor = client.fromBlock;
    let found = null;
    for (let page = 0; page < 12 && cursor <= safeHead && !found; page++) {
      const to = cursor + endOfRange(client.logBlockRange, safeHead, cursor) - 1n;
      const logs = await client.publicClient.getLogs({ address: client.contractAddress, event: eventAbi, args: { [spec.idArg]: key }, fromBlock: cursor, toBlock: to });
      found = logs.find(log => matches(log.args)) ?? null;
      if (!found) cursor = to + 1n;
    }
    await onRecoveryCursor(found ? cursor : cursor > safeHead ? client.fromBlock : cursor);
    if (found) return confirm(found.transactionHash);
    throw Object.assign(new Error("A recuperação on-chain continua em andamento."), { code: "CHAIN_RECOVERY_PENDING" });
  };

  if (existingHash) {
    try {
      return await confirm(existingHash);
    } catch (error) {
      const receipt = await client.publicClient.getTransactionReceipt({ hash: existingHash }).catch(() => null);
      if (receipt?.status === "success") return hashFromReceipt(receipt);
      let dropped = receipt?.status === "reverted";
      if (!receipt && (!submittedAt || Date.now() - new Date(submittedAt).getTime() > 120_000)) {
        dropped = !(await client.publicClient.getTransaction({ hash: existingHash }).catch(() => null));
      }
      if (dropped) await onBroadcast(null);
      if (await isDone().catch(() => false)) return recover();
      if (dropped) return runIdempotentOperation(spec, { onBroadcast, onRecoveryCursor });
      throw error;
    }
  }

  if (await isDone()) return recover();
  await spec.precheck(client);

  const [ethBalance, gas, fees] = await Promise.all([
    client.publicClient.getBalance({ address: client.account.address }),
    client.publicClient.estimateContractGas({ address: client.contractAddress, abi, functionName: spec.functionName, args: writeArgs, account: client.account }),
    client.publicClient.estimateFeesPerGas(),
  ]);
  const reserve = process.env.LINA_ISSUER_MIN_BALANCE_WEI ? BigInt(process.env.LINA_ISSUER_MIN_BALANCE_WEI) : parseEther("0.002");
  const maxFeePerGas = fees.maxFeePerGas ?? fees.gasPrice;
  if (!maxFeePerGas || ethBalance < reserve + gas * maxFeePerGas) {
    throw new Error("O emissor está sem ETH de teste suficiente para pagar esta operação e manter a reserva.");
  }

  if (recoveryCursor === null || recoveryCursor === undefined) {
    client.recoveryCursor = await client.publicClient.getBlockNumber();
    await onRecoveryCursor(client.recoveryCursor);
  }

  let hash;
  try {
    hash = await client.walletClient.writeContract({ address: client.contractAddress, abi, functionName: spec.functionName, args: writeArgs });
    await onBroadcast(hash);
    return await confirm(hash);
  } catch (error) {
    if (hash) {
      const receipt = await client.publicClient.getTransactionReceipt({ hash }).catch(() => null);
      if (receipt?.status === "success") return hashFromReceipt(receipt);
      if (receipt?.status === "reverted") await onBroadcast(null);
    }
    if (await isDone().catch(() => false)) return recover();
    throw error;
  }
}

const insufficientShares = () => Object.assign(new Error("A carteira on-chain não tem cotas suficientes para esta operação."), { code: "CHAIN_INSUFFICIENT_SHARES" });
const dailyLimitReached = () => Object.assign(new Error("Limite diário on-chain excedido."), { code: "CHAIN_DAILY_LIMIT" });
const readFromChain = (client, functionName, args) => client.publicClient.readContract({ address: client.contractAddress, abi, functionName, args });

async function requireBalanceAndLimit(client, account, amount) {
  if (await readFromChain(client, "balanceOf", [account]) < amount) throw insufficientShares();
  if (await readFromChain(client, "dailyOutflowRemaining", [account]) < amount) throw dailyLimitReached();
}

/** Burns `quantity` shares held by `holder`, once per redemption. */
export function burnRedemptionOnSepolia(redemptionId, quantity, holder, callbacks) {
  const amount = parseUnits(String(quantity), 18);
  return runIdempotentOperation({
    namespace: "redemption", id: redemptionId, functionName: "redeemOrder", done: "redeemedOrders",
    eventName: "OrderRedeemed", idArg: "redemptionId",
    writeArgs: key => [key, holder, amount],
    matches: args => args.holder?.toLowerCase() === holder.toLowerCase() && args.quantity === amount,
    precheck: client => requireBalanceAndLimit(client, holder, amount),
  }, callbacks);
}

/** Moves `quantity` shares between two wallets, once per transfer. The contract enforces the sender's daily limit. */
export function transferOnSepolia(transferId, quantity, from, to, callbacks) {
  const amount = parseUnits(String(quantity), 18);
  return runIdempotentOperation({
    namespace: "transfer", id: transferId, functionName: "transferOrder", done: "transferredOrders",
    eventName: "OrderTransferred", idArg: "transferId",
    writeArgs: key => [key, from, to, amount],
    matches: args => args.from?.toLowerCase() === from.toLowerCase() && args.to?.toLowerCase() === to.toLowerCase() && args.quantity === amount,
    precheck: client => requireBalanceAndLimit(client, from, amount),
  }, callbacks);
}

/** Every session and profile gets its own on-chain address. It is derived, has no private key,
 *  and can only be moved by the issuer (the contract owner) through the order functions. */
export function profileWallet(sessionId, identityId) {
  return getAddress(`0x${keccak256(stringToHex(`lina:wallet:${sessionId}:${identityId}`)).slice(-40)}`);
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
