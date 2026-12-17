import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import type { AuthActor } from '../auth/auth-actor';
import { DatabaseService } from '../database/database.service';
import { jsonData, parseDateOnly } from '../database/data-utils';
import { Prisma } from '../generated/prisma/client';
import { DocumentStorageService } from '../storage/document-storage.service';
import {
  ChangeRequestActionDto,
  ChangeRequestAttachmentUploadDto,
  ChangeRequestQueryDto,
  CreateChangeRequestDto,
} from './change-request.dto';
import { assertRequestTransition, requestScope } from './change-request-state';

export type EvidenceFormat = 'pdf' | 'jpg' | 'png' | 'webp';

export interface StoredEvidence {
  id: string;
  field?: string;
  basisLabel?: string;
  fileName: string;
  mimeType: string;
  format: EvidenceFormat;
  byteSize: number;
  sha256: string;
  storageKey: string;
  uploadedAt: string;
  revision: number;
}

const MAX_EVIDENCE_BYTES = 4 * 1024 * 1024;

function detectEvidenceFormat(buffer: Buffer): {
  format: EvidenceFormat;
  mimeType: string;
} {
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return { format: 'pdf', mimeType: 'application/pdf' };
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { format: 'png', mimeType: 'image/png' };
  }
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { format: 'jpg', mimeType: 'image/jpeg' };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { format: 'webp', mimeType: 'image/webp' };
  }
  throw new BadRequestException(
    'Chỉ chấp nhận tệp ảnh minh chứng (JPG, PNG, WEBP) hoặc tài liệu PDF hợp lệ',
  );
}

