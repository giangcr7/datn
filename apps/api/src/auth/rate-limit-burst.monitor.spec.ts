import { RateLimitBurstMonitor } from './rate-limit-burst.monitor';

describe('RateLimitBurstMonitor', () => {
  it('escalates once threshold is reached and respects cooldown', () => {
    const monitor = new RateLimitBurstMonitor({
      threshold: 3,
      windowMs: 60_000,
      cooldownMs: 30_000,
    });
    const base = 1_700_000_000_000;

    expect(monitor.record('1.2.3.4::a@test.com', base).escalated).toBe(false);
    expect(monitor.record('1.2.3.4::a@test.com', base + 1000).escalated).toBe(
      false,
    );

    const third = monitor.record('1.2.3.4::a@test.com', base + 2000);
    expect(third.escalated).toBe(true);
    expect(third.count).toBe(3);

    // Within cooldown: should not re-alert
    const fourth = monitor.record('1.2.3.4::a@test.com', base + 5000);
    expect(fourth.escalated).toBe(false);
    expect(fourth.count).toBe(4);

    // After cooldown: should escalate again if still above threshold
    const afterCooldown = monitor.record('1.2.3.4::a@test.com', base + 35_000);
    expect(afterCooldown.escalated).toBe(true);
  });

  it('expires old hits outside the sliding window', () => {
    const monitor = new RateLimitBurstMonitor({
      threshold: 3,
      windowMs: 10_000,
      cooldownMs: 10_000,
    });
    const base = 1_700_000_000_000;

    monitor.record('ip::u', base);
    monitor.record('ip::u', base + 1000);

    // 15 seconds later, previous 2 hits have expired
    const result = monitor.record('ip::u', base + 15_000);
    expect(result.count).toBe(1);
    expect(result.escalated).toBe(false);
  });
});
