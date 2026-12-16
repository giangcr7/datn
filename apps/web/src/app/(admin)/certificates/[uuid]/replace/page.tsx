import { apiCall } from "@/lib/api";
import { requireWorkspaceAccess } from "@/lib/workspace-session";
import ReplaceDiplomaClient, {
  type ReplaceProgramOption,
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
  let initialPrograms: ReplaceProgramOption[] = [];
  let loadError = "";
  try {
    const [diplomaRes, programsRes] = await Promise.all([
      apiCall(
        "/cert/" + encodeURIComponent(uuid),
        "GET",
        undefined,
        accessToken,
      ),
      apiCall("/imports/programs", "GET", undefined, accessToken).catch(
        () => [],
      ),
    ]);
    source = diplomaRes;
    if (Array.isArray(programsRes)) {
      initialPrograms = programsRes;
    }
  } catch (error) {
    loadError =
      error instanceof Error
        ? error.message
        : "Không tải được thông tin văn bằng gốc.";
  }

  return (
    <ReplaceDiplomaClient
      source={source}
      initialPrograms={initialPrograms}
      loadError={loadError}
    />
  );
}
