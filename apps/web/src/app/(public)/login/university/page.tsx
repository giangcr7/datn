import { renderRoleLogin } from "../renderRoleLogin";

export default function UniversityLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; msg?: string }>;
}) {
  return renderRoleLogin("university", searchParams);
}
