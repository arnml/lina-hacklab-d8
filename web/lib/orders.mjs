// Domain rules shared by the API route and the UI.
// Keep the state list in sync with the CHECK constraint in scripts/migrate.mjs.
// Redemptions are not order states: they live in lina_demo_redemptions and draw down the balance.

export const ORDER_STATE = Object.freeze({
  WAITING_PIX: "waiting_pix",
  PIX_RECEIVED: "pix_received",
  REGISTERED: "registered",
});

/** Order actions that move an order from one state to the next. */
export const TRANSITIONS = Object.freeze({
  pay: [ORDER_STATE.WAITING_PIX, ORDER_STATE.PIX_RECEIVED],
  register: [ORDER_STATE.PIX_RECEIVED, ORDER_STATE.REGISTERED],
});

export const isValidRedeemQuantity = value => Number.isInteger(value) && value >= MIN_QUANTITY && value <= MAX_QUANTITY;

export const MIN_QUANTITY = 1;
export const MAX_QUANTITY = 10;

export const isValidQuantity = value =>
  Number.isInteger(value) && value >= MIN_QUANTITY && value <= MAX_QUANTITY;

// Fictitious pricing (demo only).
export const SHARE_PRICE_USD = 10;
export const USD_BRL_RATE = 5;
export const SHARE_PRICE_BRL = SHARE_PRICE_USD * USD_BRL_RATE;
export const SHARE_REDEMPTION_VALUE_BRL = 48.5;
