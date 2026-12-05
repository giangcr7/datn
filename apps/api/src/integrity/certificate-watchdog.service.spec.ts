import {
  classifyDaysRemaining,
  inspectPemCertificate,
} from './certificate-watchdog.service';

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