function sanitizeFileName(rawName: string, format: EvidenceFormat): string {
  const cleaned = rawName
    .replace(/[\r\n\t/\\:*?"<>|]+/g, '_')
    .trim()
    .slice(0, 140);
  if (!cleaned) return `minh-chung.${format}`;
  return /\.[a-z0-9]{2,5}$/i.test(cleaned)
    ? cleaned
    : `${cleaned}.${format}`;
}

const requestInclude = {
  diploma: {
    select: {
      id: true,
      certificateNo: true,
      registryNo: true,
      graduation: {
        select: { student: { select: { fullName: true, studentCode: true } } },
      },
      replacement: {
        select: {
          id: true,
          certificateNo: true,
          status: true,
          workflowStatus: true,
        },
      },
    },
  },
  events: {
    orderBy: { revision: 'asc' as const },
    select: {
      id: true,
      actorId: true,
      status: true,
      note: true,
      revision: true,
      createdAt: true,
    },
  },
} satisfies Prisma.DiplomaChangeRequestInclude;

@Injectable()
export class ChangeRequestService {
  constructor(
    private readonly database: DatabaseService,
    @Optional() private readonly storage?: DocumentStorageService,
  ) {}

  private async storeUploadedAttachments(
    uploads: ChangeRequestAttachmentUploadDto[] | undefined,
    institutionId: string,
    revision: number,
  ): Promise<StoredEvidence[]> {
    if (!uploads?.length) return [];
    if (!this.storage)
      throw new ServiceUnavailableException(
        'Dịch vụ lưu trữ minh chứng chưa sẵn sàng',
      );
    const saved: StoredEvidence[] = [];
    const nowIso = new Date().toISOString();
    for (const item of uploads) {
      const stripped = item.fileData
        .replace(/^data:[^;]+;base64,/i, '')
        .replace(/\s+/g, '');
      if (!stripped || !/^[A-Za-z0-9+/]*={0,2}$/.test(stripped))
        throw new BadRequestException('Dữ liệu tệp đính kèm không hợp lệ');
      const buffer = Buffer.from(stripped, 'base64');
      if (buffer.length < 32)
        throw new BadRequestException('Tệp minh chứng rỗng hoặc không hợp lệ');
      if (buffer.length > MAX_EVIDENCE_BYTES)
        throw new BadRequestException(
          'Mỗi tệp minh chứng đính kèm không được vượt quá 4 MB',
        );
      const { format, mimeType } = detectEvidenceFormat(buffer);
      const sha256 = createHash('sha256').update(buffer).digest('hex');
      const storageKey = await this.storage.putEvidence(
        institutionId,
        sha256,
        buffer,
        format,
      );
      saved.push({
        id: randomUUID(),
        field: item.field,
        basisLabel: item.basisLabel?.trim() || undefined,
        fileName: sanitizeFileName(item.fileName, format),
        mimeType,
        format,
        byteSize: buffer.length,
        sha256,
        storageKey,
        uploadedAt: nowIso,
        revision,
      });
    }
    return saved;
  }

  private scope(actor: AuthActor): Prisma.DiplomaChangeRequestWhereInput {
    const kind = requestScope(actor);
    return {
      ...(kind === 'student' ? { requesterId: actor.id } : {}),
      diploma: {
        institutionId: actor.institutionId,
        ...(kind === 'student'
          ? { graduation: { studentId: actor.studentId! } }
          : { campusId: actor.campusId }),
      },
    };
  }

  private view(
    record: Prisma.DiplomaChangeRequestGetPayload<{
      include: typeof requestInclude;
    }>,
  ) {
    const rawChanges = Array.isArray(record.changes)
      ? (record.changes as Array<Record<string, unknown>>)
      : [];
    const flatAttachments: Array<Omit<StoredEvidence, 'storageKey'>> = [];
    const projectedChanges = rawChanges.map((entry) => {
      const entryAttachments = Array.isArray(entry.attachments)
        ? (entry.attachments as StoredEvidence[]).map(
            ({ storageKey: _hidden, ...publicAtt }) => {
              flatAttachments.push(publicAtt);
              return publicAtt;
            },
          )
        : undefined;
      return {
        field: String(entry.field || ''),
        before:
          typeof entry.before === 'string' ? entry.before : null,
        after: String(entry.after || ''),
        ...(typeof entry.basis === 'string' && entry.basis
          ? { basis: entry.basis }
          : {}),
        ...(entryAttachments?.length ? { attachments: entryAttachments } : {}),
      };
    });

    return {
      id: record.id,
      diplomaId: record.diplomaId,
      status: record.status,
      certificateNo: record.diploma.certificateNo,
      registryNo: record.diploma.registryNo,
      studentName: record.diploma.graduation.student.fullName,
      studentCode: record.diploma.graduation.student.studentCode,
      changes: projectedChanges,
      attachments: flatAttachments,
      reason: record.reason,
      revision: record.revision,
      resolvedDiplomaId: record.resolvedDiplomaId,
      replacement: record.diploma.replacement,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      events: record.events.map(({ actorId, ...event }) => ({
        ...event,
        actorLabel: actorId === record.requesterId ? 'Sinh viên' : 'Nhà trường',
      })),
    };
  }

  async getOne(id: string, actor: AuthActor) {
    const record = await this.database.diplomaChangeRequest.findFirst({
      where: { ...this.scope(actor), id },
      include: requestInclude,
    });
    if (!record)
      throw new NotFoundException(
        'Không tìm thấy phiếu đề nghị trong phạm vi quyền',
      );
    return this.view(record);
  }

  async list(query: ChangeRequestQueryDto, actor: AuthActor) {
    const where = {
      ...this.scope(actor),
      ...(query.status ? { status: query.status } : {}),
    };
    return this.database.$transaction(
      async (transaction) => {
        const total = await transaction.diplomaChangeRequest.count({ where });
        const records = await transaction.diplomaChangeRequest.findMany({
          where,
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          include: requestInclude,
        });
        return {
          data: records.map((record) => this.view(record)),
          total,
          page: query.page,
          limit: query.limit,
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async eligible(actor: AuthActor) {
    if (requestScope(actor) !== 'student')
      throw new BadRequestException('Chức năng này dành cho sinh viên');
    const [records, programs, diplomaTypes] = await Promise.all([
      this.database.diploma.findMany({
        where: {
          institutionId: actor.institutionId,
          graduation: { studentId: actor.studentId! },
          status: 'ACTIVE',
          workflowStatus: 'APPROVED',
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          versions: {
            orderBy: { version: 'desc' },
            take: 1,
            include: { anchors: true },
          },
          changeRequests: {
            where: {
              status: { in: ['PENDING', 'IN_REVIEW', 'NEEDS_INFORMATION'] },
            },
            select: { id: true },
          },
        },
      }),
      this.database.program.findMany({
        where: { institutionId: actor.institutionId, active: true },
        orderBy: { name: 'asc' },
        select: { id: true, code: true, name: true, nameEn: true },
      }),
      this.database.diplomaTypeCatalog.findMany({
        where: { institutionId: actor.institutionId, active: true },
        orderBy: { name: 'asc' },
        select: { code: true, name: true, nameEn: true },
      }),
    ]);
    return {
      data: records
        .filter(
          (record) =>
            record.versions[0]?.anchors.some(
              (anchor) =>
                anchor.eventType === 'ISSUE' && anchor.status === 'COMMITTED',
            ) &&
            !record.versions[0]?.anchors.some(
              (anchor) => anchor.eventType === 'REVOKE',
            ),
        )
        .map((record) => ({
          id: record.id,
          certificateNo: record.certificateNo,
          registryNo: record.registryNo,
          current: record.versions[0].payload,
          activeRequestId: record.changeRequests[0]?.id || null,
        })),
      programs,
      diplomaTypes,
    };
  }

  private async event(
    transaction: Prisma.TransactionClient,
    request: { id: string; revision: number; status: string },
    actor: AuthActor,
    note: string,
    ip?: string,
    changes?: unknown,
  ) {
    await transaction.diplomaChangeRequestEvent.create({
      data: {
        requestId: request.id,
        actorId: actor.id,
        revision: request.revision,
        status: request.status,
        note,
      },
    });
    await transaction.auditLog.create({
      data: {
        institutionId: actor.institutionId,
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'DIPLOMA_CHANGE_REQUEST',
        target: request.id,
        result: 'SUCCESS',
        ip,
        metadata: jsonData({
          status: request.status,
          revision: request.revision,
          ...(changes === undefined ? {} : { changes }),
        }),
      },
    });
  }

  async create(body: CreateChangeRequestDto, actor: AuthActor, ip?: string) {
    if (requestScope(actor) !== 'student')
      throw new BadRequestException('Chỉ sinh viên được gửi yêu cầu');
    const savedAttachments = await this.storeUploadedAttachments(
      body.attachments,
      actor.institutionId,
      1,
    );
    try {
      return await this.database.$transaction(async (transaction) => {
        await transaction.$queryRaw`SELECT d.id FROM diplomas d JOIN graduation_records g ON g.id = d.graduation_id
          WHERE d.id = ${body.diplomaId}::uuid AND d.institution_id = ${actor.institutionId}::uuid
            AND g.student_id = ${actor.studentId}::uuid FOR UPDATE OF d`;
        const diploma = await transaction.diploma.findFirst({
          where: {
            id: body.diplomaId,
            institutionId: actor.institutionId,
            graduation: { studentId: actor.studentId! },
          },
          include: {
            versions: {
              orderBy: { version: 'desc' },
              take: 1,
              include: { anchors: true },
            },
          },
        });
        if (!diploma)
          throw new NotFoundException(
            'Không tìm thấy văn bằng thuộc quyền quản lý',
          );
        const version = diploma.versions[0];
        if (
          diploma.status !== 'ACTIVE' ||
          diploma.workflowStatus !== 'APPROVED' ||
          !version?.anchors.some(
            (anchor) =>
              anchor.eventType === 'ISSUE' && anchor.status === 'COMMITTED',
          ) ||
          version.anchors.some((anchor) => anchor.eventType === 'REVOKE')
        )
          throw new ConflictException(
            'Chỉ tiếp nhận yêu cầu cho văn bằng đã phát hành và còn hiệu lực',
          );
        const original = version.payload as Record<string, unknown>;
        const degreeLabelMap: Record<string, string> = {
          BACHELOR: 'Cử nhân',
          ENGINEER: 'Kỹ sư',
          MASTER: 'Thạc sĩ',
          DOCTOR: 'Tiến sĩ',
          OTHER: 'Khác',
        };
        const formatBeforeValue = (field: string, raw: unknown): string | null => {
          if (raw === null || raw === undefined || raw === '') return null;
          const text = String(raw).trim().normalize('NFC');
          if (!text) return null;
          if (field === 'degreeType') return degreeLabelMap[text] || text;
          return text;
        };
        const changes = body.changes.map((change) => {
          let value = change.value.trim().normalize('NFC');
          if (change.field === 'dob') {
            const date = parseDateOnly(value);
            if (
              !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
              !date ||
              date.toISOString().slice(0, 10) !== value ||
              date.getUTCFullYear() < 1900 ||
              date > new Date()
            )
              throw new BadRequestException(
                'Ngày sinh phải hợp lệ, dạng YYYY-MM-DD',
              );
          } else if (change.field === 'mssv') {
            if (!/^[A-Za-z0-9._-]{3,32}$/.test(value))
              throw new BadRequestException(
                'Mã số sinh viên phải từ 3–32 ký tự chữ hoặc số, không chứa khoảng trắng',
              );
          } else if (change.field === 'gpa') {
            const parsedGpa = Number(value.replace(',', '.'));
            if (!Number.isFinite(parsedGpa) || parsedGpa <= 0 || parsedGpa > 10)
              throw new BadRequestException(
                'Điểm trung bình tích lũy không hợp lệ',
              );
            value = parsedGpa.toFixed(2);
          } else if (change.field === 'namTotNghiep') {
            const maxYear = new Date().getUTCFullYear() + 1;
            const parsedYear = Number(value);
            if (
              !/^\d{4}$/.test(value) ||
              parsedYear < 1950 ||
              parsedYear > maxYear
            )
              throw new BadRequestException('Năm tốt nghiệp không hợp lệ');
          } else if (change.field === 'degreeType') {
            value = degreeLabelMap[value] || value;
          }
          const before = formatBeforeValue(change.field, original[change.field]);
          if (value === (before || '').trim().normalize('NFC'))
            throw new BadRequestException(
              'Thông tin đề nghị phải khác thông tin hiện tại trên văn bằng',
            );
          return {
            field: change.field,
            before,
            after: value,
            ...(change.basis?.trim() ? { basis: change.basis.trim() } : {}),
          };
        });
        const changesWithEvidence = changes.map((entry, idx) => {
          const matched = savedAttachments.filter(
            (att) =>
              att.field === entry.field || (!att.field && idx === 0),
          );
          return matched.length ? { ...entry, attachments: matched } : entry;
        });
        const record = await transaction.diplomaChangeRequest.create({
          data: {
            diplomaId: diploma.id,
            requesterId: actor.id,
            changes: jsonData(changesWithEvidence),
            reason: body.reason.trim(),
          },
        });
        await this.event(
          transaction,
          record,
          actor,
          body.reason.trim(),
          ip,
          changesWithEvidence.map((entry) => ({
            field: entry.field,
            before: entry.before,
            after: entry.after,
            ...(entry.basis ? { basis: entry.basis } : {}),
            attachmentCount:
              'attachments' in entry && entry.attachments
                ? entry.attachments.length
                : 0,
          })),
        );
        return this.view(
          await transaction.diplomaChangeRequest.findUniqueOrThrow({
            where: { id: record.id },
            include: requestInclude,
          }),
        );
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new ConflictException('Văn bằng đã có yêu cầu đang xử lý');
      throw error;
    }
  }

  async act(
    id: string,
    body: ChangeRequestActionDto,
    actor: AuthActor,
    ip?: string,
  ) {
    const where = this.scope(actor);
    if (body.attachments?.length && actor.role !== 'student') {
      throw new BadRequestException(
        'Chỉ sinh viên được đính kèm bổ sung tệp minh chứng',
      );
    }
    const extraAttachments = await this.storeUploadedAttachments(
      body.attachments,
      actor.institutionId,
      (body.expectedRevision || 1) + 1,
    );
    return this.database.$transaction(async (transaction) => {
      const visible = await transaction.diplomaChangeRequest.findFirst({
        where: { ...where, id },
        select: { id: true },
      });
      if (!visible) throw new NotFoundException('Không tìm thấy yêu cầu');
      await transaction.$queryRaw`SELECT id FROM diploma_change_requests WHERE id = ${id}::uuid FOR UPDATE`;
      const current = await transaction.diplomaChangeRequest.findFirstOrThrow({
        where: { ...where, id },
      });
      if (current.revision !== body.expectedRevision)
        throw new ConflictException(
          'Yêu cầu đã thay đổi. Vui lòng tải lại trước khi xử lý.',
        );
      assertRequestTransition(
        current.status,
        body.status,
        actor.role === 'student',
      );
      if (body.status !== 'RESOLVED' && body.resolvedDiplomaId)
        throw new BadRequestException('Chỉ liên kết văn bằng khi hoàn tất');
      if (body.status === 'RESOLVED') {
        if (!body.resolvedDiplomaId)
          throw new BadRequestException(
            'Cần văn bằng thay thế đã được blockchain xác nhận',
          );
        await transaction.$queryRaw`SELECT id FROM diplomas WHERE id = ${body.resolvedDiplomaId}::uuid FOR UPDATE`;
        const replacement = await transaction.diploma.findFirst({
          where: {
            id: body.resolvedDiplomaId,
            supersedesId: current.diplomaId,
            institutionId: actor.institutionId,
            campusId: actor.campusId,
            status: 'ACTIVE',
            workflowStatus: 'APPROVED',
          },
          include: {
            supersedes: {
              select: {
                status: true,
                versions: {
                  orderBy: { version: 'desc' },
                  take: 1,
                  include: { anchors: true },
                },
              },
            },
            versions: {
              orderBy: { version: 'desc' },
              take: 1,
              include: { anchors: true },
            },
          },
        });
        const anchors = replacement?.versions[0]?.anchors || [];
        if (
          !replacement ||
          replacement.supersedes?.status !== 'SUPERSEDED' ||
          !replacement.supersedes.versions[0]?.anchors.some(
            (anchor) =>
              anchor.eventType === 'REVOKE' && anchor.status === 'COMMITTED',
          ) ||
          !anchors.some(
            (anchor) =>
              anchor.eventType === 'ISSUE' && anchor.status === 'COMMITTED',
          ) ||
          anchors.some((anchor) => anchor.eventType === 'REVOKE')
        )
          throw new ConflictException(
            'Cần xác nhận blockchain cho cả văn bằng thay thế và thu hồi bản cũ',
          );
      }
      let updatedChanges: Prisma.InputJsonValue | undefined;
      if (extraAttachments.length && Array.isArray(current.changes)) {
        const list = (current.changes as Array<Record<string, unknown>>).map(
          (entry) => ({ ...entry }),
        );
        if (list.length > 0) {
          for (const att of extraAttachments) {
            const targetIdx = Math.max(
              0,
              list.findIndex((c) => c.field === att.field),
            );
            const prevList = Array.isArray(list[targetIdx].attachments)
              ? (list[targetIdx].attachments as StoredEvidence[])
              : [];
            list[targetIdx].attachments = [...prevList, att];
          }
          updatedChanges = jsonData(list);
        }
      }
      const updated = await transaction.diplomaChangeRequest.update({
        where: { id },
        data: {
          status: body.status,
          revision: { increment: 1 },
          ...(updatedChanges !== undefined ? { changes: updatedChanges } : {}),
          resolvedDiplomaId:
            body.status === 'RESOLVED' ? body.resolvedDiplomaId : null,
        },
      });
      await this.event(
        transaction,
        updated,
        actor,
        body.note,
        ip,
        current.changes,
      );
      return this.view(
        await transaction.diplomaChangeRequest.findUniqueOrThrow({
          where: { id },
          include: requestInclude,
        }),
      );
    });
  }

  async getAttachment(
    requestId: string,
    attachmentId: string,
    actor: AuthActor,
  ) {
    if (!this.storage)
      throw new ServiceUnavailableException(
        'Dịch vụ lưu trữ minh chứng chưa sẵn sàng',
      );
    const record = await this.database.diplomaChangeRequest.findFirst({
      where: { ...this.scope(actor), id: requestId },
      select: { id: true, changes: true },
    });
    if (!record)
      throw new NotFoundException('Không tìm thấy phiếu đề nghị trong phạm vi quyền');
    const rawChanges = Array.isArray(record.changes)
      ? (record.changes as Array<Record<string, unknown>>)
      : [];
    let found: StoredEvidence | undefined;
    for (const entry of rawChanges) {
      if (!Array.isArray(entry.attachments)) continue;
      found = (entry.attachments as StoredEvidence[]).find(
        (att) => att.id === attachmentId,
      );
      if (found) break;
    }
    if (!found)
      throw new NotFoundException('Không tìm thấy tệp minh chứng đính kèm');
    const data = await this.storage.getEvidence(
      found.storageKey,
      found.sha256,
      found.format,
    );
    return {
      data,
      fileName: found.fileName,
      mimeType: found.mimeType,
    };
  }
}
