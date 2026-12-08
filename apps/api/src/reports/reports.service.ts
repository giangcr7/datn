import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AuditAction, AuditService } from '../audit/audit.service';
import type { AuthActor } from '../auth/auth-actor';
import { DatabaseService } from '../database/database.service';
import { DocumentStorageService } from '../storage/document-storage.service';
import {
  diplomaInclude,
  diplomaProjection,
} from '../database/diploma-projection';
import { registerQuery } from '../cert/diploma-register';
import type { RegisterQueryDto } from '../cert/register-query.dto';
import { statisticsQuery, type ReportStatistics } from './reports-query';
import {
  reportFilters,
  registerDocument,
  statisticsDocument,
  type ReportOverview,
} from './report-document';
import type { ReportExportQueryDto } from './report-query.dto';
import { exportReportXlsx } from './report-xlsx';
import { exportReportPdf } from './report-pdf';
import { buildZipArchive, type ZipEntry } from './zip-builder';

@Injectable()
export class ReportsService {
  constructor(
    private readonly database: DatabaseService,
    @Optional() private readonly storage?: DocumentStorageService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  private authorize(actor: AuthActor, query: RegisterQueryDto) {
    if (
      !actor?.institutionId ||
      !(
        actor.role === 'admin' ||
        (actor.role === 'university' &&
          actor.isHeadquarters &&
          actor.canApproveDiplomas &&
          actor.campusId)
      )
    )
      throw new ForbiddenException('Không có quyền xem báo cáo nhà trường');
    if (query.issuedFrom && query.issuedTo && query.issuedFrom > query.issuedTo)
      throw new BadRequestException(
        'Ngày cấp từ phải trước hoặc bằng ngày cấp đến',
      );
  }

  async listBatches(actor: AuthActor) {
    this.authorize(actor, {} as RegisterQueryDto);
    return this.database.diplomaIssuanceBatch.findMany({
      where: { institutionId: actor.institutionId },
      select: {
        id: true,
        code: true,
        name: true,
        issuanceYear: true,
        batchNumber: true,
      },
      orderBy: [{ issuanceYear: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    });
  }

  async overview(
    query: RegisterQueryDto,
    actor: AuthActor,
  ): Promise<ReportOverview> {
    this.authorize(actor, query);
    return this.database.$transaction(
      async (transaction) => {
        const institution = await transaction.institution.findUniqueOrThrow({
          where: { id: actor.institutionId },
          select: { name: true },
        });
        const [statistics] = await transaction.$queryRaw<ReportStatistics[]>(
          statisticsQuery(actor.institutionId, query),
        );
        return {
          ...statistics,
          institutionName: institution.name,
          generatedAt: new Date().toISOString(),
          filters: reportFilters(query),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async export(query: ReportExportQueryDto, actor: AuthActor, ip?: string) {
    this.authorize(actor, query);
    const document =
      query.kind === 'statistics'
        ? statisticsDocument(await this.overview(query, actor))
        : await this.database.$transaction(
            async (transaction) => {
              const maximum = query.format === 'pdf' ? 1000 : 10000;
              const [result] = await transaction.$queryRaw<
                { total: number; ids: string[] }[]
              >(
                registerQuery(actor.institutionId, {
                  ...query,
                  page: 1,
                  limit: maximum,
                }),
              );
              if (result.total > maximum)
                throw new BadRequestException(
                  'Kết quả vượt ' +
                    maximum +
                    ' văn bằng cho định dạng này. Anh lọc theo năm, ngành hoặc ngày cấp để xuất từng phần.',
                );
              const institution =
                await transaction.institution.findUniqueOrThrow({
                  where: { id: actor.institutionId },
                  select: { name: true },
                });
              const entries = result.ids.length
                ? await transaction.diploma.findMany({
                    where: {
                      institutionId: actor.institutionId,
                      id: { in: result.ids },
                    },
                    include: diplomaInclude,
                    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                  })
                : [];
              if (entries.length !== result.total)
                throw new BadRequestException(
                  'Không đọc đủ dữ liệu sổ phát hành; vui lòng thử lại.',
                );
              return registerDocument(
                {
                  institutionName: institution.name,
                  generatedAt: new Date().toISOString(),
                  filters: reportFilters(query),
                },
                entries.map((entry) => diplomaProjection(entry, true)),
              );
            },
            { isolationLevel: 'RepeatableRead', timeout: 30000 },
          );
    const date = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(document.generatedAt));
    const data =
      query.format === 'xlsx'
        ? await exportReportXlsx(document)
        : await exportReportPdf(document, query.kind === 'register');
    const filename =
      (query.kind === 'register' ? 'SoPhatHanh_' : 'BaoCaoVanBang_') +
      date +
      '.' +
      query.format;
    await this.audit?.log({
      userId: actor.id,
      institutionId: actor.institutionId,
      userEmail: actor.email,
      action: AuditAction.EXPORT_REPORT,
      target: filename,
      metadata: {
        kind: query.kind,
        format: query.format,
        filters: document.filters,
        rowCount:
          'rows' in document && Array.isArray(document.rows)
            ? document.rows.length
            : undefined,
      },
      ip,
    });
    return {
      filename,
      contentType:
        query.format === 'xlsx'
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'application/pdf',
      data,
    };
  }

  /**
   * Exports up to 50 signed diploma PDFs matching the filter into a single ZIP archive
   * accompanied by a UTF-8 BOM manifest.csv with SHA-256 hashes and Fabric transaction IDs.
   */
  async exportSignedPdfsZip(
    query: RegisterQueryDto,
    actor: AuthActor,
    ip?: string,
  ) {
    this.authorize(actor, query);
    if (!this.storage) {
      throw new ServiceUnavailableException('Dịch vụ lưu trữ PDF chưa sẵn sàng');
    }
    const maxBatch = 50;
    const [result] = await this.database.$queryRaw<
      { total: number; ids: string[] }[]
    >(
      registerQuery(actor.institutionId, {
        ...query,
        page: 1,
        limit: maxBatch,
      }),
    );
    if (result.total === 0) {
      throw new BadRequestException(
        'Không có văn bằng phù hợp bộ lọc để xuất gói PDF ký số',
      );
    }
    if (result.total > maxBatch) {
      throw new BadRequestException(
        `Bộ lọc hiện có ${result.total} văn bằng, vượt giới hạn ${maxBatch} PDF/gói ZIP. Vui lòng lọc theo năm hoặc ngành để xuất theo đợt.`,
      );
    }
    const diplomas = await this.database.diploma.findMany({
      where: {
        institutionId: actor.institutionId,
        id: { in: result.ids },
      },
      include: diplomaInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

    const entries: ZipEntry[] = [];
    const manifestRows: string[][] = [
      [
        'STT',
        'Số hiệu văn bằng',
        'Số vào sổ',
        'MSSV',
        'Họ và tên',
        'Tên file PDF',
        'SHA-256 PDF đã ký',
        'Mã giao dịch Fabric',
        'Trạng thái',
      ],
    ];
    let idx = 0;
    let skippedCount = 0;
    for (const diploma of diplomas) {
      const signed = diploma.signedDocuments?.[0];
      const view = diplomaProjection(diploma);
      if (!signed?.signedPdfKey || !signed?.signedPdfHash) {
        skippedCount++;
        manifestRows.push([
          '-',
          diploma.certificateNo || '',
          diploma.registryNo || '',
          String(view.mssv || ''),
          view.fullName || '',
          '(Chưa có tệp PDF ký số)',
          '',
          view.txId || '',
          'SKIPPED_NO_PDF',
        ]);
        continue;
      }
      try {
        const pdfBuf = await this.storage.getPdf(
          signed.signedPdfKey,
          signed.signedPdfHash,
        );
        idx++;
        const safeCert = (diploma.certificateNo || diploma.id).replace(
          /[^a-zA-Z0-9_-]/g,
          '_',
        );
        const safeMssv = String(view.mssv || '').replace(/[^a-zA-Z0-9_-]/g, '_');
        const pdfFileName = `${String(idx).padStart(2, '0')}_${safeCert}_${safeMssv}.pdf`;
        entries.push({ name: pdfFileName, data: pdfBuf });
        manifestRows.push([
          String(idx),
          diploma.certificateNo || '',
          diploma.registryNo || '',
          String(view.mssv || ''),
          view.fullName || '',
          pdfFileName,
          signed.signedPdfHash,
          view.txId || '',
          view.status,
        ]);
      } catch {
        skippedCount++;
        manifestRows.push([
          '-',
          diploma.certificateNo || '',
          diploma.registryNo || '',
          String(view.mssv || ''),
          view.fullName || '',
          '(Lỗi đọc/xác minh SHA-256 tệp PDF)',
          signed.signedPdfHash,
          view.txId || '',
          'SKIPPED_CORRUPT_OR_MISSING',
        ]);
      }
    }

    if (entries.length === 0) {
      throw new BadRequestException(
        'Các văn bằng trong bộ lọc hiện chưa có tệp PDF đã ký số lưu trữ.',
      );
    }

    const csvEscape = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const manifestCsv =
      '\uFEFF' +
      manifestRows.map((row) => row.map(csvEscape).join(',')).join('\n');
    entries.unshift({
      name: 'manifest.csv',
      data: Buffer.from(manifestCsv, 'utf8'),
    });

    const date = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const filename = `GoiVanBangKySo_${date}.zip`;

    await this.audit?.log({
      userId: actor.id,
      institutionId: actor.institutionId,
      userEmail: actor.email,
      action: AuditAction.EXPORT_SIGNED_PDFS,
      target: filename,
      metadata: {
        filters: reportFilters(query),
        pdfCount: idx,
        skippedCount,
      },
      ip,
    });

    return {
      filename,
      contentType: 'application/zip',
      skippedCount,
      data: buildZipArchive(entries),
    };
  }
}
