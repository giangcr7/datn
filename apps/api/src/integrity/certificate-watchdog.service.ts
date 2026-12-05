import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { X509Certificate } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { NotifyService } from '../notify/notify.service';

export type CertificateSeverity =
  | 'OK'
  | 'NOTICE'
  | 'WARNING'
  | 'CRITICAL'
  | 'EXPIRED'
  | 'ERROR';

export interface WatchedCertificateStatus {
  id: string;
  label: string;
  source: string;
  subject: string | null;
  validFrom: string | null;
  validTo: string | null;
  daysRemaining: number | null;
  severity: CertificateSeverity;
  message: string;
}

export interface CertificateWatchdogReport {
  checkedAt: string;
  overallStatus: CertificateSeverity;
  summary: {
    total: number;
    ok: number;
    expiringSoon: number;
    expiredOrError: number;
  };
  certificates: WatchedCertificateStatus[];
  endpoints: {
    tsaUrl: string | null;
    ocspUrl: string | null;
  };
}

export function classifyDaysRemaining(
  daysRemaining: number,
): CertificateSeverity {
  if (daysRemaining <= 0) return 'EXPIRED';
  if (daysRemaining <= 7) return 'CRITICAL';
  if (daysRemaining <= 30) return 'WARNING';
  if (daysRemaining <= 60) return 'NOTICE';
  return 'OK';
}

