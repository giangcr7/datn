/* eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unnecessary-type-assertion */
import { writeFileSync } from 'node:fs';
import { payloadHash } from '../database/diploma-hash';
import { ANOMALY_RULE_CATALOG } from './anomaly-engine';
import { IntegrityService } from './integrity.service';

/**
 * Seeded-fault evaluation of the anomaly rules. Runs the real IntegrityService on
 * synthetic diplomas held in memory: clean records, labelled faults (including
 * faults deliberately placed outside what a rule can see) and legitimate but
 * unusual records. No database, ledger or real student data is used.
 *
 * Set ANOMALY_EVAL_OUT=<file> to write the confusion counts as JSON.
 */
const CLEAN = 400;
const FAULTS_PER_RULE = 10;
const RULES = Object.keys(ANOMALY_RULE_CATALOG).filter(
  (type) => type !== 'ANOMALY_RISK',
);
const DAY = 86400000;

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = seeded(20261230);
const normal = (mean: number, deviation: number) =>
  mean +
  deviation *
    Math.sqrt(-2 * Math.log(1 - random())) *
    Math.cos(2 * Math.PI * random());

function classify(gpa: number) {
  if (gpa >= 3.6) return 'EXCELLENT';
  if (gpa >= 3.2) return 'VERY_GOOD';
  if (gpa >= 2.5) return 'GOOD';
  return 'AVERAGE_GOOD';
}

// Only Date is frozen (11:00 Vietnam time), so the result does not depend on when
// the suite runs: some faults are placed one hour before now.
jest.useFakeTimers({
  now: new Date('2026-12-30T04:00:00Z'),
  doNotFake: [
    'hrtime',
    'nextTick',
    'performance',
    'queueMicrotask',
    'setImmediate',
    'clearImmediate',
    'setInterval',
    'clearInterval',
    'setTimeout',
    'clearTimeout',
  ],
});
afterAll(() => jest.useRealTimers());

// 09:00 Vietnam time, a few days ago: inside the scan window and office hours.
const today = new Date();
const morning = new Date(
  Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate(), 2) -
    3 * DAY,
);
let sequence = 0;
const records: any[] = [];
const labels = new Map<string, Set<string>>();
const chain = new Map<string, { payloadHash: string; isRevoked: boolean }>();

function record() {
  const id = `d-${String(++sequence).padStart(4, '0')}`;
  const gpa = Number(
    Math.min(3.98, Math.max(2.05, normal(2.95, 0.33))).toFixed(2),
  );
  const payload = { fullName: `Sinh vien ${id}`, soHieu: id };
  const item = {
    id,
    status: 'ACTIVE',
    workflowStatus: 'APPROVED',
    currentVersion: 1,
    issuedOn: new Date('2026-07-15'),
    requestedById: 'staff-a',
    approvedById: 'staff-b',
    approvedAt: new Date(morning),
    revokedAt: null as Date | null,
    revokedReason: null as string | null,
    updatedAt: new Date(morning),
    graduation: {
      studentId: `s-${id}`,
      programId: `p-${sequence % 6}`,
      graduationYear: 2026,
      gpa,
      gpaScale: 4,
      classification: classify(gpa),
      decision: { signedOn: new Date('2026-07-01') },
      student: {
        studentCode: `sv-${id}`,
        fullName: payload.fullName,
        dateOfBirth: new Date(
          Date.UTC(2004, sequence % 12, 1 + (sequence % 27)),
        ),
      },
    },
    versions: [
      {
        version: 1,
        schemaVersion: 'diploma-v1',
        payload,
        payloadHash: payloadHash(payload as any),
        anchors: [
          {
            eventType: 'ISSUE',
            status: 'COMMITTED',
            payloadHash: '',
            committedAt: new Date(morning),
            lastError: null as string | null,
          },
        ],
        outboxEvents: [] as any[],
        signedDocument: {
          completedAt: new Date(morning),
          signatures: [
            {
              signerName: 'Signer',
              signedAt: new Date(morning),
              validTo: new Date(morning.getTime() + 300 * DAY),
            },
          ],
        } as any,
      },
    ],
    events: [] as any[],
    _count: { changeRequests: 0 },
  };
  records.push(item);
  labels.set(id, new Set());
  chain.set(id, {
    payloadHash: item.versions[0].payloadHash,
    isRevoked: false,
  });
  return item;
}
type Item = ReturnType<typeof record>;
const event = (
  item: Item,
  eventType: string,
  minutes: number,
  actorId = 'staff-a',
) =>
  item.events.push({
    eventType,
    actorId,
    createdAt: new Date(item.approvedAt.getTime() + minutes * 60000),
  });

