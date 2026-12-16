import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { compare } from 'bcryptjs';
import ExcelJS from 'exceljs';
import { StudentsService } from './students.service';
import { AuthService } from '../auth/auth.service';
import type { AuthActor } from '../auth/auth-actor';
import type { DatabaseService } from '../database/database.service';
import type { JwtService } from '@nestjs/jwt';
import type { AuditService } from '../audit/audit.service';
import type { NotifyService } from '../notify/notify.service';
import { Prisma } from '../generated/prisma/client';

const actor = {
  id: 'staff',
  email: 'staff@example.test',
  role: 'university',
  institutionId: 'institution',
  campusId: 'campus',
} as AuthActor;
const code = '0099999981';
const name = 'Student One';
const email = 'student.one@example.test';

function fixture() {
  const transaction = {
    student: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'student' }),
      update: jest.fn().mockResolvedValue({}),
    },
    enrollment: { findFirst: jest.fn().mockResolvedValue(null) },
    account: { create: jest.fn().mockResolvedValue({ id: 'account' }) },
    accountMembership: { create: jest.fn().mockResolvedValue({}) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
  const database = {
    $transaction: jest
      .fn()
      .mockImplementation((callback) => callback(transaction)),
  };
  const service = new StudentsService(database as unknown as DatabaseService);
  const existing = {
    id: 'student',
    studentCode: code,
    fullName: name,
    contactEmail: email,
    account: { email, memberships: [{ id: 'membership' }] },
  };
  return { service, transaction, database, existing };
}

async function excel(
  rows: string[][],
  headers = ['MSSV', 'Họ và tên', 'Email'],
) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Students');
  sheet.addRow(headers);
  sheet.addRows(rows);
  return Buffer.from(await workbook.xlsx.writeBuffer()).toString('base64');
}