export function inspectPemCertificate(
  id: string,
  label: string,
  source: string,
  pem: string,
  now = new Date(),
): WatchedCertificateStatus {
  try {
    const cert = new X509Certificate(pem);
    const validToDate = new Date(cert.validTo);
    const validFromDate = new Date(cert.validFrom);
    const daysRemaining = Math.floor(
      (validToDate.getTime() - now.getTime()) / 86_400_000,
    );
    const severity = classifyDaysRemaining(daysRemaining);
    const message =
      severity === 'EXPIRED'
        ? `Chứng thư đã hết hạn (${Math.abs(daysRemaining)} ngày trước)`
        : severity === 'OK'
          ? `Còn hiệu lực ${daysRemaining} ngày`
          : `Chứng thư sắp hết hạn trong ${daysRemaining} ngày`;
    return {
      id,
      label,
      source,
      subject: cert.subject || null,
      validFrom: Number.isNaN(validFromDate.getTime())
        ? null
        : validFromDate.toISOString(),
      validTo: Number.isNaN(validToDate.getTime())
        ? null
        : validToDate.toISOString(),
      daysRemaining,
      severity,
      message,
    };
  } catch (err) {
    return {
      id,
      label,
      source,
      subject: null,
      validFrom: null,
      validTo: null,
      daysRemaining: null,
      severity: 'ERROR',
      message: `Không đọc được chứng thư X.509: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

@Injectable()
export class CertificateWatchdogService {
  private readonly logger = new Logger(CertificateWatchdogService.name);

  constructor(@Optional() private readonly notify?: NotifyService) {}

  private extractPemFromFile(filePath: string): string | null {
    const raw = readFileSync(filePath, 'utf8');
    if (raw.includes('-----BEGIN CERTIFICATE-----')) {
      return raw;
    }
    try {
      const parsed = JSON.parse(raw) as {
        credentials?: { certificate?: string };
        certificate?: string;
      };
      const cert = parsed?.credentials?.certificate ?? parsed?.certificate;
      if (typeof cert === 'string' && cert.includes('-----BEGIN CERTIFICATE-----')) {
        return cert;
      }
    } catch {
      // Not JSON
    }
    return null;
  }

  inspectConfiguredCertificates(now = new Date()): CertificateWatchdogReport {
    const candidates: Array<{ id: string; label: string; envKey: string }> = [
      {
        id: 'fabric-wallet-org1',
        label: 'Chứng thư ví Hyperledger Fabric (Org1MSP)',
        envKey: 'ORG1_WALLET_PATH',
      },
      {
        id: 'fabric-tls-cert',
        label: 'Chứng thư TLS Peer Hyperledger Fabric',
        envKey: 'FABRIC_TLS_CERT_PATH',
      },
      {
        id: 'pdf-signing-hq',
        label: 'Chứng thư ký số PDF PAdES (Cơ sở chính)',
        envKey: 'PDF_SIGNING_HEADQUARTERS_CERT_PATH',
      },
      {
        id: 'pdf-signing-default',
        label: 'Chứng thư ký số PDF PAdES (Mặc định)',
        envKey: 'PDF_SIGNING_CERT_PATH',
      },
      {
        id: 'pdf-signing-ca',
        label: 'Chứng thư CA tin cậy ký số PDF',
        envKey: 'PDF_SIGNING_CA_CERT_PATH',
      },
    ];

    const certificates: WatchedCertificateStatus[] = [];
    const seenPaths = new Set<string>();

    for (const item of candidates) {
      const configuredPath = process.env[item.envKey]?.trim();
      if (!configuredPath || seenPaths.has(configuredPath)) continue;
      seenPaths.add(configuredPath);
      if (!existsSync(configuredPath)) {
        certificates.push({
          id: item.id,
          label: item.label,
          source: item.envKey,
          subject: null,
          validFrom: null,
          validTo: null,
          daysRemaining: null,
          severity: 'ERROR',
          message: `Không tìm thấy tệp chứng thư được cấu hình (${item.envKey})`,
        });
        continue;
      }
      const pem = this.extractPemFromFile(configuredPath);
      if (!pem) {
        certificates.push({
          id: item.id,
          label: item.label,
          source: item.envKey,
          subject: null,
          validFrom: null,
          validTo: null,
          daysRemaining: null,
          severity: 'ERROR',
          message: 'Tệp cấu hình không chứa chứng thư PEM công khai hợp lệ',
        });
        continue;
      }
      certificates.push(
        inspectPemCertificate(item.id, item.label, item.envKey, pem, now),
      );
    }

    const severityRank: Record<CertificateSeverity, number> = {
      OK: 0,
      NOTICE: 1,
      WARNING: 2,
      CRITICAL: 3,
      EXPIRED: 4,
      ERROR: 5,
    };
    let overallStatus: CertificateSeverity = 'OK';
    for (const c of certificates) {
      if (severityRank[c.severity] > severityRank[overallStatus]) {
        overallStatus = c.severity;
      }
    }

    const ok = certificates.filter((c) => c.severity === 'OK').length;
    const expiringSoon = certificates.filter((c) =>
      ['NOTICE', 'WARNING', 'CRITICAL'].includes(c.severity),
    ).length;
    const expiredOrError = certificates.filter((c) =>
      ['EXPIRED', 'ERROR'].includes(c.severity),
    ).length;

    return {
      checkedAt: now.toISOString(),
      overallStatus,
      summary: {
        total: certificates.length,
        ok,
        expiringSoon,
        expiredOrError,
      },
      certificates,
      endpoints: {
        tsaUrl: process.env.PDF_TSA_URL?.trim() || null,
        ocspUrl: process.env.PDF_OCSP_URL?.trim() || null,
      },
    };
  }

  @Cron('0 7 * * *', { timeZone: 'Asia/Ho_Chi_Minh' })
  async runDailyWatchdog() {
    const report = this.inspectConfiguredCertificates();
    const flagged = report.certificates.filter((c) => c.severity !== 'OK');
    if (flagged.length === 0) return report;

    const lines = flagged.map(
      (c) => `[${c.severity}] ${c.label}: ${c.message}`,
    );
    this.logger.warn(`PKI/Fabric Certificate Watchdog: ${lines.join(' | ')}`);
    if (this.notify?.isTelegramConfigured()) {
      await this.notify.sendTelegramAlert(
        'Cảnh báo hạn chứng thư PKI / Ví Hyperledger Fabric',
        lines,
      );
    }
    return report;
  }
}
