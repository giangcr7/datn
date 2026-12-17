import * as nodemailer from 'nodemailer';
import { ServiceUnavailableException } from '@nestjs/common';
import { NotifyService } from './notify.service';

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(),
}));

describe('NotifyService email transport', () => {
  const originalEnv = { ...process.env };
  const sendMail = jest.fn();

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      EMAIL_USER: 'sender@school.edu',
      EMAIL_PASS: 'real-app-password',
      EMAIL_FROM: '',
      EMAIL_SERVICE: 'gmail',
      SMTP_HOST: '',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
    };
    sendMail.mockReset().mockResolvedValue({ messageId: 'test-message' });
    (nodemailer.createTransport as jest.Mock).mockReset().mockReturnValue({
      sendMail,
    });
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('uses the SMTP host and falls back to EMAIL_USER as the sender', async () => {
    process.env.SMTP_HOST = 'smtp.school.edu';
    process.env.SMTP_PORT = '465';
    process.env.SMTP_SECURE = 'true';

    const service = new NotifyService();
    await service.sendPasswordResetOtp(
      'student@school.edu',
      'Student',
      '123456',
    );

    expect(nodemailer.createTransport).toHaveBeenCalledWith({
      host: 'smtp.school.edu',
      port: 465,
      secure: true,
      auth: { user: 'sender@school.edu', pass: 'real-app-password' },
    });
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'sender@school.edu',
        to: 'student@school.edu',
      }),
    );
  });

  it('brands student activation emails with the school logo and Roboto', async () => {
    const service = new NotifyService();

    await service.sendStudentTemporaryPassword(
      'student@school.edu',
      'Student',
      '1234567890',
      'TempPass!123',
    );

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        subject:
          '[Trường ĐH Thủy Lợi] Thông báo cấp tài khoản Cổng thông tin văn bằng sinh viên',
        html: expect.stringContaining('font-family:Roboto,Arial,sans-serif'),
        attachments: [
          expect.objectContaining({
            cid: 'tlu-logo',
            filename: 'logo-tlu-full.png',
          }),
        ],
      }),
    );
    const calls = sendMail.mock.calls as Array<
      [{ subject: string; html: string; text: string }]
    >;
    const sentArgs = calls[0][0];
    expect(sentArgs.subject).not.toMatch(/DiplomaChain/i);
    expect(sentArgs.html).not.toMatch(/DiplomaChain/i);
    expect(sentArgs.text).not.toMatch(/DiplomaChain/i);
    expect(sentArgs.html).toContain('Trường Đại học Thủy Lợi');
  });

  it('removes display spaces from a Gmail app password', async () => {
    process.env.EMAIL_PASS = 'abcd efgh ijkl mnop';

    const service = new NotifyService();
    await service.sendPasswordResetOtp(
      'student@school.edu',
      'Student',
      '123456',
    );

    expect(nodemailer.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        service: 'gmail',
        auth: { user: 'sender@school.edu', pass: 'abcdefghijklmnop' },
      }),
    );
  });

  it('rejects placeholder credentials before connecting to Gmail', async () => {
    process.env.EMAIL_USER = 'admin@example.com';
    process.env.EMAIL_PASS = 'secret123';

    const service = new NotifyService();
    await expect(
      service.sendPasswordResetOtp('student@school.edu', 'Student', '123456'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    expect(nodemailer.createTransport).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('rejects missing credentials with a configuration error', async () => {
    process.env.EMAIL_PASS = '';

    const service = new NotifyService();
    await expect(
      service.sendActivationOtp('student@school.edu', 'Student', '123456'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    expect(nodemailer.createTransport).not.toHaveBeenCalled();
  });

  it('escapes dynamic values in automation email HTML', async () => {
    const service = new NotifyService();
    await service.sendDiplomaIssued('student@school.edu', {
      studentName: '<Student>',
      mssv: '123',
      certificateNo: 'CERT-1',
      issueDate: '2026-11-29',
      verifyUrl: 'https://school.example/login/student?email=student%40school.edu&x=2',
    });

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        html: expect.stringContaining('&lt;Student&gt;'),
      }),
    );
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        html: expect.stringContaining('email=student%40school.edu&amp;x=2'),
      }),
    );
  });

  it('uses a dedicated correction & replacement email template when isReplacement is true', async () => {
    const service = new NotifyService();
    await service.sendDiplomaIssued('student@school.edu', {
      studentName: 'Lê Trường Giang',
      mssv: '2651060001',
      certificateNo: 'KT25-OK-0001-TT1',
      issueDate: '2026-12-18',
      verifyUrl: 'https://school.example/login/student?email=student%40school.edu',
      isReplacement: true,
      replacedCertificateNo: 'KT25-OK-0001',
      replacementReason: 'Đính chính Họ và tên theo Giấy khai sinh bản gốc.',
    });

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        subject:
          '[Trường ĐH Thủy Lợi] Thông báo đính chính và cấp lại văn bằng tốt nghiệp thay thế',
        html: expect.stringContaining('KT25-OK-0001-TT1'),
      }),
    );
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        html: expect.stringContaining('Thay thế văn bằng cũ (đã hủy)'),
      }),
    );
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        html: expect.stringContaining('Xem văn bằng mới &amp; Chia sẻ xác thực'),
      }),
    );
  });
});
