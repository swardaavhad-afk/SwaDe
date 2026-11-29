import "server-only";
import { serverEnv } from "@/lib/env";

/**
 * Opt-in request timing for diagnosing latency (SWADE_TIMING=1 on the server).
 * Logs one line per Supabase request: method, path (no query values), status, ms.
 * Off by default; never logs bodies, headers or query parameters.
 */
export function timedFetch(label: string): typeof fetch | undefined {
  if (serverEnv().SWADE_TIMING !== "1") return undefined;
  return async (input, init) => {
    const started = performance.now();
    const res = await fetch(input, init);
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    console.log(`[timing] ${label} ${init?.method ?? "GET"} ${url.pathname} ${res.status} ${Math.round(performance.now() - started)}ms`);
    return res;
  };
}
