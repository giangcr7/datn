import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as nodemailer from 'nodemailer';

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
      join(__dirname, '../../../web/public/logo-tlu-full.png'),
      join(process.cwd(), '..', 'web', 'public', 'logo-tlu-full.png'),
    ];
    return candidates.find((candidate) => existsSync(candidate));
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
    try {
      await this.getTransporter().sendMail({
        from: this.emailFrom(),
        to,
        subject: 'Thông báo cấp phát văn bằng - ĐH Thủy Lợi',
        html: `
          <div style="font-family:Roboto,Arial,sans-serif;max-width:600px;margin:0 auto">
            <div style="background:#0056b3;padding:24px;text-align:center">
              <h2 style="color:white;margin:0">TRƯỜNG ĐẠI HỌC THỦY LỢI</h2>
            </div>
            <div style="padding:32px;background:#f9f9f9">
              <p>Xin chào <strong>${data.studentName}</strong>,</p>
              <p>Văn bằng tốt nghiệp của bạn đã được cấp phát thành công.</p>
              <div style="background:white;border-radius:8px;padding:20px;margin:20px 0">
                <p><strong>MSSV:</strong> ${data.mssv}</p>
                <p><strong>Ngành:</strong> ${data.major}</p>
                <p><strong>Xếp loại:</strong> ${data.grade}</p>
                <p><strong>Ngày cấp:</strong> ${data.issueDate}</p>
                <p><strong>Số hiệu:</strong> ${data.soHieu}</p>
              </div>
              <a href="${data.verifyUrl}" style="background:#0056b3;color:white;padding:12px 24px;border-radius:6px;text-decoration:none">
                Xác thực văn bằng
              </a>
            </div>
          </div>
        `,
      });
      this.logger.log(`Email cấp bằng gửi thành công tới ${to}`);
    } catch (error: any) {
      this.logger.warn(`Gửi email thất bại: ${error.message}`);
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
    try {
      await this.getTransporter().sendMail({
        from: this.emailFrom(),
        to,
        subject: 'Thông báo thu hồi văn bằng - ĐH Thủy Lợi',
        html: `
          <div style="font-family:Roboto,Arial,sans-serif;max-width:600px;margin:0 auto">
            <div style="background:#cc0000;padding:24px;text-align:center">
              <h2 style="color:white;margin:0">TRƯỜNG ĐẠI HỌC THỦY LỢI</h2>
            </div>
            <div style="padding:32px;background:#f9f9f9">
              <p>Xin chào <strong>${data.studentName}</strong>,</p>
              <p style="color:#cc0000;font-weight:bold">Văn bằng của bạn đã bị thu hồi.</p>
              <div style="background:white;border-radius:8px;padding:20px;margin:20px 0">
                <p><strong>MSSV:</strong> ${data.mssv}</p>
                <p><strong>Họ tên:</strong> ${data.fullName}</p>
                <p><strong>Ngành:</strong> ${data.major}</p>
                <p><strong>Lý do:</strong> <span style="color:#cc0000">${data.reason}</span></p>
                <p><strong>Thời gian:</strong> ${new Date().toLocaleString('vi-VN')}</p>
              </div>
            </div>
          </div>
        `,
      });
      this.logger.log(`Email thu hồi gửi thành công tới ${to}`);
    } catch (error: any) {
      this.logger.warn(`Gửi email thu hồi thất bại: ${error.message}`);
    }
  }

  async sendIntegrityAlert(alerts: any[]) {
    try {
      const rows = alerts
        .map(
          (a) => `
        <tr>
          <td style="padding:8px;border:1px solid #ddd">${a.uuid}</td>
          <td style="padding:8px;border:1px solid #ddd">${a.mssv}</td>
          <td style="padding:8px;border:1px solid #ddd">${a.fullName}</td>
          <td style="padding:8px;border:1px solid #ddd;color:#cc0000"><b>${a.type}</b></td>
        </tr>
      `,
        )
        .join('');

      await this.getTransporter().sendMail({
        from: this.emailFrom(),
        to: this.emailUser(),
        subject: `Cảnh báo toàn vẹn dữ liệu — ${alerts.length} bất thường`,
        html: `
          <div style="font-family:Roboto,Arial,sans-serif;max-width:700px;margin:0 auto">
            <div style="background:#cc0000;padding:20px;text-align:center">
              <h2 style="color:white;margin:0">CẢNH BÁO TOÀN VẸN DỮ LIỆU</h2>
              <p style="color:#ffcccc">Hệ thống Văn bằng Blockchain — ĐH Thủy Lợi</p>
            </div>
            <div style="padding:24px;background:#f9f9f9">
              <p>Phát hiện <strong>${alerts.length}</strong> bất thường:</p>
              <table style="width:100%;border-collapse:collapse;margin-top:16px">
                <tr style="background:#1F4E79;color:white">
                  <th style="padding:8px;text-align:left">UUID</th>
                  <th style="padding:8px;text-align:left">MSSV</th>
                  <th style="padding:8px;text-align:left">Họ tên</th>
                  <th style="padding:8px;text-align:left">Loại lỗi</th>
                </tr>
                ${rows}
              </table>
              <p style="margin-top:16px;color:#666">
                Thời gian: ${new Date().toLocaleString('vi-VN')}
              </p>
            </div>
          </div>
        `,
      });
      this.logger.log(`Email cảnh báo ${alerts.length} bất thường đã gửi`);
    } catch (error: any) {
      this.logger.warn(`Gửi email cảnh báo thất bại: ${error.message}`);
    }
  }

  async sendActivationOtp(to: string, studentName: string, otp: string) {
    this.ensureConfigured();
    try {
      await this.getTransporter().sendMail({
        from: this.emailFrom(),
        to,
        subject: 'Mã xác thực kích hoạt tài khoản - ĐH Thủy Lợi',
        html: `
          <div style="font-family:Roboto,Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e0e0e0;border-radius:8px;overflow:hidden">
            <div style="background:#0056b3;padding:24px;text-align:center">
              <h2 style="color:white;margin:0;font-size:20px;">TRƯỜNG ĐẠI HỌC THỦY LỢI</h2>
              <p style="color:#d0e2ff;margin:4px 0 0 0;font-size:13px;">Hệ thống Quản lý Văn bằng Blockchain</p>
            </div>
            <div style="padding:32px;background:#ffffff">
              <p style="font-size:15px;color:#333">Xin chào <strong>${studentName || 'Sinh viên'}</strong>,</p>
              <p style="font-size:14px;color:#555;line-height:1.6">
                Bạn đang thực hiện kích hoạt tài khoản sinh viên trên Cổng Văn bằng Blockchain. 
                Vui lòng sử dụng mã OTP dưới đây để hoàn tất quá trình:
              </p>
              <div style="background:#f0f5ff;border:2px dashed #0056b3;border-radius:8px;padding:18px;margin:24px 0;text-align:center">
                <span style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#0056b3">${otp}</span>
              </div>
              <p style="font-size:13px;color:#888;margin-bottom:0">
                ⏱ Mã xác thực này có hiệu lực trong vòng <strong>5 phút</strong>.<br>
                🔒 Vì lý do an toàn, tuyệt đối không chia sẻ mã này cho bất kỳ ai.
              </p>
            </div>
          </div>
        `,
      });
      this.logger.log(`Email OTP kích hoạt gửi thành công tới ${to}`);
    } catch (error: any) {
      this.logger.warn('Không gửi được email OTP; mã sẽ bị vô hiệu hóa');
      throw new ServiceUnavailableException(
        'Không gửi được email kích hoạt. Vui lòng thử lại sau.',
      );
    }
  }

  async sendPasswordResetOtp(to: string, displayName: string, otp: string) {
    this.ensureConfigured();
    try {
      await this.getTransporter().sendMail({
        from: this.emailFrom(),
        to,
        subject: 'Mã OTP khôi phục mật khẩu - DiplomaChain',
        text:
          `Xin chào ${displayName || 'Bạn'},\n\n` +
          `Mã OTP đặt lại mật khẩu DiplomaChain của bạn là: ${otp}\n` +
          'Mã có hiệu lực trong 5 phút. Nếu bạn không yêu cầu đặt lại mật khẩu, vui lòng bỏ qua email này.',
        html: `
          <div style="font-family:Roboto,Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e0e0e0;border-radius:8px;overflow:hidden">
            <div style="background:#0056b3;padding:24px;text-align:center">
              <h2 style="color:white;margin:0;font-size:20px;">TRƯỜNG ĐẠI HỌC THỦY LỢI</h2>
              <p style="color:#d0e2ff;margin:4px 0 0 0;font-size:13px;">Khôi phục mật khẩu — DiplomaChain</p>
            </div>
            <div style="padding:32px;background:#ffffff">
              <p style="font-size:15px;color:#333">Xin chào <strong>${displayName || 'Bạn'}</strong>,</p>
              <p style="font-size:14px;color:#555;line-height:1.6">
                Bạn vừa yêu cầu đặt lại mật khẩu đăng nhập hệ thống DiplomaChain.
                Vui lòng nhập mã OTP dưới đây để hoàn tất:
              </p>
              <div style="background:#fff7e6;border:2px dashed #d46b08;border-radius:8px;padding:18px;margin:24px 0;text-align:center">
                <span style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#d46b08">${otp}</span>
              </div>
              <p style="font-size:13px;color:#888;margin-bottom:0">
                Mã xác thực có hiệu lực trong vòng <strong>5 phút</strong> (tối đa 5 lần nhập sai).<br>
                Tuyệt đối không chia sẻ mã này cho bất kỳ ai.
              </p>
            </div>
          </div>
        `,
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
    const safeMssv = this.escapeHtml(mssv);
    const safeEmail = this.escapeHtml(to);
    const safeTemporaryPassword = this.escapeHtml(temporaryPassword);
    const safeLoginUrl = this.escapeHtml(loginUrl);
    const logoMarkup = logoPath
      ? '<img src="cid:tlu-logo" alt="Trường Đại học Thủy lợi" style="display:block;max-width:260px;height:auto;margin:0 auto">'
      : '<div style="font-size:20px;font-weight:700;letter-spacing:.3px">TRƯỜNG ĐẠI HỌC THỦY LỢI</div>';
    try {
      await this.getTransporter().sendMail({
        from: this.emailFrom(),
        to,
        subject: 'Kích hoạt tài khoản sinh viên - DiplomaChain',
        ...(logoPath
          ? {
              attachments: [
                {
                  filename: 'logo-tlu-full.png',
                  path: logoPath,
                  cid: 'tlu-logo',
                },
              ],
            }
          : {}),
        text:
          `Xin chào ${studentName || 'Sinh viên'},\n\n` +
          'Tài khoản DiplomaChain của bạn đã được tạo. Dùng thông tin dưới đây để đăng nhập lần đầu:\n\n' +
          `MSSV: ${mssv}\nEmail: ${to}\nMật khẩu tạm thời: ${temporaryPassword}\n\n` +
          `${loginUrl}\n\n` +
          'Sau khi đăng nhập, hệ thống sẽ bắt buộc đổi mật khẩu. Không chia sẻ mật khẩu tạm thời cho người khác.',
        html: `
          <div style="font-family:Roboto,Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #dbe4ee;border-radius:12px;overflow:hidden;background:#fff">
            <div style="background:#0056b3;padding:22px 24px;text-align:center;color:#fff">
              ${logoMarkup}
              <div style="margin-top:10px;font-size:13px;color:#dbeafe;letter-spacing:.2px">Hệ thống quản lý văn bằng DiplomaChain</div>
            </div>
            <div style="padding:28px;background:#fff;color:#333">
              <p>Xin chào <strong>${safeStudentName}</strong>,</p>
              <p>Tài khoản sinh viên của bạn đã được nhà trường tạo. Dùng thông tin dưới đây để đăng nhập lần đầu:</p>
              <div style="background:#f0f5ff;border:1px solid #b7d1f5;border-radius:8px;padding:16px;margin:20px 0">
                <p><strong>MSSV:</strong> ${safeMssv}</p>
                <p><strong>Email:</strong> ${safeEmail}</p>
                <p><strong>Mật khẩu tạm thời:</strong> ${safeTemporaryPassword}</p>
              </div>
              <p><a href="${safeLoginUrl}" style="display:inline-block;background:#0056b3;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none">Đăng nhập sinh viên</a></p>
              <p style="color:#666;font-size:13px">Sau khi đăng nhập, hệ thống sẽ bắt buộc đổi mật khẩu. Không chia sẻ mật khẩu tạm thời.</p>
            </div>
          </div>
        `,
      });
      this.logger.log(`Email kích hoạt tài khoản đã gửi tới ${to}`);
    } catch (error: any) {
      this.logger.warn(`Gửi email kích hoạt thất bại: ${error.message}`);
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
    try {
      await this.getTransporter().sendMail({
        from: this.emailFrom(),
        to,
        subject: 'Liên kết xác thực văn bằng được chia sẻ - DiplomaChain',
        text:
          `Sinh viên ${studentName || 'DiplomaChain'} đã chia sẻ một văn bằng với bạn.\n\n` +
          `Mở liên kết để xác thực: ${shareUrl}\n\n` +
          `Liên kết hết hạn lúc ${expiresAt.toLocaleString('vi-VN')}.`,
        html: `
          <div style="font-family:Roboto,Arial,sans-serif;max-width:600px;margin:0 auto">
            <div style="background:#0056b3;padding:24px;text-align:center;color:#fff">
              <h2 style="margin:0">Xác thực văn bằng</h2>
            </div>
            <div style="padding:28px;background:#fff;color:#333">
              <p><strong>${studentName || 'Một sinh viên'}</strong> đã chia sẻ văn bằng với bạn.</p>
              <p><a href="${shareUrl}" style="display:inline-block;background:#0056b3;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none">Mở liên kết xác thực</a></p>
              <p style="color:#666;font-size:13px">Liên kết hết hạn lúc ${expiresAt.toLocaleString('vi-VN')}. Chỉ sử dụng liên kết này cho đúng người nhận.</p>
            </div>
          </div>
        `,
      });
      this.logger.log(`Email chia sẻ văn bằng đã gửi tới ${to}`);
    } catch (error: any) {
      this.logger.warn(`Gửi email chia sẻ thất bại: ${error.message}`);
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
    },
  ) {
    const studentName = this.escapeHtml(data.studentName || 'Sinh vien');
    const certificateNo = this.escapeHtml(data.certificateNo);
    const issueDate = this.escapeHtml(data.issueDate || 'Chua cap nhat');
    const verifyUrl = this.escapeHtml(data.verifyUrl);
    await this.getTransporter().sendMail({
      from: this.emailFrom(),
      to,
      subject: 'Van bang da duoc phat hanh - DiplomaChain',
      text:
        `Xin chao ${data.studentName || 'Sinh vien'},\n\n` +
        'Van bang cua ban da duoc phat hanh va ghi nhan tren blockchain.\n' +
        `So hieu: ${data.certificateNo}\n` +
        `Ngay cap: ${data.issueDate || 'Chua cap nhat'}\n\n` +
        `Xac thuc van bang: ${data.verifyUrl}`,
      html: `
          <div style="font-family:Roboto,Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#0056b3;padding:24px;text-align:center;color:#fff">
            <h2 style="margin:0">DiplomaChain</h2>
          </div>
          <div style="padding:28px;background:#fff;color:#333">
            <p>Xin chao <strong>${studentName}</strong>,</p>
            <p>Van bang cua ban da duoc phat hanh va co the xac thuc tren blockchain.</p>
            <p><strong>So hieu:</strong> ${certificateNo}</p>
            <p><strong>Ngay cap:</strong> ${issueDate}</p>
            <p><a href="${verifyUrl}" style="display:inline-block;background:#0056b3;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none">Xac thuc van bang</a></p>
          </div>
        </div>
      `,
    });
  }

  async sendOperationalAlertEmail(to: string, title: string, lines: string[]) {
    const safeTitle = this.escapeHtml(title);
    const safeLines = lines.map((line) => this.escapeHtml(line));
    await this.getTransporter().sendMail({
      from: this.emailFrom(),
      to,
      subject: `[DiplomaChain] ${title}`,
      text: [title, '', ...lines].join('\n'),
      html: `
        <div style="font-family:Roboto,Arial,sans-serif;max-width:650px;margin:0 auto">
          <div style="background:#b42318;padding:20px;color:#fff">
            <h2 style="margin:0">${safeTitle}</h2>
          </div>
          <div style="padding:24px;background:#fff;color:#333">
            <ul>${safeLines.map((line) => `<li>${line}</li>`).join('')}</ul>
          </div>
        </div>
      `,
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
    const text =
      `<b>[DiplomaChain] ${esc(title)}</b>\n` +
      lines.map((line) => `• ${esc(line)}`).join('\n') +
      `\n<i>${new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</i>`;
    try {
      const response = await fetch(
        `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
          }),
          signal: AbortSignal.timeout(8000),
        },
      );
      if (!response.ok) {
        const body = await response.text().catch(() => '');
        throw new Error(
          `Telegram HTTP ${response.status}: ${body.slice(0, 120)}`,
        );
      }
      this.logger.log(`Đã gửi cảnh báo Telegram: ${title}`);
      return {
        sent: true,
        message: 'Đã gửi thông báo qua Telegram thành công',
      };
    } catch (error: any) {
      this.logger.warn(`Gửi Telegram thất bại: ${error?.message || error}`);
      if (options.strict) {
        throw new ServiceUnavailableException(
          'Không gửi được thông báo Telegram. Vui lòng kiểm tra TELEGRAM_BOT_TOKEN và TELEGRAM_CHAT_ID.',
        );
      }
      return { sent: false, message: 'Gửi Telegram thất bại' };
    }
  }
}
