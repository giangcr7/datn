import { BadRequestException, GoneException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import * as projectionModule from '../database/diploma-projection';
import { ShareService } from './share.service';
import type { DatabaseService } from '../database/database.service';
import type { NotifyService } from '../notify/notify.service';
import type { VerifyService } from '../verify/verify.service';
import type { AuditService } from '../audit/audit.service';
import type { ConfigService } from '@nestjs/config';

describe('ShareService', () => {
  function fixture() {
    const database = {
      diploma: {
        findFirst: jest.fn(),
      },
      diplomaShare: {
        create: jest.fn().mockResolvedValue({}),
        findUnique: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const notify = {
      sendDiplomaShare: jest.fn().mockResolvedValue(undefined),
    };
    const audit = {
      log: jest.fn().mockResolvedValue(undefined),
    };
    const config = {
      get: jest.fn().mockReturnValue('http://localhost:3000'),
    };
    const verifyService = {
      verify: jest.fn().mockResolvedValue({
        success: true,
        isValid: true,
        verificationStatus: 'VERIFIED',
        message: 'verified',
        details: {
          studentName: 'Student',
          major: 'Program',
          grade: 'Good',
          issueDate: '2026-01-01',
        },
      }),
    };
    const service = new ShareService(
      database as unknown as DatabaseService,
      notify as unknown as NotifyService,
      verifyService as unknown as VerifyService,
      audit as unknown as AuditService,
      config as unknown as ConfigService,
    );
    return { database, notify, audit, verifyService, service };
  }

  it('accepts only an active, unexpired token and records access', async () => {
    const { database, verifyService, service } = fixture();
    const token = 'a'.repeat(64);
    const share = {
      id: 'share-id',
      diplomaId: 'diploma-id',
      revokedAt: null,
      firstAccessedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    };
    database.diplomaShare.findUnique.mockResolvedValue(share);

    const result = await service.verify(token);

    expect(database.diplomaShare.findUnique).toHaveBeenCalledWith({
      where: {
        tokenHash: createHash('sha256').update(token).digest('hex'),
      },
    });
    expect(database.diplomaShare.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'share-id' },
        data: expect.objectContaining({ firstAccessedAt: expect.any(Date) }),
      }),
    );
    expect(verifyService.verify).toHaveBeenCalledWith({ uuid: 'diploma-id' });
    expect(result).toMatchObject({ success: true, isValid: true });
  });

  it.each([
    { revokedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) },
    { revokedAt: null, expiresAt: new Date(Date.now() - 60_000) },
  ])('rejects unavailable shares', async (share) => {
    const { database, service } = fixture();
    database.diplomaShare.findUnique.mockResolvedValue({
      id: 'share-id',
      diplomaId: 'diploma-id',
      firstAccessedAt: null,
      ...share,
    });

    await expect(service.verify('b'.repeat(64))).rejects.toBeInstanceOf(
      GoneException,
    );
    expect(database.diplomaShare.update).not.toHaveBeenCalled();
  });

  it('creates independent tracked share links for multiple deduplicated emails', async () => {
    const { database, notify, audit, service } = fixture();
    jest
      .spyOn(projectionModule, 'diplomaProjection')
      .mockReturnValue({ status: 'ON_CHAIN' } as any);
    database.diploma.findFirst.mockResolvedValue({
      id: 'diploma-1',
      graduation: { student: { fullName: 'Lê Trường Giang' } },
    });

    const actor = {
      id: 'acc-1',
      email: 'student@tlu.edu.vn',
      role: 'student',
      studentId: 'stu-1',
      institutionId: 'inst-1',
    } as any;

    const res = await service.create(
      'diploma-1',
      ['HR@Company.vn', 'tuyendung@gmail.com', 'hr@company.vn'],
      720,
      actor,
      '127.0.0.1',
    );

    expect(res.totalCount).toBe(2);
    expect(res.sentCount).toBe(2);
    expect(res.shares).toHaveLength(2);
    expect(res.shares[0].shareUrl).not.toBe(res.shares[1].shareUrl);
    expect(database.diplomaShare.create).toHaveBeenCalledTimes(2);
    expect(notify.sendDiplomaShare).toHaveBeenCalledTimes(2);
    expect(audit.log).toHaveBeenCalledTimes(1);
  });

  it('rejects malformed recipient email addresses', async () => {
    const { service } = fixture();
    const actor = {
      id: 'acc-1',
      email: 'student@tlu.edu.vn',
      role: 'student',
      studentId: 'stu-1',
      institutionId: 'inst-1',
    } as any;

    await expect(
      service.create('diploma-1', ['ok@gmail.com', 'not-an-email'], 72, actor),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('streams verified signed PDF only when share token is active and unexpired', async () => {
    const { database, notify, verifyService, audit } = fixture();
    const pdfBuffer = Buffer.from('%PDF-1.7-signed-demo');
    const pdfSignatures = {
      verifyStored: jest.fn().mockResolvedValue({ valid: true }),
      getPdf: jest.fn().mockResolvedValue(pdfBuffer),
    };
    const serviceWithPdf = new ShareService(
      database as unknown as DatabaseService,
      notify as unknown as NotifyService,
      verifyService as unknown as VerifyService,
      audit as unknown as AuditService,
      { get: jest.fn().mockReturnValue('http://localhost:3000') } as unknown as ConfigService,
      pdfSignatures as any,
    );

    const token = 'c'.repeat(43);
    database.diplomaShare.findUnique.mockResolvedValue({
      id: 'share-pdf-1',
      diplomaId: 'diploma-pdf-1',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    });
    jest
      .spyOn(projectionModule, 'diplomaProjection')
      .mockReturnValue({ status: 'ON_CHAIN' } as any);
    database.diploma.findFirst.mockResolvedValue({
      id: 'diploma-pdf-1',
      certificateNo: 'KT25-OK-0001',
      status: 'ACTIVE',
      workflowStatus: 'APPROVED',
      signedDocuments: [{ id: 'doc-1' }],
      versions: [{ payload: { uuid: 'diploma-pdf-1' } }],
    });

    const out = await serviceWithPdf.downloadSharedPdf(token);
    expect(out.certificateNo).toBe('KT25-OK-0001');
    expect(out.buffer).toBe(pdfBuffer);
    expect(pdfSignatures.verifyStored).toHaveBeenCalledTimes(1);
  });
});
