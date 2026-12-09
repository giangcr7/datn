"use client";

import { useEffect, useState } from "react";
import { Form, Input, Button, Typography, Checkbox, message } from "antd";
import { UserOutlined, LockOutlined, LoginOutlined } from "@ant-design/icons";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { signIn } from "next-auth/react";
import styles from "@/styles/public-pages.module.css";
import { clearRememberedEmail, readRememberedLogin, saveRememberedLogin, type LoginRole } from "@/lib/remember-login";

const roleInfo: Record<LoginRole, { title: string; description: string; emailPlaceholder: string; destination: string }> = {
  student: { title: "Sinh viên đăng nhập", description: "Truy cập văn bằng đã được nhà trường phát hành và chia sẻ minh chứng.", emailPlaceholder: "Email sinh viên", destination: "/student/dashboard" },
  university: { title: "Cán bộ nhà trường đăng nhập", description: "Quản lý hồ sơ, duyệt và phát hành văn bằng trong phạm vi được phân quyền.", emailPlaceholder: "Email cán bộ (@tlu.edu.vn)", destination: "/dashboard" },
  admin: { title: "Quản trị viên đăng nhập", description: "Quản trị tài khoản, phân quyền, hạ tầng và giám sát toàn hệ thống.", emailPlaceholder: "Email quản trị viên", destination: "/users" },
};

type LoginValues = { email: string; password: string; remember?: boolean };

export default function LoginRolePage({ role }: { role: LoginRole }) {
  const [form] = Form.useForm<LoginValues>();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const info = roleInfo[role];

  useEffect(() => {
    const remembered = readRememberedLogin(role);
    if (remembered) form.setFieldsValue({ ...remembered, remember: true });
  }, [form, role]);

  async function onFinish(values: LoginValues) {
    setLoading(true);
    try {
      const result = await signIn("credentials", { redirect: false, email: values.email, password: values.password, role: role.toUpperCase(), remember: values.remember ? "true" : "false" });
      if (!result?.ok || result.error) { message.error(result?.error || "Đăng nhập thất bại. Vui lòng thử lại!"); return; }
      if (values.remember) saveRememberedLogin(role, values.email, values.password); else clearRememberedEmail(role);
      message.success("Đăng nhập thành công!");
      router.push(info.destination);
      router.refresh();
    } catch { message.error("Lỗi kết nối máy chủ. Vui lòng thử lại!"); }
    finally { setLoading(false); }
  }

  return <div className={styles.content}>
    <section className={styles.introduction} aria-labelledby="login-title"><h1 id="login-title">{info.title}</h1><p>{info.description}</p></section>
    <div className={styles.accountPanel}>
      <Form form={form} layout="vertical" onFinish={onFinish} initialValues={{ remember: false }}>
        <Form.Item name="email" label="Email" rules={[{ required: true, type: "email", message: "Vui lòng nhập email hợp lệ!" }]}><Input autoComplete="username" prefix={<UserOutlined />} placeholder={info.emailPlaceholder} size="large" /></Form.Item>
        <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, message: "Vui lòng nhập mật khẩu!" }]}><Input.Password autoComplete="current-password" prefix={<LockOutlined />} placeholder="Mật khẩu" size="large" /></Form.Item>
        <div className={styles.remember}><Form.Item name="remember" valuePropName="checked" noStyle><Checkbox onChange={(event) => { if (!event.target.checked) clearRememberedEmail(role); }}>Ghi nhớ đăng nhập</Checkbox></Form.Item><Typography.Text type="secondary">Email và mật khẩu được ghi nhớ trên thiết bị này.</Typography.Text></div>
        <Button type="primary" htmlType="submit" block size="large" icon={<LoginOutlined />} loading={loading}>Đăng nhập</Button>
        <div style={{ textAlign: "right", marginTop: 12 }}><Link href="/forgot-password">Quên mật khẩu? Khôi phục qua OTP Gmail</Link></div>
      </Form>
    </div>
  </div>;
}
