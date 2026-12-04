// Pix "copia e cola" (BR Code, EMV QR) for the demo order screen.
// The structure and CRC match what bank apps read, but the key is a reserved ".invalid" address that
// cannot resolve to an account, so scanning or pasting it in a real app can never move money.

const DEMO_KEY = "pix-demo@lina.invalid";
const MERCHANT_NAME = "LINA DEMO";
const MERCHANT_CITY = "SAO PAULO";

const field = (id, value) => `${id}${String(value.length).padStart(2, "0")}${value}`;

/** CRC16/CCITT-FALSE over the payload including the "6304" prefix, as the BR Code spec requires. */
export function crc16(text) {
  let crc = 0xffff;
  for (const byte of Buffer.from(text, "ascii")) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Transaction id shown in bank apps: "LINA" plus the first eight characters of the order id. */
export const pixTxid = orderId => `LINA${orderId.replace(/-/g, "").slice(0, 8).toUpperCase()}`;

export function buildPixCode(orderId, amountBrl) {
  const payload = [
    field("00", "01"),
    field("26", field("00", "br.gov.bcb.pix") + field("01", DEMO_KEY) + field("02", "DEMONSTRACAO")),
    field("52", "0000"),
    field("53", "986"),
    field("54", amountBrl.toFixed(2)),
    field("58", "BR"),
    field("59", MERCHANT_NAME),
    field("60", MERCHANT_CITY),
    field("62", field("05", pixTxid(orderId))),
  ].join("") + "6304";
  return payload + crc16(payload);
}
