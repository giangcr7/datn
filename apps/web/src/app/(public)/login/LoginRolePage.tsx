"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Alert, Form, Input, Button, Typography, Checkbox, message } from "antd";
import {
  UserOutlined,
  LockOutlined,
  LoginOutlined,
  TeamOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
} from "@ant-design/icons";
import Link from "next/link";
import { signIn } from "next-auth/react";
import styles from "@/styles/public-pages.module.css";
import {
  clearRememberedEmail,
  purgeStoredPasswords,
  readRememberedEmail,
  saveRememberedEmail,
  type LoginRole,
} from "@/lib/remember-login";

type RoleInfo = {
  title: string;
  shortTitle: string;
  description: string;
  emailPlaceholder: string;
  destination: string;
  icon: ReactNode;
};

const roleInfo: Record<LoginRole, RoleInfo> = {
  student: {
    title: "Sinh viên đăng nhập",
    shortTitle: "Sinh viên",
    description:
      "Truy cập văn bằng đã được nhà trường phát hành và chia sẻ minh chứng.",
    emailPlaceholder: "Email sinh viên",
    destination: "/student/dashboard",
    icon: <SafetyCertificateOutlined />,
  },
  university: {
    title: "Cán bộ nhà trường đăng nhập",
    shortTitle: "Nhà trường",
    description:
      "Quản lý hồ sơ, duyệt và phát hành văn bằng trong phạm vi được phân quyền.",
    emailPlaceholder: "Email cán bộ (@tlu.edu.vn)",
    destination: "/dashboard",
    icon: <TeamOutlined />,
  },
  admin: {
    title: "Quản trị viên đăng nhập",
    shortTitle: "Quản trị viên",
    description:
      "Quản trị tài khoản, phân quyền, hạ tầng và giám sát toàn hệ thống.",
    emailPlaceholder: "Email quản trị viên",
    destination: "/users",
    icon: <SettingOutlined />,
  },
};

const loginRoles: LoginRole[] = ["student", "university", "admin"];

type LoginValues = { email: string; password: string; remember?: boolean };

export type ActiveOtherSession = {
  role: LoginRole;
  email: string;
  destination: string;
};

export default function LoginRolePage({
  role,
  initialEmail = "",
  statusMsg = "",
  activeOtherSession = null,
}: {
  role: LoginRole;
  initialEmail?: string;
  statusMsg?: string;
  activeOtherSession?: ActiveOtherSession | null;
}) {
  const [form] = Form.useForm<LoginValues>();
  const [loading, setLoading] = useState(false);
  const info = roleInfo[role];

  useEffect(() => {
    purgeStoredPasswords();
    if (initialEmail) {
      form.setFieldsValue({ email: initialEmail, password: "" });
      return;
    }
    const email = readRememberedEmail(role);
    if (email) form.setFieldsValue({ email, remember: true });
  }, [form, role, initialEmail]);

  async function onFinish(values: LoginValues) {
    setLoading(true);
    try {
      const result = await signIn("credentials", {
        redirect: false,
        email: values.email,
        password: values.password,
        role: role.toUpperCase(),
        remember: values.remember ? "true" : "false",
      });
      if (!result?.ok || result.error) {
        message.error(
          result?.error || "Đăng nhập thất bại. Vui lòng thử lại!",
        );
        return;
      }
      if (role !== "student" || values.remember)
        saveRememberedEmail(role, values.email);
      else clearRememberedEmail(role);
      message.success("Đăng nhập thành công!");
      // Full navigation ensures fresh server session & RSC state across role switches
      window.location.assign(info.destination);
    } catch {
      message.error("Lỗi kết nối máy chủ. Vui lòng thử lại!");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={styles.content}>
      <section className={styles.introduction} aria-labelledby="login-title">
        <div className={styles.loginRoleIcon} aria-hidden="true">
          {info.icon}
        </div>
        <h1 id="login-title">{info.title}</h1>
        <p>{info.description}</p>
      </section>
      <div className={styles.accountPanel}>
        <div className={styles.loginPanelHeading}>
          <span>Đăng nhập cổng {info.shortTitle.toLowerCase()}</span>
          <span className={styles.secureLabel}>Bảo mật &amp; riêng tư</span>
        </div>

        {statusMsg === "changed" && (
          <Alert
            type="success"
            showIcon
            style={{ marginBottom: 16 }}
            title="Đã đổi mật khẩu thành công. Vui lòng đăng nhập lại bằng mật khẩu mới."
          />
        )}

        {activeOtherSession && (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            title={`Trình duyệt đang có phiên ${roleInfo[activeOtherSession.role].shortTitle}${activeOtherSession.email ? ` (${activeOtherSession.email})` : ""}`}
            description={
              <span>
                Đăng nhập bên dưới sẽ chuyển phiên hiện tại sang tài khoản{" "}
                <strong>{info.shortTitle}</strong>.{" "}
                <Link href={activeOtherSession.destination}>
                  Quay lại trang {roleInfo[activeOtherSession.role].shortTitle}
                </Link>
              </span>
            }
          />
        )}

        <Form
          form={form}
          layout="vertical"
          onFinish={onFinish}
          initialValues={{ remember: false }}
        >
          <Form.Item
            name="email"
            label="Email"
            rules={[
              {
                required: true,
                type: "email",
                message: "Vui lòng nhập email hợp lệ!",
              },
            ]}
          >
            <Input
              autoComplete="username"
              prefix={<UserOutlined />}
              placeholder={info.emailPlaceholder}
              size="large"
            />
          </Form.Item>
          <Form.Item
            name="password"
            label="Mật khẩu"
            rules={[{ required: true, message: "Vui lòng nhập mật khẩu!" }]}
          >
            <Input.Password
              autoComplete="current-password"
              prefix={<LockOutlined />}
              placeholder="Mật khẩu"
              size="large"
            />
          </Form.Item>
          {role === "student" && (
            <div className={styles.remember}>
              <Form.Item name="remember" valuePropName="checked" noStyle>
                <Checkbox
                  onChange={(event) => {
                    if (!event.target.checked) clearRememberedEmail(role);
                  }}
                >
                  Ghi nhớ đăng nhập
                </Checkbox>
              </Form.Item>
              <Typography.Text type="secondary">
                Giữ đăng nhập trong 7 ngày và ghi nhớ email. Không lưu mật khẩu.
              </Typography.Text>
            </div>
          )}
          <Button
            type="primary"
            htmlType="submit"
            block
            size="large"
            icon={<LoginOutlined />}
            loading={loading}
          >
            Đăng nhập
          </Button>
          {role === "student" && (
            <div style={{ textAlign: "right", marginTop: 12 }}>
              <Link href="/forgot-password">
                Quên mật khẩu? Khôi phục qua OTP Gmail
              </Link>
            </div>
          )}
        </Form>
      </div>
      <nav className={styles.loginRoleLinks} aria-label="Chuyển cổng đăng nhập">
        <span>Đăng nhập với vai trò khác</span>
        {loginRoles
          .filter((item) => item !== role)
          .map((item) => (
            <Link href={`/login/${item}`} key={item}>
              {roleInfo[item].shortTitle}
            </Link>
          ))}
      </nav>
    </div>
  );
}
