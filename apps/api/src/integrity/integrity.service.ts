import {
  Injectable,
  Logger,
  ForbiddenException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DatabaseService } from '../database/database.service';
import { FabricService } from '../fabric/fabric.service';
import { Prisma } from '../generated/prisma/client';
import { diplomaInclude } from '../database/diploma-projection';
import { jsonData } from '../database/data-utils';
import {
  HASH_SCHEMA_VERSION,
  payloadHash,
  legacyHash,
} from '../database/diploma-hash';
import { OUTBOX_MAX_ATTEMPTS } from '../outbox/outbox-policy';
import type { AuthActor } from '../auth/auth-actor';
import {
  aggregateRisk,
  ANOMALY_CATEGORY_META,
  ANOMALY_RULE_CATALOG,
  ANOMALY_RULE_VERSION,
  computeHealthScore,
  detectActorVelocityBursts,
  detectDuplicateIdentities,
  detectGpaStatisticalOutliers,
  evaluateAcademicRules,
  evaluateBehavioralRules,
  getRuleDefinition,
  makeCandidate,
  type ActorEventSample,
  type AnomalyCandidate,
  type AnomalyCategory,
  type GpaCohortRecord,
} from './anomaly-engine';

const ANCHOR_GRACE_MS = 24 * 60 * 60 * 1000;
const MAX_SCAN_LIMIT = 1000;
const MAX_ACTIVE_DUPLICATE_SCAN = 5000;
const MUTATION_AFTER_APPROVAL = new Set([
  'REOPENED',
  'REVIEWED_PRINT_DATA',
  'CORRECTION_REQUESTED',
  'REPLACEMENT_REQUESTED',
]);

type AnomalyDiploma = {
  id: string;
  status: string;
  workflowStatus: string;
  currentVersion: number;
  issuedOn: Date | null;
  requestedById: string | null;
  approvedById: string | null;
  approvedAt: Date | null;
  revokedAt: Date | null;
  revokedReason: string | null;
  updatedAt: Date;
  graduation: {
    studentId: string;
    programId: string;
    graduationYear: number;
    gpa: Prisma.Decimal | null;
    gpaScale: number;
    classification: string | null;
    decision: { signedOn: Date | null } | null;
    student: {
      studentCode: string;
      fullName: string;
      dateOfBirth: Date | null;
    };
  };
  versions: Array<{
    version: number;
    schemaVersion: string;
    payload: unknown;
    payloadHash: string;
    anchors: Array<{
      eventType: string;
      status: string;
      payloadHash: string;
      committedAt: Date | null;
      lastError: string | null;
    }>;
    outboxEvents: Array<{
      eventType: string;
      status: string;
      attempts: number;
      lastError: string | null;
    }>;
    signedDocument: {
      completedAt: Date | null;
      signatures: Array<{
        signerName: string;
        signedAt: Date;
        validTo: Date;
      }>;
    } | null;
  }>;
  events: Array<{
    eventType: string;
    actorId: string | null;
    createdAt: Date;
  }>;
  _count: {
    changeRequests: number;
  };
};

type ActiveDiploma = {
  id: string;
  graduation: {
    studentId: string;
    programId: string;
    graduationYear: number;
    student: {
      studentCode: string;
      fullName: string;
      dateOfBirth: Date | null;
    };
  };
};

@Injectable()
export class IntegrityService {
  private readonly logger = new Logger(IntegrityService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly fabric: FabricService,
  ) {}

  @Cron('0 2 * * *', { timeZone: 'Asia/Ho_Chi_Minh' })
  async runDailyCheck() {
    if (this.fabric.enabled) {
      let cursor: string | undefined;
      do {
        const result = await this.checkIncremental(0, 100, undefined, cursor);
        cursor = result.nextCursor;
      } while (cursor);
    }
    await this.runAnomalyScan(7, 500);
  }

  async debugCount() {
    return {
      total: await this.database.diploma.count(),
      onChain: await this.database.blockchainAnchor.count({
        where: { eventType: 'ISSUE', status: 'COMMITTED' },
      }),
    };
  }

  private assertActor(actor?: AuthActor) {
    if (actor && !['admin', 'university'].includes(actor.role))
      throw new ForbiddenException();
  }

  private scopeForActor(actor?: AuthActor): Prisma.DiplomaWhereInput {
    this.assertActor(actor);
    if (!actor) return {};
    return {
      institutionId: actor.institutionId,
      ...(actor.role === 'admin' ? {} : { campusId: actor.campusId }),
    };
  }

