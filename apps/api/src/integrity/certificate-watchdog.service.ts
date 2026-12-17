import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { X509Certificate } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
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

export function extractPemFromContent(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 1. Parse JSON envelopes FIRST (DPAPI-sealed wallet v1 or Fabric .id JSON)
  // because JSON strings also contain the substring "-----BEGIN CERTIFICATE-----"
  // with escaped newlines, which OpenSSL rejects with "PEM routines::no start line".
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        credentials?: { certificate?: string };
        certificate?: string;
      };
      const cert = parsed?.credentials?.certificate ?? parsed?.certificate;
      if (typeof cert === 'string') {
        const match = cert.match(
          /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/,
        );
        if (match) return match[0];
      }
    } catch {
      // Fall through to raw PEM check if not valid JSON
    }
  }

  // 2. Raw PEM file or multi-certificate PEM bundle
  const pemMatch = trimmed.match(
    /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/,
  );
  return pemMatch ? pemMatch[0] : null;
}

@Injectable()
export class CertificateWatchdogService {
  private readonly logger = new Logger(CertificateWatchdogService.name);

  constructor(@Optional() private readonly notify?: NotifyService) {}

  private extractPemFromFile(filePath: string): string | null {
    const raw = readFileSync(filePath, 'utf8');
    return extractPemFromContent(raw);
  }

  private resolveConfiguredOcspUrl(): string | null {
    const direct = process.env.PDF_OCSP_URL?.trim();
    if (direct) return direct;
    const endpointsPath = process.env.PDF_PKI_ENDPOINTS_PATH?.trim();
    if (!endpointsPath || !existsSync(endpointsPath)) return null;
    try {
      const parsed = JSON.parse(readFileSync(endpointsPath, 'utf8')) as Record<
        string,
        { ocspUrl?: string }
      >;
      for (const entry of Object.values(parsed)) {
        if (typeof entry?.ocspUrl === 'string' && entry.ocspUrl.trim()) {
          return entry.ocspUrl.trim();
        }
      }
    } catch {
      // Ignore malformed endpoints file
    }
    return null;
  }

  inspectConfiguredCertificates(now = new Date()): CertificateWatchdogReport {
    const fabricBase = process.env.FABRIC_NETWORK_BASE?.trim()
      ? resolve(process.env.FABRIC_NETWORK_BASE.trim())
      : null;

    const candidates: Array<{
      id: string;
      label: string;
      source: string;
      configuredPath: string | null;
    }> = [
      {
        id: 'fabric-wallet-org1',
        label: 'Chứng thư ví Hyperledger Fabric (Org1MSP)',
        source: process.env.ORG1_WALLET_PATH?.trim()
          ? 'ORG1_WALLET_PATH'
          : 'FABRIC_NETWORK_BASE/wallet/issuer-org1.json',
        configuredPath:
          process.env.ORG1_WALLET_PATH?.trim() ||
          (fabricBase &&
          existsSync(join(fabricBase, 'wallet', 'issuer-org1.json'))
            ? join(fabricBase, 'wallet', 'issuer-org1.json')
            : null),
      },
      {
        id: 'fabric-wallet-org2',
        label: 'Chứng thư ví Hyperledger Fabric (Org2MSP)',
        source: 'ORG2_WALLET_PATH',
        configuredPath: process.env.ORG2_WALLET_PATH?.trim() || null,
      },
      {
        id: 'fabric-tls-cert',
        label: 'Chứng thư TLS Peer Hyperledger Fabric',
        source: process.env.ORG1_TLS_CERT_PATH?.trim()
          ? 'ORG1_TLS_CERT_PATH'
          : process.env.FABRIC_TLS_CERT_PATH?.trim()
            ? 'FABRIC_TLS_CERT_PATH'
            : 'FABRIC_NETWORK_BASE (tlsca.org1.example.com)',
        configuredPath:
          process.env.ORG1_TLS_CERT_PATH?.trim() ||
          process.env.FABRIC_TLS_CERT_PATH?.trim() ||
          (fabricBase &&
          existsSync(
            join(
              fabricBase,
              'blockchain-network',
              'organizations',
              'peerOrganizations',
              'org1.example.com',
              'tlsca',
              'tlsca.org1.example.com-cert.pem',
            ),
          )
            ? join(
                fabricBase,
                'blockchain-network',
                'organizations',
                'peerOrganizations',
                'org1.example.com',
                'tlsca',
                'tlsca.org1.example.com-cert.pem',
              )
            : null),
      },
      {
        id: 'pdf-signing-institution',
        label: 'Chứng thư ký số PDF PAdES (Nhà trường)',
        source: process.env.PDF_ORG2_CERT_PATH?.trim()
          ? 'PDF_ORG2_CERT_PATH'
          : process.env.PDF_SIGNING_HEADQUARTERS_CERT_PATH?.trim()
            ? 'PDF_SIGNING_HEADQUARTERS_CERT_PATH'
            : 'PDF_SIGNING_CERT_PATH',
        configuredPath:
          process.env.PDF_ORG2_CERT_PATH?.trim() ||
          process.env.PDF_SIGNING_HEADQUARTERS_CERT_PATH?.trim() ||
          process.env.PDF_SIGNING_CERT_PATH?.trim() ||
          null,
      },
      {
        id: 'pdf-signing-ca',
        label: 'Chứng thư CA tin cậy ký số PDF (PKI)',
        source: process.env.PDF_PKI_TRUST_BUNDLE_PATH?.trim()
          ? 'PDF_PKI_TRUST_BUNDLE_PATH'
          : process.env.PDF_CA_BUNDLE_PATH?.trim()
            ? 'PDF_CA_BUNDLE_PATH'
            : 'PDF_SIGNING_CA_CERT_PATH',
        configuredPath:
          process.env.PDF_PKI_TRUST_BUNDLE_PATH?.trim() ||
          process.env.PDF_CA_BUNDLE_PATH?.trim() ||
          process.env.PDF_SIGNING_CA_CERT_PATH?.trim() ||
          null,
      },
    ];

    const certificates: WatchedCertificateStatus[] = [];
    const seenPaths = new Set<string>();

    for (const item of candidates) {
      const configuredPath = item.configuredPath;
      if (!configuredPath) continue;
      const normalizedPath = resolve(configuredPath);
      if (seenPaths.has(normalizedPath)) continue;
      seenPaths.add(normalizedPath);
      if (!existsSync(normalizedPath)) {
        certificates.push({
          id: item.id,
          label: item.label,
          source: item.source,
          subject: null,
          validFrom: null,
          validTo: null,
          daysRemaining: null,
          severity: 'ERROR',
          message: `Không tìm thấy tệp chứng thư được cấu hình (${item.source})`,
        });
        continue;
      }
      const pem = this.extractPemFromFile(normalizedPath);
      if (!pem) {
        certificates.push({
          id: item.id,
          label: item.label,
          source: item.source,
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
        inspectPemCertificate(item.id, item.label, item.source, pem, now),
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
        ocspUrl: this.resolveConfiguredOcspUrl(),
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
