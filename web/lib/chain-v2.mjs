// Configuration and pure helpers for the v2 contracts (LinaAccount, LinaAccountFactory, LinaShareV2).
// Addresses default to contracts/deployments/sepolia.json, so a deploy works without new env vars.
// Challenge encodings and the WebAuthn → WebAuthnAuth conversion mirror docs/CONTRATOS.md and
// scripts/lina-contracts.mjs (kept there for the standalone proof scripts).
import { BaseError, ContractFunctionRevertedError, createPublicClient, createWalletClient, encodeAbiParameters, http, keccak256, stringToHex, toBytes, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import accountAbi from "../contracts/abi/LinaAccount.json" with { type: "json" };
import factoryAbi from "../contracts/abi/LinaAccountFactory.json" with { type: "json" };
import tokenAbi from "../contracts/abi/LinaShareV2.json" with { type: "json" };
import deployment from "../contracts/deployments/sepolia.json" with { type: "json" };
import { sepoliaEnabled } from "./sepolia.mjs";

// Errors of all three contracts on every ABI, so a token revert bubbled through execute() decodes.
const errorAbi = [...accountAbi, ...tokenAbi, ...factoryAbi]
  .filter((item, index, all) => item.type === "error" && all.findIndex(other => other.type === "error" && other.name === item.name) === index);
const withErrors = abi => [...abi.filter(item => item.type !== "error"), ...errorAbi];
export const ABI = Object.freeze({ account: withErrors(accountAbi), factory: withErrors(factoryAbi), token: withErrors(tokenAbi) });

export const CHAIN_ID = sepolia.id;
export const EXPLORER = deployment.explorer ?? "https://sepolia.etherscan.io";
export const txUrl = hash => (hash ? `${EXPLORER}/tx/${hash}` : null);
export const addressUrl = address => (address ? `${EXPLORER}/address/${address}` : null);
export const SHARE = 10n ** 18n;

/** v2 is the default whenever the chain mode is "sepolia"; LINA_CHAIN_VERSION=v1 falls back to the old contract. */
export function chainV2Enabled() {
  try {
    return sepoliaEnabled() && (process.env.LINA_CHAIN_VERSION ?? "v2") !== "v1";
  } catch {
    return false;
  }
}

export function recoveryDelaySeconds() {
  const value = Number(process.env.LINA_RECOVERY_DELAY_SECONDS ?? 120);
  return Number.isInteger(value) && value >= 10 && value <= 30 * 86400 ? value : 120;
}

let cached = null;
/** Clients and addresses. Throws a clear error when the RPC or issuer key is missing. */
export function v2() {
  if (cached) return cached;
  const rpcUrl = process.env.LINA_SEPOLIA_RPC_URL;
  const privateKey = process.env.LINA_ISSUER_PRIVATE_KEY;
  if (!rpcUrl || !privateKey) throw new Error("Registro público indisponível: configure LINA_SEPOLIA_RPC_URL e LINA_ISSUER_PRIVATE_KEY.");
  const account = privateKeyToAccount(privateKey.startsWith("0x") ? privateKey : `0x${privateKey}`);
  const transport = http(rpcUrl, { timeout: 20_000, retryCount: 2 });
  cached = {
    account,
    factory: process.env.LINA_ACCOUNT_FACTORY_ADDRESS ?? deployment.contracts.LinaAccountFactory.address,
    token: process.env.LINA_SHARE_V2_ADDRESS ?? deployment.contracts.LinaShareV2.address,
    deployBlock: BigInt(process.env.LINA_V2_DEPLOY_BLOCK ?? deployment.contracts.LinaAccountFactory.deployBlock),
    publicClient: createPublicClient({ chain: sepolia, transport }),
    walletClient: createWalletClient({ account, chain: sepolia, transport }),
  };
  return cached;
}

export const read = (address, abi, functionName, args = [], blockNumber) =>
  v2().publicClient.readContract({ address, abi, functionName, args, ...(blockNumber ? { blockNumber } : {}) });

/** Stable bytes32 id for an app UUID, same namespacing as the v1 contract ("transfer:<id>", "redemption:<id>"). */
export const opKeyBytes = (namespace, id) => keccak256(stringToHex(namespace ? `${namespace}:${id}` : id));
export const orderKeyBytes = orderId => keccak256(stringToHex(orderId));

const EXECUTE_TYPEHASH = keccak256(toBytes("LinaAccount.execute"));
const RECOVER_TYPEHASH = keccak256(toBytes("LinaAccount.recover"));
const CANCEL_TYPEHASH = keccak256(toBytes("LinaAccount.cancelRecovery"));
const TYPES6 = (last2) => [{ type: "bytes32" }, { type: "uint256" }, { type: "address" }, { type: "uint256" }, ...last2];

export const executeChallenge = ({ account, nonce, target, data }) => keccak256(encodeAbiParameters(
  TYPES6([{ type: "address" }, { type: "bytes32" }]), [EXECUTE_TYPEHASH, BigInt(CHAIN_ID), account, BigInt(nonce), target, keccak256(data)]));
export const recoverChallenge = ({ account, nonce, newQx, newQy }) => keccak256(encodeAbiParameters(
  TYPES6([{ type: "bytes32" }, { type: "bytes32" }]), [RECOVER_TYPEHASH, BigInt(CHAIN_ID), account, BigInt(nonce), newQx, newQy]));
export const cancelChallenge = ({ account, nonce, pendingQx, pendingQy }) => keccak256(encodeAbiParameters(
  TYPES6([{ type: "bytes32" }, { type: "bytes32" }]), [CANCEL_TYPEHASH, BigInt(CHAIN_ID), account, BigInt(nonce), pendingQx, pendingQy]));

const P256_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const b32 = value => toHex(BigInt(value), { size: 32 });

function derToRS(der) {
  const bytes = Buffer.from(der);
  if (bytes[0] !== 0x30) throw new Error("assinatura não é DER");
  let offset = bytes[1] & 0x80 ? 2 + (bytes[1] & 0x7f) : 2;
  const readInt = () => {
    if (bytes[offset] !== 0x02) throw new Error("DER inválido");
    const length = bytes[offset + 1];
    const value = BigInt(`0x${bytes.subarray(offset + 2, offset + 2 + length).toString("hex") || "0"}`);
    offset += 2 + length;
    return value;
  };
  const r = readInt();
  let s = readInt();
  if (s > P256_N / 2n) s = P256_N - s;
  return { r: b32(r), s: b32(s) };
}

/** AuthenticationResponseJSON (browser, Android Credential Manager or lib/demo-signer.mjs) → WebAuthnAuth. */
export function toWebAuthnAuth(response) {
  const r = response.response ?? response;
  const clientDataJSON = Buffer.from(r.clientDataJSON, "base64url").toString("utf8");
  const challengeIndex = clientDataJSON.indexOf('"challenge":"');
  const typeIndex = clientDataJSON.indexOf('"type":"webauthn.get"');
  if (challengeIndex < 0 || typeIndex < 0) throw new Error("clientDataJSON sem challenge/type");
  const { r: sigR, s: sigS } = derToRS(Buffer.from(r.signature, "base64url"));
  return { r: sigR, s: sigS, challengeIndex: BigInt(challengeIndex), typeIndex: BigInt(typeIndex), authenticatorData: toHex(Buffer.from(r.authenticatorData, "base64url")), clientDataJSON };
}

/** JSON-safe form of a WebAuthnAuth (bigints as strings) and back. */
export const authToJson = auth => ({ ...auth, challengeIndex: auth.challengeIndex.toString(), typeIndex: auth.typeIndex.toString() });
export const authFromJson = json => ({ ...json, challengeIndex: BigInt(json.challengeIndex), typeIndex: BigInt(json.typeIndex) });

/** { qx, qy } from a COSE_Key (EC2, P-256): labels -2 and -3, 32-byte strings. */
export function coseToQxQy(cose) {
  const bytes = Buffer.from(cose);
  const find = (label, from) => {
    const index = bytes.indexOf(Buffer.from([label === -2 ? 0x21 : 0x22, 0x58, 0x20]), from);
    if (index < 0) throw new Error(`COSE sem coordenada ${label}`);
    return index;
  };
  const xi = find(-2, 0);
  const yi = find(-3, xi + 35);
  return { qx: toHex(bytes.subarray(xi + 3, xi + 35)), qy: toHex(bytes.subarray(yi + 3, yi + 35)) };
}

/** Decoded custom error of a failed simulation/call: { name, args } or null. */
export function decodeRevert(error) {
  const revert = error instanceof BaseError ? error.walk(e => e instanceof ContractFunctionRevertedError) : null;
  if (!revert) return null;
  return { name: revert.data?.errorName ?? revert.reason ?? "Reverted", args: revert.data?.args ?? [] };
}

const FRIENDLY = {
  DailyOutflowLimitExceeded: [429, "Limite diário de 5 cotas atingido nesta conta. Ele renova à meia-noite de Brasília."],
  InvalidSignature: [401, "A confirmação do aparelho não vale para esta operação. Confirme de novo."],
  NotEligible: [409, "Esta conta ainda não está habilitada para receber cotas."],
  ERC20InsufficientBalance: [409, "A conta não tem cotas suficientes para esta operação."],
  RecoveryNotReady: [409, "O prazo de segurança ainda não terminou. Aguarde e tente de novo."],
  RecoveryAlreadyPending: [409, "Já existe uma recuperação em andamento nesta conta."],
  NoPendingRecovery: [409, "Não há recuperação em andamento nesta conta."],
  InvalidAmount: [400, "Quantidade inválida."],
  InvalidKey: [400, "A chave do aparelho novo não é aceita. Crie outra."],
};

/** Error with a Portuguese message and an HTTP status, from a decoded revert. */
export function chainError(decoded, fallback = "Não foi possível concluir no registro público. Tente de novo.") {
  const [status, message] = FRIENDLY[decoded?.name] ?? [503, fallback];
  return Object.assign(new Error(message), { code: decoded?.name ? `CHAIN_${decoded.name}` : "CHAIN_UNKNOWN", revert: decoded?.name ?? null, status, final: Boolean(FRIENDLY[decoded?.name]) });
}

export const pendingError = (message = "A operação foi enviada e aguarda confirmação do registro público. Consulte novamente; ela continua a mesma.") =>
  Object.assign(new Error(message), { code: "CHAIN_PENDING", status: 503, final: false });

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export const safeDetail = error => String(error?.shortMessage ?? error?.message ?? "").replace(/https?:\/\/\S+/g, "[url]").slice(0, 200);
