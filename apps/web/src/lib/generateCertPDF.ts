export type CertPdfStage = "issued" | "campus" | "archive";

async function fetchCertPdfBlob(
  record: { uuid: string },
  stage: CertPdfStage = "issued",
) {
  const query =
    stage === "campus"
      ? "?stage=campus"
      : stage === "archive"
        ? "?stage=archive"
        : "";
  const response = await fetch(
    "/api/cert/" + encodeURIComponent(record.uuid) + "/pdf" + query,
    { cache: "no-store" },
  );
  if (
    !response.ok ||
    !response.headers.get("content-type")?.includes("application/pdf")
  ) {
    let reason = "Không tải được PDF ký số";
    try {
      const body = await response.json();
      reason = body.error || body.message || reason;
    } catch {}
    throw new Error(reason);
  }
  return response.blob();
}

export async function openCertPDF(
  record: { uuid: string },
  stage: CertPdfStage = "issued",
) {
  const blob = await fetchCertPdfBlob(record, stage);
  const url = URL.createObjectURL(blob);
  const opened = window.open(url, "_blank", "noopener,noreferrer");
  if (!opened) {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function generateCertPDF(
  record: { uuid: string },
  _verifyUrl?: string,
  stage: CertPdfStage = "issued",
) {
  const blob = await fetchCertPdfBlob(record, stage);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  const suffix =
    stage === "campus"
      ? "_campus"
      : stage === "archive"
        ? "_luu_tru"
        : "_signed";
  anchor.download = "VanBang_" + record.uuid + suffix + ".pdf";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
