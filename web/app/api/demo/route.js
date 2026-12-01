import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { database } from "../../../lib/db.mjs";

const cookie = "lina_demo";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const transitions = {
  pay: ["waiting_pix", "pix_received"],
  register: ["pix_received", "registered"],
  redeem: ["registered", "redeemed"],
};

function session(request) {
  const authorization = request.headers.get("authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : null;
  if (token && uuid.test(token)) return token;
  const value = request.cookies.get(cookie)?.value;
  return value && uuid.test(value) ? value : null;
}

async function wallet(id) {
  const sql = database();
  const orders = await sql`SELECT id, quantity, state FROM lina_demo_orders
    WHERE session_id = ${id}::uuid ORDER BY created_at DESC, id`;
  const balance = orders.reduce((sum, order) => sum + (order.state === "registered" ? order.quantity : 0), 0);
  return { signedIn: true, balance, orders };
}

export async function GET(request) {
  const id = session(request);
  return NextResponse.json(id ? await wallet(id) : { signedIn: false, balance: 0, orders: [] });
}

export async function POST(request) {
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  const current = session(request);
  if (body.action === "signIn") {
    const id = current ?? randomUUID();
    const nativeClient = request.headers.get("x-lina-client") === "android";
    const response = NextResponse.json({ ...await wallet(id), ...(nativeClient ? { sessionToken: id } : {}) });
    response.cookies.set(cookie, id, { path: "/", httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", maxAge: 86400 });
    return response;
  }
  if (!current) return NextResponse.json({ error: "Entre para continuar." }, { status: 401 });
  const sql = database();
  if (body.action === "create" && Number.isInteger(body.quantity) && body.quantity >= 1 && body.quantity <= 10) {
    const id = randomUUID();
    await sql`INSERT INTO lina_demo_orders (id, session_id, quantity, state)
      VALUES (${id}::uuid, ${current}::uuid, ${body.quantity}, 'waiting_pix')`;
    return NextResponse.json({ ...await wallet(current), orderId: id }, { status: 201 });
  }
  if (Object.hasOwn(transitions, body.action) && typeof body.orderId === "string" && uuid.test(body.orderId)) {
    const [from, to] = transitions[body.action];
    const [updated] = await sql`UPDATE lina_demo_orders SET state = ${to}
      WHERE id = ${body.orderId}::uuid AND session_id = ${current}::uuid AND state = ${from} RETURNING id`;
    if (!updated) {
      const [order] = await sql`SELECT state FROM lina_demo_orders
        WHERE id = ${body.orderId}::uuid AND session_id = ${current}::uuid`;
      if (!order) return NextResponse.json({ error: "Pedido indisponível." }, { status: 404 });
      const pixWasReceived = body.action === "pay" && ["registered", "redeemed"].includes(order.state);
      if (order.state !== to && !pixWasReceived) return NextResponse.json({ error: "Etapa ainda indisponível." }, { status: 409 });
    }
    return NextResponse.json({ ...await wallet(current), orderId: body.orderId });
  }
  return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
}
