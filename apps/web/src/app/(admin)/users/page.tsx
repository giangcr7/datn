// src/app/(admin)/users/page.tsx
import React from "react";
import { requireWorkspaceAccess } from "@/lib/workspace-session";
import { apiCall } from "@/lib/api";
import UserTable, {
  type AdminInstitutionInfo,
  type AdminUserItem,
} from "./UserTable";

export const dynamic = "force-dynamic";

export default async function ListUserPage() {
  const { user, accessToken: token } = await requireWorkspaceAccess("/users");

  const [rawUsers, institution] = await Promise.all([
    apiCall("/auth/users", "GET", undefined, token) as Promise<AdminUserItem[]>,
    apiCall("/auth/admin/institution", "GET", undefined, token).catch(
      () => null,
    ) as Promise<AdminInstitutionInfo | null>,
  ]);

  return (
    <div className="workspace-page">
      <UserTable
        initialUsers={rawUsers}
        initialInstitution={institution}
        currentUserId={user.id || ""}
      />
    </div>
  );
}