const faults: Record<string, (item: Item, index: number) => Item | void> = {
  HASH_MISMATCH: (item) => {
    (item.versions[0].payload as any).fullName += ' (sua)';
  },
  REVOKED_MISMATCH: (item) => {
    chain.get(item.id)!.isRevoked = true;
  },
  OUTBOX_RETRY_EXHAUSTED: (item) => {
    item.versions[0].outboxEvents.push({
      eventType: 'ISSUE',
      status: 'FAILED',
      attempts: 10,
      lastError: 'timeout',
    });
  },
  ANCHOR_PENDING_TOO_LONG: (item) => {
    item.versions[0].anchors[0].status = 'QUEUED';
  },
  ANCHOR_NOT_COMMITTED: (item) => {
    item.versions[0].anchors[0].status = 'QUEUED';
    item.approvedAt = new Date(Date.now() - 3600000);
  },
  ANCHOR_FAILURE_PATTERN: (item) => {
    item.versions[0].anchors.push({
      eventType: 'REVOKE',
      status: 'FAILED',
      payloadHash: '',
      committedAt: null as any,
      lastError: 'endorsement failed',
    });
  },
  MULTIPLE_ACTIVE_DIPLOMAS: (item) => {
    const twin = record();
    twin.graduation.studentId = item.graduation.studentId;
    twin.graduation.student = item.graduation.student;
    return twin;
  },
  DUPLICATE_IDENTITY_PATTERN: (item, index) => {
    const twin = record();
    twin.graduation.programId = item.graduation.programId;
    twin.graduation.student = {
      ...item.graduation.student,
      studentCode: twin.graduation.student.studentCode,
      // Two of ten pairs differ by one typed character, which exact match misses.
      fullName: item.graduation.student.fullName + (index < 2 ? 'h' : ''),
    };
    return twin;
  },
  GPA_CLASSIFICATION_MISMATCH: (item, index) => {
    // Two of ten are one level too low: tolerated by the rule as a downgrade.
    item.graduation.gpa = index < 2 ? 3.3 : 2.7;
    item.graduation.classification =
      index < 2 ? 'GOOD' : index % 2 ? 'VERY_GOOD' : 'EXCELLENT';
  },
  CHRONOLOGY_CONFLICT: (item, index) => {
    // Two of ten are wrong by days but still plausible, so no rule can tell.
    item.issuedOn = new Date(
      index < 2 ? '2026-07-05' : index % 2 ? '2026-06-20' : '2025-07-15',
    );
  },
  SUSPICIOUS_GRADUATION_AGE: (item, index) => {
    // Two of ten birth years are wrong by three years: still a plausible age.
    const year = index < 2 ? 2001 : index % 2 ? 2024 : 1940;
    item.graduation.student.dateOfBirth = new Date(Date.UTC(year, 4, 5));
  },
  GPA_STATISTICAL_OUTLIER: (item, index) => {
    // Digit slips: 0.3x is far from the cohort, 2.2x is not.
    item.graduation.gpa = index < 2 ? 2.25 : 0.35;
    item.graduation.classification = index < 2 ? 'AVERAGE_GOOD' : 'AVERAGE';
  },
  MISSING_OFFICIAL_SIGNATURE_OR_PDF: (item, index) => {
    if (index % 2) item.versions[0].signedDocument = null;
    else
      item.versions[0].signedDocument.signatures[0].validTo = new Date(
        morning.getTime() - DAY,
      );
  },
  SELF_APPROVAL_CONFLICT: (item) => {
    item.requestedById = item.approvedById;
  },
  HIGH_VELOCITY_ACTOR_BURST: (item) => {
    event(item, 'REOPENED', 1, 'staff-burst');
  },
  OFF_HOURS_SENSITIVE_ACTIVITY: (item) => {
    item.approvedAt = new Date(morning.getTime() - 8 * 3600000);
  },
  RAPID_REVOCATION_AFTER_ISSUE: (item, index) => {
    item.status = 'REVOKED';
    item.revokedAt = new Date(
      item.approvedAt.getTime() + (index + 1) * 1800000,
    );
    chain.get(item.id)!.isRevoked = true;
  },
  POST_APPROVAL_MUTATION: (item) => {
    event(item, 'REVIEWED_PRINT_DATA', 30, `staff-${item.id}`);
  },
  FREQUENT_CHANGE_REQUESTS: (item, index) => {
    item._count.changeRequests = 2 + (index % 2);
  },
  VERSION_CHURN: (item, index) => {
    item.currentVersion = 3 + (index % 3);
  },
};
// A burst of REOPENED is also, by definition, a change after approval.
const implied: Record<string, string[]> = {
  HIGH_VELOCITY_ACTOR_BURST: ['POST_APPROVAL_MUTATION'],
};

