import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { useCallback, useState } from "react";

const ENDPOINT = "/api/demo";
const GENERIC_ERROR = "Tente novamente.";
const OFFLINE_ERROR = "Sem conexão. Tente novamente com o mesmo pedido.";
const SLOW_ERROR = "A resposta está demorando. Toque de novo para continuar o mesmo pedido.";

// Registering waits for chain confirmation, which can outlast the default timeout.
const DEFAULT_TIMEOUT_MS = 12000;
const REGISTER_TIMEOUT_MS = 60000;

// Transient failures are retried, but only for requests that are safe to repeat: the server keys each
// of these actions by an order, redemption or transfer id. A repeated "create" could open a second
// order, so it fails fast and the person decides.
const IDEMPOTENT_ACTIONS = new Set(["pay", "register", "redeem", "transfer", "continueRedemption", "cancelRedemption", "recoveryFinalize"]);
// Actions that may wait for the public registry (account creation, relayed transaction, confirmations).
const CHAIN_ACTIONS = new Set(["register", "redeem", "transfer", "continueRedemption", "recoveryBegin", "recoveryApprove", "recoveryCancel", "recoveryFinalize", "recoveryChallenge"]);
const timeoutFor = action => (CHAIN_ACTIONS.has(action) ? REGISTER_TIMEOUT_MS : DEFAULT_TIMEOUT_MS);
// Transfer/redemption challenges in the public registry may first create the receiving account.
const challengeTimeout = target => (target.action === "transfer" || target.action === "redeem" ? REGISTER_TIMEOUT_MS : DEFAULT_TIMEOUT_MS);
const TRANSIENT_STATUS = new Set([502, 503, 504]);
const MAX_ATTEMPTS = 4;
const RETRY_BACKOFF_MS = 1000;
const MAX_RETRY_AFTER_S = 8;

// Purchases, transfers and redemptions need the person to confirm with the device (fingerprint, face or PIN).
const SIGNED_ACTIONS = new Set(["create", "transfer", "redeem"]);
const CANCELLED_ERROR = "Confirmação cancelada. Toque de novo para continuar.";
const UNSUPPORTED_ERROR = "Este navegador não confirma com digital, rosto ou PIN. Para conhecer a Lina, saia e toque em “Entrar como Luiza” (demonstração).";
// The simulated fingerprint lasts long enough to be seen, even when the server answers faster.
const DEMO_BIOMETRIC_MS = 1300;
const DEMO_BIOMETRIC_DONE_MS = 520;

class PasskeyError extends Error {}

const post = (body, profileId) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ ...body, profileId }),
});

/** Asks the server what to sign, makes the device sign it, and returns the proof (null when the server does not ask). */
async function passkeyProof(body, profileId) {
  const target = { action: body.action, id: body.transferId ?? body.redemptionId ?? "", quantity: body.quantity ?? "", toIdentity: body.toIdentity ?? "" };
  let challenge = await request(ENDPOINT, post({ action: "passkeyChallenge", target }, profileId), challengeTimeout(target));
  if (challenge.kind === "off") return null;
  if (challenge.kind === "demo") return challenge.proof; // key held by the server for this profile (public registry)
  if (typeof window === "undefined" || !window.PublicKeyCredential) throw new PasskeyError(UNSUPPORTED_ERROR);
  try {
    if (challenge.kind === "register") {
      const response = await startRegistration({ optionsJSON: challenge.options });
      await request(ENDPOINT, post({ action: "passkeyRegister", passkey: { challengeId: challenge.challengeId, response } }, profileId), DEFAULT_TIMEOUT_MS);
      challenge = await request(ENDPOINT, post({ action: "passkeyChallenge", target }, profileId), DEFAULT_TIMEOUT_MS);
    }
    const response = await startAuthentication({ optionsJSON: challenge.options });
    return { challengeId: challenge.challengeId, response };
  } catch (failure) {
    if (failure instanceof ApiError) throw failure;
    throw new PasskeyError(failure?.name === "NotAllowedError" || failure?.name === "AbortError" ? CANCELLED_ERROR : UNSUPPORTED_ERROR);
  }
}

/**
 * Ready-made demo profiles: the server signs with the profile's server-held key and returns a WebAuthn proof,
 * while the screen plays a short simulated fingerprint. The operation still carries a verified signature.
 */
