import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as nodemailer from 'nodemailer';

type IntegrityAlertItem = {
  uuid?: string;
  mssv?: string;
  fullName?: string;
  type?: string;
};

type UniversityMailTemplateOptions = {
  heading: string;
  department?: string;
  accent?: 'primary' | 'warning' | 'danger';
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
};

@Injectable()
export class NotifyService {
  private readonly logger = new Logger(NotifyService.name);
  private transporter?: ReturnType<typeof nodemailer.createTransport>;

  private emailUser() {
    return process.env.EMAIL_USER?.trim() || '';
  }

  private emailFrom() {
    return process.env.EMAIL_FROM?.trim() || this.emailUser();
  }

  private emailPassword() {
    const pass = process.env.EMAIL_PASS?.trim() || '';
    const service = process.env.EMAIL_SERVICE?.trim().toLowerCase();
    const host = process.env.SMTP_HOST?.trim().toLowerCase();
    return service === 'gmail' || host === 'smtp.gmail.com'
      ? pass.replace(/\s/g, '')
      : pass;
  }

  private schoolLogoPath() {
    const candidates = [
      join(__dirname, '../../assets/branding/logo-tlu-full.png'),
      join(process.cwd(), 'assets/branding/logo-tlu-full.png'),
      join(process.cwd(), 'apps/api/assets/branding/logo-tlu-full.png'),
      join(__dirname, '../../../web/public/logo-tlu-full.png'),
      join(process.cwd(), '..', 'web', 'public', 'logo-tlu-full.png'),
    ];
    return candidates.find((candidate) => existsSync(candidate));
  }

