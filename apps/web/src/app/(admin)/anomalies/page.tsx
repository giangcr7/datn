import { getWorkspaceKind } from "@/lib/workspace-access";
import { requireWorkspaceAccess } from "@/lib/workspace-session";
import AnomaliesClient from "./AnomaliesClient";

export const dynamic = "force-dynamic";

export default async function AnomaliesPage() {
  const { user } = await requireWorkspaceAccess("/anomalies");
  return <AnomaliesClient isAdmin={getWorkspaceKind(user) === "admin"} />;
}
