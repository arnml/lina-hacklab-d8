import { useCallback, useState } from "react";

const ENDPOINT = "/api/demo";
const GENERIC_ERROR = "Tente novamente.";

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
    try {
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, profileId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || GENERIC_ERROR);
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("lina:wallet-updated", { detail: { profileId } }));
      return data;
    } catch (failure) {
      setError(failure.message || GENERIC_ERROR);
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  return { busy, error, send };
}
