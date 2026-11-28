/**
 * Indicative Anthropic first-party prices (USD per 1M tokens), from the
 * Claude API reference cached 2026-11-03. Used only for internal cost
 * tracking — verify against the live pricing page before relying on totals.
 */
interface Price {
  input: number;
  output: number;
  cacheRead: number;
  cacheWriteMultiplier: number; // cache writes cost ~1.25× input (5-minute TTL)
}

const PRICES: Record<string, Price> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWriteMultiplier: 1.25 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWriteMultiplier: 1.25 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWriteMultiplier: 1.25 },
};

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

/** Cost in micro-dollars (1e-6 USD), rounded up. null when the model's price is unknown. */
export function estimateCostMicros(model: string, u: TokenUsage): number | null {
  const p = PRICES[model];
  if (!p) return null;
  const usd =
    (u.inputTokens * p.input +
      u.outputTokens * p.output +
      u.cacheReadTokens * p.cacheRead +
      u.cacheWriteTokens * p.input * p.cacheWriteMultiplier) /
    1_000_000;
  return Math.ceil(usd * 1_000_000);
}
