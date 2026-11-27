function escapeHtml(value: unknown): string {
  return String(value ?? "—")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function fetchAuditEvidence(diplomaId: string) {
  const response = await fetch(
    `/api/integrity/diplomas/${encodeURIComponent(diplomaId)}/evidence`,
    { cache: "no-store" },
  );
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "Không xuất được hồ sơ minh chứng kiểm toán");
  }
  return data;
}

export async function downloadAuditEvidenceJson(diplomaId: string) {
  const data = await fetchAuditEvidence(diplomaId);
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const certNo = String(data.diploma?.certificateNo || diplomaId).replace(
    /[^a-zA-Z0-9_-]/g,
    "_",
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `ho-so-minh-chung-${certNo}-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
  return data;
}

export async function printAuditEvidenceReport(diplomaId: string) {
  const data = await fetchAuditEvidence(diplomaId);
  const win = window.open("", "_blank", "width=960,height=800");
  if (!win) {
    throw new Error(
      "Trình duyệt đã chặn cửa sổ in. Vui lòng cho phép popup rồi thử lại.",
    );
  }

  const anchorsRows = (data.versions || [])
    .flatMap((v: any) =>
      (v.anchors || []).map(
        (a: any) => `<tr>
          <td>v${escapeHtml(v.version)}</td>
          <td>${escapeHtml(a.eventType)}</td>
          <td>${escapeHtml(a.status)}</td>
          <td style="font-family:monospace;font-size:11px;word-break:break-all">${escapeHtml(a.transactionId)}</td>
          <td>${escapeHtml(a.blockNumber)}</td>
          <td>${a.committedAt ? escapeHtml(new Date(a.committedAt).toLocaleString("vi-VN")) : "—"}</td>
        </tr>`,
      ),
    )
    .join("");

  const sigRows = (data.signedDocuments || [])
    .flatMap((doc: any) =>
      (doc.signatures || []).map(
        (sig: any) => `<tr>
          <td>v${escapeHtml(doc.version)}</td>
          <td>${escapeHtml(sig.signerName)}</td>
          <td style="font-family:monospace;font-size:11px">${escapeHtml(sig.certificateSerial)}</td>
          <td>${escapeHtml(new Date(sig.validFrom).toLocaleDateString("vi-VN"))} → ${escapeHtml(new Date(sig.validTo).toLocaleDateString("vi-VN"))}</td>
          <td>${escapeHtml(new Date(sig.signedAt).toLocaleString("vi-VN"))}</td>
        </tr>`,
      ),
    )
    .join("");

  const eventRows = (data.lifecycleEvents || [])
    .map(
      (ev: any) => `<tr>
        <td>${escapeHtml(new Date(ev.createdAt).toLocaleString("vi-VN"))}</td>
        <td>${escapeHtml(ev.eventType)}</td>
        <td>${escapeHtml(ev.actor || "Hệ thống")}</td>
        <td>${escapeHtml(ev.reason || "")}</td>
      </tr>`,
    )
    .join("");

  const aiSignals = (data.liveAiRisk?.signals || [])
    .map(
      (s: any) =>
        `<li><strong>${escapeHtml(s.meta?.title || s.type)}</strong> — ${escapeHtml(s.severity)} (${escapeHtml(s.riskScore)}/100)</li>`,
    )
    .join("");

  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>Hồ sơ minh chứng kiểm toán - ${escapeHtml(data.diploma?.certificateNo)}</title>
  <style>
    body { font-family: "Times New Roman", serif; color: #111; margin: 28px; line-height: 1.45; }
    h1 { font-size: 20px; text-transform: uppercase; margin: 0 0 4px; text-align: center; }
    h2 { font-size: 15px; border-bottom: 1px solid #333; padding-bottom: 3px; margin: 18px 0 8px; }
    .sub { text-align: center; font-size: 13px; color: #444; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 12.5px; }
    th, td { border: 1px solid #999; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f3f4f6; }
    .hash-box { background: #f8fafc; border: 1px solid #cbd5e1; padding: 8px 10px; font-family: monospace; font-size: 11px; word-break: break-all; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="no-print" style="margin-bottom:14px;text-align:right">
    <button onclick="window.print()" style="padding:6px 14px;cursor:pointer">In / Lưu PDF</button>
  </div>
  <h1>HỒ SƠ MINH CHỨNG KIỂM TOÁN VĂN BẰNG</h1>
  <div class="sub">
    ${escapeHtml(data.diploma?.institution?.name || "Hệ thống DiplomaChain")} · Xuất lúc ${escapeHtml(new Date(data.exportedAt).toLocaleString("vi-VN"))} bởi ${escapeHtml(data.exportedBy)}
  </div>

  <div class="hash-box">
    <strong>Mã băm toàn vẹn gói minh chứng (Package SHA-256):</strong><br/>
    ${escapeHtml(data.packageSha256)}
  </div>

  <h2>1. Thông tin văn bằng & Hồ sơ tốt nghiệp</h2>
  <table>
    <tr><th>Mã định danh (UUID)</th><td style="font-family:monospace">${escapeHtml(data.diploma?.id)}</td></tr>
    <tr><th>Họ tên sinh viên / MSSV</th><td><strong>${escapeHtml(data.student?.fullName)}</strong> · MSSV: ${escapeHtml(data.student?.studentCode)} · Ngày sinh: ${escapeHtml(data.student?.dateOfBirth)}</td></tr>
    <tr><th>Số hiệu / Số vào sổ</th><td>${escapeHtml(data.diploma?.certificateNo)} / ${escapeHtml(data.diploma?.registryNo)}</td></tr>
    <tr><th>Ngành / Năm tốt nghiệp</th><td>${escapeHtml(data.graduation?.programName)} (${escapeHtml(data.graduation?.programCode)}) · Năm ${escapeHtml(data.graduation?.graduationYear)}</td></tr>
    <tr><th>GPA / Xếp loại</th><td>${escapeHtml(data.graduation?.gpa)}/${escapeHtml(data.graduation?.gpaScale)} · ${escapeHtml(data.graduation?.classification)}</td></tr>
    <tr><th>Quyết định tốt nghiệp</th><td>${escapeHtml(data.graduation?.decisionNumber)} (Ngày ký: ${escapeHtml(data.graduation?.decisionSignedOn)})</td></tr>
    <tr><th>Trạng thái hiện tại</th><td>${escapeHtml(data.diploma?.status)} / Quy trình: ${escapeHtml(data.diploma?.workflowStatus)} · Phiên bản: v${escapeHtml(data.diploma?.currentVersion)}</td></tr>
  </table>

  <h2>2. Minh chứng sổ cái Hyperledger Fabric</h2>
  <table>
    <thead><tr><th>Phiên bản</th><th>Sự kiện</th><th>Trạng thái</th><th>Transaction ID</th><th>Block</th><th>Thời điểm commit</th></tr></thead>
    <tbody>${anchorsRows || '<tr><td colspan="6">Chưa có giao dịch blockchain</td></tr>'}</tbody>
  </table>

  <h2>3. Minh chứng chữ ký số PKI trên PDF</h2>
  <table>
    <thead><tr><th>Phiên bản</th><th>Người ký</th><th>Số Serial chứng thư</th><th>Hiệu lực chứng thư</th><th>Thời điểm ký</th></tr></thead>
    <tbody>${sigRows || '<tr><td colspan="5">Chưa có chữ ký số PDF</td></tr>'}</tbody>
  </table>

  <h2>4. Kết quả đánh giá rủi ro & phát hiện bất thường trực tiếp</h2>
  <p>
    <strong>Điểm rủi ro hiện tại:</strong> ${escapeHtml(data.liveAiRisk?.riskScore ?? 0)}/100 (${escapeHtml(data.liveAiRisk?.severity || "LOW")}) · Phiên bản rule: ${escapeHtml(data.liveAiRisk?.ruleVersion)}
  </p>
  ${aiSignals ? `<ul>${aiSignals}</ul>` : "<p>Không phát hiện tín hiệu bất thường nào tại thời điểm xuất minh chứng.</p>"}

  <h2>5. Lịch sử vòng đời hồ sơ</h2>
  <table>
    <thead><tr><th>Thời điểm</th><th>Sự kiện</th><th>Người thực hiện</th><th>Lý do / Ghi chú</th></tr></thead>
    <tbody>${eventRows || '<tr><td colspan="4">Chưa có lịch sử sự kiện</td></tr>'}</tbody>
  </table>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
  return data;
}
