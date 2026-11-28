"use client";

import { useState } from "react";
import Link from "next/link";
import { Alert, Button, Form, Input, Result, Space, Steps, Typography, message } from "antd";
import { KeyOutlined, LockOutlined, MailOutlined, SafetyOutlined } from "@ant-design/icons";
import styles from "@/styles/public-pages.module.css";

const { Text } = Typography;

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [resetting, setResetting] = useState(false);

  async function handleSendOtp(values: { email: string }) {
    setSending(true);
    try {
      const response = await fetch("/api/auth/forgot-password/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: values.email.trim() }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Không gửi được mã OTP");
      }
      setEmail(values.email.trim());
      setStep(1);
      message.success(
        data.message || "Đã gửi mã OTP khôi phục mật khẩu tới email của bạn",
      );
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Không gửi được mã OTP");
    } finally {
      setSending(false);
    }
  }

  async function handleReset(values: {
    otp: string;
    newPassword: string;
    confirmPassword: string;
  }) {
    if (values.newPassword !== values.confirmPassword) {
      message.warning("Mật khẩu xác nhận không khớp");
      return;
    }
    setResetting(true);
    try {
      const response = await fetch("/api/auth/forgot-password/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          otp: values.otp.trim(),
          newPassword: values.newPassword,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Không đặt lại được mật khẩu");
      }
      setStep(2);
      message.success("Đặt lại mật khẩu thành công");
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Không đặt lại được mật khẩu",
      );
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className={styles.content}>
      <section className={styles.introduction} aria-labelledby="forgot-title">
        <h1 id="forgot-title">Khôi phục mật khẩu qua OTP Gmail</h1>
        <p>
          Áp dụng cho tài khoản Sinh viên, Cán bộ và Quản trị viên đang hoạt
          động trong hệ thống DiplomaChain.
        </p>
      </section>

      <div className={styles.accountPanel}>
        <Steps
          size="small"
          current={step}
          className="mb-6"
          items={[
            { title: "Nhập Email" },
            { title: "Xác thực OTP & Mật khẩu mới" },
            { title: "Hoàn tất" },
          ]}
        />

        {step === 0 && (
          <Form layout="vertical" onFinish={(v) => void handleSendOtp(v)}>
            <Form.Item
              name="email"
              label="Email tài khoản đã đăng ký"
              rules={[
                { required: true, message: "Vui lòng nhập email" },
                { type: "email", message: "Email không đúng định dạng" },
              ]}
            >
              <Input
                size="large"
                prefix={<MailOutlined />}
                placeholder="ví dụ: legiang8880077@gmail.com"
              />
            </Form.Item>
            <Button
              type="primary"
              htmlType="submit"
              block
              size="large"
              loading={sending}
              icon={<SafetyOutlined />}
            >
              Gửi mã OTP về Gmail
            </Button>
          </Form>
        )}

        {step === 1 && (
          <>
            <Alert
              type="info"
              showIcon
              className="mb-4"
              message={`Mã OTP 6 chữ số đã được gửi tới ${email}`}
              description="Mã có hiệu lực trong 5 phút (tối đa 5 lần nhập sai). Kiểm tra cả hộp thư Spam nếu chưa thấy."
            />
            <Form layout="vertical" onFinish={(v) => void handleReset(v)}>
              <Form.Item
                name="otp"
                label="Mã OTP (6 chữ số)"
                rules={[
                  { required: true, message: "Vui lòng nhập mã OTP" },
                  { len: 6, message: "Mã OTP gồm đúng 6 chữ số" },
                ]}
              >
                <Input
                  size="large"
                  maxLength={6}
                  prefix={<KeyOutlined />}
                  placeholder="Nhập 6 chữ số OTP"
                />
              </Form.Item>
              <Form.Item
                name="newPassword"
                label="Mật khẩu mới"
                rules={[
                  { required: true, message: "Vui lòng nhập mật khẩu mới" },
                  { min: 6, message: "Mật khẩu cần tối thiểu 6 ký tự" },
                  {
                    pattern: /\p{Lu}/u,
                    message: "Mật khẩu cần có ít nhất 1 chữ in hoa",
                  },
                  {
                    pattern: /[^\p{L}\p{N}\s]/u,
                    message: "Mật khẩu cần có ít nhất 1 ký tự đặc biệt",
                  },
                ]}
                extra="Tối thiểu 6 ký tự, gồm ít nhất 1 chữ in hoa và 1 ký tự đặc biệt."
              >
                <Input.Password
                  size="large"
                  prefix={<LockOutlined />}
                  placeholder="Nhập mật khẩu mới"
                />
              </Form.Item>
              <Form.Item
                name="confirmPassword"
                label="Xác nhận mật khẩu mới"
                rules={[
                  { required: true, message: "Vui lòng xác nhận mật khẩu mới" },
                ]}
              >
                <Input.Password
                  size="large"
                  prefix={<LockOutlined />}
                  placeholder="Nhập lại mật khẩu mới"
                />
              </Form.Item>
              <Space direction="vertical" style={{ width: "100%" }}>
                <Button
                  type="primary"
                  htmlType="submit"
                  block
                  size="large"
                  loading={resetting}
                >
                  Đặt lại mật khẩu
                </Button>
                <Button block onClick={() => setStep(0)}>
                  Nhập lại email / Gửi lại OTP
                </Button>
              </Space>
            </Form>
          </>
        )}

        {step === 2 && (
          <Result
            status="success"
            title="Đặt lại mật khẩu thành công!"
            subTitle="Tất cả phiên đăng nhập cũ đã được thu hồi để bảo vệ tài khoản của bạn."
            extra={
              <Link href="/login">
                <Button type="primary" size="large">
                  Quay lại đăng nhập
                </Button>
              </Link>
            }
          />
        )}

        {step !== 2 && (
          <div className="text-center mt-5">
            <Text type="secondary">Nhớ lại mật khẩu? </Text>
            <Link href="/login">Quay lại trang đăng nhập</Link>
          </div>
        )}
      </div>
    </div>
  );
}