describe('student detail lookup', () => {
  it('returns the selected student with scoped training and diploma details', async () => {
    const database = {
      student: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'student',
          studentCode: code,
          fullName: name,
          dateOfBirth: new Date('2000-01-02'),
          birthPlace: 'Hà Nội',
          gender: 'MALE',
          ethnicity: 'Kinh',
          nationality: 'Việt Nam',
          contactEmail: email,
          phone: '0900000000',
          createdAt: new Date('2025-01-01T00:00:00Z'),
          updatedAt: new Date('2025-01-02T00:00:00Z'),
          account: {
            id: 'account',
            email,
            active: true,
            mustChangePassword: false,
            createdAt: new Date('2025-01-01T00:00:00Z'),
            updatedAt: new Date('2025-01-02T00:00:00Z'),
          },
          enrollments: [
            {
              id: 'enrollment',
              program: {
                id: 'program',
                name: 'Công nghệ thông tin',
                nameEn: null,
              },
              campus: { id: 'campus', code: 'CS1', name: 'Cơ sở 1' },
              academicClass: { id: 'class', code: 'CNTT01', cohortCode: 'K20' },
              startYear: 2020,
              endYear: 2024,
              cohortCode: 'K20',
              createdAt: new Date('2020-09-01T00:00:00Z'),
            },
          ],
          graduations: [
            {
              id: 'graduation',
              graduationYear: 2024,
              gpa: 3.5,
              gpaScale: 4,
              classification: 'GOOD',
              degreeType: 'BACHELOR',
              specialization: null,
              program: {
                id: 'program',
                name: 'Công nghệ thông tin',
                nameEn: null,
              },
              decision: null,
              enrollment: null,
              diplomas: [
                {
                  id: 'diploma',
                  certificateNo: 'A-001',
                  registryNo: 'S-001',
                  issuedOn: new Date('2024-07-01'),
                  status: 'ACTIVE',
                  workflowStatus: 'APPROVED',
                  revokedReason: null,
                  revokedAt: null,
                  versions: [
                    {
                      version: 1,
                      payloadHash: 'hash',
                      anchors: [
                        {
                          status: 'COMMITTED',
                          transactionId: 'tx-1',
                          blockNumber: BigInt(7),
                          committedAt: new Date('2024-07-02T00:00:00Z'),
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        }),
      },
    };
    const service = new StudentsService(database as unknown as DatabaseService);

    await expect(service.findOne('student', actor)).resolves.toMatchObject({
      success: true,
      data: {
        studentId: code,
        account: { status: 'ACTIVE' },
        enrollments: [{ campus: { code: 'CS1' } }],
        graduations: [
          {
            diplomas: [
              {
                certificateNo: 'A-001',
                anchor: { blockNumber: '7', transactionId: 'tx-1' },
              },
            ],
          },
        ],
      },
    });
    expect(database.student.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'student',
          institutionId: actor.institutionId,
        }),
      }),
    );
  });
});

describe('student account creation', () => {
  it('creates a pending account with a hashed temporary password', async () => {
    const { service, transaction } = fixture();
    await expect(service.create(name, email, code, actor)).resolves.toEqual({
      success: true,
      created: true,
    });
    const account = transaction.account.create.mock.calls[0][0].data;
    expect(account.mustChangePassword).toBe(true);
    expect(account.passwordHash).toMatch(/^\$2[aby]\$08\$/);
    expect(await compare('any-password', account.passwordHash)).toBe(false);
    expect(transaction.student.update).not.toHaveBeenCalled();
    expect(transaction.auditLog.create).toHaveBeenCalledTimes(1);
    expect(transaction.accountMembership.create).toHaveBeenCalledWith({
      data: { accountId: 'account', campusId: actor.campusId, role: 'STUDENT' },
    });
    await service.create(
      'Student Two',
      'two@example.test',
      '0099999982',
      actor,
    );
    expect(
      transaction.account.create.mock.calls[1][0].data.passwordHash,
    ).not.toBe(account.passwordHash);
  });

  it('can create a profile without creating a login account', async () => {
    const { transaction, database } = fixture();
    const notify = {
      sendStudentTemporaryPassword: jest.fn(),
    } as unknown as NotifyService;
    const service = new StudentsService(
      database as unknown as DatabaseService,
      notify,
    );
    await expect(
      service.create(name, email, code, actor, { createAccount: false }),
    ).resolves.toEqual({ success: true, created: true });
    expect(transaction.account.create).not.toHaveBeenCalled();
    expect(transaction.accountMembership.create).not.toHaveBeenCalled();
    expect(notify.sendStudentTemporaryPassword).not.toHaveBeenCalled();
    expect(transaction.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'CREATE_STUDENT' }),
      }),
    );
  });

  it('does not let a pending marker authenticate through the actual login service', async () => {
    const { service, transaction } = fixture();
    await service.create(name, email, code, actor);
    const passwordHash =
      transaction.account.create.mock.calls[0][0].data.passwordHash;
    const log = jest.fn();
    const auth = new AuthService(
      {
        account: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'account',
            active: true,
            passwordHash,
            memberships: [{ role: 'STUDENT' }],
          }),
        },
      } as unknown as DatabaseService,
      {} as JwtService,
      { log } as unknown as AuditService,
      {} as NotifyService,
    );
    await expect(
      auth.login(email, passwordHash, 'student'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ result: 'FAILED' }),
    );
  });

  it('skips an identical existing campus account without overwriting it', async () => {
    const { service, transaction, existing } = fixture();
    transaction.student.findUnique.mockResolvedValue(existing);
    await expect(
      service.create(name, email, code, actor, { skipExisting: true }),
    ).resolves.toEqual({ success: true, created: false });
    expect(transaction.enrollment.findFirst).not.toHaveBeenCalled();
    expect(transaction.account.create).not.toHaveBeenCalled();
    expect(transaction.student.update).not.toHaveBeenCalled();
    expect(transaction.auditLog.create).not.toHaveBeenCalled();
    expect(transaction.student.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        include: {
          account: {
            select: {
              email: true,
              memberships: {
                where: {
                  campusId: actor.campusId,
                  role: 'STUDENT',
                  active: true,
                },
                select: { id: true },
              },
            },
          },
        },
      }),
    );
  });

  it('still rejects duplicate accounts when creating manually', async () => {
    const { service, transaction, existing } = fixture();
    transaction.student.findUnique.mockResolvedValue(existing);
    await expect(
      service.create(name, email, code, actor),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('can add an account for a campus academic profile with no account yet', async () => {
    const { service, transaction, existing } = fixture();
    transaction.student.findUnique.mockResolvedValue({
      ...existing,
      contactEmail: null,
      account: null,
    });
    transaction.enrollment.findFirst.mockResolvedValue({ id: 'enrollment' });
    await expect(service.create(name, email, code, actor)).resolves.toEqual({
      success: true,
      created: true,
    });
    expect(transaction.student.create).not.toHaveBeenCalled();
    expect(transaction.student.update).toHaveBeenCalledWith({
      where: { id: 'student' },
      data: { contactEmail: email },
    });
  });

  it('rejects a student outside the active campus even during retry', async () => {
    const { service, transaction, existing } = fixture();
    transaction.student.findUnique.mockResolvedValue({
      ...existing,
      account: { email, memberships: [] },
    });
    await expect(
      service.create(name, email, code, actor, { skipExisting: true }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(transaction.account.create).not.toHaveBeenCalled();
  });

  it.each([
    ['different name', { fullName: 'Other Student' }],
    ['different profile email', { contactEmail: 'other@example.test' }],
    [
      'different account email',
      {
        account: {
          email: 'other@example.test',
          memberships: [{ id: 'membership' }],
        },
      },
    ],
  ])('rejects %s instead of silently skipping', async (_, changed) => {
    const { service, transaction, existing } = fixture();
    transaction.student.findUnique.mockResolvedValue({
      ...existing,
      ...changed,
    });
    await expect(
      service.create(name, email, code, actor, { skipExisting: true }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(transaction.account.create).not.toHaveBeenCalled();
  });

  it('maps a concurrent unique constraint violation to a conflict', async () => {
    const { service, transaction } = fixture();
    transaction.account.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('duplicate', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    await expect(
      service.create(name, email, code, actor),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects non-staff actors before writing anything', async () => {
    const { service, database } = fixture();
    await expect(
      service.create(name, email, code, { ...actor, role: 'student' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(database.$transaction).not.toHaveBeenCalled();
  });
});

describe('student profile CRUD', () => {
  function crudFixture(student: any) {
    const transaction = {
      student: {
        findFirst: jest.fn().mockResolvedValue(student),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            ...student,
            fullName: data.fullName || student.fullName,
            contactEmail: data.contactEmail || student.contactEmail,
            dateOfBirth: data.dateOfBirth || student.dateOfBirth,
          }),
        ),
        delete: jest.fn().mockResolvedValue({}),
      },
      account: { update: jest.fn().mockResolvedValue({}) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const database = {
      $transaction: jest
        .fn()
        .mockImplementation((callback) => callback(transaction)),
    };
    return {
      service: new StudentsService(database as unknown as DatabaseService),
      transaction,
      database,
    };
  }

  it('updates profile fields and keeps the linked account in sync', async () => {
    const { service, transaction } = crudFixture({
      id: 'student',
      studentCode: code,
      fullName: name,
      contactEmail: email,
      dateOfBirth: null,
      account: { id: 'account', email },
    });
    await expect(
      service.update(
        'student',
        {
          name: 'Updated Student',
          email: 'updated@example.test',
          dateOfBirth: '2001-02-03',
          phone: '0900000000',
        },
        actor,
      ),
    ).resolves.toMatchObject({
      success: true,
      data: { name: 'Updated Student', email: 'updated@example.test' },
    });
    expect(transaction.account.update).toHaveBeenCalledWith({
      where: { id: 'account' },
      data: {
        displayName: 'Updated Student',
        email: 'updated@example.test',
      },
    });
    expect(transaction.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'UPDATE_STUDENT' }),
      }),
    );
  });

  it('rejects deletion when the profile has training data', async () => {
    const { service, transaction } = crudFixture({
      id: 'student',
      account: null,
      _count: { enrollments: 1, graduations: 0 },
    });
    await expect(service.remove('student', actor)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(transaction.student.delete).not.toHaveBeenCalled();
  });

  it('deletes an unlinked accountless profile and records the audit event', async () => {
    const { service, transaction } = crudFixture({
      id: 'student',
      account: null,
      _count: { enrollments: 0, graduations: 0 },
    });
    await expect(service.remove('student', actor)).resolves.toEqual({
      success: true,
      id: 'student',
    });
    expect(transaction.student.delete).toHaveBeenCalledWith({
      where: { id: 'student' },
    });
    expect(transaction.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'DELETE_STUDENT' }),
      }),
    );
  });
});

describe('student Excel imports', () => {
  it('sends newly created account emails in parallel batches', async () => {
    const { database } = fixture();
    let active = 0;
    let maxActive = 0;
    const notify = {
      sendStudentTemporaryPassword: jest.fn(async () => {
        active++;
        maxActive = Math.max(maxActive, active);
        await Promise.resolve();
        active--;
      }),
    } as unknown as NotifyService;
    const service = new StudentsService(
      database as unknown as DatabaseService,
      notify,
    );

    const result = await service.importFromExcel(
      'students.xlsx',
      await excel([
        ['0099999981', 'Student One', 'one@example.test'],
        ['0099999982', 'Student Two', 'two@example.test'],
        ['0099999983', 'Student Three', 'three@example.test'],
      ]),
      actor,
    );

    expect(result).toMatchObject({
      created: 3,
      skipped: 0,
      failed: 0,
      emailFailed: 0,
    });
    expect(notify.sendStudentTemporaryPassword).toHaveBeenCalledTimes(3);
    expect(maxActive).toBe(3);
  });

  it('imports 1000 rows through the real creation path with unique hashes', async () => {
    const { service, transaction } = fixture();
    const rows = Array.from({ length: 1000 }, (_, i) => [
      String(9900000000 + i),
      'Student ' + i,
      'sv.' + i + '@example.test',
    ]);
    const result = await service.importFromExcel(
      'students.xlsx',
      await excel(rows),
      actor,
    );
    expect(result).toMatchObject({
      success: true,
      created: 1000,
      skipped: 0,
      failed: 0,
      total: 1000,
      errors: [],
    });
    expect(transaction.account.create).toHaveBeenCalledTimes(1000);
    expect(
      new Set(
        transaction.account.create.mock.calls.map(
          ([input]) => input.data.passwordHash,
        ),
      ).size,
    ).toBe(1000);
  }, 120000);

  it('can safely retry a 1000-row file without creating accounts or errors', async () => {
    const { service, transaction } = fixture();
    const rows = Array.from({ length: 1000 }, (_, i) => [
      String(9900000000 + i),
      'Student ' + i,
      'sv.' + i + '@example.test',
    ]);
    transaction.student.findUnique.mockImplementation(async ({ where }) => {
      const index =
        Number(where.institutionId_studentCode.studentCode) - 9900000000;
      return {
        id: 'student-' + index,
        fullName: rows[index][1],
        contactEmail: rows[index][2],
        account: { email: rows[index][2], memberships: [{ id: 'membership' }] },
      };
    });
    const result = await service.importFromExcel(
      'students.xlsx',
      await excel(rows),
      actor,
    );
    expect(result).toMatchObject({
      success: true,
      created: 0,
      skipped: 1000,
      failed: 0,
      total: 1000,
      errors: [],
    });
    expect(transaction.account.create).not.toHaveBeenCalled();
    expect(transaction.student.update).not.toHaveBeenCalled();
  }, 30000);

  it('counts duplicate, invalid and newly created rows separately and ignores empty rows', async () => {
    const { service, transaction, existing } = fixture();
    transaction.student.findUnique.mockImplementation(async ({ where }) =>
      where.institutionId_studentCode.studentCode === code ? existing : null,
    );
    const result = await service.importFromExcel(
      'students.xlsx',
      await excel([
        [code, name, email],
        ['0099999982', 'Student Two', 'two@example.test'],
        ['bad-code', 'Student Three', 'three@example.test'],
        ['', '', ''],
      ]),
      actor,
    );
    expect(result).toMatchObject({
      created: 1,
      skipped: 1,
      failed: 1,
      total: 3,
      errors: [{ row: 4, message: expect.any(String) }],
    });
  }, 30000);

  it('rejects diploma registry headers instead of trying to create accounts', async () => {
    const { service, transaction } = fixture();
    await expect(
      service.importFromExcel(
        'registry.xlsx',
        await excel([[code, name]], ['MSSV', 'Họ và tên']),
        actor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction.account.create).not.toHaveBeenCalled();
  }, 30000);

  it('rejects more than 1000 students before writing', async () => {
    const { service, transaction } = fixture();
    await expect(
      service.importFromExcel(
        'students.xlsx',
        await excel(Array.from({ length: 1001 }, () => [code, name, email])),
        actor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction.account.create).not.toHaveBeenCalled();
  }, 120000);

  it('rejects invalid Excel data', async () => {
    const { service } = fixture();
    await expect(
      service.importFromExcel(
        'students.xlsx',
        Buffer.from('not-an-xlsx').toString('base64'),
        actor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
