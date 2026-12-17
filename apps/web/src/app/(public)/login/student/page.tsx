import { renderRoleLogin } from "../renderRoleLogin";

export default function StudentLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; msg?: string }>;
}) {
  return renderRoleLogin("student", searchParams);
}