async function demoProof(body, profileId, onBiometric) {
  const target = { action: body.action, id: body.transferId ?? body.redemptionId ?? "", quantity: body.quantity ?? "", toIdentity: body.toIdentity ?? "" };
  onBiometric?.("scanning");
  try {
    const [answer] = await Promise.all([
      request(ENDPOINT, post({ action: "demoSign", target }, profileId), challengeTimeout(target)),
      wait(DEMO_BIOMETRIC_MS),
    ]);
    if (answer.kind === "off") return null;
    onBiometric?.("done");
    await wait(DEMO_BIOMETRIC_DONE_MS);
    return answer.proof;
  } finally {
    onBiometric?.(null);
  }
}

/** Opens a ready-made demo profile. `fresh` drops the current session first (it belonged to a created wallet). */
export async function enterDemoProfile(identity, { fresh = false } = {}) {
  if (fresh) await request(ENDPOINT, post({ action: "signOut" }, identity), DEFAULT_TIMEOUT_MS);
  return request(ENDPOINT, post({ action: "signIn" }, identity), DEFAULT_TIMEOUT_MS);
}

/** At wallet creation: has the device create the passkey now, so the first purchase only needs one confirmation. */
async function enrollPasskey(profileId) {
  const challenge = await request(ENDPOINT, post({ action: "passkeyChallenge", target: { action: "enroll", id: "", quantity: "", toIdentity: "" } }, profileId), DEFAULT_TIMEOUT_MS);
  if (challenge.kind !== "register") return;
  if (typeof window === "undefined" || !window.PublicKeyCredential) throw new PasskeyError(UNSUPPORTED_ERROR);
  try {
    const response = await startRegistration({ optionsJSON: challenge.options });
    await request(ENDPOINT, post({ action: "passkeyRegister", passkey: { challengeId: challenge.challengeId, response } }, profileId), DEFAULT_TIMEOUT_MS);
  } catch (failure) {
    if (failure instanceof ApiError) throw failure;
    throw new PasskeyError(failure?.name === "NotAllowedError" || failure?.name === "AbortError" ? CANCELLED_ERROR : UNSUPPORTED_ERROR);
  }
}

/** Read-only API action (status, ledger, audit trail). Resolves to the body or null. */
export async function fetchAction(body, profileId) {
  try {
    return await request(ENDPOINT, post(body, profileId), REGISTER_TIMEOUT_MS);
  } catch {
    return null;
  }
}

/**
 * Guardian recovery in the public registry. recoveryBegin creates the new device key (a passkey on this device, or a
 * server-held demo key for ready-made profiles); approve/cancel sign the account challenge with the right key.
 */
async function recoveryStep(body, profileId, demo, onBiometric) {
  const deviceError = failure => {
    if (failure instanceof ApiError) return failure;
    return new PasskeyError(failure?.name === "NotAllowedError" || failure?.name === "AbortError" ? CANCELLED_ERROR : UNSUPPORTED_ERROR);
  };
  if (body.action === "recoveryBegin") {
    const begun = await request(ENDPOINT, post({ action: "recoveryBegin", deviceLabel: body.deviceLabel, demoKey: demo }, profileId), REGISTER_TIMEOUT_MS);
    if (begun.kind !== "register") return begun;
    try {
      const response = await startRegistration({ optionsJSON: begun.options });
      return await request(ENDPOINT, post({ action: "recoveryRegisterDevice", recoveryId: begun.recoveryId, passkey: { response } }, profileId), DEFAULT_TIMEOUT_MS);
    } catch (failure) {
      throw deviceError(failure);
    }
  }
  const step = body.action === "recoveryApprove" ? "approve" : "cancel";
  const challenge = await request(ENDPOINT, post({ action: "recoveryChallenge", recoveryId: body.recoveryId, step }, profileId), REGISTER_TIMEOUT_MS);
  let passkey = challenge.proof;
  if (challenge.kind === "demo") {
    onBiometric?.("scanning");
    await wait(DEMO_BIOMETRIC_MS);
    onBiometric?.("done");
    await wait(DEMO_BIOMETRIC_DONE_MS);
    onBiometric?.(null);
  } else {
    try {
      passkey = { challengeId: challenge.challengeId, response: await startAuthentication({ optionsJSON: challenge.options }) };
    } catch (failure) {
      throw deviceError(failure);
    }
  }
  return request(ENDPOINT, post({ action: body.action, recoveryId: body.recoveryId, passkey }, profileId), REGISTER_TIMEOUT_MS);
}

