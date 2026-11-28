/**
 * Quota circuit breaker. When a provider says we're out of quota (HTTP 429),
 * stop calling it for a while instead of failing every request slowly and
 * burning the remaining allowance. Callers fall back to rule-based replies.
 *
 * In-memory per server instance: good enough to protect a free-tier quota;
 * a shared store can replace it when running multiple instances.
 */
export class QuotaCooldown {
  private until = 0;
  private strikes = 0;

  constructor(
    private readonly baseMs = 60_000,
    private readonly maxMs = 15 * 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  /** Record a quota error; each consecutive strike doubles the pause (capped). */
  trip(): number {
    this.strikes += 1;
    const ms = Math.min(this.baseMs * 2 ** (this.strikes - 1), this.maxMs);
    this.until = this.now() + ms;
    return ms;
  }

  /** A successful call resets the backoff. */
  reset(): void {
    this.strikes = 0;
    this.until = 0;
  }

  isActive(): boolean {
    return this.now() < this.until;
  }

  remainingMs(): number {
    return Math.max(0, this.until - this.now());
  }
}
