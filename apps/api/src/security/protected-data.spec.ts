import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import {
  currentPlatformProtection,
  LINUX_MASTER_KEY_PROTECTION,
  protectWithMasterKey,
  unprotectWithMasterKey,
  WINDOWS_DPAPI_PROTECTION,
} from './protected-data';

describe('cross-platform protected-data custody', () => {
  let tempDir: string;
  let keyFile: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'diplomachain-master-key-'));
    keyFile = join(tempDir, 'master.key');
    writeFileSync(keyFile, randomBytes(32).toString('hex') + '\n', {
      mode: 0o600,
    });
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('selects DPAPI on win32 and AES-256-GCM master key on Linux', () => {
    expect(currentPlatformProtection('win32')).toBe(WINDOWS_DPAPI_PROTECTION);
    expect(currentPlatformProtection('linux')).toBe(
      LINUX_MASTER_KEY_PROTECTION,
    );
  });

  it('encrypts and decrypts Linux wallet payloads with strict purpose binding', () => {
    const secret = Buffer.from('{"mspId":"Org1MSP","type":"X.509"}', 'utf8');
    const purpose =
      'diplomachain.fabric-wallet.v1:Org1MSP:' + 'a'.repeat(64);
    const sealed = protectWithMasterKey(secret, purpose, keyFile, false);
    expect(sealed.toString('utf8')).not.toContain('Org1MSP');

    const restored = unprotectWithMasterKey(sealed, purpose, keyFile, false);
    expect(restored.equals(secret)).toBe(true);

    expect(() =>
      unprotectWithMasterKey(sealed, purpose + 'x', keyFile, false),
    ).toThrow();
  });

  it('rejects tampered ciphertext or short master keys', () => {
    const secret = Buffer.from('sensitive-key-material', 'utf8');
    const sealed = protectWithMasterKey(secret, 'wallet-test', keyFile, false);
    const tampered = Buffer.from(sealed);
    tampered[tampered.length - 1] ^= 0xff;
    expect(() =>
      unprotectWithMasterKey(tampered, 'wallet-test', keyFile, false),
    ).toThrow();

    const weakKey = join(tempDir, 'weak.key');
    writeFileSync(weakKey, 'too-short', { mode: 0o600 });
    expect(() =>
      protectWithMasterKey(secret, 'wallet-test', weakKey, false),
    ).toThrow();
  });
});
