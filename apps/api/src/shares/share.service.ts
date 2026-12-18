import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import {
  diplomaInclude,
  diplomaProjection,
} from '../database/diploma-projection';
import { AuditAction, AuditService } from '../audit/audit.service';
import { NotifyService } from '../notify/notify.service';
import { PdfSignatureService } from '../signatures/pdf-signature.service';
import { publicVerification } from '../verify/public-verification';
import { VerifyService } from '../verify/verify.service';
import type { AuthActor } from '../auth/auth-actor';

@Injectable()
export class ShareService {
  constructor(
    private readonly database: DatabaseService,
    private readonly notify: NotifyService,
    private readonly verifyService: VerifyService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    @Optional() private readonly pdfSignatures?: PdfSignatureService,
  ) {}

  private tokenHash(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private assertStudent(actor: AuthActor) {
    if (actor.role !== 'student' || !actor.studentId)
      throw new ForbiddenException('Chỉ sinh viên mới được chia sẻ văn bằng');
  }

  private normalizeRecipientEmails(input: string | string[]): string[] {
    const rawItems = Array.isArray(input)
      ? input
      : String(input || '').split(/[\s,;]+/);
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    const unique = new Set<string>();
    const invalid: string[] = [];

    for (const raw of rawItems) {
      const cleaned = String(raw || '').trim().toLowerCase();
      if (!cleaned) continue;
      if (!emailPattern.test(cleaned)) {
        invalid.push(cleaned);
        continue;
      }
      unique.add(cleaned);
    }

    if (invalid.length > 0) {
      throw new BadRequestException(
        `Địa chỉ email không đúng định dạng: ${invalid.slice(0, 3).join(', ')}`,
      );
    }
    const list = Array.from(unique);
    if (list.length === 0) {
      throw new BadRequestException(
        'Vui lòng nhập ít nhất một địa chỉ email người nhận hợp lệ',
      );
    }
    if (list.length > 20) {
      throw new BadRequestException(
        'Mỗi lượt chỉ được chia sẻ tối đa 20 địa chỉ email',
      );
    }
    return list;
  }

  async create(
    diplomaId: string,
    recipientInput: string | string[],
    expiresInHours: number,
    actor: AuthActor,
    ip?: string,
  ) {
    this.assertStudent(actor);
    const normalizedEmails = this.normalizeRecipientEmails(recipientInput);
    const studentId = actor.studentId as string;
    const diploma = await this.database.diploma.findFirst({
      where: {
        id: diplomaId,
        institutionId: actor.institutionId,
        status: 'ACTIVE',
        workflowStatus: 'APPROVED',
        graduation: { studentId },
      },
      include: diplomaInclude,
    });
    if (!diploma || diplomaProjection(diploma).status !== 'ON_CHAIN')
      throw new NotFoundException(
        'Không tìm thấy văn bằng đã phát hành của bạn',
      );

    const baseUrl = (
      this.config.get<string>('WEB_URL') || 'http://localhost:3000'
    ).replace(/\/$/, '');
    const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000);
    const studentFullName = diploma.graduation.student.fullName;

    const shares = await Promise.all(
      normalizedEmails.map(async (email) => {
        const token = randomBytes(32).toString('base64url');
        await this.database.diplomaShare.create({
          data: {
            diplomaId,
            ownerId: actor.id,
            recipientEmail: email,
            tokenHash: this.tokenHash(token),
            expiresAt,
          },
        });

        const shareUrl = `${baseUrl}/verify?share=${token}`;
        let emailSent = true;
        try {
          await this.notify.sendDiplomaShare(
            email,
            studentFullName,
            shareUrl,
            expiresAt,
          );
        } catch {
          emailSent = false;
        }
        return {
          recipientEmail: email,
          shareUrl,
          emailSent,
          expiresAt,
        };
      }),
    );

    const sentCount = shares.filter((item) => item.emailSent).length;
    const totalCount = shares.length;
    const allSent = sentCount === totalCount;

    await this.audit.log({
      userId: actor.id,
      institutionId: actor.institutionId,
      userEmail: actor.email,
      action: AuditAction.SHARE_DIPLOMA,
      target: diplomaId,
      ip,
      metadata: {
        recipientEmail: normalizedEmails[0],
        recipientEmails: normalizedEmails,
        totalCount,
        sentCount,
        expiresAt,
        emailSent: allSent,
      },
    });

    const primaryUrl = shares[0]?.shareUrl || '';
    let messageText: string;
    if (totalCount === 1) {
      messageText = allSent
        ? 'Đã gửi liên kết xác thực tới email người nhận'
        : 'Không gửi được email; hãy sao chép liên kết để gửi thủ công';
    } else if (allSent) {
      messageText = `Đã tạo và gửi liên kết xác thực tới ${totalCount} địa chỉ email`;
    } else if (sentCount > 0) {
      messageText = `Đã gửi email tới ${sentCount}/${totalCount} người nhận; các liên kết còn lại có thể sao chép trực tiếp`;
    } else {
      messageText = `Đã tạo ${totalCount} liên kết xác thực (chưa gửi được email tự động)`;
    }

    return {
      success: true,
      emailSent: allSent,
      sentCount,
      totalCount,
      shareUrl: primaryUrl,
      expiresAt,
      shares,
      message: messageText,
    };
  }

