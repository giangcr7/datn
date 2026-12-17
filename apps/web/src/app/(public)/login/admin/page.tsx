import { renderRoleLogin } from "../renderRoleLogin";

export default function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; msg?: string }>;
}) {
  return renderRoleLogin("admin", searchParams);
}
