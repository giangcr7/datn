import { apiCall } from "@/lib/api";
import type { DiplomaChangeRequest } from "@/lib/change-requests";
import { requireWorkspaceAccess } from "@/lib/workspace-session";
import ReplaceDiplomaClient, {
  type ReplaceProgramOption,
  type ReplaceSourceDiploma,
} from "./ReplaceDiplomaClient";

export const dynamic = "force-dynamic";

export default async function ReplaceDiplomaPage({
  params,
  searchParams,
}: {
  params: Promise<{ uuid: string }>;
  searchParams: Promise<{ requestId?: string }>;
}) {
  const { accessToken } = await requireWorkspaceAccess("/pending");
  const [{ uuid }, query] = await Promise.all([params, searchParams]);
  const requestId =
    typeof query.requestId === "string" &&
    /^[0-9a-f-]{36}$/i.test(query.requestId.trim())
      ? query.requestId.trim()
      : undefined;

  let source: ReplaceSourceDiploma | null = null;
  let initialPrograms: ReplaceProgramOption[] = [];
  let linkedRequest: DiplomaChangeRequest | null = null;
  let loadError = "";
  try {
    const [diplomaRes, programsRes, requestRes] = await Promise.all([
      apiCall(
        "/cert/" + encodeURIComponent(uuid),
        "GET",
        undefined,
        accessToken,
      ),
      apiCall("/imports/programs", "GET", undefined, accessToken).catch(
        () => [],
      ),
      requestId
        ? apiCall(
            "/change-requests/" + encodeURIComponent(requestId),
            "GET",
            undefined,
            accessToken,
          ).catch(() => null)
        : Promise.resolve(null),
    ]);
    source = diplomaRes;
    if (Array.isArray(programsRes)) {
      initialPrograms = programsRes;
    }
    if (requestRes && requestRes.diplomaId === uuid) {
      linkedRequest = requestRes as DiplomaChangeRequest;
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
      linkedRequest={linkedRequest}
      loadError={loadError}
    />
  );
}
