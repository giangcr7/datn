import { ConflictException, ForbiddenException } from '@nestjs/common';
import { PdfSignatureService } from './pdf-signature.service';
import * as diplomaHash from '../database/diploma-hash';
import type { AuthActor } from '../auth/auth-actor';
import type { DiplomaWithRelations } from '../database/diploma-projection';
import type { Prisma } from '../generated/prisma/client';
import { envValidationSchema } from '../config/env.validation';

describe('PDF signature security boundaries', () => {
  const service = new PdfSignatureService({} as never);
  it.each([
    { role: 'admin', org: 'ORG2' },
    { role: 'student', org: 'ORG2' },
    {
      role: 'university',
      org: 'ORG2',
      isHeadquarters: true,
      canApproveDiplomas: false,
    },
    { role: 'university', org: 'ORG2', campusId: 'other-campus' },
  ])('rejects unauthorized campus signing: %j', async (actor) => {
    await expect(
      service.prepareFinal(
        {} as Prisma.TransactionClient,
        { campusId: 'campus' } as DiplomaWithRelations,
        actor as unknown as AuthActor,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  it.each([
    {
      role: 'admin',
      org: 'ORG1',
      isHeadquarters: true,
      canApproveDiplomas: true,
    },
    {
      role: 'university',
      org: 'ORG2',
      isHeadquarters: false,
      canApproveDiplomas: true,
    },
    {
      role: 'university',
      org: 'ORG1',
      isHeadquarters: true,
      canApproveDiplomas: false,
    },
  ])('rejects unauthorized final signing: %j', async (actor) => {
    await expect(
      service.prepareFinal(
        {} as Prisma.TransactionClient,
        {} as DiplomaWithRelations,
        actor as unknown as AuthActor,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  it.each([
    { actorId: 'officer', basePayloadHash: 'hash-of-older-data' },
    { actorId: 'another-officer', basePayloadHash: 'current' },
  ])('stores nothing when the signed draft is stale: %j', async (draft) => {
    const create = jest.fn();
    const put = jest.fn();
    const stale = new PdfSignatureService({ put } as never);
    const diploma = {
      id: 'diploma',
      campusId: 'campus',
      institutionId: 'school',
      currentVersion: 1,
    } as DiplomaWithRelations;
    const payload = jest
      .spyOn(diplomaHash, 'diplomaPayload')
      .mockReturnValue({ uuid: 'diploma' } as never);
    const hash = jest
      .spyOn(diplomaHash, 'payloadHash')
      .mockReturnValue('current');
    try {
      await expect(
        stale.prepareFinal(
          {
            signedDiplomaDocument: {
              findUnique: jest.fn().mockResolvedValue(null),
              create,
            },
          } as never,
          diploma,
          {
            id: 'officer',
            role: 'university',
            isHeadquarters: true,
            canApproveDiplomas: true,
            campusId: 'campus',
            institutionId: 'school',
          } as AuthActor,
          draft as never,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    } finally {
      payload.mockRestore();
      hash.mockRestore();
    }
    expect(put).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
  const base = {
    DATABASE_URL: 'postgresql://localhost/test',
    JWT_SECRET: 'x'.repeat(32),
    NODE_ENV: 'production',
  };
  it('forbids demo certificates in production', () => {
    expect(
      envValidationSchema.validate({ ...base, PDF_SIGNING_MODE: 'demo' }).error
        ?.message,
    ).toContain('demo');
  });
  it('refuses missing real certificate configuration', () => {
    expect(
      envValidationSchema.validate({ ...base, PDF_SIGNING_MODE: 'certificate' })
        .error?.message,
    ).toContain('ORG2');
  });
  it('keeps disabled signing explicit without granting signing rights', () => {
    expect(
      envValidationSchema.validate({ ...base, PDF_SIGNING_MODE: 'disabled' })
        .error,
    ).toBeUndefined();
  });
});
