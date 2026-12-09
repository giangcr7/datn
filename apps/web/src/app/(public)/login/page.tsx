import Link from "next/link";
import { redirect } from "next/navigation";
import styles from "@/styles/public-pages.module.css";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const type = (await searchParams).type;
  if (type === "student" || type === "university" || type === "admin") redirect(`/login/${type}`);
  const roles = [
    ["student", "Sinh viên", "Đăng nhập để xem và chia sẻ văn bằng của bạn."],
    ["university", "Cán bộ nhà trường", "Đăng nhập để quản lý, duyệt và phát hành văn bằng."],
    ["admin", "Quản trị viên", "Đăng nhập để quản trị tài khoản và giám sát hệ thống."],
  ] as const;
  return <div className={styles.content}>
    <section className={styles.introduction} aria-labelledby="login-title"><h1 id="login-title">Chọn cổng đăng nhập</h1><p>Chọn đúng vai trò để mở trang đăng nhập tương ứng.</p></section>
    <div className={styles.roleGrid}>{roles.map(([key, title, description]) => <Link className={styles.roleCard} href={`/login/${key}`} key={key}><strong>{title}</strong><span>{description}</span><b>Đăng nhập →</b></Link>)}</div>
  </div>;
}