  async listMine(actor: AuthActor) {
    this.assertStudent(actor);
    const now = new Date();
    const shares = await this.database.diplomaShare.findMany({
      where: { ownerId: actor.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        diploma: {
          select: {
            id: true,
            certificateNo: true,
            registryNo: true,
            status: true,
            graduation: {
              select: {
                graduationYear: true,
                program: { select: { name: true } },
              },
            },
          },
        },
      },
    });
    const items = shares.map((s) => {
      const shareStatus = s.revokedAt
        ? 'REVOKED'
        : s.expiresAt <= now
          ? 'EXPIRED'
          : s.lastAccessedAt
            ? 'VIEWED'
            : 'ACTIVE';
      return {
        id: s.id,
        diplomaId: s.diplomaId,
        certificateNo: s.diploma.certificateNo,
        programName: s.diploma.graduation.program.name,
        graduationYear: s.diploma.graduation.graduationYear,
        recipientEmail: s.recipientEmail,
        createdAt: s.createdAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        revokedAt: s.revokedAt?.toISOString() || null,
        firstAccessedAt: s.firstAccessedAt?.toISOString() || null,
        lastAccessedAt: s.lastAccessedAt?.toISOString() || null,
        shareStatus,
      };
    });
    return {
      success: true,
      summary: {
        total: items.length,
        viewed: items.filter((i) => !!i.firstAccessedAt).length,
        active: items.filter(
          (i) => i.shareStatus === 'ACTIVE' || i.shareStatus === 'VIEWED',
        ).length,
        revokedOrExpired: items.filter(
          (i) => i.shareStatus === 'REVOKED' || i.shareStatus === 'EXPIRED',
        ).length,
      },
      items,
    };
  }

  private extractShareToken(raw: string): string {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    try {
      if (trimmed.includes('://') || trimmed.includes('share=')) {
        const normalized = trimmed.startsWith('http')
          ? trimmed
          : `https://placeholder.local/${trimmed.replace(/^\/+/, '')}`;
        const url = new URL(normalized);
        const param = url.searchParams.get('share');
        if (param) return param.trim();
      }
    } catch {
      // Fall through to raw token
    }
    return trimmed;
  }

  async verifyBulk(inputs: string[]) {
    const cleaned = inputs
      .map((item) => String(item || '').trim())
      .filter(Boolean)
      .slice(0, 50);

    const results: Array<{
      index: number;
      input: string;
      valid: boolean;
      verificationStatus: string;
      message: string;
      studentName: string | null;
      certificateNo: string | null;
      major: string | null;
      graduationYear: number | null;
      grade: string | null;
      txId: string | null;
    }> = [];

    for (let i = 0; i < cleaned.length; i++) {
      const raw = cleaned[i];
      const token = this.extractShareToken(raw);
      if (!token) {
        results.push({
          index: i + 1,
          input: raw,
          valid: false,
          verificationStatus: 'INVALID_FORMAT',
          message: 'Không trích xuất được mã chia sẻ hợp lệ',
          studentName: null,
          certificateNo: null,
          major: null,
          graduationYear: null,
          grade: null,
          txId: null,
        });
        continue;
      }
      try {
        const res = (await this.verify(token)) as any;
        const details = res?.details || {};
        results.push({
          index: i + 1,
          input: raw.length > 64 ? raw.slice(0, 61) + '...' : raw,
          valid: !!res?.isValid,
          verificationStatus:
            res?.verificationStatus || (res?.isValid ? 'VALID' : 'INVALID'),
          message:
            res?.message ||
            (res?.isValid ? 'Văn bằng hợp lệ' : 'Không hợp lệ'),
          studentName: details.studentName || details.fullName || null,
          certificateNo: details.certificateNo || details.soHieu || null,
          major: details.major || null,
          graduationYear: details.graduationYear || details.namTotNghiep || null,
          grade: details.grade || details.classification || null,
          txId: details.txId || null,
        });
      } catch (err: any) {
        const msg = err?.message || 'Liên kết không còn hiệu lực hoặc đã hết hạn';
        const status = msg.includes('hết hạn')
          ? 'EXPIRED'
          : msg.includes('hiệu lực')
            ? 'LINK_REVOKED'
            : 'ERROR';
        results.push({
          index: i + 1,
          input: raw.length > 64 ? raw.slice(0, 61) + '...' : raw,
          valid: false,
          verificationStatus: status,
          message: msg,
          studentName: null,
          certificateNo: null,
          major: null,
          graduationYear: null,
          grade: null,
          txId: null,
        });
      }
    }

    return {
      success: true,
      summary: {
        total: results.length,
        valid: results.filter((r) => r.valid).length,
        invalid: results.filter((r) => !r.valid).length,
        revoked: results.filter((r) => r.verificationStatus === 'REVOKED')
          .length,
        superseded: results.filter((r) => r.verificationStatus === 'SUPERSEDED')
          .length,
        expired: results.filter(
          (r) =>
            r.verificationStatus === 'EXPIRED' ||
            r.verificationStatus === 'LINK_REVOKED',
        ).length,
      },
      items: results,
      verifiedAt: new Date().toISOString(),
    };
  }

