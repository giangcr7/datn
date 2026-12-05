export interface RateLimitBurstConfig {
  threshold: number;
  windowMs: number;
  cooldownMs: number;
}

export interface RateLimitBurstResult {
  escalated: boolean;
  count: number;
  threshold: number;
  windowSeconds: number;
  key: string;
}

export class RateLimitBurstMonitor {
  private readonly hits = new Map<string, number[]>();
  private readonly lastAlertAt = new Map<string, number>();

  constructor(private readonly config?: Partial<RateLimitBurstConfig>) {}

  private resolveConfig(): RateLimitBurstConfig {
    const envThreshold = Number(process.env.SECURITY_BURST_429_THRESHOLD || 20);
    const envWindowMin = Number(process.env.SECURITY_BURST_WINDOW_MINUTES || 5);
    const envCooldownMin = Number(
      process.env.SECURITY_BURST_COOLDOWN_MINUTES || 5,
    );
    const threshold = Math.max(
      2,
      Math.floor(
        this.config?.threshold ??
          (Number.isFinite(envThreshold) ? envThreshold : 20),
      ),
    );
    const windowMs = Math.max(
      10_000,
      Math.floor(
        this.config?.windowMs ??
          (Number.isFinite(envWindowMin) ? envWindowMin * 60_000 : 300_000),
      ),
    );
    const cooldownMs = Math.max(
      10_000,
      Math.floor(
        this.config?.cooldownMs ??
          (Number.isFinite(envCooldownMin) ? envCooldownMin * 60_000 : 300_000),
      ),
    );
    return { threshold, windowMs, cooldownMs };
  }

  record(key: string, now = Date.now()): RateLimitBurstResult {
    const { threshold, windowMs, cooldownMs } = this.resolveConfig();
    const cutoff = now - windowMs;
    const recent = (this.hits.get(key) ?? []).filter((ts) => ts >= cutoff);
    recent.push(now);
    this.hits.set(key, recent);

    // Opportunistic cleanup to keep map bounded
    if (this.hits.size > 5000) {
      for (const [k, list] of this.hits.entries()) {
        const filtered = list.filter((ts) => ts >= cutoff);
        if (filtered.length === 0) this.hits.delete(k);
        else this.hits.set(k, filtered);
      }
    }

    const lastSent = this.lastAlertAt.get(key) ?? 0;
    const escalated =
      recent.length >= threshold && now - lastSent >= cooldownMs;
    if (escalated) {
      this.lastAlertAt.set(key, now);
    }

    return {
      escalated,
      count: recent.length,
      threshold,
      windowSeconds: Math.ceil(windowMs / 1000),
      key,
    };
  }
}
