import {
  classifyDaysRemaining,
  extractPemFromContent,
  inspectPemCertificate,
} from './certificate-watchdog.service';

const SAMPLE_PEM = [
  '-----BEGIN CERTIFICATE-----',
  'MIIBkTCB+wIJAKHBfpegPjMCMA0GCSqGSIb3DQEBCwUAMBExDzANBgNVBAMMBnRl',
  '-----END CERTIFICATE-----',
].join('\n');

describe('CertificateWatchdogService helpers', () => {
  it('classifies expiry thresholds accurately', () => {
    expect(classifyDaysRemaining(-2)).toBe('EXPIRED');
    expect(classifyDaysRemaining(0)).toBe('EXPIRED');
    expect(classifyDaysRemaining(3)).toBe('CRITICAL');
    expect(classifyDaysRemaining(7)).toBe('CRITICAL');
    expect(classifyDaysRemaining(15)).toBe('WARNING');
    expect(classifyDaysRemaining(30)).toBe('WARNING');
    expect(classifyDaysRemaining(45)).toBe('NOTICE');
    expect(classifyDaysRemaining(60)).toBe('NOTICE');
    expect(classifyDaysRemaining(61)).toBe('OK');
    expect(classifyDaysRemaining(365)).toBe('OK');
  });

  it('extracts PEM from DPAPI-sealed Fabric wallet JSON before raw substring matching', () => {
    const dpapiWalletJson = JSON.stringify({
      format: 'diplomachain.fabric-wallet.v1',
      protection: 'windows-dpapi-current-user',
      mspId: 'Org1MSP',
      certificate: SAMPLE_PEM + '\n',
      protectedData: 'base64-encrypted-payload',
    });

    const extracted = extractPemFromContent(dpapiWalletJson);
    expect(extracted).toBe(SAMPLE_PEM);
  });

  it('extracts PEM from legacy Fabric credentials JSON wallet', () => {
    const fabricIdJson = JSON.stringify({
      mspId: 'Org1MSP',
      type: 'X.509',
      credentials: {
        certificate: SAMPLE_PEM + '\n',
        privateKey: '-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----',
      },
    });

    const extracted = extractPemFromContent(fabricIdJson);
    expect(extracted).toBe(SAMPLE_PEM);
  });

  it('extracts first PEM block from multi-certificate PEM bundle', () => {
    const bundle = `${SAMPLE_PEM}\n${SAMPLE_PEM}\n`;
    expect(extractPemFromContent(bundle)).toBe(SAMPLE_PEM);
  });

  it('returns ERROR severity for malformed PEM data', () => {
    const result = inspectPemCertificate(
      'test-cert',
      'Test Cert',
      'TEST_ENV',
      'not-a-valid-pem',
    );
    expect(result.severity).toBe('ERROR');
    expect(result.daysRemaining).toBeNull();
    expect(result.message).toContain('Không đọc được chứng thư X.509');
  });
});
