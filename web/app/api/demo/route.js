import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { isValidQuantity, isValidRedeemQuantity, TRANSITIONS } from "../../../lib/orders.mjs";
import { clearSessionCookie, isNativeClient, isUuid, sessionIdFrom, setSessionCookie } from "../../../lib/session.mjs";
import { advanceOrder, createOrder, EMPTY_WALLET, getWallet, redeemShares, registerOrder } from "../../../lib/wallet.mjs";

export const maxDuration = 60;

const fail = (error, status) => NextResponse.json({ error }, { status });

async function signIn(request, currentSessionId) {
  const sessionId = currentSessionId ?? randomUUID();
  const wallet = await getWallet(sessionId);
  const response = NextResponse.json(isNativeClient(request) ? { ...wallet, sessionToken: sessionId } : wallet);
  setSessionCookie(response, request, sessionId);
  return response;
}

export async function GET(request) {
  const sessionId = sessionIdFrom(request);
  return NextResponse.json(sessionId ? await getWallet(sessionId) : EMPTY_WALLET);
}

export async function POST(request) {
  const body = await request.json().catch(() => null);
  if (!body) return fail("Pedido inválido.", 400);

  const sessionId = sessionIdFrom(request);
  const { action, orderId, redemptionId, quantity } = body;

  if (action === "signIn") return signIn(request, sessionId);
  if (action === "signOut") {
    const response = NextResponse.json({ ok: true });
    clearSessionCookie(response);
    return response;
  }
  if (!sessionId) return fail("Entre para continuar.", 401);

  if (action === "create" && isValidQuantity(quantity)) {
    const result = await createOrder(sessionId, quantity);
    if (result?.ok === false) return fail(result.error, result.status);
    const id = result;
    return NextResponse.json({ ...await getWallet(sessionId), orderId: id }, { status: 201 });
  }

  if (action === "redeem" && isUuid(redemptionId) && isValidRedeemQuantity(quantity)) {
    const result = await redeemShares(sessionId, redemptionId, quantity);
    if (!result.ok) return fail(result.error, result.status);
    return NextResponse.json({ ...await getWallet(sessionId), redemptionId });
  }

  if (Object.hasOwn(TRANSITIONS, action) && isUuid(orderId)) {
    const result = action === "register"
      ? await registerOrder(sessionId, orderId)
      : await advanceOrder(sessionId, orderId, action);
    if (!result.ok) {
      const response = fail(result.error, result.status);
      if (action === "register" && result.status === 503) response.headers.set("Retry-After", "5");
      return response;
    }
    return NextResponse.json({ ...await getWallet(sessionId), orderId });
  }

  return fail("Ação inválida.", 400);
}
