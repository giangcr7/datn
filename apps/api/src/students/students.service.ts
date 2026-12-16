import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { hash } from 'bcryptjs';
import ExcelJS from 'exceljs';
import { DatabaseService } from '../database/database.service';
import { pagination, normalizeText } from '../database/data-utils';
import type { AuthActor } from '../auth/auth-actor';
import { Gender, Prisma } from '../generated/prisma/client';
import { assertWorkbookSize } from '../imports/registry-parser';
import { NotifyService } from '../notify/notify.service';

export type StudentProfileInput = {
  dateOfBirth?: string | null;
  birthPlace?: string | null;
  gender?: Gender | null;
  ethnicity?: string | null;
  nationality?: string | null;
  phone?: string | null;
};

export type UpdateStudentInput = StudentProfileInput & {
  name?: string;
  email?: string;
};

type StudentProfileData = {
  dateOfBirth?: Date | null;
  birthPlace?: string | null;
  gender?: Gender | null;
  ethnicity?: string | null;
  nationality?: string | null;
  phone?: string | null;
};

type PendingStudentEmail = {
  email: string;
  name: string;
  studentCode: string;
  temporaryPassword: string;
};

const IMPORT_EMAIL_BATCH_SIZE = 4;

@Injectable()
export class StudentsService {
  constructor(
    private readonly database: DatabaseService,
    @Optional() private readonly notify?: NotifyService,
  ) {}
  private staff(actor: AuthActor) {
    if (!['admin', 'university'].includes(actor.role))
      throw new ForbiddenException('Chỉ cán bộ được quản lý sinh viên');
  }

  private profileData(input: StudentProfileInput): StudentProfileData {
    const data: StudentProfileData = {};
    if ('dateOfBirth' in input) {
      if (input.dateOfBirth === null || input.dateOfBirth === '') {
        data.dateOfBirth = null;
      } else if (
        !input.dateOfBirth ||
        !/^\d{4}-\d{2}-\d{2}$/.test(input.dateOfBirth)
      ) {
        throw new BadRequestException('Ngay sinh khong hop le');
      } else {
        const parsed = new Date(`${input.dateOfBirth}T00:00:00.000Z`);
        const today = new Date();
        if (
          Number.isNaN(parsed.getTime()) ||
          parsed.toISOString().slice(0, 10) !== input.dateOfBirth ||
          parsed.getUTCFullYear() < 1900 ||
          parsed > today
        )
          throw new BadRequestException('Ngay sinh khong hop le');
        data.dateOfBirth = parsed;
      }
    }
    for (const field of [
      'birthPlace',
      'ethnicity',
      'nationality',
      'phone',
    ] as const) {
      if (field in input)
        data[field] = input[field]
          ? normalizeText(input[field] as string) || null
          : null;
    }
    if ('gender' in input) data.gender = input.gender ?? null;
    return data;
  }

  async findAll(page: number, limit: number, search: string, actor: AuthActor) {
    this.staff(actor);
    const where: Prisma.StudentWhereInput = {
      institutionId: actor.institutionId,
      ...(actor.role !== 'admin'
        ? {
            OR: [
              { enrollments: { some: { campusId: actor.campusId } } },
              { profileCampusId: actor.campusId },
              {
                account: {
                  memberships: { some: { campusId: actor.campusId } },
                },
              },
            ],
          }
        : {}),
      ...(search
        ? {
            AND: [
              {
                OR: [
                  { fullName: { contains: search, mode: 'insensitive' } },
                  { studentCode: { contains: search } },
                  { contactEmail: { contains: search, mode: 'insensitive' } },
                ],
              },
            ],
          }
        : {}),
    };
    const [students, total] = await Promise.all([
      this.database.student.findMany({
        where,
        include: {
          account: { select: { id: true, mustChangePassword: true } },
          _count: { select: { enrollments: true, graduations: true } },
        },
        ...pagination(page, limit),
        orderBy: { createdAt: 'desc' },
      }),
      this.database.student.count({ where }),
    ]);
    return {
      success: true,
      data: students.map((student) => ({
        id: student.id,
        accountId: student.account?.id || null,
        name: student.fullName,
        email: student.contactEmail,
        studentId: student.studentCode,
        dob: student.dateOfBirth?.toISOString().slice(0, 10) || null,
        hasPassword: !!student.account && !student.account.mustChangePassword,
        canDelete:
          !student.account &&
          student._count.enrollments === 0 &&
          student._count.graduations === 0,
        createdAt: student.createdAt.toISOString(),
      })),
      total,
    };
  }