  private boundedDays(days: number, fallback: number) {
    return Number.isFinite(days) && days >= 0
      ? Math.min(90, Math.floor(days))
      : fallback;
  }

  private boundedLimit(limit: number) {
    return Number.isFinite(limit)
      ? Math.max(1, Math.min(MAX_SCAN_LIMIT, Math.floor(limit)))
      : 500;
  }

  private async persistCandidate(
    candidate: AnomalyCandidate,
    lastSeenAt = new Date(),
  ) {
    const existing = await this.database.integrityAlert.findFirst({
      where: {
        diplomaId: candidate.diplomaId,
        type: candidate.type,
        resolvedAt: null,
      },
    });
    const enrichedEvidence = {
      ...candidate.evidence,
      category: candidate.category,
      confidence: candidate.confidence,
    };
    const data = {
      riskScore: candidate.riskScore,
      severity: candidate.severity,
      ruleVersion: candidate.ruleVersion,
      source: candidate.source,
      evidence: jsonData(enrichedEvidence),
      databaseHash: candidate.databaseHash ?? null,
      fabricHash: candidate.fabricHash ?? null,
      lastSeenAt,
    };
    if (existing) {
      return {
        record: await this.database.integrityAlert.update({
          where: { id: existing.id },
          data,
        }),
        created: false,
      };
    }
    return {
      record: await this.database.integrityAlert.create({
        data: { diplomaId: candidate.diplomaId, type: candidate.type, ...data },
      }),
      created: true,
    };
  }

