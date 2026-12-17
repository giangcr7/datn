import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth-options";
import type { LoginRole } from "@/lib/remember-login";
import type { WorkspaceUser } from "@/lib/workspace-access";
import LoginRolePage from "./LoginRolePage";

const roleDestinations: Record<LoginRole, string> = {
  student: "/student/dashboard",
  university: "/dashboard",
  admin: "/users",
};

export async function renderRoleLogin(
  role: LoginRole,
  searchParams?: Promise<{ email?: string; msg?: string }>,
) {
  const params = searchParams ? await searchParams : {};
  const session = await getServerSession(authOptions);
  const error = (session as { error?: string } | null)?.error;
  const user = session?.user as WorkspaceUser | undefined;

  // Only auto-redirect if the browser is ALREADY signed into this SAME role
  if (!error && user?.role === role) {
    redirect(
      user.mustChangePassword ? "/change-password" : roleDestinations[role],
    );
  }

  const activeOtherSession =
    !error &&
    user?.role &&
    (user.role === "student" ||
      user.role === "university" ||
      user.role === "admin")
      ? {
          role: user.role as LoginRole,
          email: user.email || "",
          destination: user.mustChangePassword
            ? "/change-password"
            : roleDestinations[user.role as LoginRole],
        }
      : null;

  return (
    <LoginRolePage
      role={role}
      initialEmail={params.email?.trim() || ""}
      statusMsg={params.msg?.trim() || ""}
      activeOtherSession={activeOtherSession}
    />
  );
}
