import { apiCall } from "@/lib/api";
import { requireWorkspaceAccess } from "@/lib/workspace-session";
import ReplaceDiplomaClient, {
  type ReplaceSourceDiploma,
} from "./ReplaceDiplomaClient";

export const dynamic = "force-dynamic";

export default async function ReplaceDiplomaPage({
  params,
}: {
  params: Promise<{ uuid: string }>;
}) {
  const { accessToken } = await requireWorkspaceAccess("/pending");
  const { uuid } = await params;

  let source: ReplaceSourceDiploma | null = null;
  let loadError = "";
  try {
    source = await apiCall(
      "/cert/" + encodeURIComponent(uuid),
      "GET",
      undefined,
      accessToken,
    );
  } catch (error) {
    loadError =
      error instanceof Error
        ? error.message
        : "Không tải được thông tin văn bằng gốc.";
  }

  return <ReplaceDiplomaClient source={source} loadError={loadError} />;
}