function build() {
  for (let i = 0; i < CLEAN; i++) record();
  for (const type of RULES)
    for (let i = 0; i < FAULTS_PER_RULE; i++) {
      const item = record();
      const twin = faults[type](item, i);
      for (const target of [item, twin].filter(Boolean) as Item[])
        for (const label of [type, ...(implied[type] || [])])
          labels.get(target.id)!.add(label);
    }
  // Legitimate but unusual: unlabelled, so any alert here is a false positive.
  for (let i = 0; i < 5; i++) {
    const first = record();
    const second = record(); // second degree in another program
    second.graduation.studentId = first.graduation.studentId;
    second.graduation.student = first.graduation.student;
    second.graduation.programId = 'p-second';
    const evening = record(); // planned late-night issuance
    evening.approvedAt = new Date(morning.getTime() - 9 * 3600000);
    const downgraded = record(); // one-level downgrade under regulations
    downgraded.graduation.gpa = 3.65;
    downgraded.graduation.classification = 'VERY_GOOD';
    const mature = record(); // mature student
    mature.graduation.student.dateOfBirth = new Date('1966-03-02');
  }
}

describe('seeded-fault evaluation of anomaly rules', () => {
  it('reports detection, misses and false alarms per rule', async () => {
    build();
    expect(Object.keys(faults).sort()).toEqual([...RULES].sort());
    const raised: { diplomaId: string; type: string }[] = [];
    const database = {
      diploma: {
        findMany: jest.fn(({ where, include }: any) =>
          Promise.resolve(
            where.status === 'ACTIVE' && !where.OR && !include
              ? records.filter((item) => item.status === 'ACTIVE')
              : records,
          ),
        ),
      },
      accountMembership: { count: jest.fn() },
      integrityAlert: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(({ data }: any) => {
          raised.push({ diplomaId: data.diplomaId, type: data.type });
          return Promise.resolve(data);
        }),
      },
    };
    const fabric = {
      enabled: true,
      execute: jest.fn((_action: string, _name: string, id: string) =>
        Promise.resolve({ result: chain.get(id) }),
      ),
    };
    const service = new IntegrityService(database as any, fabric as any);
    await service.runAnomalyScan(30, 1000);
    await service.checkIncremental(0, 500);

    const found = new Map<string, Set<string>>();
    for (const alert of raised)
      if (alert.type !== 'ANOMALY_RISK')
        found.set(
          alert.diplomaId,
          (found.get(alert.diplomaId) || new Set()).add(alert.type),
        );
    const rows = RULES.map((type) => {
      let detected = 0;
      let missed = 0;
      let falseAlarm = 0;
      for (const item of records) {
        const expected = labels.get(item.id)!.has(type);
        const actual = !!found.get(item.id)?.has(type);
        if (expected && actual) detected++;
        else if (expected) missed++;
        else if (actual) falseAlarm++;
      }
      return {
        type,
        injected: detected + missed,
        detected,
        missed,
        falseAlarm,
      };
    });
    const total = rows.reduce(
      (sum, row) => ({
        injected: sum.injected + row.injected,
        detected: sum.detected + row.detected,
        missed: sum.missed + row.missed,
        falseAlarm: sum.falseAlarm + row.falseAlarm,
      }),
      { injected: 0, detected: 0, missed: 0, falseAlarm: 0 },
    );
    const summary = {
      records: records.length,
      rules: RULES.length,
      ...total,
      precision: total.detected / (total.detected + total.falseAlarm),
      recall: total.detected / total.injected,
      rows,
    };
    if (process.env.ANOMALY_EVAL_OUT)
      writeFileSync(
        process.env.ANOMALY_EVAL_OUT,
        JSON.stringify(summary, null, 2),
      );
    expect(RULES).toHaveLength(20);
    for (const row of rows) expect(row.detected).toBeGreaterThan(0);
    expect(summary.recall).toBeGreaterThan(0.9);
    expect(summary.precision).toBeGreaterThan(0.85);
  });
});