export const INITIAL_WALLET ={ balance: 0, orders: [], redemptions: [] };

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/** A non-2xx answer. `retryAfter` is the server's `Retry-After` hint in seconds, when it sent one. */
class ApiError extends Error {
  constructor(message, status, retryAfter) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

/** One request with its own timeout. Resolves to the parsed body or throws ApiError / AbortError / TypeError. */
async function request(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    // Gateways answer 502/504 with HTML, so a body that is not JSON still has to surface as an HTTP failure.
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const retryAfter = Number.parseInt(response.headers.get("Retry-After") ?? "", 10);
      throw new ApiError(data?.error || GENERIC_ERROR, response.status, Number.isFinite(retryAfter) ? retryAfter : undefined);
    }
    if (data === null) throw new ApiError(GENERIC_ERROR, response.status);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

/** Retries transient failures of a request that is safe to repeat. Rethrows the last failure. */
async function withRetry(run, repeatable) {
  let timeouts = 0;
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await run();
    } catch (failure) {
      const timedOut = failure?.name === "AbortError";
      if (timedOut) timeouts += 1;
      const transient = timedOut || failure instanceof TypeError || (failure instanceof ApiError && TRANSIENT_STATUS.has(failure.status));
      // A second timeout means the server is genuinely slow; stop instead of waiting minutes.
      if (!repeatable || !transient || attempt >= MAX_ATTEMPTS || timeouts > 1) throw failure;
      const hinted = failure instanceof ApiError && failure.retryAfter !== undefined
        ? Math.min(Math.max(failure.retryAfter, 1), MAX_RETRY_AFTER_S) * 1000
        : undefined;
      // 1s, 2s, 4s: long enough to ride out a typical mobile reconnect.
      await wait(hinted ?? RETRY_BACKOFF_MS * 2 ** (attempt - 1));
    }
  }
}

/** Loads the wallet for the current session. Resolves to null when unavailable. */
export async function fetchWallet(profileId) {
  try {
    return await withRetry(
      () => request(`${ENDPOINT}?profileId=${encodeURIComponent(profileId)}`, {}, DEFAULT_TIMEOUT_MS),
      true,
    );
  } catch {
    return null;
  }
}

/**
 * Wraps the demo API's POST actions with shared `busy` and `error` state.
 * `send` resolves to the updated wallet payload, or null when the request failed.
 */
export function useDemoApi(profileId, { onBiometric } = {}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const send = useCallback(async (body, { demo = false } = {}) => {
    setBusy(true);
    setError("");
    try {
      // "createWallet" names the wallet and creates its passkey before the person sees it.
      if (body?.action === "createWallet") {
        // Replacing a saved wallet starts a new session instead of renaming the old one.
        if (body.replaceExisting) await request(ENDPOINT, post({ action: "signOut" }, profileId), DEFAULT_TIMEOUT_MS);
        const created = await request(ENDPOINT, post({ action: "signIn", displayName: body.displayName }, profileId), DEFAULT_TIMEOUT_MS);
        await enrollPasskey(profileId);
        return created;
      }
      if (body?.action === "recoveryBegin" || body?.action === "recoveryApprove" || body?.action === "recoveryCancel") return await recoveryStep(body, profileId, demo, onBiometric);
      const passkey = !SIGNED_ACTIONS.has(body?.action) ? null
        : demo ? await demoProof(body, profileId, onBiometric) : await passkeyProof(body, profileId);
      const data = await withRetry(
        () => request(ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...body, ...(passkey ? { passkey } : {}), profileId }),
        }, timeoutFor(body?.action)),
        IDEMPOTENT_ACTIONS.has(body?.action),
      );
      return data;
    } catch (failure) {
      // A timeout is not an offline state: the server may still be finishing the same order.
      if (failure instanceof PasskeyError) setError(failure.message);
      else if (failure?.name === "AbortError") setError(SLOW_ERROR);
      else if (failure instanceof TypeError) setError(OFFLINE_ERROR);
      else setError(failure.message || GENERIC_ERROR);
      return null;
    } finally {
      setBusy(false);
    }
  }, [profileId, onBiometric]);

  return { busy, error, send };
}