  async findOne(id: string, actor: AuthActor) {
    this.staff(actor);
    const student = await this.database.student.findFirst({
      where: {
        id,
        institutionId: actor.institutionId,
        ...(actor.role !== 'admin'
          ? {
              OR: [
                { enrollments: { some: { campusId: actor.campusId } } },
                { profileCampusId: actor.campusId },
                {
                  account: {
                    memberships: { some: { campusId: actor.campusId } },
                  },
                },
              ],
            }
          : {}),
      },
      include: {
        account: {
          select: {
            id: true,
            email: true,
            active: true,
            mustChangePassword: true,
            createdAt: true,
            updatedAt: true,
          },
        },
        enrollments: {
          orderBy: { createdAt: 'desc' },
          include: {
            program: { select: { id: true, name: true, nameEn: true } },
            campus: { select: { id: true, code: true, name: true } },
            academicClass: {
              select: { id: true, code: true, cohortCode: true },
            },
          },
        },
        graduations: {
          orderBy: { graduationYear: 'desc' },
          include: {
            program: { select: { id: true, name: true, nameEn: true } },
            decision: {
              select: {
                documentNumber: true,
                decisionYear: true,
                signedOn: true,
                signerName: true,
              },
            },
            enrollment: {
              include: {
                campus: { select: { id: true, code: true, name: true } },
                academicClass: {
                  select: { id: true, code: true, cohortCode: true },
                },
              },
            },
            diplomas: {
              orderBy: { createdAt: 'desc' },
              select: {
                id: true,
                certificateNo: true,
                registryNo: true,
                issuedOn: true,
                status: true,
                workflowStatus: true,
                revokedReason: true,
                revokedAt: true,
                versions: {
                  orderBy: { version: 'desc' },
                  take: 1,
                  select: {
                    version: true,
                    payloadHash: true,
                    anchors: {
                      where: { eventType: 'ISSUE' },
                      orderBy: { createdAt: 'desc' },
                      take: 1,
                      select: {
                        status: true,
                        transactionId: true,
                        blockNumber: true,
                        committedAt: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!student)
      throw new NotFoundException(
        'Không tìm thấy hồ sơ sinh viên trong phạm vi quyền',
      );

    return {
      success: true,
      data: {
        id: student.id,
        studentId: student.studentCode,
        name: student.fullName,
        dob: student.dateOfBirth?.toISOString().slice(0, 10) || null,
        birthPlace: student.birthPlace,
        gender: student.gender,
        ethnicity: student.ethnicity,
        nationality: student.nationality,
        email: student.contactEmail,
        phone: student.phone,
        createdAt: student.createdAt.toISOString(),
        updatedAt: student.updatedAt.toISOString(),
        account: student.account
          ? {
              id: student.account.id,
              email: student.account.email,
              active: student.account.active,
              status: student.account.mustChangePassword
                ? 'PENDING_ACTIVATION'
                : 'ACTIVE',
              createdAt: student.account.createdAt.toISOString(),
              updatedAt: student.account.updatedAt.toISOString(),
            }
          : null,
        enrollments: student.enrollments.map((enrollment) => ({
          id: enrollment.id,
          program: enrollment.program,
          campus: enrollment.campus,
          academicClass: enrollment.academicClass,
          startYear: enrollment.startYear,
          endYear: enrollment.endYear,
          cohortCode: enrollment.cohortCode,
          createdAt: enrollment.createdAt.toISOString(),
        })),
        graduations: student.graduations.map((graduation) => ({
          id: graduation.id,
          graduationYear: graduation.graduationYear,
          gpa: graduation.gpa === null ? null : Number(graduation.gpa),
          gpaScale: graduation.gpaScale,
          classification: graduation.classification,
          degreeType: graduation.degreeType,
          specialization: graduation.specialization,
          program: graduation.program,
          decision: graduation.decision,
          enrollment: graduation.enrollment
            ? {
                campus: graduation.enrollment.campus,
                academicClass: graduation.enrollment.academicClass,
              }
            : null,
          diplomas: graduation.diplomas.map((diploma) => ({
            id: diploma.id,
            certificateNo: diploma.certificateNo,
            registryNo: diploma.registryNo,
            issuedOn: diploma.issuedOn?.toISOString().slice(0, 10) || null,
            status: diploma.status,
            workflowStatus: diploma.workflowStatus,
            revokedReason: diploma.revokedReason,
            revokedAt: diploma.revokedAt?.toISOString() || null,
            version: diploma.versions[0]?.version ?? null,
            certHash: diploma.versions[0]?.payloadHash ?? null,
            anchor: diploma.versions[0]?.anchors[0]
              ? {
                  status: diploma.versions[0].anchors[0].status,
                  transactionId: diploma.versions[0].anchors[0].transactionId,
                  blockNumber:
                    diploma.versions[0].anchors[0].blockNumber?.toString() ||
                    null,
                  committedAt:
                    diploma.versions[0].anchors[0].committedAt?.toISOString() ||
                    null,
                }
              : null,
          })),
        })),
      },
    };
  }

  async create(
    name: string,
    email: string,
    studentCode: string,
    actor: AuthActor,
    options: {
      skipExisting?: boolean;
      createAccount?: boolean;
      profile?: StudentProfileInput;
      sendEmail?: boolean;
    } = {},
  ) {
    this.staff(actor);
    email = email.trim().toLowerCase();
    name = normalizeText(name);
    const profileData = this.profileData(options.profile || {});
    const createAccount = options.createAccount !== false;
    const sendEmail = options.sendEmail !== false;
    if (!/^\d{10}$/.test(studentCode) || !name || !email.includes('@'))
      throw new BadRequestException('MSSV, họ tên hoặc email không hợp lệ');
    let created: boolean;
    let temporaryPassword = '';
    let emailSent: boolean | undefined;
    try {
      created = await this.database.$transaction(async (transaction) => {
        const existing = await transaction.student.findUnique({
          where: {
            institutionId_studentCode: {
              institutionId: actor.institutionId,
              studentCode,
            },
          },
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
        });
        if (existing && existing.fullName !== name)
          throw new ConflictException('Họ tên không khớp với MSSV đã có');
        if (
          existing &&
          actor.role !== 'admin' &&
          !existing.account?.memberships.length &&
          !(await transaction.enrollment.findFirst({
            where: { studentId: existing.id, campusId: actor.campusId },
          }))
        )
          throw new ForbiddenException(
            'Sinh viên không thuộc cơ sở của cán bộ',
          );
        if (
          existing?.contactEmail &&
          existing.contactEmail.toLowerCase() !== email
        )
          throw new ConflictException(
            'Email khác hồ sơ đã có; cần xác nhận trước khi tạo tài khoản',
          );
        if (existing?.account) {
          if (existing.account.email.toLowerCase() !== email)
            throw new ConflictException('Email khác tài khoản sinh viên đã có');
          if (options.skipExisting) return false;
          throw new ConflictException('Tài khoản sinh viên đã tồn tại');
        }
        if (!createAccount && existing)
          throw new ConflictException('Hồ sơ sinh viên đã tồn tại');
        const student =
          existing ||
          (await transaction.student.create({
            data: {
              institutionId: actor.institutionId,
              profileCampusId: actor.campusId,
              fullName: name,
              studentCode,
              contactEmail: email,
              ...profileData,
            },
          }));
        if (!createAccount) {
          await transaction.auditLog.create({
            data: {
              institutionId: actor.institutionId,
              actorId: actor.id,
              actorEmail: actor.email,
              action: 'CREATE_STUDENT',
              target: student.id,
              result: 'SUCCESS',
            },
          });
          return true;
        }
        temporaryPassword = randomBytes(18).toString('base64url') + 'A!1';
        const account = await transaction.account.create({
          data: {
            studentId: student.id,
            email,
            displayName: name,
            passwordHash: await hash(temporaryPassword, 8),
            mustChangePassword: true,
          },
        });
        if (existing && !existing.contactEmail)
          await transaction.student.update({
            where: { id: student.id },
            data: { contactEmail: email },
          });
        await transaction.accountMembership.create({
          data: {
            accountId: account.id,
            campusId: actor.campusId,
            role: 'STUDENT',
          },
        });
        await transaction.auditLog.create({
          data: {
            institutionId: actor.institutionId,
            actorId: actor.id,
            actorEmail: actor.email,
            action: 'CREATE_STUDENT',
            target: student.id,
            result: 'SUCCESS',
          },
        });
        return true;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new ConflictException(
          'Email hoặc tài khoản sinh viên đã tồn tại',
        );
      throw error;
    }
    if (created && createAccount && sendEmail && this.notify) {
      try {
        await this.notify.sendStudentTemporaryPassword(
          email,
          name,
          studentCode,
          temporaryPassword,
        );
        emailSent = true;
      } catch {
        emailSent = false;
      }
    }
    return {
      success: true,
      created,
      ...(emailSent === undefined ? {} : { emailSent }),
      ...(!sendEmail && created && createAccount
        ? { email, name, studentCode, temporaryPassword }
        : {}),
    };
  }

  async update(id: string, input: UpdateStudentInput, actor: AuthActor) {
    this.staff(actor);
    if (!Object.keys(input).length)
      throw new BadRequestException('Chua co thong tin can cap nhat');

    const studentData: Prisma.StudentUpdateInput = this.profileData(input);
    const name = 'name' in input ? normalizeText(input.name || '') : undefined;
    if ('name' in input && !name)
      throw new BadRequestException('Ho ten khong duoc de trong');
    if (name) studentData.fullName = name;

    const email =
      'email' in input ? input.email?.trim().toLowerCase() : undefined;
    if ('email' in input && (!email || !email.includes('@')))
      throw new BadRequestException('Email khong hop le');
    if (email) studentData.contactEmail = email;

    try {
      return await this.database.$transaction(async (transaction) => {
        const student = await transaction.student.findFirst({
          where: {
            id,
            institutionId: actor.institutionId,
            ...(actor.role !== 'admin'
              ? {
                  OR: [
                    { enrollments: { some: { campusId: actor.campusId } } },
                    { profileCampusId: actor.campusId },
                    {
                      account: {
                        memberships: { some: { campusId: actor.campusId } },
                      },
                    },
                  ],
                }
              : {}),
          },
          include: { account: { select: { id: true, email: true } } },
        });
        if (!student)
          throw new NotFoundException('Khong tim thay ho so sinh vien');

        const updated = await transaction.student.update({
          where: { id: student.id },
          data: studentData,
        });
        if (student.account && (name || email)) {
          await transaction.account.update({
            where: { id: student.account.id },
            data: {
              ...(name ? { displayName: name } : {}),
              ...(email ? { email } : {}),
            },
          });
        }
        await transaction.auditLog.create({
          data: {
            institutionId: actor.institutionId,
            actorId: actor.id,
            actorEmail: actor.email,
            action: 'UPDATE_STUDENT',
            target: student.id,
            result: 'SUCCESS',
          },
        });
        return {
          success: true,
          data: {
            id: updated.id,
            studentId: updated.studentCode,
            name: updated.fullName,
            email: updated.contactEmail,
            dob: updated.dateOfBirth?.toISOString().slice(0, 10) || null,
          },
        };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new ConflictException('Email tai khoan sinh vien da ton tai');
      throw error;
    }
  }

  async remove(id: string, actor: AuthActor) {
    this.staff(actor);
    return this.database.$transaction(async (transaction) => {
      const student = await transaction.student.findFirst({
        where: {
          id,
          institutionId: actor.institutionId,
          ...(actor.role !== 'admin'
            ? {
                OR: [
                  { enrollments: { some: { campusId: actor.campusId } } },
                  { profileCampusId: actor.campusId },
                  {
                    account: {
                      memberships: { some: { campusId: actor.campusId } },
                    },
                  },
                ],
              }
            : {}),
        },
        select: {
          id: true,
          account: { select: { id: true } },
          _count: { select: { enrollments: true, graduations: true } },
        },
      });
      if (!student)
        throw new NotFoundException('Khong tim thay ho so sinh vien');
      if (student.account)
        throw new ConflictException(
          'Khong the xoa ho so da gan tai khoan sinh vien',
        );
      if (student._count.enrollments || student._count.graduations)
        throw new ConflictException(
          'Khong the xoa ho so da co du lieu dao tao hoac tot nghiep',
        );

      await transaction.student.delete({ where: { id: student.id } });
      await transaction.auditLog.create({
        data: {
          institutionId: actor.institutionId,
          actorId: actor.id,
          actorEmail: actor.email,
          action: 'DELETE_STUDENT',
          target: student.id,
          result: 'SUCCESS',
        },
      });
      return { success: true, id: student.id };
    });
  }

  async importFromExcel(fileName: string, fileData: string, actor: AuthActor) {
    this.staff(actor);
    if (
      !fileName.toLowerCase().endsWith('.xlsx') ||
      fileData.length > 7 * 1024 * 1024
    )
      throw new BadRequestException('Chỉ nhận .xlsx, tối đa 5 MB');
    const buffer = Buffer.from(fileData, 'base64');
    if (
      buffer.length > 5 * 1024 * 1024 ||
      buffer[0] !== 0x50 ||
      buffer[1] !== 0x4b
    )
      throw new BadRequestException('File Excel không hợp lệ');
    assertWorkbookSize(buffer);
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(buffer as any);
    } catch {
      throw new BadRequestException('Không thể đọc Excel');
    }
    const sheet = workbook.worksheets.find((item) => item.state === 'visible');
    if (!sheet || sheet.rowCount > 1001)
      throw new BadRequestException('Tối đa 1000 sinh viên/lần import');
    const headers = new Map<string, number>();
    sheet
      .getRow(1)
      .eachCell((cell, index) =>
        headers.set(normalizeText(cell.text).toLowerCase(), index),
      );
    const codeCol = headers.get('mssv') || headers.get('mã sinh viên');
    const nameCol = headers.get('họ và tên') || headers.get('name');
    const emailCol = headers.get('email');
    if (!codeCol || !nameCol || !emailCol)
      throw new BadRequestException(
        'Mẫu tài khoản cần MSSV, Họ và tên, Email. Sổ gốc văn bằng phải dùng /imports/registry.',
      );
    let created = 0;
    let skipped = 0;
    let emailFailed = 0;
    const errors: { row: number; message: string }[] = [];
    const pendingEmails: PendingStudentEmail[] = [];
    for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber++) {
      const row = sheet.getRow(rowNumber);
      if (
        !row.getCell(codeCol).text &&
        !row.getCell(nameCol).text &&
        !row.getCell(emailCol).text
      )
        continue;
      try {
        const result = await this.create(
          row.getCell(nameCol).text,
          row.getCell(emailCol).text,
          row.getCell(codeCol).text,
          actor,
          { skipExisting: true, sendEmail: false },
        );
        if (result.created) {
          created++;
          if (
            this.notify &&
            result.temporaryPassword &&
            result.email &&
            result.name &&
            result.studentCode
          ) {
            pendingEmails.push({
              email: result.email,
              name: result.name,
              studentCode: result.studentCode,
              temporaryPassword: result.temporaryPassword,
            });
          }
        } else skipped++;
      } catch (error) {
        errors.push({
          row: rowNumber,
          message: error instanceof Error ? error.message : 'Lỗi dữ liệu',
        });
      }
    }
    if (this.notify) {
      for (
        let offset = 0;
        offset < pendingEmails.length;
        offset += IMPORT_EMAIL_BATCH_SIZE
      ) {
        const batch = pendingEmails.slice(
          offset,
          offset + IMPORT_EMAIL_BATCH_SIZE,
        );
        const results = await Promise.allSettled(
          batch.map((student) =>
            this.notify!.sendStudentTemporaryPassword(
              student.email,
              student.name,
              student.studentCode,
              student.temporaryPassword,
            ),
          ),
        );
        emailFailed += results.filter(
          (result) => result.status === 'rejected',
        ).length;
      }
    }
    return {
      success: true,
      created,
      skipped,
      failed: errors.length,
      emailFailed,
      total: created + skipped + errors.length,
      errors,
    };
  }

  async resendTemporaryPassword(studentId: string, actor: AuthActor) {
    this.staff(actor);
    if (!this.notify)
      throw new ServiceUnavailableException('Dịch vụ email chưa sẵn sàng');
    const student = await this.database.student.findFirst({
      where: {
        id: studentId,
        institutionId: actor.institutionId,
        ...(actor.role === 'admin'
          ? {}
          : { enrollments: { some: { campusId: actor.campusId } } }),
      },
      include: { account: true },
    });
    if (!student?.account || !student.account.mustChangePassword)
      throw new BadRequestException(
        'Sinh viên không còn ở trạng thái chờ đổi mật khẩu lần đầu',
      );
    const temporaryPassword = randomBytes(18).toString('base64url') + 'A!1';
    await this.database.account.update({
      where: { id: student.account.id },
      data: {
        passwordHash: await hash(temporaryPassword, 8),
        mustChangePassword: true,
        sessionVersion: { increment: 1 },
      },
    });
    await this.notify.sendStudentTemporaryPassword(
      student.account.email,
      student.fullName,
      student.studentCode,
      temporaryPassword,
    );
    return { success: true, message: 'Đã gửi lại mật khẩu tạm thời qua email' };
  }
}
