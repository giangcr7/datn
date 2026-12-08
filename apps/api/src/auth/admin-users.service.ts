import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { hash } from 'bcryptjs';
import { AuditAction, AuditService } from '../audit/audit.service';
import { DatabaseService } from '../database/database.service';
import { Role } from '../generated/prisma/client';
import type { AuthActor } from './auth-actor';
import type {
  CreateAdminUserDto,
  ResetUserPasswordDto,
  UpdateInstitutionDto,
  UpdateUserPermissionDto,
  UpdateUserStatusDto,
} from './admin-users.dto';
import { assertNewPassword } from './password-policy';

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private assertAdmin(actor?: AuthActor): AuthActor {
    if (!actor || actor.role !== 'admin' || !actor.institutionId) {
      throw new ForbiddenException(
        'Chỉ Quản trị viên hệ thống được thực hiện thao tác này',
      );
    }
    return actor;
  }

  private async findScopedAccount(accountId: string, institutionId: string) {
    const account = await this.database.account.findFirst({
      where: {
        id: accountId,
        memberships: { some: { campus: { institutionId } } },
      },
      include: {
        student: { select: { studentCode: true } },
        memberships: {
          where: { campus: { institutionId } },
          include: {
            campus: {
              select: {
                id: true,
                code: true,
                name: true,
                isHeadquarters: true,
                active: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!account) {
      throw new NotFoundException(
        'Không tìm thấy tài khoản trong phạm vi nhà trường',
      );
    }
    return account;
  }

  async listUsers(actor: AuthActor) {
    const admin = this.assertAdmin(actor);
    const now = new Date();
    const accounts = await this.database.account.findMany({
      where: {
        memberships: {
          some: { campus: { institutionId: admin.institutionId } },
        },
      },
      select: {
        id: true,
        email: true,
        displayName: true,
        active: true,
        mustChangePassword: true,
        createdAt: true,
        student: { select: { studentCode: true } },
        memberships: {
          where: { campus: { institutionId: admin.institutionId } },
          select: {
            id: true,
            role: true,
            campusId: true,
            active: true,
            canApproveDiplomas: true,
            campus: {
              select: {
                code: true,
                name: true,
                isHeadquarters: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        _count: {
          select: {
            sessions: {
              where: { revokedAt: null, expiresAt: { gt: now } },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    return accounts.map((account) => ({
      id: account.id,
      email: account.email,
      displayName: account.displayName,
      active: account.active,
      mustChangePassword: account.mustChangePassword,
      studentCode: account.student?.studentCode ?? null,
      activeSessionsCount: account._count.sessions,
      createdAt: account.createdAt,
      memberships: account.memberships.map((m) => ({
        id: m.id,
        role: m.role,
        campusId: m.campusId,
        campusCode: m.campus.code,
        campusName: m.campus.name,
        isHeadquarters: m.campus.isHeadquarters,
        canApproveDiplomas: m.canApproveDiplomas,
        active: m.active,
      })),
    }));
  }

  async createUser(body: CreateAdminUserDto, actor: AuthActor, ip?: string) {
    const admin = this.assertAdmin(actor);
    const email = body.email.trim().toLowerCase();
    const displayName = body.displayName.trim();
    assertNewPassword(body.password);

    const existing = await this.database.account.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('Email tài khoản đã tồn tại trong hệ thống');
    }

    const campus = body.campusId
      ? await this.database.campus.findFirst({
          where: {
            id: body.campusId,
            institutionId: admin.institutionId,
            active: true,
          },
        })
      : await this.database.campus.findFirst({
          where: {
            institutionId: admin.institutionId,
            isHeadquarters: true,
            active: true,
          },
          orderBy: { createdAt: 'asc' },
        });
    if (!campus) {
      throw new BadRequestException(
        'Không tìm thấy cơ sở hoạt động hợp lệ trong phạm vi nhà trường',
      );
    }

    const role = body.role === 'ADMIN' ? Role.ADMIN : Role.UNIVERSITY;
    const canApproveDiplomas =
      role === Role.UNIVERSITY &&
      campus.isHeadquarters &&
      Boolean(body.canApproveDiplomas);
    const passwordHash = await hash(body.password, 10);

    const created = await this.database.$transaction(async (transaction) => {
      const account = await transaction.account.create({
        data: {
          email,
          displayName,
          passwordHash,
          active: true,
          mustChangePassword: true,
          memberships: {
            create: {
              campusId: campus.id,
              role,
              active: true,
              canApproveDiplomas,
            },
          },
        },
        include: {
          memberships: {
            include: {
              campus: {
                select: { code: true, name: true, isHeadquarters: true },
              },
            },
          },
        },
      });

      await this.audit.log(
        {
          userId: admin.id,
          institutionId: admin.institutionId,
          userEmail: admin.email,
          action: AuditAction.ADMIN_CREATE_USER,
          target: account.id,
          metadata: {
            email: account.email,
            displayName: account.displayName,
            role,
            campusId: campus.id,
            campusCode: campus.code,
            canApproveDiplomas,
          },
          ip,
        },
        transaction,
      );

      return account;
    });

    return {
      id: created.id,
      email: created.email,
      displayName: created.displayName,
      active: created.active,
      mustChangePassword: created.mustChangePassword,
      studentCode: null,
      activeSessionsCount: 0,
      createdAt: created.createdAt,
      memberships: created.memberships.map((m) => ({
        id: m.id,
        role: m.role,
        campusId: m.campusId,
        campusCode: m.campus.code,
        campusName: m.campus.name,
        isHeadquarters: m.campus.isHeadquarters,
        canApproveDiplomas: m.canApproveDiplomas,
        active: m.active,
      })),
    };
  }

  async updateUserStatus(
    accountId: string,
    body: UpdateUserStatusDto,
    actor: AuthActor,
    ip?: string,
  ) {
    const admin = this.assertAdmin(actor);
    if (accountId === admin.id && !body.active) {
      throw new BadRequestException(
        'Quản trị viên không thể tự khóa tài khoản của chính mình',
      );
    }

    const account = await this.findScopedAccount(
      accountId,
      admin.institutionId!,
    );
    const reason = body.reason?.trim() || undefined;
    const now = new Date();

    const result = await this.database.$transaction(async (transaction) => {
      const updated = await transaction.account.update({
        where: { id: account.id },
        data: {
          active: body.active,
          ...(!body.active ? { sessionVersion: { increment: 1 } } : {}),
        },
        select: { id: true, email: true, displayName: true, active: true },
      });

      let revokedSessions = 0;
      if (!body.active) {
        const revoked = await transaction.refreshSession.updateMany({
          where: { accountId: account.id, revokedAt: null },
          data: { revokedAt: now },
        });
        revokedSessions = revoked.count;
      }

      await this.audit.log(
        {
          userId: admin.id,
          institutionId: admin.institutionId,
          userEmail: admin.email,
          action: AuditAction.ADMIN_UPDATE_USER_STATUS,
          target: account.id,
          metadata: {
            targetEmail: account.email,
            previousActive: account.active,
            active: body.active,
            revokedSessions,
            reason,
          },
          ip,
        },
        transaction,
      );

      return { ...updated, revokedSessions };
    });

    return {
      success: true,
      ...result,
      message: body.active
        ? 'Đã mở khóa tài khoản thành công'
        : 'Đã khóa tài khoản và thu hồi toàn bộ phiên đăng nhập',
    };
  }

  async updateUserPermission(
    accountId: string,
    body: UpdateUserPermissionDto,
    actor: AuthActor,
    ip?: string,
  ) {
    const admin = this.assertAdmin(actor);
    const account = await this.findScopedAccount(
      accountId,
      admin.institutionId!,
    );
    const membership = account.memberships.find(
      (item) => item.role === Role.UNIVERSITY && item.campus.isHeadquarters,
    );
    if (!membership) {
      throw new BadRequestException(
        'Chỉ tài khoản cán bộ (UNIVERSITY) tại cơ sở chính mới có thể cấp hoặc thu hồi quyền duyệt văn bằng',
      );
    }

    const reason = body.reason?.trim() || undefined;
    const updated = await this.database.$transaction(async (transaction) => {
      const next = await transaction.accountMembership.update({
        where: { id: membership.id },
        data: { canApproveDiplomas: body.canApproveDiplomas },
        select: { id: true, role: true, canApproveDiplomas: true },
      });
      await transaction.account.update({
        where: { id: account.id },
        data: { sessionVersion: { increment: 1 } },
      });

      await this.audit.log(
        {
          userId: admin.id,
          institutionId: admin.institutionId,
          userEmail: admin.email,
          action: AuditAction.ADMIN_UPDATE_USER_PERMISSION,
          target: account.id,
          metadata: {
            targetEmail: account.email,
            membershipId: membership.id,
            previousCanApproveDiplomas: membership.canApproveDiplomas,
            canApproveDiplomas: body.canApproveDiplomas,
            reason,
          },
          ip,
        },
        transaction,
      );

      return next;
    });

    return {
      success: true,
      accountId: account.id,
      membershipId: updated.id,
      canApproveDiplomas: updated.canApproveDiplomas,
      message: updated.canApproveDiplomas
        ? 'Đã cấp quyền duyệt và phát hành văn bằng'
        : 'Đã thu hồi quyền duyệt văn bằng',
    };
  }

  async resetUserPassword(
    accountId: string,
    body: ResetUserPasswordDto,
    actor: AuthActor,
    ip?: string,
  ) {
    const admin = this.assertAdmin(actor);
    assertNewPassword(body.newPassword);
    const account = await this.findScopedAccount(
      accountId,
      admin.institutionId!,
    );
    const passwordHash = await hash(body.newPassword, 10);
    const reason = body.reason?.trim() || undefined;
    const now = new Date();

    const revokedSessions = await this.database.$transaction(
      async (transaction) => {
        await transaction.account.update({
          where: { id: account.id },
          data: {
            passwordHash,
            mustChangePassword: true,
            sessionVersion: { increment: 1 },
          },
        });
        const revoked = await transaction.refreshSession.updateMany({
          where: { accountId: account.id, revokedAt: null },
          data: { revokedAt: now },
        });
        await this.audit.log(
          {
            userId: admin.id,
            institutionId: admin.institutionId,
            userEmail: admin.email,
            action: AuditAction.ADMIN_RESET_PASSWORD,
            target: account.id,
            metadata: {
              targetEmail: account.email,
              revokedSessions: revoked.count,
              reason,
            },
            ip,
          },
          transaction,
        );
        return revoked.count;
      },
    );

    return {
      success: true,
      accountId: account.id,
      revokedSessions,
      message:
        'Đã đặt lại mật khẩu tạm, yêu cầu đổi mật khẩu khi đăng nhập và thu hồi các phiên cũ',
    };
  }

  async forceLogoutUser(accountId: string, actor: AuthActor, ip?: string) {
    const admin = this.assertAdmin(actor);
    if (accountId === admin.id) {
      throw new BadRequestException(
        'Vui lòng dùng chức năng đăng xuất ở tài khoản cá nhân thay vì cưỡng chế đăng xuất chính mình',
      );
    }
    const account = await this.findScopedAccount(
      accountId,
      admin.institutionId!,
    );
    const now = new Date();

    const revokedSessions = await this.database.$transaction(
      async (transaction) => {
        await transaction.account.update({
          where: { id: account.id },
          data: { sessionVersion: { increment: 1 } },
        });
        const revoked = await transaction.refreshSession.updateMany({
          where: { accountId: account.id, revokedAt: null },
          data: { revokedAt: now },
        });
        await this.audit.log(
          {
            userId: admin.id,
            institutionId: admin.institutionId,
            userEmail: admin.email,
            action: AuditAction.ADMIN_FORCE_LOGOUT,
            target: account.id,
            metadata: {
              targetEmail: account.email,
              revokedSessions: revoked.count,
            },
            ip,
          },
          transaction,
        );
        return revoked.count;
      },
    );

    return {
      success: true,
      accountId: account.id,
      revokedSessions,
      message: `Đã thu hồi ${revokedSessions} phiên đăng nhập đang hoạt động`,
    };
  }

  async listUserSessions(accountId: string, actor: AuthActor) {
    const admin = this.assertAdmin(actor);
    const account = await this.findScopedAccount(
      accountId,
      admin.institutionId!,
    );
    const now = new Date();
    const sessions = await this.database.refreshSession.findMany({
      where: {
        accountId: account.id,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      select: {
        id: true,
        familyId: true,
        ip: true,
        userAgent: true,
        createdAt: true,
        expiresAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    return {
      accountId: account.id,
      email: account.email,
      sessions: sessions.map((s) => ({
        id: s.id,
        familyId: s.familyId,
        ipAddress: s.ip,
        userAgent: s.userAgent,
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
      })),
    };
  }

  async revokeUserSession(
    accountId: string,
    sessionId: string,
    actor: AuthActor,
    ip?: string,
  ) {
    const admin = this.assertAdmin(actor);
    const account = await this.findScopedAccount(
      accountId,
      admin.institutionId!,
    );
    const session = await this.database.refreshSession.findFirst({
      where: { id: sessionId, accountId: account.id },
    });
    if (!session) {
      throw new NotFoundException('Không tìm thấy phiên đăng nhập');
    }
    if (!session.revokedAt) {
      await this.database.$transaction(async (transaction) => {
        await transaction.refreshSession.update({
          where: { id: session.id },
          data: { revokedAt: new Date() },
        });
        await this.audit.log(
          {
            userId: admin.id,
            institutionId: admin.institutionId,
            userEmail: admin.email,
            action: AuditAction.REVOKE_SESSION,
            target: account.id,
            metadata: {
              targetEmail: account.email,
              sessionId: session.id,
              familyId: session.familyId,
              revokedByAdmin: true,
            },
            ip,
          },
          transaction,
        );
      });
    }
    return { success: true, sessionId: session.id };
  }

  async getInstitutionInfo(actor: AuthActor) {
    const admin = this.assertAdmin(actor);
    const institution = await this.database.institution.findUnique({
      where: { id: admin.institutionId },
      select: {
        id: true,
        code: true,
        name: true,
        nameEn: true,
        createdAt: true,
        campuses: {
          select: {
            id: true,
            code: true,
            name: true,
            fabricMspId: true,
            active: true,
            isHeadquarters: true,
          },
          orderBy: [{ isHeadquarters: 'desc' }, { createdAt: 'asc' }],
        },
      },
    });
    if (!institution) {
      throw new NotFoundException('Không tìm thấy thông tin đơn vị');
    }
    return institution;
  }

  async updateInstitutionInfo(
    body: UpdateInstitutionDto,
    actor: AuthActor,
    ip?: string,
  ) {
    const admin = this.assertAdmin(actor);
    const name = body.name.trim();
    const nameEn = body.nameEn?.trim() || null;

    const updated = await this.database.$transaction(async (transaction) => {
      const next = await transaction.institution.update({
        where: { id: admin.institutionId },
        data: { name, nameEn },
        select: {
          id: true,
          code: true,
          name: true,
          nameEn: true,
          createdAt: true,
        },
      });
      await this.audit.log(
        {
          userId: admin.id,
          institutionId: admin.institutionId,
          userEmail: admin.email,
          action: AuditAction.ADMIN_UPDATE_INSTITUTION,
          target: next.id,
          metadata: { name: next.name, nameEn: next.nameEn },
          ip,
        },
        transaction,
      );
      return next;
    });

    return updated;
  }
}
