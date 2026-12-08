import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { AdminUsersService } from './admin-users.service';
import type { AuthActor } from './auth-actor';
import type { DatabaseService } from '../database/database.service';
import type { AuditService } from '../audit/audit.service';
import { Role } from '../generated/prisma/client';

const adminActor = {
  id: 'admin-1',
  email: 'admin@tlu.edu.vn',
  role: 'admin',
  institutionId: 'inst-1',
  campusId: 'campus-hq',
  membershipId: 'mem-admin',
  isHeadquarters: true,
  canApproveDiplomas: false,
} as AuthActor;

function setup() {
  const transaction = {
    account: {
      create: jest.fn(),
      update: jest.fn(),
    },
    accountMembership: {
      update: jest.fn(),
    },
    refreshSession: {
      updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      update: jest.fn().mockResolvedValue({}),
    },
    institution: {
      update: jest.fn(),
    },
  };
  const database = {
    account: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn(),
    },
    campus: {
      findFirst: jest.fn(),
    },
    refreshSession: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
    },
    institution: {
      findUnique: jest.fn(),
    },
    $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(transaction)),
  };
  const audit = {
    log: jest.fn().mockResolvedValue(undefined),
  };
  const service = new AdminUsersService(
    database as unknown as DatabaseService,
    audit as unknown as AuditService,
  );
  return { service, database, transaction, audit };
}

describe('AdminUsersService', () => {
  it.each(['university', 'student', 'employer'] as const)(
    'rejects non-admin role: %s',
    async (role) => {
      const { service } = setup();
      await expect(
        service.listUsers({ ...adminActor, role }),
      ).rejects.toThrow(ForbiddenException);
    },
  );

  it('prevents admin from locking their own account', async () => {
    const { service } = setup();
    await expect(
      service.updateUserStatus(adminActor.id, { active: false }, adminActor),
    ).rejects.toThrow(BadRequestException);
  });

  it('locks user, increments sessionVersion, revokes refresh sessions and writes audit log', async () => {
    const { service, database, transaction, audit } = setup();
    database.account.findFirst.mockResolvedValue({
      id: 'user-2',
      email: 'officer@tlu.edu.vn',
      displayName: 'Cán bộ A',
      active: true,
      memberships: [],
    });
    transaction.account.update.mockResolvedValue({
      id: 'user-2',
      email: 'officer@tlu.edu.vn',
      displayName: 'Cán bộ A',
      active: false,
    });

    const result = await service.updateUserStatus(
      'user-2',
      { active: false, reason: 'Nghỉ công tác' },
      adminActor,
      '127.0.0.1',
    );

    expect(result.active).toBe(false);
    expect(result.revokedSessions).toBe(2);
    expect(transaction.account.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-2' },
        data: expect.objectContaining({
          active: false,
          sessionVersion: { increment: 1 },
        }),
      }),
    );
    expect(transaction.refreshSession.updateMany).toHaveBeenCalled();
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ADMIN_UPDATE_USER_STATUS',
        target: 'user-2',
      }),
      transaction,
    );
  });

  it('rejects duplicate email when creating a user', async () => {
    const { service, database } = setup();
    database.account.findUnique.mockResolvedValue({ id: 'existing-1' });
    await expect(
      service.createUser(
        {
          email: 'dup@tlu.edu.vn',
          displayName: 'Cán bộ B',
          password: 'StrongPassword@2026',
          role: 'UNIVERSITY',
        },
        adminActor,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('grants canApproveDiplomas only for UNIVERSITY membership at HQ', async () => {
    const { service, database, transaction, audit } = setup();
    database.account.findFirst.mockResolvedValue({
      id: 'user-3',
      email: 'student@tlu.edu.vn',
      displayName: 'Sinh viên A',
      active: true,
      memberships: [
        {
          id: 'm-1',
          role: Role.STUDENT,
          canApproveDiplomas: false,
          campus: { isHeadquarters: true },
        },
      ],
    });

    await expect(
      service.updateUserPermission(
        'user-3',
        { canApproveDiplomas: true },
        adminActor,
      ),
    ).rejects.toThrow(BadRequestException);

    database.account.findFirst.mockResolvedValue({
      id: 'user-4',
      email: 'officer2@tlu.edu.vn',
      displayName: 'Cán bộ C',
      active: true,
      memberships: [
        {
          id: 'm-2',
          role: Role.UNIVERSITY,
          canApproveDiplomas: false,
          campus: { isHeadquarters: true },
        },
      ],
    });
    transaction.accountMembership.update.mockResolvedValue({
      id: 'm-2',
      role: Role.UNIVERSITY,
      canApproveDiplomas: true,
    });

    const updated = await service.updateUserPermission(
      'user-4',
      { canApproveDiplomas: true, reason: 'Phân công duyệt đợt 2026' },
      adminActor,
    );
    expect(updated.canApproveDiplomas).toBe(true);
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ADMIN_UPDATE_USER_PERMISSION',
        target: 'user-4',
      }),
      transaction,
    );
  });

  it('resets password with mustChangePassword=true and revokes active sessions', async () => {
    const { service, database, transaction, audit } = setup();
    database.account.findFirst.mockResolvedValue({
      id: 'user-5',
      email: 'officer3@tlu.edu.vn',
      displayName: 'Cán bộ D',
      active: true,
      memberships: [],
    });

    const res = await service.resetUserPassword(
      'user-5',
      { newPassword: 'TempPassword@2026', reason: 'Quên mật khẩu' },
      adminActor,
    );
    expect(res.success).toBe(true);
    expect(transaction.account.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-5' },
        data: expect.objectContaining({
          mustChangePassword: true,
          sessionVersion: { increment: 1 },
        }),
      }),
    );
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ADMIN_RESET_PASSWORD' }),
      transaction,
    );
  });
});
