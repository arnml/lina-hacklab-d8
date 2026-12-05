import { NextResponse } from "next/server";
import { PIX_SIGNATURE_HEADER, receivePixWebhook } from "../../../../lib/pix-webhook.mjs";

// Pix confirmation webhook (Banco Aurora, fictitious PSP). Signed, idempotent; see lib/pix-webhook.mjs.
export async function POST(request) {
  const rawBody = await request.text();
  if (rawBody.length > 4096) return NextResponse.json({ error: "Evento Pix inválido." }, { status: 413 });
  const { status, body } = await receivePixWebhook(rawBody, request.headers.get(PIX_SIGNATURE_HEADER));
  return NextResponse.json(body, { status });
}
