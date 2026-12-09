import LoginRolePage from "./LoginRolePage";
import type { LoginRole } from "@/lib/remember-login";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const type = (await searchParams).type;
  const role: LoginRole = type === "university" || type === "admin" ? type : "student";
  return <LoginRolePage role={role} />;
}
