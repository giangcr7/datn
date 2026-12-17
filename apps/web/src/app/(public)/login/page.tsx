import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth-options";
import type { WorkspaceUser } from "@/lib/workspace-access";
import styles from "@/styles/public-pages.module.css";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; email?: string; msg?: string }>;
}) {
  const params = await searchParams;
  const type = params.type;
  if (type === "student" || type === "university" || type === "admin") {
    const forwarded = new URLSearchParams();
    if (params.email?.trim()) forwarded.set("email", params.email.trim());
    if (params.msg?.trim()) forwarded.set("msg", params.msg.trim());
    const qs = forwarded.toString();
    redirect(`/login/${type}${qs ? `?${qs}` : ""}`);
  }

  const session = await getServerSession(authOptions);
  const error = (session as { error?: string } | null)?.error;
  const user = session?.user as WorkspaceUser | undefined;
  if (!error && user?.mustChangePassword) redirect("/change-password");
  if (!error && user?.role === "student") redirect("/student/dashboard");
  if (!error && user?.role === "university") redirect("/dashboard");
  if (!error && user?.role === "admin") redirect("/users");

  const roles = [
    ["student", "Sinh viên", "Đăng nhập để xem và chia sẻ văn bằng của bạn."],
    [
      "university",
      "Cán bộ nhà trường",
      "Đăng nhập để quản lý, duyệt và phát hành văn bằng.",
    ],
    [
      "admin",
      "Quản trị viên",
      "Đăng nhập để quản trị tài khoản và giám sát hệ thống.",
    ],
  ] as const;

  return (
    <div className={styles.content}>
      <section className={styles.introduction} aria-labelledby="login-title">
        <h1 id="login-title">Chọn cổng đăng nhập</h1>
        <p>Chọn đúng vai trò để mở trang đăng nhập tương ứng.</p>
      </section>
      <div className={styles.roleGrid}>
        {roles.map(([key, title, description]) => (
          <Link className={styles.roleCard} href={`/login/${key}`} key={key}>
            <strong>{title}</strong>
            <span>{description}</span>
            <b>Đăng nhập →</b>
          </Link>
        ))}
      </div>
    </div>
  );
}