  async revoke(id: string, actor: AuthActor) {
    this.assertStudent(actor);
    const changed = await this.database.diplomaShare.updateMany({
      where: { id, ownerId: actor.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (!changed.count)
      throw new NotFoundException('Không tìm thấy liên kết chia sẻ');
    return { success: true, message: 'Đã thu hồi liên kết chia sẻ' };
  }

  async verify(token: string) {
    const share = await this.database.diplomaShare.findUnique({
      where: { tokenHash: this.tokenHash(token.trim()) },
    });
    if (!share || share.revokedAt)
      throw new GoneException('Liên kết chia sẻ không còn hiệu lực');
    if (share.expiresAt <= new Date())
      throw new GoneException('Liên kết chia sẻ đã hết hạn');

    const now = new Date();
    await this.database.diplomaShare.update({
      where: { id: share.id },
      data: {
        firstAccessedAt: share.firstAccessedAt || now,
        lastAccessedAt: now,
      },
    });
    const verified = publicVerification(
      await this.verifyService.verify({ uuid: share.diplomaId }),
    );
    let signedPdfAvailable = false;
    if (verified.isValid && this.database.signedDiplomaDocument?.count) {
      const pdfCount = await this.database.signedDiplomaDocument.count({
        where: { diplomaId: share.diplomaId },
      });
      signedPdfAvailable = pdfCount > 0;
    }
    return {
      ...verified,
      signedPdfAvailable,
    };
  }

  async downloadSharedPdf(rawToken: string) {
    const cleaned = this.extractShareToken(rawToken);
    if (!cleaned || cleaned.length < 16) {
      throw new BadRequestException('Mã liên kết chia sẻ không hợp lệ');
    }
    const share = await this.database.diplomaShare.findUnique({
      where: { tokenHash: this.tokenHash(cleaned) },
    });
    if (!share || share.revokedAt) {
      throw new GoneException('Liên kết chia sẻ không còn hiệu lực');
    }
    if (share.expiresAt <= new Date()) {
      throw new GoneException('Liên kết chia sẻ đã hết hạn');
    }

    const diploma = await this.database.diploma.findFirst({
      where: { id: share.diplomaId },
      include: diplomaInclude,
    });
    if (
      !diploma ||
      diploma.status !== 'ACTIVE' ||
      diploma.workflowStatus !== 'APPROVED' ||
      diplomaProjection(diploma).status !== 'ON_CHAIN'
    ) {
      throw new ConflictException(
        'Văn bằng không còn ở trạng thái hiệu lực trên sổ cái',
      );
    }

    const document = diploma.signedDocuments[0];
    if (!document || !this.pdfSignatures) {
      throw new NotFoundException('Văn bằng này chưa có tệp PDF ký số');
    }
    const checked = await this.pdfSignatures.verifyStored(
      document,
      diploma.versions[0].payload as Record<string, unknown>,
    );
    if (!checked.valid) {
      throw new ConflictException(
        'Không thể xác minh toàn vẹn chữ ký số của tệp PDF văn bằng',
      );
    }

    const buffer = await this.pdfSignatures.getPdf(document);
    return {
      buffer,
      certificateNo: diploma.certificateNo || diploma.id,
    };
  }
}
