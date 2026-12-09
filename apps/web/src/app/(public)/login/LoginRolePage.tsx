"use client";

import React, { useEffect, useState } from "react";
import { Form, Input, Button, Typography, Checkbox, message } from "antd";
import { UserOutlined, LockOutlined, LoginOutlined } from "@ant-design/icons";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { signIn } from "next-auth/react";
import styles from "@/styles/public-pages.module.css";
import { clearRememberedEmail, readRememberedLogin, saveRememberedLogin, type LoginRole } from "@/lib/remember-login";

const roleInfo: Record<LoginRole, { title: string; description: string; emailPlaceholder: string; destination: string }> = {
  student: { title: "Sinh viÃªn Ä‘Äƒng nháº­p", description: "Truy cáº­p vÄƒn báº±ng Ä‘Ã£ Ä‘Æ°á»£c nhÃ  trÆ°á»ng phÃ¡t hÃ nh vÃ  chia sáº» minh chá»©ng.", emailPlaceholder: "Email sinh viÃªn", destination: "/student/dashboard" },
  university: { title: "CÃ¡n bá»™ nhÃ  trÆ°á»ng Ä‘Äƒng nháº­p", description: "Quáº£n lÃ½ há»“ sÆ¡, duyá»‡t vÃ  phÃ¡t hÃ nh vÄƒn báº±ng trong pháº¡m vi Ä‘Æ°á»£c phÃ¢n quyá»n.", emailPlaceholder: "Email cÃ¡n bá»™ (@tlu.edu.vn)", destination: "/users" },
  admin: { title: "Quáº£n trá»‹ viÃªn Ä‘Äƒng nháº­p", description: "Quáº£n trá»‹ tÃ i khoáº£n, phÃ¢n quyá»n, háº¡ táº§ng vÃ  giÃ¡m sÃ¡t toÃ n há»‡ thá»‘ng.", emailPlaceholder: "Email quáº£n trá»‹ viÃªn", destination: "/users" },
};

export default function LoginRolePage({ role }: { role: LoginRole }) {
  const [form] = Form.useForm();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const info = roleInfo[role];

  useEffect(() => {
    const remembered = readRememberedLogin(role);
    if (remembered) form.setFieldsValue({ ...remembered, remember: true });
  }, [form, role]);

  async function onFinish(values: { email: string; password: string; remember?: boolean }) {
    setLoading(true);
    try {
      const result = await signIn("credentials", { redirect: false, email: values.email, password: values.password, role: role.toUpperCase(), remember: values.remember ? "true" : "false" });
      if (!result?.ok || result.error) { message.error(result?.error || "ÄÄƒng nháº­p tháº¥t báº¡i. Vui lÃ²ng thá»­ láº¡i!"); return; }
      if (values.remember) saveRememberedLogin(role, values.email, values.password); else clearRememberedEmail(role);
      message.success("ÄÄƒng nháº­p thÃ nh cÃ´ng!");
      router.push(info.destination);
      router.refresh();
    } catch { message.error("Lá»—i káº¿t ná»‘i mÃ¡y chá»§. Vui lÃ²ng thá»­ láº¡i!"); }
    finally { setLoading(false); }
  }

  return <div className={styles.content}>
    <section className={styles.introduction} aria-labelledby="login-title">
      <h1 id="login-title">{info.title}</h1><p>{info.description}</p>
    </section>
    <div className={styles.accountPanel}>
      <Form form={form} layout="vertical" onFinish={onFinish} initialValues={{ remember: false }}>
        <Form.Item name="email" label="Email" rules={[{ required: true, type: "email", message: "Vui lÃ²ng nháº­p Email há»£p lá»‡!" }]}>
          <Input autoComplete="username" prefix={<UserOutlined />} placeholder={info.emailPlaceholder} size="large" />
        </Form.Item>
        <Form.Item name="password" label="Máº­t kháº©u" rules={[{ required: true, message: "Vui lÃ²ng nháº­p máº­t kháº©u!" }]}>
          <Input.Password autoComplete="current-password" prefix={<LockOutlined />} placeholder="Máº­t kháº©u" size="large" />
        </Form.Item>
        <div className={styles.remember}><Form.Item name="remember" valuePropName="checked" noStyle><Checkbox onChange={(event) => { if (!event.target.checked) clearRememberedEmail(role); }}>Ghi nhá»› Ä‘Äƒng nháº­p</Checkbox></Form.Item><Typography.Text type="secondary">Email Ä‘Æ°á»£c ghi nhá»› trÃªn thiáº¿t bá»‹ nÃ y.</Typography.Text></div>
        <Button type="primary" htmlType="submit" block size="large" icon={<LoginOutlined />} loading={loading}>ÄÄƒng nháº­p</Button>
        <div style={{ textAlign: "right", marginTop: 12 }}><Link href="/forgot-password">QuÃªn máº­t kháº©u? KhÃ´i phá»¥c qua OTP Gmail</Link></div>
      </Form>
    </div>
  </div>;
}
