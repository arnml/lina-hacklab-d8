import { useCallback, useState } from "react";

const ENDPOINT = "/api/demo";
const GENERIC_ERROR = "Tente novamente.";
const OFFLINE_ERROR = "Sem conexão. Tente novamente com o mesmo pedido.";
const SLOW_ERROR = "A resposta está demorando. Toque de novo para continuar o mesmo pedido.";

// Registering waits for chain confirmation, which can outlast the default timeout.
const DEFAULT_TIMEOUT_MS = 12000;
const REGISTER_TIMEOUT_MS = 60000;

export const INITIAL_WALLET = { balance: 0, orders: [], redemptions: [] };

/** Loads the wallet for the current session. Resolves to null when unavailable. */
export async function fetchWallet(profileId) {
  try {
    const response = await fetch(`${ENDPOINT}?profileId=${encodeURIComponent(profileId)}`);
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

/**
 * Wraps the demo API's POST actions with shared `busy` and `error` state.
 * `send` resolves to the updated wallet payload, or null when the request failed.
 */
export function useDemoApi(profileId) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const send = useCallback(async body => {
    setBusy(true);
    setError("");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), body?.action === "register" ? REGISTER_TIMEOUT_MS : DEFAULT_TIMEOUT_MS);
    try {
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, profileId }),
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || GENERIC_ERROR);
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("lina:wallet-updated", { detail: { profileId } }));
      return data;
    } catch (failure) {
      // A timeout is not an offline state: the server may still be finishing the same order.
      if (failure?.name === "AbortError") setError(SLOW_ERROR);
      else if (failure instanceof TypeError) setError(OFFLINE_ERROR);
      else setError(failure.message || GENERIC_ERROR);
      return null;
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  }, []);

  return { busy, error, send };
}
