import { SHARE_PRICE_BRL, SHARE_REDEMPTION_VALUE_BRL } from "../lib/orders.mjs";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const usd = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD" });

export const formatBrl = amount => brl.format(amount);
export const formatUsd = amount => usd.format(amount);

/** Amount in BRL paid for `quantity` shares. */
export const purchaseValue = quantity => formatBrl(quantity * SHARE_PRICE_BRL);

/** Estimated BRL value of `quantity` shares at current redemption prices. */
export const redemptionValue = quantity => formatBrl(quantity * SHARE_REDEMPTION_VALUE_BRL);

export const sharesLabel = quantity => `${quantity} ${quantity === 1 ? "cota" : "cotas"}`;
