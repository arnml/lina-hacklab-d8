import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { isValidQuantity, isValidRedeemQuantity, TRANSITIONS } from "../../../lib/orders.mjs";
import { clearSessionCookie, isNativeClient, isUuid, sessionIdFrom, setSessionCookie } from "../../../lib/session.mjs";
import { advanceOrder, advanceRedemption, approveRecovery, cancelRecovery, cancelRedemption, completeRecovery, createOrder, EMPTY_WALLET, getWallet, openDemoSession, redeemShares, registerOrder, startRecovery, switchDemoProfile, transferShares } from "../../../lib/wallet.mjs";

export const maxDuration = 60;

const fail = (error, status) => NextResponse.json({ error }, { status });

async function signIn(request, currentSessionId, requestedIdentity) {
  const sessionId = currentSessionId ?? randomUUID();
  await openDemoSession(sessionId, currentSessionId ? "luiza" : requestedIdentity);
  const wallet = await getWallet(sessionId, requestedIdentity);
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
  const { action, orderId, redemptionId, transferId, recoveryId, quantity, profileId, toIdentity, deviceLabel } = body;

  if (action === "signIn") return signIn(request, sessionId, profileId);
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

  if (action === "create" && isValidQuantity(quantity)) {
    const result = await createOrder(sessionId, quantity, profileId);
    if (result?.ok === false) return fail(result.error, result.status);
    const id = result;
    return NextResponse.json({ ...await getWallet(sessionId, profileId), orderId: id }, { status: 201 });
  }

  if (action === "transfer" && isUuid(transferId) && isValidRedeemQuantity(quantity)) {
    const result = await transferShares(sessionId, transferId, quantity, toIdentity, profileId);
    if (!result.ok) return fail(result.error, result.status);
    return NextResponse.json({ ...await getWallet(sessionId, profileId), transferId });
  }

  if (action === "redeem" && isUuid(redemptionId) && isValidRedeemQuantity(quantity)) {
    const result = await redeemShares(sessionId, redemptionId, quantity, profileId);
    if (!result.ok) return fail(result.error, result.status);
    return NextResponse.json({ ...await getWallet(sessionId, profileId), redemptionId });
  }

  if (action === "continueRedemption" && isUuid(redemptionId)) {
    const result = await advanceRedemption(sessionId, redemptionId, profileId);
    if (!result.ok) return fail(result.error, result.status);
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
    return NextResponse.json({ ...await getWallet(sessionId, profileId), orderId });
  }

  return fail("Ação inválida.", 400);
}