  async checkIncremental(
    days = 1,
    limit = 50,
    actor?: AuthActor,
    cursor?: string,
  ) {
    const scope = this.scopeForActor(actor);
    const where: Prisma.DiplomaWhereInput = {
      ...scope,
      versions: {
        some: {
          anchors: { some: { eventType: 'ISSUE', status: 'COMMITTED' } },
        },
      },
      ...(days > 0
        ? { updatedAt: { gte: new Date(Date.now() - days * 86400000) } }
        : {}),
    };
    const take = Math.max(1, Math.min(500, limit));
    const diplomas = await this.database.diploma.findMany({
      where,
      include: diplomaInclude,
      orderBy: { id: 'asc' },
      take,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const alerts: unknown[] = [];
    let checked = 0;
    let unavailable = 0;
    for (const diploma of diplomas) {
      const version = diploma.versions[0];
      if (!version) continue;
      try {
        const chain = (
          await this.fabric.execute(
            'evaluate',
            version.schemaVersion === HASH_SCHEMA_VERSION
              ? 'QueryDiplomaAnchor'
              : 'QueryCertificate',
            diploma.id,
            ...(version.schemaVersion === HASH_SCHEMA_VERSION
              ? [String(version.version)]
              : []),
          )
        ).result;
        const hash =
          version.schemaVersion === HASH_SCHEMA_VERSION
            ? payloadHash(version.payload)
            : legacyHash(version.payload as Record<string, any>);
        const chainHash = chain.payloadHash || chain.certHash;
        const type =
          hash !== version.payloadHash || hash !== chainHash
            ? 'HASH_MISMATCH'
            : (diploma.status === 'REVOKED') !== !!chain.isRevoked
              ? 'REVOKED_MISMATCH'
              : null;
        checked++;
        if (type) {
          const candidate = makeCandidate({
            diplomaId: diploma.id,
            type,
            riskScore: 100,
            source: 'INTEGRITY',
            ruleVersion: 'integrity-v2',
            databaseHash: hash,
            fabricHash: chainHash,
            evidence: {
              databasePayloadHash: hash,
              storedPayloadHash: version.payloadHash,
              fabricPayloadHash: chainHash,
              chainRevoked: !!chain.isRevoked,
              databaseRevoked: diploma.status === 'REVOKED',
            },
          });
          alerts.push((await this.persistCandidate(candidate)).record);
        }
      } catch {
        unavailable++;
        this.logger.warn(
          'Khong truy van duoc Fabric cho mot ban ghi; khong danh dau gia mao',
        );
      }
    }
    return {
      checked,
      mismatches: alerts.length,
      unavailable,
      alerts,
      nextCursor:
        diplomas.length === take ? diplomas[diplomas.length - 1].id : undefined,
    };
  }

  private diplomaSelect = {
    id: true,
    status: true,
    workflowStatus: true,
    currentVersion: true,
    issuedOn: true,
    requestedById: true,
    approvedById: true,
    approvedAt: true,
    revokedAt: true,
    revokedReason: true,
    updatedAt: true,
    graduation: {
      select: {
        studentId: true,
        programId: true,
        graduationYear: true,
        gpa: true,
        gpaScale: true,
        classification: true,
        decision: { select: { signedOn: true } },
        student: {
          select: { studentCode: true, fullName: true, dateOfBirth: true },
        },
      },
    },
    versions: {
      orderBy: { version: 'desc' as const },
      take: 20,
      select: {
        version: true,
        schemaVersion: true,
        payload: true,
        payloadHash: true,
        anchors: {
          select: {
            eventType: true,
            status: true,
            payloadHash: true,
            committedAt: true,
            lastError: true,
          },
        },
        outboxEvents: {
          select: {
            eventType: true,
            status: true,
            attempts: true,
            lastError: true,
          },
        },
        signedDocument: {
          select: {
            completedAt: true,
            signatures: {
              select: {
                signerName: true,
                signedAt: true,
                validTo: true,
              },
            },
          },
        },
      },
    },
    _count: {
      select: { changeRequests: true },
    },
  };

  private evaluateSingleDiplomaSignals(
    diploma: AnomalyDiploma,
    now: Date,
    boundedDays: number,
    distinctStaffCount: number,
  ): AnomalyCandidate[] {
    const signals: AnomalyCandidate[] = [];
    const version = diploma.versions[0];
    const issueAnchor = version?.anchors.find(
      (anchor) => anchor.eventType === 'ISSUE',
    );

    if (version) {
      const calculatedHash =
        version.schemaVersion === HASH_SCHEMA_VERSION
          ? payloadHash(version.payload)
          : legacyHash(version.payload as Record<string, any>);
      if (calculatedHash !== version.payloadHash) {
        signals.push(
          makeCandidate({
            diplomaId: diploma.id,
            type: 'HASH_MISMATCH',
            riskScore: 100,
            confidence: 1,
            source: 'AI_RULES',
            databaseHash: calculatedHash,
            evidence: {
              calculatedHash,
              storedPayloadHash: version.payloadHash,
              version: version.version,
            },
          }),
        );
      }

      const failedAnchors = version.anchors.filter(
        (anchor) => anchor.status === 'FAILED',
      );
      if (failedAnchors.length > 0) {
        signals.push(
          makeCandidate({
            diplomaId: diploma.id,
            type: 'ANCHOR_FAILURE_PATTERN',
            riskScore: failedAnchors.length >= 2 ? 65 : 55,
            source: 'AI_RULES',
            evidence: {
              version: version.version,
              failedAnchorCount: failedAnchors.length,
              eventTypes: failedAnchors.map((anchor) => anchor.eventType),
              lastErrors: failedAnchors
                .map((anchor) => anchor.lastError)
                .filter(Boolean)
                .slice(0, 3),
            },
          }),
        );
      }

      const exhaustedOutbox = version.outboxEvents.filter(
        (ev) =>
          ev.status === 'FAILED' ||
          (ev.attempts >= OUTBOX_MAX_ATTEMPTS && ev.status !== 'COMPLETED'),
      );
      if (exhaustedOutbox.length > 0) {
        signals.push(
          makeCandidate({
            diplomaId: diploma.id,
            type: 'OUTBOX_RETRY_EXHAUSTED',
            riskScore: 78,
            confidence: 0.96,
            source: 'AI_RULES',
            evidence: {
              version: version.version,
              events: exhaustedOutbox.map((ev) => ({
                eventType: ev.eventType,
                status: ev.status,
                attempts: ev.attempts,
                lastError: ev.lastError,
              })),
            },
          }),
        );
      }
    }

    if (
      ['ACTIVE', 'APPROVED'].includes(diploma.status) ||
      diploma.workflowStatus === 'APPROVED'
    ) {
      const approvedAt = diploma.approvedAt?.getTime() || 0;
      const pendingFor = approvedAt ? now.getTime() - approvedAt : 0;
      if (!issueAnchor || issueAnchor.status !== 'COMMITTED') {
        const delayed = pendingFor >= ANCHOR_GRACE_MS;
        signals.push(
          makeCandidate({
            diplomaId: diploma.id,
            type: delayed ? 'ANCHOR_PENDING_TOO_LONG' : 'ANCHOR_NOT_COMMITTED',
            riskScore: delayed ? 65 : 30,
            source: 'AI_RULES',
            evidence: {
              workflowStatus: diploma.workflowStatus,
              diplomaStatus: diploma.status,
              approvedAt: diploma.approvedAt?.toISOString() || null,
              pendingHours: approvedAt ? Math.round(pendingFor / 3600000) : null,
              anchorStatus: issueAnchor?.status || null,
            },
          }),
        );
      }
    }

    if (diploma.currentVersion >= 3 || diploma.versions.length >= 3) {
      signals.push(
        makeCandidate({
          diplomaId: diploma.id,
          type: 'VERSION_CHURN',
          riskScore: diploma.currentVersion >= 5 ? 42 : 28,
          source: 'AI_RULES',
          evidence: {
            currentVersion: diploma.currentVersion,
            versionsObserved: diploma.versions.length,
            scanDays: boundedDays,
          },
        }),
      );
    }

    const approvedAt = diploma.approvedAt?.getTime();
    const postApprovalEvents = diploma.events.filter(
      (event) =>
        approvedAt &&
        event.createdAt.getTime() > approvedAt &&
        MUTATION_AFTER_APPROVAL.has(event.eventType),
    );
    if (postApprovalEvents.length) {
      signals.push(
        makeCandidate({
          diplomaId: diploma.id,
          type: 'POST_APPROVAL_MUTATION',
          riskScore: postApprovalEvents.length >= 2 ? 62 : 52,
          source: 'AI_RULES',
          evidence: {
            approvedAt: diploma.approvedAt?.toISOString() || null,
            mutationCount: postApprovalEvents.length,
            events: postApprovalEvents.map((event) => ({
              eventType: event.eventType,
              actorId: event.actorId,
              createdAt: event.createdAt.toISOString(),
            })),
          },
        }),
      );
    }

    // Academic & PKI rules
    const signedDoc = version?.signedDocument || null;
    const expiredPdfSignatures = (signedDoc?.signatures || [])
      .filter((sig) => sig.validTo.getTime() < sig.signedAt.getTime())
      .map((sig) => ({
        signerName: sig.signerName,
        signedAt: sig.signedAt.toISOString(),
        validTo: sig.validTo.toISOString(),
      }));

    signals.push(
      ...evaluateAcademicRules({
        diplomaId: diploma.id,
        status: diploma.status,
        issuedOn: diploma.issuedOn,
        graduationYear: diploma.graduation.graduationYear,
        gpa:
          diploma.graduation.gpa !== null
            ? Number(diploma.graduation.gpa)
            : null,
        gpaScale: diploma.graduation.gpaScale,
        classification: diploma.graduation.classification,
        dateOfBirth: diploma.graduation.student.dateOfBirth,
        decisionSignedOn: diploma.graduation.decision?.signedOn || null,
        hasCompletedSignedPdf: !!signedDoc?.completedAt,
        expiredPdfSignatures,
        now,
      }),
    );

    // Behavioral & Governance rules
    const rejectedEventCount = diploma.events.filter(
      (ev) => ev.eventType === 'REJECTED',
    ).length;

    signals.push(
      ...evaluateBehavioralRules({
        diplomaId: diploma.id,
        requestedById: diploma.requestedById,
        approvedById: diploma.approvedById,
        approvedAt: diploma.approvedAt,
        revokedAt: diploma.revokedAt,
        revokedReason: diploma.revokedReason,
        changeRequestCount: diploma._count.changeRequests,
        rejectedEventCount,
        distinctStaffCount,
      }),
    );

    return signals;
  }

  async runAnomalyScan(days = 7, limit = 500, actor?: AuthActor) {
    const scope = this.scopeForActor(actor);
    const boundedDays = this.boundedDays(days, 7);
    const scanLimit = this.boundedLimit(limit);
    const now = new Date();
    const since = new Date(now.getTime() - boundedDays * 86400000);

    const diplomas = (await this.database.diploma.findMany({
      where: {
        ...scope,
        OR: [
          { updatedAt: { gte: since } },
          { status: 'ACTIVE' },
          { workflowStatus: 'APPROVED' },
        ],
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take: scanLimit,
      select: {
        ...this.diplomaSelect,
        events: {
          where: { createdAt: { gte: since } },
          orderBy: { createdAt: 'asc' },
          select: { eventType: true, actorId: true, createdAt: true },
        },
      },
    })) as AnomalyDiploma[];

    const activeDiplomas = (await this.database.diploma.findMany({
      where: { ...scope, status: 'ACTIVE' },
      take: MAX_ACTIVE_DUPLICATE_SCAN,
      select: {
        id: true,
        graduation: {
          select: {
            studentId: true,
            programId: true,
            graduationYear: true,
            student: {
              select: { studentCode: true, fullName: true, dateOfBirth: true },
            },
          },
        },
      },
    })) as ActiveDiploma[];

    const distinctStaffCount = actor?.institutionId
      ? await this.database.accountMembership.count({
          where: {
            active: true,
            role: 'UNIVERSITY',
            campus: { institutionId: actor.institutionId },
          },
        })
      : 2;

    const candidates: AnomalyCandidate[] = [];
    const add = (candidate: AnomalyCandidate) => candidates.push(candidate);

    // 1. Multiple ACTIVE diplomas for the same student
    const activeByStudent = new Map<string, ActiveDiploma[]>();
    for (const diploma of activeDiplomas) {
      const group = activeByStudent.get(diploma.graduation.studentId) || [];
      group.push(diploma);
      activeByStudent.set(diploma.graduation.studentId, group);
    }
    activeByStudent.forEach((group, studentId) => {
      if (group.length < 2) return;
      group.forEach((diploma) =>
        add(
          makeCandidate({
            diplomaId: diploma.id,
            type: 'MULTIPLE_ACTIVE_DIPLOMAS',
            riskScore: 78,
            source: 'AI_RULES',
            evidence: {
              studentId,
              studentCode: diploma.graduation.student.studentCode,
              activeDiplomaIds: group.map((item) => item.id),
              count: group.length,
            },
          }),
        ),
      );
    });

    // 2. Duplicate identity pattern across different studentCodes
    const duplicateIdentityCandidates = detectDuplicateIdentities(
      activeDiplomas.map((d) => ({
        diplomaId: d.id,
        studentId: d.graduation.studentId,
        studentCode: d.graduation.student.studentCode,
        fullName: d.graduation.student.fullName,
        dateOfBirth: d.graduation.student.dateOfBirth,
        programId: d.graduation.programId,
        graduationYear: d.graduation.graduationYear,
      })),
    );
    duplicateIdentityCandidates.forEach(add);

    // 3. Per-diploma rules + gather statistical samples
    const gpaSamples: GpaCohortRecord[] = [];
    const actorEvents: ActorEventSample[] = [];

    for (const diploma of diplomas) {
      const signals = this.evaluateSingleDiplomaSignals(
        diploma,
        now,
        boundedDays,
        distinctStaffCount,
      );
      signals.forEach(add);

      if (diploma.graduation.gpa !== null) {
        gpaSamples.push({
          diplomaId: diploma.id,
          programId: diploma.graduation.programId,
          graduationYear: diploma.graduation.graduationYear,
          gpa: Number(diploma.graduation.gpa),
          gpaScale: diploma.graduation.gpaScale,
        });
      }
      for (const ev of diploma.events) {
        if (ev.actorId) {
          actorEvents.push({
            diplomaId: diploma.id,
            actorId: ev.actorId,
            eventType: ev.eventType,
            createdAt: ev.createdAt,
          });
        }
      }
    }

    // 4. Statistical AI detectors (Z-score GPA outliers & actor velocity bursts)
    detectGpaStatisticalOutliers(gpaSamples).forEach(add);
    detectActorVelocityBursts(actorEvents).forEach(add);

    // 5. Probabilistic Noisy-OR + Multi-pillar risk aggregation per diploma
    const signalsByDiploma = new Map<string, AnomalyCandidate[]>();
    candidates.forEach((candidate) => {
      const signals = signalsByDiploma.get(candidate.diplomaId) || [];
      signals.push(candidate);
      signalsByDiploma.set(candidate.diplomaId, signals);
    });
    signalsByDiploma.forEach((signals, diplomaId) => {
      const aggregate = aggregateRisk(diplomaId, signals);
      if (aggregate) candidates.push(aggregate);
    });

    // 6. Persist active candidates
    const persisted: unknown[] = [];
    let created = 0;
    const activeKeysByDiploma = new Map<string, Set<string>>();
    for (const candidate of candidates) {
      const set = activeKeysByDiploma.get(candidate.diplomaId) || new Set();
      set.add(candidate.type);
      activeKeysByDiploma.set(candidate.diplomaId, set);
      const result = await this.persistCandidate(candidate, now);
      persisted.push(result.record);
      if (result.created) created++;
    }

    // 7. Auto-resolve stale open AI_RULES alerts on scanned diplomas whose condition disappeared
    const scannedIds = diplomas.map((d) => d.id);
    let autoResolved = 0;
    if (scannedIds.length > 0) {
      const existingOpen = await this.database.integrityAlert.findMany({
        where: {
          diplomaId: { in: scannedIds },
          source: 'AI_RULES',
          resolvedAt: null,
        },
        select: { id: true, diplomaId: true, type: true },
      });
      const staleIds = existingOpen
        .filter((alert) => {
          const stillActive = activeKeysByDiploma
            .get(alert.diplomaId)
            ?.has(alert.type);
          return !stillActive;
        })
        .map((alert) => alert.id);

      if (staleIds.length > 0) {
        const update = await this.database.integrityAlert.updateMany({
          where: { id: { in: staleIds }, resolvedAt: null },
          data: {
            resolvedAt: now,
            note: '[Tự động đóng bởi AI Scan] Tín hiệu bất thường không còn tồn tại sau lần quét mới nhất.',
          },
        });
        autoResolved = update.count;
      }
    }

    const byCategory: Record<AnomalyCategory, number> = {
      INTEGRITY: 0,
      ACADEMIC_DATA: 0,
      BEHAVIOR: 0,
      WORKFLOW: 0,
    };
    candidates
      .filter((c) => c.type !== 'ANOMALY_RISK')
      .forEach((c) => {
        byCategory[c.category] = (byCategory[c.category] || 0) + 1;
      });

    return {
      scanned: diplomas.length,
      candidates: candidates.length,
      created,
      refreshed: candidates.length - created,
      autoResolved,
      byCategory,
      alerts: persisted,
      ruleVersion: ANOMALY_RULE_VERSION,
      since: since.toISOString(),
      generatedAt: now.toISOString(),
    };
  }

  /**
   * Real-time pre-flight / on-demand AI risk assessment for a single diploma.
   * Read-only: does not mutate integrity_alerts.
   */
  async assessDiplomaRisk(diplomaId: string, actor?: AuthActor) {
    const scope = this.scopeForActor(actor);
    const diploma = (await this.database.diploma.findFirst({
      where: { id: diplomaId, ...scope },
      select: {
        ...this.diplomaSelect,
        events: {
          orderBy: { createdAt: 'asc' },
          take: 50,
          select: { eventType: true, actorId: true, createdAt: true },
        },
      },
    })) as AnomalyDiploma | null;

    if (!diploma) throw new NotFoundException('Không tìm thấy văn bằng');

    const now = new Date();
    const distinctStaffCount = actor?.institutionId
      ? await this.database.accountMembership.count({
          where: {
            active: true,
            role: 'UNIVERSITY',
            campus: { institutionId: actor.institutionId },
          },
        })
      : 2;

    const signals = this.evaluateSingleDiplomaSignals(
      diploma,
      now,
      30,
      distinctStaffCount,
    );
    const aggregate = aggregateRisk(diploma.id, signals);

    return {
      diplomaId: diploma.id,
      riskScore: aggregate?.riskScore ?? 0,
      severity: aggregate?.severity ?? 'LOW',
      signalCount: signals.length,
      signals: signals.map((s) => ({
        ...s,
        meta: getRuleDefinition(s.type),
      })),
      ruleVersion: ANOMALY_RULE_VERSION,
      checkedAt: now.toISOString(),
    };
  }

  private alertScope(actor?: AuthActor): Prisma.IntegrityAlertWhereInput {
    const scope = this.scopeForActor(actor);
    return actor ? { diploma: scope } : {};
  }

  private alertInclude = {
    diploma: {
      select: {
        id: true,
        certificateNo: true,
        registryNo: true,
        status: true,
        workflowStatus: true,
        graduation: {
          select: {
            graduationYear: true,
            gpa: true,
            gpaScale: true,
            classification: true,
            program: { select: { name: true, code: true } },
            student: { select: { studentCode: true, fullName: true } },
          },
        },
      },
    },
    resolvedBy: {
      select: { displayName: true, email: true },
    },
  } satisfies Prisma.IntegrityAlertInclude;

  async getAlerts(
    resolved = false,
    actor?: AuthActor,
    options: {
      source?: string;
      severity?: string;
      type?: string;
      search?: string;
      limit?: number;
    } = {},
  ) {
    const requestedLimit = options.limit;
    const take = Number.isFinite(requestedLimit)
      ? Math.max(1, Math.min(200, Math.floor(requestedLimit as number)))
      : 100;
    const trimmedSearch = options.search?.trim();
    const searchFilter: Prisma.IntegrityAlertWhereInput = trimmedSearch
      ? {
          OR: [
            {
              diploma: {
                certificateNo: { contains: trimmedSearch, mode: 'insensitive' },
              },
            },
            {
              diploma: {
                registryNo: { contains: trimmedSearch, mode: 'insensitive' },
              },
            },
            {
              diploma: {
                graduation: {
                  student: {
                    fullName: { contains: trimmedSearch, mode: 'insensitive' },
                  },
                },
              },
            },
            {
              diploma: {
                graduation: {
                  student: {
                    studentCode: {
                      contains: trimmedSearch,
                      mode: 'insensitive',
                    },
                  },
                },
              },
            },
          ],
        }
      : {};

    return this.database.integrityAlert.findMany({
      where: {
        resolvedAt: resolved ? { not: null } : null,
        ...(options.source ? { source: options.source } : {}),
        ...(options.severity ? { severity: options.severity } : {}),
        ...(options.type ? { type: options.type } : {}),
        ...searchFilter,
        ...this.alertScope(actor),
      },
      include: this.alertInclude,
      orderBy: [{ riskScore: 'desc' }, { lastSeenAt: 'desc' }],
      take,
    });
  }

  async getAnomalies(
    resolved = false,
    actor?: AuthActor,
    options: {
      severity?: string;
      category?: string;
      type?: string;
      search?: string;
      limit?: number;
    } = {},
  ) {
    const rawItems = await this.getAlerts(resolved, actor, {
      severity: options.severity,
      type: options.type,
      search: options.search,
      limit: options.limit ?? 200,
    });

    const enriched = rawItems.map((item) => {
      const rule = getRuleDefinition(item.type);
      const evidenceObj =
        item.evidence && typeof item.evidence === 'object'
          ? (item.evidence as Record<string, unknown>)
          : null;
      const category = (
        typeof evidenceObj?.category === 'string' &&
        evidenceObj.category in ANOMALY_CATEGORY_META
          ? evidenceObj.category
          : rule.category
      ) as AnomalyCategory;
      const catMeta = ANOMALY_CATEGORY_META[category];
      return {
        ...item,
        category,
        meta: {
          title: rule.title,
          category,
          categoryLabel: catMeta.label,
          categoryColor: catMeta.color,
          description: rule.description,
          preventionTip: rule.preventionTip,
          recommendedActions: rule.recommendedActions,
          actionHref: rule.actionHref,
        },
      };
    });

    const items = options.category
      ? enriched.filter((item) => item.category === options.category)
      : enriched;

    // Overall open alerts stats (unfiltered by current severity/category so dashboard KPIs stay accurate)
    const scopeWhere = this.alertScope(actor);
    const [openCountsRaw, resolvedTotal, trendRaw] = await Promise.all([
      this.database.integrityAlert.findMany({
        where: { resolvedAt: null, ...scopeWhere },
        select: {
          diplomaId: true,
          severity: true,
          type: true,
          riskScore: true,
        },
      }),
      this.database.integrityAlert.count({
        where: { resolvedAt: { not: null }, ...scopeWhere },
      }),
      this.database.integrityAlert.findMany({
        where: {
          createdAt: { gte: new Date(Date.now() - 14 * 86400000) },
          ...scopeWhere,
        },
        select: { createdAt: true, severity: true, type: true },
      }),
    ]);

    const nonAggregateOpen = openCountsRaw.filter(
      (a) => a.type !== 'ANOMALY_RISK',
    );
    const summaryCounts = {
      total: items.length,
      openTotal: openCountsRaw.length,
      resolvedTotal,
      affectedDiplomas: new Set(openCountsRaw.map((a) => a.diplomaId)).size,
      critical: items.filter((item) => item.severity === 'CRITICAL').length,
      high: items.filter((item) => item.severity === 'HIGH').length,
      medium: items.filter((item) => item.severity === 'MEDIUM').length,
      low: items.filter((item) => item.severity === 'LOW').length,
    };

    const health = computeHealthScore({
      critical: nonAggregateOpen.filter((a) => a.severity === 'CRITICAL')
        .length,
      high: nonAggregateOpen.filter((a) => a.severity === 'HIGH').length,
      medium: nonAggregateOpen.filter((a) => a.severity === 'MEDIUM').length,
      low: nonAggregateOpen.filter((a) => a.severity === 'LOW').length,
    });

    // Category distribution (based on open individual signals)
    const categoryCountMap = new Map<AnomalyCategory, number>([
      ['INTEGRITY', 0],
      ['ACADEMIC_DATA', 0],
      ['BEHAVIOR', 0],
      ['WORKFLOW', 0],
    ]);
    for (const alert of nonAggregateOpen) {
      const cat = getRuleDefinition(alert.type).category;
      categoryCountMap.set(cat, (categoryCountMap.get(cat) || 0) + 1);
    }
    const byCategory = (
      Object.keys(ANOMALY_CATEGORY_META) as AnomalyCategory[]
    ).map((cat) => ({
      category: cat,
      label: ANOMALY_CATEGORY_META[cat].label,
      color: ANOMALY_CATEGORY_META[cat].color,
      description: ANOMALY_CATEGORY_META[cat].description,
      count: categoryCountMap.get(cat) || 0,
    }));

    // Type breakdown
    const typeMap = new Map<
      string,
      { count: number; totalScore: number; category: AnomalyCategory }
    >();
    for (const alert of nonAggregateOpen) {
      const rule = getRuleDefinition(alert.type);
      const entry = typeMap.get(alert.type) || {
        count: 0,
        totalScore: 0,
        category: rule.category,
      };
      entry.count++;
      entry.totalScore += alert.riskScore;
      typeMap.set(alert.type, entry);
    }
    const byType = Array.from(typeMap.entries())
      .map(([type, stat]) => ({
        type,
        title: getRuleDefinition(type).title,
        category: stat.category,
        count: stat.count,
        avgScore: Math.round(stat.totalScore / stat.count),
      }))
      .sort((a, b) => b.count - a.count || b.avgScore - a.avgScore)
      .slice(0, 10);

    // 14-day trend (Vietnam date buckets)
    const trendBuckets = new Map<
      string,
      { date: string; label: string; total: number; criticalHigh: number }
    >();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000 + 7 * 3600000);
      const iso = d.toISOString().slice(0, 10);
      const label = `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
      trendBuckets.set(iso, { date: iso, label, total: 0, criticalHigh: 0 });
    }
    for (const ev of trendRaw) {
      if (ev.type === 'ANOMALY_RISK') continue;
      const vnDate = new Date(ev.createdAt.getTime() + 7 * 3600000)
        .toISOString()
        .slice(0, 10);
      const bucket = trendBuckets.get(vnDate);
      if (bucket) {
        bucket.total++;
        if (ev.severity === 'CRITICAL' || ev.severity === 'HIGH') {
          bucket.criticalHigh++;
        }
      }
    }

    const ruleCatalog = Object.values(ANOMALY_RULE_CATALOG)
      .filter((r) => r.type !== 'ANOMALY_RISK')
      .map((r) => ({
        ...r,
        categoryLabel: ANOMALY_CATEGORY_META[r.category].label,
        categoryColor: ANOMALY_CATEGORY_META[r.category].color,
      }));

    return {
      items,
      summary: {
        ...summaryCounts,
        healthScore: health.score,
        healthStatus: health.status,
      },
      insights: {
        byCategory,
        byType,
        trend: Array.from(trendBuckets.values()),
      },
      ruleCatalog,
      ruleVersion: ANOMALY_RULE_VERSION,
      generatedAt: new Date().toISOString(),
    };
  }

  async resolveAlert(id: string, note: string, actor?: AuthActor) {
    if (!note?.trim())
      throw new BadRequestException('Cần nhập ghi chú xử lý cảnh báo');
    const changed = await this.database.integrityAlert.updateMany({
      where: {
        id,
        resolvedAt: null,
        ...this.alertScope(actor),
      },
      data: {
        resolvedAt: new Date(),
        resolvedById: actor?.id,
        note: note.trim(),
      },
    });
    if (!changed.count) throw new ForbiddenException();
    return { success: true };
  }

  async bulkResolveAlerts(ids: string[], note: string, actor?: AuthActor) {
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100) {
      throw new BadRequestException('Danh sách cảnh báo không hợp lệ (1-100)');
    }
    if (!note?.trim()) {
      throw new BadRequestException('Cần nhập ghi chú xử lý hàng loạt');
    }
    const changed = await this.database.integrityAlert.updateMany({
      where: {
        id: { in: ids },
        resolvedAt: null,
        ...this.alertScope(actor),
      },
      data: {
        resolvedAt: new Date(),
        resolvedById: actor?.id,
        note: note.trim(),
      },
    });
    return { success: true, resolvedCount: changed.count };
  }

  async reopenAlert(id: string, note: string, actor?: AuthActor) {
    if (!note?.trim())
      throw new BadRequestException('Cần nhập lý do mở lại cảnh báo');
    const changed = await this.database.integrityAlert.updateMany({
      where: {
        id,
        resolvedAt: { not: null },
        ...this.alertScope(actor),
      },
      data: { resolvedAt: null, resolvedById: null, note: note.trim() },
    });
    if (!changed.count) throw new ForbiddenException();
    return { success: true };
  }
}
