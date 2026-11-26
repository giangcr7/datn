import {
  aggregateRisk,
  computeHealthScore,
  detectActorVelocityBursts,
  detectDuplicateIdentities,
  detectGpaStatisticalOutliers,
  evaluateAcademicRules,
  evaluateBehavioralRules,
  isOffHoursVietnam,
  makeCandidate,
  severityForScore,
} from './anomaly-engine';

describe('anomaly engine v2', () => {
  it('maps scores to explainable severity levels', () => {
    expect(severityForScore(0)).toBe('LOW');
    expect(severityForScore(40)).toBe('MEDIUM');
    expect(severityForScore(65)).toBe('HIGH');
    expect(severityForScore(85)).toBe('CRITICAL');
    expect(
      makeCandidate({
        diplomaId: 'diploma-1',
        type: 'TEST',
        riskScore: 140,
        source: 'AI_RULES',
        evidence: {},
      }).riskScore,
    ).toBe(100);
  });

  it('aggregates signals using Noisy-OR with multi-pillar synergy without hiding evidence', () => {
    const aggregate = aggregateRisk('diploma-1', [
      makeCandidate({
        diplomaId: 'diploma-1',
        type: 'ANCHOR_PENDING_TOO_LONG',
        riskScore: 65,
        source: 'AI_RULES',
        evidence: { pendingHours: 48 },
      }),
      makeCandidate({
        diplomaId: 'diploma-1',
        type: 'OFF_HOURS_SENSITIVE_ACTIVITY',
        riskScore: 48,
        source: 'AI_RULES',
        evidence: { vnHour: 2 },
      }),
    ]);
    // Noisy-OR: 1 - (1 - 0.65)*(1 - 0.48) = 0.818 -> 81.8 + 8 (2 categories) = 90
    expect(aggregate).toMatchObject({
      type: 'ANOMALY_RISK',
      riskScore: 90,
      severity: 'CRITICAL',
    });
    expect(aggregate?.evidence).toMatchObject({
      signalCount: 2,
      categoryCount: 2,
      scoringModel: 'noisy-or-synergy-v2',
    });
  });

  it('detects academic & PKI operational errors', () => {
    const signals = evaluateAcademicRules({
      diplomaId: 'd-acad',
      status: 'ACTIVE',
      issuedOn: new Date('2025-05-01T00:00:00Z'),
      graduationYear: 2026,
      gpa: 2.6,
      gpaScale: 4,
      classification: 'EXCELLENT',
      dateOfBirth: new Date('2012-01-01T00:00:00Z'),
      decisionSignedOn: new Date('2025-06-01T00:00:00Z'),
      hasCompletedSignedPdf: false,
      expiredPdfSignatures: [
        {
          signerName: 'Hieu truong',
          signedAt: '2025-05-01T00:00:00Z',
          validTo: '2025-01-01T00:00:00Z',
        },
      ],
      now: new Date('2026-06-01T00:00:00Z'),
    });
    const types = signals.map((s) => s.type);
    expect(types).toContain('GPA_CLASSIFICATION_MISMATCH');
    expect(types).toContain('CHRONOLOGY_CONFLICT');
    expect(types).toContain('SUSPICIOUS_GRADUATION_AGE');
    expect(types).toContain('MISSING_OFFICIAL_SIGNATURE_OR_PDF');
  });

  it('detects behavioral and governance anomalies in Vietnam timezone', () => {
    // 16:30 UTC = 23:30 VN time (off-hours)
    const approvedAt = new Date('2026-05-10T16:30:00Z');
    const revokedAt = new Date('2026-05-10T17:30:00Z');
    expect(isOffHoursVietnam(approvedAt)).toBe(true);
    expect(isOffHoursVietnam(new Date('2026-05-10T03:00:00Z'))).toBe(false); // 10:00 VN

    const signals = evaluateBehavioralRules({
      diplomaId: 'd-behav',
      requestedById: 'actor-1',
      approvedById: 'actor-1',
      approvedAt,
      revokedAt,
      revokedReason: 'Nhap nham',
      changeRequestCount: 2,
      rejectedEventCount: 1,
      distinctStaffCount: 3,
    });
    const types = signals.map((s) => s.type);
    expect(types).toContain('SELF_APPROVAL_CONFLICT');
    expect(types).toContain('OFF_HOURS_SENSITIVE_ACTIVITY');
    expect(types).toContain('RAPID_REVOCATION_AFTER_ISSUE');
    expect(types).toContain('FREQUENT_CHANGE_REQUESTS');
  });

  it('detects statistical GPA outliers via Z-score', () => {
    const cohort = [
      { diplomaId: 'd1', programId: 'p1', graduationYear: 2026, gpa: 3.2, gpaScale: 4 },
      { diplomaId: 'd2', programId: 'p1', graduationYear: 2026, gpa: 3.3, gpaScale: 4 },
      { diplomaId: 'd3', programId: 'p1', graduationYear: 2026, gpa: 3.1, gpaScale: 4 },
      { diplomaId: 'd4', programId: 'p1', graduationYear: 2026, gpa: 3.25, gpaScale: 4 },
      { diplomaId: 'd5', programId: 'p1', graduationYear: 2026, gpa: 3.15, gpaScale: 4 },
      { diplomaId: 'd6', programId: 'p1', graduationYear: 2026, gpa: 3.22, gpaScale: 4 },
      { diplomaId: 'd7', programId: 'p1', graduationYear: 2026, gpa: 3.18, gpaScale: 4 },
      { diplomaId: 'd8', programId: 'p1', graduationYear: 2026, gpa: 3.28, gpaScale: 4 },
      { diplomaId: 'd-outlier', programId: 'p1', graduationYear: 2026, gpa: 0.35, gpaScale: 4 },
    ];
    const outliers = detectGpaStatisticalOutliers(cohort);
    expect(outliers).toHaveLength(1);
    expect(outliers[0].diplomaId).toBe('d-outlier');
    expect(outliers[0].type).toBe('GPA_STATISTICAL_OUTLIER');
  });

  it('detects actor velocity bursts and duplicate identities across student codes', () => {
    const events = Array.from({ length: 9 }, (_, i) => ({
      diplomaId: `d-${i}`,
      actorId: 'staff-99',
      eventType: 'REVOKED',
      createdAt: new Date(`2026-05-10T10:0${i}:00Z`),
    }));
    const bursts = detectActorVelocityBursts(events, 8);
    expect(bursts).toHaveLength(9);
    expect(bursts[0].type).toBe('HIGH_VELOCITY_ACTOR_BURST');

    const duplicates = detectDuplicateIdentities([
      {
        diplomaId: 'dup-1',
        studentId: 'stu-1',
        studentCode: 'SV001',
        fullName: '  Nguyễn   Văn A ',
        dateOfBirth: new Date('2003-04-15'),
        programId: 'prog-1',
        graduationYear: 2025,
      },
      {
        diplomaId: 'dup-2',
        studentId: 'stu-2',
        studentCode: 'SV999',
        fullName: 'nguyễn văn a',
        dateOfBirth: new Date('2003-04-15'),
        programId: 'prog-1',
        graduationYear: 2025,
      },
    ]);
    expect(duplicates).toHaveLength(2);
    expect(duplicates[0].type).toBe('DUPLICATE_IDENTITY_PATTERN');
  });

  it('computes operational health score accurately', () => {
    expect(
      computeHealthScore({ critical: 0, high: 0, medium: 0, low: 0 }),
    ).toEqual({ score: 100, status: 'HEALTHY' });
    expect(
      computeHealthScore({ critical: 1, high: 2, medium: 1, low: 0 }).status,
    ).toBe('CRITICAL');
  });
});