  private logoAttachments(logoPath?: string) {
    if (!logoPath) return {};
    return {
      attachments: [
        {
          filename: 'logo-tlu-full.png',
          path: logoPath,
          cid: 'tlu-logo',
        },
      ],
    };
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  private escapeHtml(value: string) {
    return value.replace(
      /[&<>"']/g,
      (character) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[character] || character,
    );
  }

  private renderUniversityEmail(
    options: UniversityMailTemplateOptions,
    hasLogo: boolean,
  ): string {
    const accentColor =
      options.accent === 'danger'
        ? '#b42318'
        : options.accent === 'warning'
          ? '#b45309'
          : '#0b3d91';
    const badgeBg =
      options.accent === 'danger'
        ? '#fef3f2'
        : options.accent === 'warning'
          ? '#fffbeb'
          : '#eff6ff';
    const department = this.escapeHtml(
      options.department || 'HỆ THÔNG QUẢN LÝ & XÁC THỰC VĂN BẰNG',
    ).replace('HỆ THÔNG', 'HỆ THỐNG');
    const heading = this.escapeHtml(options.heading);
    const logoBlock = hasLogo
      ? '<img src="cid:tlu-logo" alt="Trường Đại học Thủy Lợi" style="display:block;max-width:235px;height:auto;margin:0 auto 12px auto" />'
      : '<div style="font-size:20px;font-weight:700;color:#0b3d91;letter-spacing:0.4px;margin-bottom:6px">TRƯỜNG ĐẠI HỌC THỦY LỢI</div>';
    const ctaBlock =
      options.ctaLabel && options.ctaUrl
        ? `
          <div style="margin:26px 0 18px 0">
            <a href="${this.escapeHtml(options.ctaUrl)}" style="display:inline-block;background:${accentColor};color:#ffffff;font-size:14px;font-weight:600;padding:12px 24px;border-radius:8px;text-decoration:none;letter-spacing:0.2px">
              ${this.escapeHtml(options.ctaLabel)}
            </a>
          </div>
        `
        : '';
    const footerNote = options.footerNote
      ? `<p style="margin:0 0 8px 0;color:#475467;font-size:12.5px;line-height:1.5">${this.escapeHtml(options.footerNote)}</p>`
      : '';

    return `
      <div style="font-family:Roboto,Arial,sans-serif;background-color:#f2f5f9;padding:28px 12px;margin:0">
        <div style="max-width:620px;margin:0 auto;background-color:#ffffff;border:1px solid #d8e1ee;border-radius:12px;overflow:hidden">
          <div style="height:6px;background:linear-gradient(90deg,#0b3d91 0%,#0b3d91 68%,#a61c1c 68%,#a61c1c 100%);background-color:#0b3d91"></div>
          <div style="padding:24px 28px 18px 28px;text-align:center;background-color:#ffffff;border-bottom:1px solid #eaecf0">
            ${logoBlock}
            <div style="display:inline-block;background-color:${badgeBg};color:${accentColor};font-size:11.5px;font-weight:700;letter-spacing:0.7px;padding:5px 14px;border-radius:999px;text-transform:uppercase">
              ${department}
            </div>
            <h2 style="margin:14px 0 0 0;font-size:18px;line-height:1.4;font-weight:700;color:#101828">
              ${heading}
            </h2>
          </div>
          <div style="padding:26px 30px;background-color:#ffffff;color:#1d2939;font-size:14.5px;line-height:1.65">
            ${options.bodyHtml}
            ${ctaBlock}
          </div>
          <div style="padding:16px 30px;background-color:#f8fafc;border-top:1px solid #eaecf0;color:#667085;font-size:12px;line-height:1.55">
            ${footerNote}
            <div style="font-weight:600;color:#344054">Trường Đại học Thủy Lợi — Phòng Đào tạo</div>
            <div>Cổng Quản lý, Cấp phát &amp; Xác thực Văn bằng, Chứng chỉ</div>
            <div style="margin-top:4px;color:#98a2b3">Email thông báo tự động từ hệ thống của Nhà trường, vui lòng không phản hồi trực tiếp thư này.</div>
          </div>
        </div>
      </div>
    `;
  }

  private renderInfoRows(rows: Array<[string, string, boolean?]>): string {
    const items = rows
      .map(
        ([label, value, mono], index) => `
          <tr>
            <td style="padding:10px 14px;width:165px;color:#475467;font-size:13.5px;border-bottom:${index === rows.length - 1 ? 'none' : '1px solid #e4e9f2'}">
              ${this.escapeHtml(label)}
            </td>
            <td style="padding:10px 14px;color:#101828;font-size:14px;font-weight:600;border-bottom:${index === rows.length - 1 ? 'none' : '1px solid #e4e9f2'}">
              ${
                mono
                  ? `<span style="display:inline-block;font-family:Consolas,Monaco,monospace;background:#ffffff;border:1px solid #cbd5e1;border-radius:6px;padding:3px 10px;color:#0b3d91;font-size:14px;letter-spacing:0.4px">${this.escapeHtml(value)}</span>`
                  : this.escapeHtml(value)
              }
            </td>
          </tr>
        `,
      )
      .join('');
    return `
      <table role="presentation" style="width:100%;border-collapse:collapse;background-color:#f8fafd;border:1px solid #d6e2f2;border-radius:10px;margin:18px 0;overflow:hidden">
        <tbody>${items}</tbody>
      </table>
    `;
  }

  isEmailConfigured() {
    const user = this.emailUser();
    const pass = this.emailPassword();
    return !!(
      user &&
      pass &&
      !/@(example\.com|example\.test|invalid)$/i.test(user) &&
      !/^(secret123|password|changeme)$/i.test(pass)
    );
  }

  operationalEmail() {
    return process.env.NOTIFICATION_ADMIN_EMAIL?.trim() || this.emailUser();
  }

  private ensureConfigured() {
    const user = this.emailUser();
    const pass = this.emailPassword();
    const usesExampleCredentials =
      /@(example\.com|example\.test|invalid)$/i.test(user) ||
      /^(secret123|password|changeme)$/i.test(pass);
    if (!user || !pass)
      throw new ServiceUnavailableException(
        'Chưa cấu hình EMAIL_USER và EMAIL_PASS cho dịch vụ gửi email.',
      );
    if (usesExampleCredentials)
      throw new ServiceUnavailableException(
        'SMTP đang dùng thông tin mẫu. Hãy thay EMAIL_USER bằng hộp thư thật và EMAIL_PASS bằng mật khẩu ứng dụng.',
      );
  }

  private getTransporter() {
    this.ensureConfigured();
    if (this.transporter) return this.transporter;

    const auth = {
      user: this.emailUser(),
      pass: this.emailPassword(),
    };
    this.transporter = process.env.SMTP_HOST?.trim()
      ? nodemailer.createTransport({
          host: process.env.SMTP_HOST.trim(),
          port: Number(process.env.SMTP_PORT || 587),
          secure: process.env.SMTP_SECURE === 'true',
          auth,
        })
      : nodemailer.createTransport({
          service: process.env.EMAIL_SERVICE || 'gmail',
          auth,
        });
    return this.transporter;
  }

  async sendCertIssued(
    to: string,
    data: {
      studentName: string;
      mssv: string;
      major: string;
      grade: string;
      issueDate: string;
      soHieu: string;
      verifyUrl: string;
    },
  ) {
    const logoPath = this.schoolLogoPath();
    const safeName = this.escapeHtml(data.studentName || 'Anh/Chị');
    try {
      await this.getTransporter().sendMail({
        from: this.emailFrom(),
        to,
        subject: '[Trường ĐH Thủy Lợi] Thông báo cấp phát văn bằng tốt nghiệp',
        ...this.logoAttachments(logoPath),
        text:
          `Trường Đại học Thủy Lợi trân trọng thông báo:\n\n` +
          `Xin chào ${data.studentName || 'Sinh viên'},\n` +
          `Văn bằng tốt nghiệp của bạn đã được Nhà trường ký số và phát hành chính thức.\n\n` +
          `Mã số sinh viên: ${data.mssv}\n` +
          `Ngành đào tạo: ${data.major}\n` +
          `Xếp loại tốt nghiệp: ${data.grade}\n` +
          `Số hiệu văn bằng: ${data.soHieu}\n` +
          `Ngày cấp: ${data.issueDate}\n\n` +
          `Xem bản PDF văn bằng ký số và tạo liên kết chia sẻ xác thực tại Cổng sinh viên: ${data.verifyUrl}`,
        html: this.renderUniversityEmail(
          {
            heading: 'Thông báo cấp phát văn bằng tốt nghiệp',
            bodyHtml: `
              <p style="margin:0 0 12px 0">Kính gửi sinh viên <strong>${safeName}</strong>,</p>
              <p style="margin:0 0 12px 0">
                Trường Đại học Thủy Lợi trân trọng thông báo văn bằng tốt nghiệp của bạn đã được ký số xác thực và phát hành chính thức trên Hệ thống Quản lý Văn bằng của Nhà trường.
              </p>
              ${this.renderInfoRows([
                ['Mã số sinh viên', data.mssv],
                ['Ngành đào tạo', data.major],
                ['Xếp loại tốt nghiệp', data.grade],
                ['Số hiệu văn bằng', data.soHieu, true],
                ['Ngày cấp', data.issueDate],
              ])}
              <p style="margin:0;color:#475467;font-size:13.5px">
                Để bảo mật thông tin cá nhân, văn bằng chỉ hiển thị trong tài khoản của bạn. Hãy đăng nhập Cổng văn bằng sinh viên để xem trực tiếp bản PDF ký số, tải tệp gốc hoặc cấp liên kết chia sẻ xác thực có thời hạn cho đơn vị tuyển dụng:
              </p>
            `,
            ctaLabel: 'Xem văn bằng & Chia sẻ xác thực',
            ctaUrl: data.verifyUrl,
          },
          !!logoPath,
        ),
      });
      this.logger.log(`Email cấp bằng gửi thành công tới ${to}`);
    } catch (error: unknown) {
      this.logger.warn(`Gửi email thất bại: ${this.errorMessage(error)}`);
    }
  }

  async sendCertRevoked(
    to: string,
    data: {
      studentName: string;
      mssv: string;
      fullName: string;
      major: string;
      reason: string;
    },
  ) {
    const logoPath = this.schoolLogoPath();
    const safeName = this.escapeHtml(
      data.studentName || data.fullName || 'Anh/Chị',
    );
    const revokedTime = new Date().toLocaleString('vi-VN');
    try {
      await this.getTransporter().sendMail({
        from: this.emailFrom(),
        to,
        subject:
          '[Trường ĐH Thủy Lợi] Thông báo thu hồi và hủy hiệu lực văn bằng',
        ...this.logoAttachments(logoPath),
        text:
          `Trường Đại học Thủy Lợi thông báo:\n\n` +
          `Kính gửi ${data.studentName || data.fullName},\n` +
          `Văn bằng của bạn đã bị thu hồi và chấm dứt hiệu lực pháp lý.\n\n` +
          `Mã số sinh viên: ${data.mssv}\n` +
          `Họ và tên: ${data.fullName}\n` +
          `Ngành đào tạo: ${data.major}\n` +
          `Lý do & căn cứ: ${data.reason}\n` +
          `Thời điểm ghi nhận: ${revokedTime}`,
        html: this.renderUniversityEmail(
          {
            accent: 'danger',
            heading: 'Thông báo thu hồi và hủy hiệu lực văn bằng',
            bodyHtml: `
              <p style="margin:0 0 12px 0">Kính gửi <strong>${safeName}</strong>,</p>
              <p style="margin:0 0 12px 0;color:#b42318;font-weight:600">
                Phòng Đào tạo — Trường Đại học Thủy Lợi thông báo văn bằng dưới đây đã bị thu hồi và chấm dứt hiệu lực sử dụng:
              </p>
              ${this.renderInfoRows([
                ['Mã số sinh viên', data.mssv],
                ['Họ và tên', data.fullName],
                ['Ngành đào tạo', data.major],
                ['Lý do & căn cứ', data.reason],
                ['Thời điểm ghi nhận', revokedTime],
              ])}
              <p style="margin:0;color:#475467;font-size:13.5px">
                Mọi thắc mắc hoặc kiến nghị liên quan đến quyết định thu hồi, vui lòng liên hệ trực tiếp Phòng Đào tạo Trường Đại học Thủy Lợi để được hướng dẫn giải quyết theo quy chế.
              </p>
            `,
          },
          !!logoPath,
        ),
      });
      this.logger.log(`Email thu hồi gửi thành công tới ${to}`);
    } catch (error: unknown) {
      this.logger.warn(
        `Gửi email thu hồi thất bại: ${this.errorMessage(error)}`,
      );
    }
  }

  async sendIntegrityAlert(alerts: IntegrityAlertItem[]) {
    const logoPath = this.schoolLogoPath();
    try {
      const rows = alerts
        .map(
          (a) => `
        <tr>
          <td style="padding:8px 10px;border:1px solid #d8e1ee;font-size:12.5px">${this.escapeHtml(a.uuid || '—')}</td>
          <td style="padding:8px 10px;border:1px solid #d8e1ee;font-size:13px">${this.escapeHtml(a.mssv || '—')}</td>
          <td style="padding:8px 10px;border:1px solid #d8e1ee;font-size:13px">${this.escapeHtml(a.fullName || '—')}</td>
          <td style="padding:8px 10px;border:1px solid #d8e1ee;color:#b42318;font-size:13px;font-weight:600">${this.escapeHtml(a.type || 'Bất thường')}</td>
        </tr>
      `,
        )
        .join('');

      await this.getTransporter().sendMail({
        from: this.emailFrom(),
        to: this.emailUser(),
        subject: `[Trường ĐH Thủy Lợi] Cảnh báo hậu kiểm dữ liệu văn bằng (${alerts.length} bất thường)`,
        ...this.logoAttachments(logoPath),
        html: this.renderUniversityEmail(
          {
            accent: 'danger',
            department: 'HỆ THỐNG HẬU KIỂM & ĐỐI SOÁT VĂN BẰNG',
            heading: `Cảnh báo toàn vẹn dữ liệu (${alerts.length} hồ sơ cần kiểm tra)`,
            bodyHtml: `
              <p style="margin:0 0 12px 0">
                Hệ thống hậu kiểm tự động phát hiện <strong>${alerts.length}</strong> bản ghi văn bằng có dấu hiệu sai lệch cần cán bộ quản trị kiểm tra:
              </p>
              <table style="width:100%;border-collapse:collapse;margin:14px 0">
                <tr style="background:#0b3d91;color:#ffffff;font-size:13px">
                  <th style="padding:8px 10px;text-align:left">Mã hồ sơ</th>
                  <th style="padding:8px 10px;text-align:left">MSSV</th>
                  <th style="padding:8px 10px;text-align:left">Họ và tên</th>
                  <th style="padding:8px 10px;text-align:left">Nội dung cảnh báo</th>
                </tr>
                ${rows}
              </table>
              <p style="margin:12px 0 0 0;color:#667085;font-size:12.5px">
                Thời điểm quét: ${new Date().toLocaleString('vi-VN')}
              </p>
            `,
          },
          !!logoPath,
        ),
      });
      this.logger.log(`Email cảnh báo ${alerts.length} bất thường đã gửi`);
    } catch (error: unknown) {
      this.logger.warn(
        `Gửi email cảnh báo thất bại: ${this.errorMessage(error)}`,
      );
    }
  }

  async sendActivationOtp(to: string, studentName: string, otp: string) {
    this.ensureConfigured();
    const logoPath = this.schoolLogoPath();
    const safeName = this.escapeHtml(studentName || 'Sinh viên');
    const safeOtp = this.escapeHtml(otp);
    try {
      await this.getTransporter().sendMail({
        from: this.emailFrom(),
        to,
        subject:
          '[Trường ĐH Thủy Lợi] Mã xác thực kích hoạt tài khoản Cổng văn bằng sinh viên',
        ...this.logoAttachments(logoPath),
        text:
          `Trường Đại học Thủy Lợi — Hệ thống Quản lý & Xác thực Văn bằng\n\n` +
          `Xin chào ${studentName || 'Sinh viên'},\n` +
          `Mã OTP kích hoạt tài khoản Cổng văn bằng sinh viên của bạn là: ${otp}\n\n` +
          `Mã có hiệu lực trong vòng 5 phút. Tuyệt đối không chia sẻ mã này cho người khác.`,
        html: this.renderUniversityEmail(
          {
            heading: 'Mã xác thực kích hoạt tài khoản sinh viên',
            bodyHtml: `
              <p style="margin:0 0 12px 0">Kính gửi sinh viên <strong>${safeName}</strong>,</p>
              <p style="margin:0 0 14px 0">
                Bạn đang thực hiện kích hoạt tài khoản trên <strong>Cổng thông tin Quản lý &amp; Xác thực Văn bằng</strong> của Trường Đại học Thủy Lợi. Vui lòng nhập mã xác thực (OTP) dưới đây để hoàn tất:
              </p>
              <div style="background:#f0f6ff;border:2px dashed #0b3d91;border-radius:10px;padding:18px;margin:20px 0;text-align:center">
                <div style="font-size:12px;color:#475467;text-transform:uppercase;letter-spacing:0.8px;margin-bottom:4px">Mã xác thực một lần (OTP)</div>
                <span style="font-size:32px;font-weight:700;letter-spacing:8px;color:#0b3d91;font-family:Consolas,Monaco,monospace">${safeOtp}</span>
              </div>
              <p style="margin:0;font-size:13px;color:#475467">
                • Mã xác thực có hiệu lực trong vòng <strong>05 phút</strong> kể từ thời điểm cấp.<br/>
                • Để bảo mật hồ sơ học vụ, tuyệt đối không cung cấp mã này cho bất kỳ ai.
              </p>
            `,
          },
          !!logoPath,
        ),
      });
      this.logger.log(`Email OTP kích hoạt gửi thành công tới ${to}`);
    } catch {
      this.logger.warn('Không gửi được email OTP; mã sẽ bị vô hiệu hóa');
      throw new ServiceUnavailableException(
        'Không gửi được email kích hoạt. Vui lòng thử lại sau.',
      );
    }
  }

  async sendPasswordResetOtp(to: string, displayName: string, otp: string) {
    this.ensureConfigured();
    const logoPath = this.schoolLogoPath();
    const safeName = this.escapeHtml(displayName || 'Anh/Chị');
    const safeOtp = this.escapeHtml(otp);
    try {
      await this.getTransporter().sendMail({
        from: this.emailFrom(),
        to,
        subject:
          '[Trường ĐH Thủy Lợi] Mã xác thực khôi phục mật khẩu Cổng văn bằng',
        ...this.logoAttachments(logoPath),
        text:
          `Trường Đại học Thủy Lợi — Hệ thống Quản lý & Xác thực Văn bằng\n\n` +
          `Xin chào ${displayName || 'Anh/Chị'},\n` +
          `Mã OTP đặt lại mật khẩu Cổng văn bằng của bạn là: ${otp}\n\n` +
          'Mã có hiệu lực trong 5 phút. Nếu bạn không yêu cầu đặt lại mật khẩu, vui lòng bỏ qua email này.',
        html: this.renderUniversityEmail(
          {
            accent: 'warning',
            heading: 'Mã xác thực khôi phục mật khẩu đăng nhập',
            bodyHtml: `
              <p style="margin:0 0 12px 0">Kính gửi <strong>${safeName}</strong>,</p>
              <p style="margin:0 0 14px 0">
                Hệ thống Quản lý &amp; Xác thực Văn bằng — Trường Đại học Thủy Lợi vừa nhận được yêu cầu đặt lại mật khẩu cho tài khoản gắn với địa chỉ email này. Vui lòng sử dụng mã OTP dưới đây để xác nhận:
              </p>
              <div style="background:#fffbeb;border:2px dashed #b45309;border-radius:10px;padding:18px;margin:20px 0;text-align:center">
                <div style="font-size:12px;color:#78350f;text-transform:uppercase;letter-spacing:0.8px;margin-bottom:4px">Mã khôi phục mật khẩu (OTP)</div>
                <span style="font-size:32px;font-weight:700;letter-spacing:8px;color:#b45309;font-family:Consolas,Monaco,monospace">${safeOtp}</span>
              </div>
              <p style="margin:0;font-size:13px;color:#475467">
                • Mã xác thực có hiệu lực trong vòng <strong>05 phút</strong> (tối đa 05 lần thử).<br/>
                • Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua thư và giữ kín mã xác thực.
              </p>
            `,
          },
          !!logoPath,
        ),
      });
      this.logger.log(`Email OTP khôi phục mật khẩu đã gửi tới ${to}`);
    } catch {
      this.logger.warn('Không gửi được email OTP khôi phục mật khẩu');
      throw new ServiceUnavailableException(
        'Không gửi được email khôi phục mật khẩu. Vui lòng thử lại sau.',
      );
    }
  }

  async sendStudentTemporaryPassword(
    to: string,
    studentName: string,
    mssv: string,
    temporaryPassword: string,
  ) {
    this.ensureConfigured();
    const baseUrl = (process.env.WEB_URL || 'http://localhost:3000').replace(
      /\/$/,
      '',
    );
    const loginUrl = `${baseUrl}/login/student?email=${encodeURIComponent(to)}`;
    const logoPath = this.schoolLogoPath();
    const safeStudentName = this.escapeHtml(studentName || 'Sinh viên');
    try {
      await this.getTransporter().sendMail({
        from: this.emailFrom(),
        to,
        subject:
          '[Trường ĐH Thủy Lợi] Thông báo cấp tài khoản Cổng thông tin văn bằng sinh viên',
        ...this.logoAttachments(logoPath),
        text:
          `TRƯỜNG ĐẠI HỌC THỦY LỢI — PHÒNG ĐÀO TẠO\n` +
          `Hệ thống Quản lý & Xác thực Văn bằng\n\n` +
          `Kính gửi sinh viên ${studentName || 'Sinh viên'},\n\n` +
          'Nhà trường đã khởi tạo tài khoản tra cứu và quản lý văn bằng điện tử của bạn. Vui lòng sử dụng thông tin dưới đây cho lần đăng nhập đầu tiên:\n\n' +
          `- Mã số sinh viên: ${mssv}\n` +
          `- Email đăng nhập: ${to}\n` +
          `- Mật khẩu tạm thời: ${temporaryPassword}\n\n` +
          `Cổng đăng nhập dành cho sinh viên: ${loginUrl}\n\n` +
          'Lưu ý bảo mật: Ngay ở lần đăng nhập đầu tiên, hệ thống sẽ yêu cầu bạn đổi mật khẩu mới. Tuyệt đối không chia sẻ mật khẩu tạm thời cho người khác.',
        html: this.renderUniversityEmail(
          {
            heading: 'Thông báo cấp tài khoản Cổng văn bằng sinh viên',
            bodyHtml: `
              <p style="margin:0 0 12px 0">Kính gửi sinh viên <strong>${safeStudentName}</strong>,</p>
              <p style="margin:0 0 12px 0">
                Phòng Đào tạo — <strong>Trường Đại học Thủy Lợi</strong> thông báo tài khoản tra cứu, nhận bản sao điện tử ký số và chia sẻ minh chứng văn bằng của bạn đã được khởi tạo trên hệ thống của Nhà trường.
              </p>
              <p style="margin:0 0 6px 0">Thông tin đăng nhập lần đầu của bạn:</p>
              ${this.renderInfoRows([
                ['Họ và tên', studentName || 'Sinh viên'],
                ['Mã số sinh viên', mssv],
                ['Email đăng nhập', to],
                ['Mật khẩu tạm thời', temporaryPassword, true],
              ])}
              <p style="margin:0;color:#475467;font-size:13.5px">
                <strong>Lưu ý bảo mật:</strong> Để bảo vệ hồ sơ văn bằng cá nhân, hệ thống sẽ yêu cầu bạn thiết lập mật khẩu riêng ngay trong lần đăng nhập đầu tiên. Vui lòng không chuyển tiếp mật khẩu tạm thời cho người khác.
              </p>
            `,
            ctaLabel: 'Đăng nhập Cổng văn bằng sinh viên',
            ctaUrl: loginUrl,
          },
          !!logoPath,
        ),
      });
      this.logger.log(`Email kích hoạt tài khoản đã gửi tới ${to}`);
    } catch (error: unknown) {
      this.logger.warn(
        `Gửi email kích hoạt thất bại: ${this.errorMessage(error)}`,
      );
      throw new ServiceUnavailableException(
        'Không gửi được email kích hoạt. Vui lòng kiểm tra cấu hình SMTP hoặc thử lại sau.',
      );
    }
  }

  async sendDiplomaShare(
    to: string,
    studentName: string,
    shareUrl: string,
    expiresAt: Date,
  ) {
    this.ensureConfigured();
    const logoPath = this.schoolLogoPath();
    const safeStudent = this.escapeHtml(studentName || 'Người được cấp bằng');
    const expiryDisplay = expiresAt.toLocaleString('vi-VN');
    try {
      await this.getTransporter().sendMail({
        from: this.emailFrom(),
        to,
        subject: `[Trường ĐH Thủy Lợi] Liên kết xác thực văn bằng điện tử của ${studentName || 'sinh viên'}`,
        ...this.logoAttachments(logoPath),
        text:
          `TRƯỜNG ĐẠI HỌC THỦY LỢI — CỔNG XÁC THỰC VĂN BẰNG\n\n` +
          `Anh/Chị ${studentName || 'Người học'} đã gửi tới Quý đơn vị liên kết đối chiếu, xác thực văn bằng tốt nghiệp điện tử do Trường Đại học Thủy Lợi cấp.\n\n` +
          `Liên kết xác thực trực tuyến: ${shareUrl}\n` +
          `Thời hạn hiệu lực của liên kết: đến ${expiryDisplay}.`,
        html: this.renderUniversityEmail(
          {
            department: 'CỔNG XÁC THỰC VĂN BẰNG & CHỨNG CHỈ',
            heading: 'Chia sẻ minh chứng & xác thực văn bằng tốt nghiệp',
            bodyHtml: `
              <p style="margin:0 0 12px 0">Kính gửi Quý cơ quan / Đơn vị tiếp nhận,</p>
              <p style="margin:0 0 12px 0">
                Anh/Chị <strong>${safeStudent}</strong> đã gửi tới Quý đơn vị liên kết xác thực trực tuyến đối với văn bằng tốt nghiệp do <strong>Trường Đại học Thủy Lợi</strong> cấp phát.
              </p>
              ${this.renderInfoRows([
                ['Người chia sẻ văn bằng', studentName || 'Người được cấp'],
                ['Đơn vị cấp phát', 'Trường Đại học Thủy Lợi'],
                ['Hiệu lực liên kết đến', expiryDisplay],
              ])}
              <p style="margin:0;color:#475467;font-size:13.5px">
                Quý đơn vị có thể nhấn vào nút dưới đây để đối chiếu trực tiếp thông tin văn bằng và chữ ký số của Nhà trường:
              </p>
            `,
            ctaLabel: 'Mở trang xác thực văn bằng',
            ctaUrl: shareUrl,
          },
          !!logoPath,
        ),
      });
      this.logger.log(`Email chia sẻ văn bằng đã gửi tới ${to}`);
    } catch (error: unknown) {
      this.logger.warn(
        `Gửi email chia sẻ thất bại: ${this.errorMessage(error)}`,
      );
      throw new ServiceUnavailableException(
        'Không gửi được email chia sẻ. Vui lòng kiểm tra cấu hình SMTP hoặc thử lại sau.',
      );
    }
  }

  async sendDiplomaIssued(
    to: string,
    data: {
      studentName: string;
      mssv: string;
      certificateNo: string;
      issueDate: string | null;
      verifyUrl: string;
      isReplacement?: boolean;
      replacedCertificateNo?: string | null;
      replacementReason?: string | null;
    },
  ) {
    const logoPath = this.schoolLogoPath();
    const safeStudentName = this.escapeHtml(data.studentName || 'Sinh viên');
    const issueDateText = data.issueDate || 'Theo quyết định phát hành';

    if (data.isReplacement) {
      const rows: Array<[string, string, boolean?]> = [
        ['Họ và tên', data.studentName || 'Sinh viên'],
        ['Mã số sinh viên', data.mssv],
        ['Số hiệu văn bằng mới', data.certificateNo, true],
      ];
      if (data.replacedCertificateNo) {
        rows.push([
          'Thay thế văn bằng cũ (đã hủy)',
          data.replacedCertificateNo,
        ]);
      }
      if (data.replacementReason) {
        rows.push(['Nội dung đính chính', data.replacementReason]);
      }
      rows.push(['Ngày cấp bản thay thế', issueDateText]);

      await this.getTransporter().sendMail({
        from: this.emailFrom(),
        to,
        subject:
          '[Trường ĐH Thủy Lợi] Thông báo đính chính và cấp lại văn bằng tốt nghiệp thay thế',
        ...this.logoAttachments(logoPath),
        text:
          `TRƯỜNG ĐẠI HỌC THỦY LỢI — PHÒNG ĐÀO TẠO\n\n` +
          `Kính gửi sinh viên ${data.studentName || 'Sinh viên'},\n` +
          'Phòng Đào tạo thông báo hồ sơ đính chính thông tin của bạn đã hoàn tất. Văn bằng tốt nghiệp thay thế đã được ký số phát hành chính thức và văn bằng cũ đã chấm dứt hiệu lực.\n\n' +
          `- Mã số sinh viên: ${data.mssv}\n` +
          `- Số hiệu văn bằng mới (có hiệu lực): ${data.certificateNo}\n` +
          (data.replacedCertificateNo
            ? `- Thay thế văn bằng cũ (đã hủy hiệu lực): ${data.replacedCertificateNo}\n`
            : '') +
          (data.replacementReason
            ? `- Nội dung đính chính: ${data.replacementReason}\n`
            : '') +
          `- Ngày cấp bản thay thế: ${issueDateText}\n\n` +
          'Lưu ý: Tệp PDF và các liên kết chia sẻ của văn bằng cũ không còn giá trị xác thực. Vui lòng truy cập Cổng sinh viên để tải bản PDF ký số mới và tạo lại liên kết chia sẻ mới:\n' +
          `${data.verifyUrl}`,
        html: this.renderUniversityEmail(
          {
            department: 'PHÒNG ĐÀO TẠO — ĐÍNH CHÍNH & CẤP LẠI VĂN BẰNG',
            heading:
              'Thông báo đính chính và cấp lại văn bằng tốt nghiệp điện tử',
            bodyHtml: `
              <p style="margin:0 0 12px 0">Kính gửi sinh viên <strong>${safeStudentName}</strong>,</p>
              <p style="margin:0 0 12px 0">
                Phòng Đào tạo — <strong>Trường Đại học Thủy Lợi</strong> thông báo hồ sơ đính chính thông tin văn bằng của bạn đã được xử lý hoàn tất. Văn bằng tốt nghiệp thay thế đã được ký số phát hành chính thức và ghi nhận trên sổ cái xác thực của Nhà trường.
              </p>
              ${this.renderInfoRows(rows)}
              <div style="margin:14px 0;padding:11px 14px;background-color:#fff8eb;border-left:3.5px solid #d97706;border-radius:6px;color:#7c2d12;font-size:13.2px;line-height:1.55">
                <strong>Lưu ý quan trọng:</strong> Bản PDF và các liên kết chia sẻ của văn bằng cũ trước đây đã chấm dứt hiệu lực pháp lý. Vui lòng sử dụng bản PDF ký số mới dưới đây và tạo lại liên kết chia sẻ mới khi gửi cho đơn vị tuyển dụng.
              </div>
              <p style="margin:0;color:#475467;font-size:13.5px">
                Nhấn vào nút bên dưới để truy cập Cổng văn bằng sinh viên, xem trực tiếp bản PDF văn bằng mới và cấp liên kết chia sẻ xác thực:
              </p>
            `,
            ctaLabel: 'Xem văn bằng mới & Chia sẻ xác thực',
            ctaUrl: data.verifyUrl,
          },
          !!logoPath,
        ),
      });
      return;
    }

    await this.getTransporter().sendMail({
      from: this.emailFrom(),
      to,
      subject:
        '[Trường ĐH Thủy Lợi] Thông báo phát hành chính thức văn bằng tốt nghiệp',
      ...this.logoAttachments(logoPath),
      text:
        `TRƯỜNG ĐẠI HỌC THỦY LỢI — PHÒNG ĐÀO TẠO\n\n` +
        `Kính gửi sinh viên ${data.studentName || 'Sinh viên'},\n` +
        'Văn bằng tốt nghiệp của bạn đã được Nhà trường ký số phát hành và xác nhận hiệu lực chính thức.\n\n' +
        `- Mã số sinh viên: ${data.mssv}\n` +
        `- Số hiệu văn bằng: ${data.certificateNo}\n` +
        `- Ngày cấp: ${issueDateText}\n\n` +
        `Xem bản PDF văn bằng ký số và tạo liên kết chia sẻ xác thực tại Cổng sinh viên: ${data.verifyUrl}`,
      html: this.renderUniversityEmail(
        {
          heading: 'Thông báo phát hành văn bằng tốt nghiệp điện tử',
          bodyHtml: `
            <p style="margin:0 0 12px 0">Kính gửi sinh viên <strong>${safeStudentName}</strong>,</p>
            <p style="margin:0 0 12px 0">
              Phòng Đào tạo — <strong>Trường Đại học Thủy Lợi</strong> trân trọng thông báo văn bằng tốt nghiệp của bạn đã được ký số phát hành và ghi nhận xác thực chống giả mạo thành công.
            </p>
            ${this.renderInfoRows([
              ['Họ và tên', data.studentName || 'Sinh viên'],
              ['Mã số sinh viên', data.mssv],
              ['Số hiệu văn bằng', data.certificateNo, true],
              ['Ngày cấp', issueDateText],
            ])}
            <p style="margin:0;color:#475467;font-size:13.5px">
              Để bảo vệ dữ liệu văn bằng cá nhân, thông tin xác thực chỉ mở khi bạn chủ động chia sẻ. Vui lòng truy cập Cổng văn bằng sinh viên để xem trực tiếp bản PDF đã ký số, tải tệp gốc hoặc cấp liên kết chia sẻ xác thực có thời hạn cho nhà tuyển dụng:
            </p>
          `,
          ctaLabel: 'Xem văn bằng & Chia sẻ xác thực',
          ctaUrl: data.verifyUrl,
        },
        !!logoPath,
      ),
    });
  }

  async sendOperationalAlertEmail(to: string, title: string, lines: string[]) {
    const logoPath = this.schoolLogoPath();
    const safeLines = lines.map((line) => this.escapeHtml(line));
    await this.getTransporter().sendMail({
      from: this.emailFrom(),
      to,
      subject: `[Trường ĐH Thủy Lợi - Hệ thống Văn bằng] ${title}`,
      ...this.logoAttachments(logoPath),
      text: [
        'TRƯỜNG ĐẠI HỌC THỦY LỢI — GIÁM SÁT HỆ THỐNG VĂN BẰNG',
        title,
        '',
        ...lines,
      ].join('\n'),
      html: this.renderUniversityEmail(
        {
          accent: 'danger',
          department: 'GIÁM SÁT VẬN HÀNH HỆ THỐNG VĂN BẰNG',
          heading: title,
          bodyHtml: `
            <p style="margin:0 0 10px 0">Hệ thống ghi nhận cảnh báo kỹ thuật cần quản trị viên kiểm tra:</p>
            <ul style="margin:0;padding-left:20px;color:#1d2939;line-height:1.7">
              ${safeLines.map((line) => `<li>${line}</li>`).join('')}
            </ul>
          `,
        },
        !!logoPath,
      ),
    });
  }

  isTelegramConfigured(): boolean {
    return !!(
      process.env.TELEGRAM_BOT_TOKEN?.trim() &&
      process.env.TELEGRAM_CHAT_ID?.trim()
    );
  }

  async sendTelegramAlert(
    title: string,
    lines: string[],
    options: { strict?: boolean } = {},
  ): Promise<{ sent: boolean; message: string }> {
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
    if (!token || !chatId) {
      if (options.strict) {
        throw new ServiceUnavailableException(
          'Chưa cấu hình TELEGRAM_BOT_TOKEN và TELEGRAM_CHAT_ID trong môi trường API.',
        );
      }
      return { sent: false, message: 'Telegram chưa cấu hình' };
    }
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const text = [
      `<b>[ĐH Thủy Lợi - Hệ thống Văn bằng] ${esc(title)}</b>`,
      ...lines.map((line) => `• ${esc(line)}`),
    ].join('\n');

    try {
      const response = await fetch(
        `https://api.telegram.org/bot${token}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
          }),
          signal: AbortSignal.timeout(10000),
        },
      );
      if (!response.ok) {
        const body = await response.text().catch(() => '');
        throw new Error(`HTTP ${response.status} ${body.slice(0, 200)}`);
      }
      return { sent: true, message: 'Đã gửi cảnh báo Telegram' };
    } catch (error: unknown) {
      const msg = this.errorMessage(error);
      this.logger.warn(`Gửi cảnh báo Telegram thất bại: ${msg}`);
      if (options.strict) {
        throw new ServiceUnavailableException(
          `Không gửi được cảnh báo Telegram: ${msg}`,
        );
      }
      return { sent: false, message: msg };
    }
  }
}
