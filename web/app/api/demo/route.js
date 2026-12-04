import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { isValidQuantity, isValidRedeemQuantity, TRANSITIONS } from "../../../lib/orders.mjs";
import { clearSessionCookie, isNativeClient, isUuid, sessionIdFrom, setSessionCookie } from "../../../lib/session.mjs";
import { enrollDemoPasskey, issueChallenge, passkeyMode, signDemoChallenge, registerPasskey, relyingParty, verifyActionSignature } from "../../../lib/passkey.mjs";
import { auditSafe } from "../../../lib/audit.mjs";
import { chainV2Enabled } from "../../../lib/chain-v2.mjs";
import { authorizeChainOperation, chainOperationChallenge, CHAIN_TARGETS, handleDificilAction } from "../../../lib/dificil-api.mjs";
import { advanceOrder, advanceRedemption, approveRecovery, cancelRecovery, cancelRedemption, completeRecovery, createOrder, cleanDisplayName, EMPTY_WALLET, getWallet, redeemShares, registerOrder, resolveIdentity, setDisplayName, startRecovery, switchDemoProfile, transferShares } from "../../../lib/wallet.mjs";

export const maxDuration = 60;

const fail = (error, status, code) => NextResponse.json(code ? { error, code } : { error }, { status });
// v2 (Difícil): a transfer or redemption is signed over the LinaAccount execute challenge, not the off-chain one.
const isChainTarget = target => chainV2Enabled() && CHAIN_TARGETS.has(String(target?.action ?? ""));

async function signIn(request, currentSessionId, requestedIdentity, displayName) {
  const sessionId = currentSessionId ?? randomUUID();
  if (displayName !== undefined) {
    const name = cleanDisplayName(displayName);
    if (!name) return fail("Escreva um nome com 2 a 24 letras.", 400);
    await setDisplayName(sessionId, name);
  }
  const wallet = await getWallet(sessionId, requestedIdentity, { ensureSession: true });
  const response = NextResponse.json(isNativeClient(request) ? { ...wallet, sessionToken: sessionId } : wallet);
  setSessionCookie(response, request, sessionId);
  return response;
}

export async function GET(request) {
  const sessionId = sessionIdFrom(request);
  return NextResponse.json(sessionId ? await getWallet(sessionId, request.nextUrl.searchParams.get("profileId")) : EMPTY_WALLET);
}

export async function POST(request) {
  const body = await request.json().catch(() => null);
  if (!body) return fail("Pedido inválido.", 400);

  const sessionId = sessionIdFrom(request);
  const { displayName, action, orderId, redemptionId, transferId, recoveryId, quantity, profileId, toIdentity, deviceLabel, passkey } = body;

  if (action === "signIn") return signIn(request, sessionId, profileId, displayName);
  if (action === "signOut") {
    const response = NextResponse.json({ ok: true });
    clearSessionCookie(response);
    return response;
  }
  if (!sessionId) return fail("Entre para continuar.", 401);

  if (action === "switchProfile") {
    const result = await switchDemoProfile(sessionId, profileId);
    if (!result.ok) return fail(result.error, result.status);
    return NextResponse.json(await getWallet(sessionId, profileId));
  }

  // Passkey: ask the device to create a credential or sign the operation about to run.
  if (action === "passkeyChallenge" || action === "passkeyRegister") {
    if (passkeyMode() === "off") return NextResponse.json({ kind: "off" });
    const identityId = await resolveIdentity(sessionId, profileId);
    const rp = relyingParty(request);
    if (action === "passkeyRegister") {
      const registered = await registerPasskey({ sessionId, identityId, proof: passkey, rp });
      return registered.ok ? NextResponse.json({ ok: true }) : fail(registered.error, registered.status);
    }
    const target = body.target ?? {};
    if (isChainTarget(target)) {
      const issued = await chainOperationChallenge({ sessionId, identityId, rp, target });
      return NextResponse.json(issued.body, { status: issued.status });
    }
    return NextResponse.json(await issueChallenge({ sessionId, identityId, rp, payload: {
      action: String(target.action ?? ""), id: String(target.id ?? ""), quantity: target.quantity ?? "", toIdentity: String(target.toIdentity ?? ""),
    } }));
  }
  // Ready-made demo profiles: the server enrolls and signs with the profile's server-held key (lib/demo-signer.mjs).
  // The client gets back an ordinary WebAuthn proof and sends it with the operation, which verifies it like any passkey.
  if (action === "demoSign") {
    if (passkeyMode() === "off") return NextResponse.json({ kind: "off" });
    const identityId = await resolveIdentity(sessionId, profileId);
    const rp = relyingParty(request);
    const enrolled = await enrollDemoPasskey({ sessionId, identityId, rp });
    if (!enrolled.ok) return NextResponse.json({ error: enrolled.error, code: enrolled.code }, { status: enrolled.status });
    const target = body.target ?? {};
    if (isChainTarget(target)) {
      const issued = await chainOperationChallenge({ sessionId, identityId, rp, target });
      if (issued.status !== 200) return NextResponse.json(issued.body, { status: issued.status });
      if (issued.body.kind !== "demo") return fail("Este perfil confirma com o próprio aparelho.", 409, "DEVICE_PASSKEY");
      return NextResponse.json({ kind: "demo", proof: issued.body.proof, summary: issued.body.summary, onChain: true });
    }
    const challenge = await issueChallenge({ sessionId, identityId, rp, payload: {
      action: String(target.action ?? ""), id: String(target.id ?? ""), quantity: target.quantity ?? "", toIdentity: String(target.toIdentity ?? ""),
    } });
    if (challenge.kind !== "sign") return fail("Não foi possível preparar a confirmação. Tente de novo.", 409);
    const result = await signDemoChallenge({ sessionId, identityId, challengeId: challenge.challengeId, rp });
    if (!result.ok) return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
    return NextResponse.json({ kind: "demo", proof: result.proof });
  }
  const signed = async (payload, repeatable) => {
    const identityId = await resolveIdentity(sessionId, profileId);
    return verifyActionSignature({ sessionId, identityId, payload, proof: passkey, rp: relyingParty(request), repeatable });
  };
  const chainSigned = async ({ action: chainAction, id, quantity: amount, toIdentity: to }) => {
    const identityId = await resolveIdentity(sessionId, profileId);
    return authorizeChainOperation({ sessionId, identityId, rp: relyingParty(request), action: chainAction, id, quantity: amount, toIdentity: to, proof: passkey });
  };
  const unsigned = check => NextResponse.json({ error: check.error, code: check.code }, { status: check.status });

  if (action === "create" && isValidQuantity(quantity)) {
    const check = await signed({ action, quantity });
    if (!check.ok) return unsigned(check);
    const result = await createOrder(sessionId, quantity, profileId);
    if (result?.ok === false) return fail(result.error, result.status);
    const id = result;
    return NextResponse.json({ ...await getWallet(sessionId, profileId), orderId: id }, { status: 201 });
  }

  if (action === "transfer" && isUuid(transferId) && isValidRedeemQuantity(quantity)) {
    if (chainV2Enabled() && (toIdentity === (await resolveIdentity(sessionId, profileId)) || !["luiza", "guardian"].includes(toIdentity))) return fail("Escolha a outra conta de demonstração.", 400);
    const check = chainV2Enabled() ? await chainSigned({ action, id: transferId, quantity, toIdentity }) : await signed({ action, id: transferId, quantity, toIdentity }, true);
    if (!check.ok) return unsigned(check);
    const result = await transferShares(sessionId, transferId, quantity, toIdentity, profileId);
    if (!result.ok) return fail(result.error, result.status, result.code);
    return NextResponse.json({ ...await getWallet(sessionId, profileId), transferId });
  }

  if (action === "redeem" && isUuid(redemptionId) && isValidRedeemQuantity(quantity)) {
    const check = chainV2Enabled() ? await chainSigned({ action, id: redemptionId, quantity }) : await signed({ action, id: redemptionId, quantity }, true);
    if (!check.ok) return unsigned(check);
    const result = await redeemShares(sessionId, redemptionId, quantity, profileId);
    if (!result.ok) return fail(result.error, result.status);
    return NextResponse.json({ ...await getWallet(sessionId, profileId), redemptionId });
  }

  if (action === "continueRedemption" && isUuid(redemptionId)) {
    const result = await advanceRedemption(sessionId, redemptionId, profileId);
    if (!result.ok) return fail(result.error, result.status, result.code);
    return NextResponse.json({ ...await getWallet(sessionId, profileId), redemptionId });
  }

  if (action === "cancelRedemption" && isUuid(redemptionId)) {
    const result = await cancelRedemption(sessionId, redemptionId, profileId);
    if (!result.ok) return fail(result.error, result.status);
    return NextResponse.json({ ...await getWallet(sessionId, profileId), redemptionId });
  }

  if (action === "startRecovery") {
    const result = await startRecovery(sessionId, deviceLabel, profileId);
    if (!result.ok) return fail(result.error, result.status);
    return NextResponse.json({ ...await getWallet(sessionId, profileId), recoveryId: result.recoveryId });
  }

  if (action === "approveRecovery" && isUuid(recoveryId)) {
    const result = await approveRecovery(sessionId, recoveryId, profileId);
    if (!result.ok) return fail(result.error, result.status);
    return NextResponse.json(await getWallet(sessionId, profileId));
  }

  if (action === "cancelRecovery" && isUuid(recoveryId)) {
    const result = await cancelRecovery(sessionId, recoveryId, profileId);
    if (!result.ok) return fail(result.error, result.status);
    return NextResponse.json(await getWallet(sessionId, profileId));
  }

  if (action === "completeRecovery" && isUuid(recoveryId)) {
    const result = await completeRecovery(sessionId, recoveryId, profileId);
    if (!result.ok) return fail(result.error, result.status);
    return NextResponse.json(await getWallet(sessionId, profileId));
  }

  if (Object.hasOwn(TRANSITIONS, action) && isUuid(orderId)) {
    const result = action === "register"
      ? await registerOrder(sessionId, orderId, profileId)
      : await advanceOrder(sessionId, orderId, action, profileId);
    if (!result.ok) {
      const response = fail(result.error, result.status);
      if (action === "register" && result.status === 503) response.headers.set("Retry-After", "5");
      return response;
    }
    if (action === "pay") {
      await auditSafe({ sessionId, identityId: await resolveIdentity(sessionId, profileId), subjectType: "order", subjectId: orderId, eventType: "pix_received", dedupeKey: `pix:${orderId}` });
    }
    return NextResponse.json({ ...await getWallet(sessionId, profileId), orderId });
  }

  const dificil = await handleDificilAction({ action, body, sessionId, identityId: await resolveIdentity(sessionId, profileId), rp: relyingParty(request) });
  if (dificil) return NextResponse.json(dificil.body, { status: dificil.status });

  return fail("Ação inválida.", 400);
}
