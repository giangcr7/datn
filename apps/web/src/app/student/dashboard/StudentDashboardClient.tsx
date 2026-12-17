"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Button,
  Empty,
  Modal,
  Popconfirm,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  CheckCircleFilled,
  CopyOutlined,
  DownloadOutlined,
  ExportOutlined,
  FormOutlined,
  MailOutlined,
  PlusOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SendOutlined,
  ShareAltOutlined,
  StopOutlined,
} from "@ant-design/icons";
import QRCode from "react-qr-code";
import PageTitle from "@/components/PageTitle";
import { generateCertPDF, openCertPDF } from "@/lib/generateCertPDF";
import { registerDate } from "@/lib/diploma-register";
import styles from "./StudentDashboard.module.css";

const { Text } = Typography;

export interface StudentCertificateItem {
  uuid: string;
  type: string;
  major: string;
  issueDate: string;
  certNo: string;
  txId?: string;
  fullName?: string;
  mssv?: string;
  dob?: string;
  gpa?: number | null;
  gpaScale?: number;
  grade?: string;
  soHieu?: string;
  soVaoSo?: string;
  className?: string;
  namTotNghiep?: number | null;
  decisionNo?: string;
  certHash?: string;
  signedPdfAvailable?: boolean;
  institutionName?: string;
  signerName?: string;
  signerTitle?: string;
}

interface Props {
  initialCertificates: StudentCertificateItem[];
  studentName?: string;
  studentMssv?: string;
}

interface ShareAnalyticsItem {
  id: string;
  diplomaId: string;
  certificateNo: string;
  programName: string;
  graduationYear: number;
  recipientEmail: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  firstAccessedAt: string | null;
  lastAccessedAt: string | null;
  shareStatus: "ACTIVE" | "VIEWED" | "EXPIRED" | "REVOKED";
}

interface ShareAnalyticsResponse {
  summary: {
    total: number;
    viewed: number;
    active: number;
    revokedOrExpired: number;
  };
  items: ShareAnalyticsItem[];
}

const shareStatusMeta: Record<string, { label: string; color: string }> = {
  VIEWED: { label: "Đã mở xem", color: "green" },
  ACTIVE: { label: "Đang hiệu lực", color: "blue" },
  EXPIRED: { label: "Hết hạn", color: "default" },
  REVOKED: { label: "Đã thu hồi", color: "red" },
};

interface CreatedShareResult {
  recipientEmail: string;
  shareUrl: string;
  emailSent: boolean;
  expiresAt: string;
}

const DURATION_OPTIONS = [
  { hours: 24, label: "24 giờ" },
  { hours: 72, label: "3 ngày" },
  { hours: 168, label: "7 ngày" },
  { hours: 336, label: "14 ngày" },
  { hours: 720, label: "30 ngày" },
] as const;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const LOCAL_PART_REGEX = /^[a-z0-9._%+-]+$/i;
const MAX_SHARE_RECIPIENTS = 20;

const COMMON_EMAIL_DOMAINS = [
  "gmail.com",
  "outlook.com",
  "tlu.edu.vn",
  "yahoo.com",
  "icloud.com",
  "edu.vn",
  "fpt.com",
] as const;

const QUICK_SUFFIXES = [
  "@gmail.com",
  "@outlook.com",
  "@tlu.edu.vn",
  "@yahoo.com",
  "@icloud.com",
] as const;

interface EmailSuggestionItem {
  email: string;
  localPart: string;
  domainPart: string;
  source: "recent" | "domain" | "exact";
}

function buildEmailSuggestions(
  rawDraft: string,
  recentEmails: string[],
  selectedEmails: string[],
): EmailSuggestionItem[] {
  const selectedSet = new Set(selectedEmails.map((e) => e.toLowerCase()));
  const q = rawDraft.trim().toLowerCase();
  const results: EmailSuggestionItem[] = [];
  const seen = new Set<string>();

  const pushItem = (
    email: string,
    source: EmailSuggestionItem["source"],
  ) => {
    const normalized = email.toLowerCase();
    if (selectedSet.has(normalized) || seen.has(normalized)) return;
    const atIdx = normalized.indexOf("@");
    if (atIdx <= 0) return;
    seen.add(normalized);
    results.push({
      email: normalized,
      localPart: normalized.slice(0, atIdx),
      domainPart: normalized.slice(atIdx),
      source,
    });
  };

  if (!q) {
    for (const recent of recentEmails) {
      pushItem(recent, "recent");
      if (results.length >= 5) break;
    }
    return results;
  }

  // Không gợi ý nếu người dùng đang gõ chuỗi nhiều email phân tách
  if (/[\s,;\n\r]/.test(q)) return [];

  const atIndex = q.indexOf("@");
  if (atIndex === -1) {
    if (!LOCAL_PART_REGEX.test(q)) return [];
    // Mặc định ưu tiên @gmail.com đầu tiên để nhấn Enter là hoàn tất ngay
    pushItem(`${q}@gmail.com`, "domain");
    for (const recent of recentEmails) {
      if (recent.startsWith(q)) pushItem(recent, "recent");
    }
    for (const domain of COMMON_EMAIL_DOMAINS) {
      pushItem(`${q}@${domain}`, "domain");
    }
    return results.slice(0, 7);
  }

  const local = q.slice(0, atIndex);
  const typedDomain = q.slice(atIndex + 1);
  if (!local || !LOCAL_PART_REGEX.test(local)) return [];

  for (const domain of COMMON_EMAIL_DOMAINS) {
    if (!typedDomain || domain.startsWith(typedDomain)) {
      pushItem(`${local}@${domain}`, "domain");
    }
  }
  for (const recent of recentEmails) {
    if (recent.startsWith(q)) {
      pushItem(recent, "recent");
    }
  }
  if (EMAIL_REGEX.test(q)) {
    // Đảm bảo email tên miền riêng của doanh nghiệp luôn chọn được ngay
    if (!seen.has(q) && !selectedSet.has(q)) {
      results.unshift({
        email: q,
        localPart: local,
        domainPart: `@${typedDomain}`,
        source: "exact",
      });
    }
  }
  return results.slice(0, 7);
}

function extractEmailsFromRaw(raw: string): {
  valid: string[];
  invalid: string[];
} {
  const tokens = raw
    .split(/[\n\r,;]+/)
    .flatMap((chunk) => {
      const angleMatch = chunk.match(/<([^<>@\s]+@[^<>@\s]+)>/);
      if (angleMatch) return [angleMatch[1]];
      return chunk.trim().split(/\s+/);
    })
    .map((item) => item.trim().replace(/^[<("']+|[>)"'.]+$/g, "").toLowerCase())
    .filter(Boolean);

  const valid: string[] = [];
  const invalid: string[] = [];
  for (const token of tokens) {
    if (EMAIL_REGEX.test(token)) {
      valid.push(token);
    } else {
      invalid.push(token);
    }
  }
  return { valid, invalid };
}

function formatDateTimeVi(value: string | Date): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())} · ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export default function StudentDashboardClient({
  initialCertificates,
  studentName = "",
  studentMssv = "",
}: Props) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedCert, setSelectedCert] =
    useState<StudentCertificateItem | null>(null);
  const [recipientEmails, setRecipientEmails] = useState<string[]>([]);
  const [emailDraft, setEmailDraft] = useState("");
  const [emailError, setEmailError] = useState("");
  const [inputFocused, setInputFocused] = useState(false);
  const [highlightSuggestIdx, setHighlightSuggestIdx] = useState(0);
  const [expiresInHours, setExpiresInHours] = useState(72);
  const [verificationUrl, setVerificationUrl] = useState("");
  const [createdShares, setCreatedShares] = useState<CreatedShareResult[]>([]);
  const [activeShareIdx, setActiveShareIdx] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [openingTab, setOpeningTab] = useState(false);
  const [shares, setShares] = useState<ShareAnalyticsResponse | null>(null);
  const [sharesLoading, setSharesLoading] = useState(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);

  const activeCert =
    initialCertificates[activeIndex] || initialCertificates[0] || null;

  const loadShares = useCallback(async () => {
    setSharesLoading(true);
    try {
      const response = await fetch("/api/shares", { cache: "no-store" });
      const data = await response.json();
      if (response.ok && data.success) {
        setShares(data);
      }
    } catch {
      // Non-blocking history panel
    } finally {
      setSharesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadShares();
  }, [loadShares]);

  async function handleRevokeShare(id: string) {
    setRevokingId(id);
    try {
      const response = await fetch(`/api/shares/${id}/revoke`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok || !data.success)
        throw new Error(data.error || "Không thu hồi được liên kết");
      message.success("Đã thu hồi liên kết chia sẻ");
      await loadShares();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Không thu hồi được liên kết",
      );
    } finally {
      setRevokingId(null);
    }
  }

  const recentRecipientEmails = Array.from(
    new Set(
      (shares?.items || [])
        .map((item) => item.recipientEmail?.trim().toLowerCase())
        .filter(Boolean),
    ),
  );

  const emailSuggestions = buildEmailSuggestions(
    emailDraft,
    recentRecipientEmails,
    recipientEmails,
  );
  const safeSuggestIdx =
    emailSuggestions.length > 0
      ? Math.min(highlightSuggestIdx, emailSuggestions.length - 1)
      : 0;
  const showSuggestions = inputFocused && emailSuggestions.length > 0;

  function resetShareComposer() {
    setRecipientEmails([]);
    setEmailDraft("");
    setEmailError("");
    setHighlightSuggestIdx(0);
    setVerificationUrl("");
    setCreatedShares([]);
    setActiveShareIdx(0);
  }

  function openShare(cert: StudentCertificateItem) {
    setSelectedCert(cert);
    setExpiresInHours(72);
    resetShareComposer();
  }

  function commitRawEmails(raw: string): {
    nextList: string[];
    hasInvalid: boolean;
  } {
    const trimmed = raw.trim();
    if (!trimmed) {
      setEmailError("");
      return { nextList: recipientEmails, hasInvalid: false };
    }
    // Nếu chỉ gõ tên tài khoản (vd: legiang88) mà chưa gõ @domain, tự hoàn tất theo gợi ý đang chọn (@gmail.com)
    const normalizedRaw =
      !trimmed.includes("@") && LOCAL_PART_REGEX.test(trimmed)
        ? emailSuggestions[safeSuggestIdx]?.email ||
          `${trimmed.toLowerCase()}@gmail.com`
        : trimmed;

    const { valid, invalid } = extractEmailsFromRaw(normalizedRaw);
    if (invalid.length > 0) {
      setEmailError(
        `Địa chỉ email chưa hợp lệ: ${invalid.slice(0, 2).join(", ")}`,
      );
      return { nextList: recipientEmails, hasInvalid: true };
    }
    if (valid.length === 0) {
      setEmailError("");
      return { nextList: recipientEmails, hasInvalid: false };
    }
    const merged = Array.from(new Set([...recipientEmails, ...valid]));
    if (merged.length > MAX_SHARE_RECIPIENTS) {
      setEmailError(
        `Mỗi lượt chia sẻ tối đa ${MAX_SHARE_RECIPIENTS} địa chỉ email.`,
      );
      const capped = merged.slice(0, MAX_SHARE_RECIPIENTS);
      setRecipientEmails(capped);
      setEmailDraft("");
      setHighlightSuggestIdx(0);
      return { nextList: capped, hasInvalid: false };
    }
    setEmailError("");
    setRecipientEmails(merged);
    setEmailDraft("");
    setHighlightSuggestIdx(0);
    return { nextList: merged, hasInvalid: false };
  }

  function addSuggestedEmail(email: string) {
    commitRawEmails(email);
    emailInputRef.current?.focus();
  }

  function applyQuickSuffix(suffix: string) {
    const q = emailDraft.trim();
    if (!q) {
      setEmailDraft(suffix);
      setEmailError("");
      emailInputRef.current?.focus();
      requestAnimationFrame(() => {
        emailInputRef.current?.setSelectionRange(0, 0);
      });
      return;
    }
    const local = q.split("@")[0]?.trim() || "";
    if (!local || !LOCAL_PART_REGEX.test(local)) {
      setEmailError("Vui lòng nhập tên tài khoản hợp lệ trước dấu @.");
      emailInputRef.current?.focus();
      return;
    }
    commitRawEmails(`${local.toLowerCase()}${suffix}`);
    emailInputRef.current?.focus();
  }

  function removeRecipientEmail(target: string) {
    setRecipientEmails((prev) => prev.filter((item) => item !== target));
    setEmailError("");
  }

  function handleEmailInputKeyDown(
    event: React.KeyboardEvent<HTMLInputElement>,
  ) {
    if (event.key === "ArrowDown" && emailSuggestions.length > 0) {
      event.preventDefault();
      setInputFocused(true);
      setHighlightSuggestIdx((prev) => (prev + 1) % emailSuggestions.length);
      return;
    }
    if (event.key === "ArrowUp" && emailSuggestions.length > 0) {
      event.preventDefault();
      setInputFocused(true);
      setHighlightSuggestIdx(
        (prev) =>
          (prev - 1 + emailSuggestions.length) % emailSuggestions.length,
      );
      return;
    }
    if (event.key === "Escape") {
      setInputFocused(false);
      return;
    }
    if (
      event.key === "Enter" ||
      (event.key === "Tab" && emailDraft.trim().length > 0)
    ) {
      if (!emailDraft.trim()) return;
      event.preventDefault();
      if (showSuggestions && emailSuggestions[safeSuggestIdx]) {
        addSuggestedEmail(emailSuggestions[safeSuggestIdx].email);
      } else {
        commitRawEmails(emailDraft);
      }
      return;
    }
    if (
      (event.key === " " || event.key === "," || event.key === ";") &&
      EMAIL_REGEX.test(emailDraft.trim())
    ) {
      event.preventDefault();
      commitRawEmails(emailDraft);
      return;
    }
  }

  function handleEmailInputPaste(
    event: React.ClipboardEvent<HTMLInputElement>,
  ) {
    const pasted = event.clipboardData.getData("text");
    if (!pasted) return;
    if (/[\s,;\n\r<>]/.test(pasted) || EMAIL_REGEX.test(pasted.trim())) {
      event.preventDefault();
      commitRawEmails(pasted);
    }
  }

  function selectShareResult(idx: number, list = createdShares) {
    const chosen = list[idx];
    if (!chosen) return;
    setActiveShareIdx(idx);
    setVerificationUrl(chosen.shareUrl);
  }

  async function handleCreateShare() {
    if (!selectedCert) return;
    let finalEmails = recipientEmails;
    if (emailDraft.trim()) {
      const committed = commitRawEmails(emailDraft);
      if (committed.hasInvalid) return;
      finalEmails = committed.nextList;
    }
    if (finalEmails.length === 0) {
      setEmailError("Vui lòng nhập ít nhất một địa chỉ email người nhận.");
      emailInputRef.current?.focus();
      return;
    }
    setSharing(true);
    try {
      const response = await fetch("/api/shares", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          diplomaId: selectedCert.uuid,
          recipientEmails: finalEmails,
          expiresInHours,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success)
        throw new Error(data.error || "Không tạo được liên kết chia sẻ.");

      const items: CreatedShareResult[] = Array.isArray(data.shares)
        ? data.shares
        : data.shareUrl
          ? [
              {
                recipientEmail: finalEmails[0],
                shareUrl: data.shareUrl,
                emailSent: !!data.emailSent,
                expiresAt: data.expiresAt || new Date().toISOString(),
              },
            ]
          : [];

      setCreatedShares(items);
      setActiveShareIdx(0);
      const url = items[0]?.shareUrl || data.shareUrl || "";
      setVerificationUrl(url);
      void loadShares();

      let copied = false;
      if (
        items.length === 1 &&
        url &&
        typeof navigator !== "undefined" &&
        navigator.clipboard
      ) {
        try {
          await navigator.clipboard.writeText(url);
          copied = true;
        } catch {
          // Clipboard permission may be restricted
        }
      }

      if (data.emailSent) {
        message.success(
          items.length > 1
            ? `Đã gửi riêng liên kết xác thực tới ${items.length} địa chỉ email.`
            : copied
              ? "Đã gửi email xác thực và sao chép liên kết vào bộ nhớ tạm."
              : "Đã gửi liên kết xác thực tới email người nhận.",
        );
      } else {
        message.warning(
          data.message ||
            "Đã tạo liên kết xác thực; vui lòng sao chép liên kết cho các email chưa gửi tự động.",
        );
      }
    } catch (error) {
      message.error(
        error instanceof Error
          ? error.message
          : "Không tạo được liên kết chia sẻ.",
      );
    } finally {
      setSharing(false);
    }
  }

  async function handleCopyVerificationLink(customUrl?: string) {
    const targetUrl = customUrl || verificationUrl;
    if (!targetUrl) return;
    try {
      if (targetUrl === verificationUrl) {
        await navigator.clipboard.writeText(verificationUrl);
      } else {
        await navigator.clipboard.writeText(targetUrl);
      }
      message.success("Đã sao chép liên kết xác thực.");
    } catch {
      message.error("Không sao chép được liên kết. Vui lòng quét mã QR.");
    }
  }

  async function handleDownloadPdf(cert: StudentCertificateItem) {
    setDownloading(true);
    try {
      await generateCertPDF(cert);
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : "Không tải được tệp PDF",
      );
    } finally {
      setDownloading(false);
    }
  }

  async function handleOpenPdfNewTab(cert: StudentCertificateItem) {
    setOpeningTab(true);
    try {
      await openCertPDF(cert);
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : "Không mở được tệp PDF",
      );
    } finally {
      setOpeningTab(false);
    }
  }

  const displayName = activeCert?.fullName || studentName;
  const displayMssv = activeCert?.mssv || studentMssv;
  const shareItems = shares?.items || [];

  return (
    <div className="workspace-page">
      <div className="min-w-0">
        {/* Header chuẩn hành chính đại học */}
        <div className={styles.pageHeader}>
          <div>
            <PageTitle>Văn bằng của tôi</PageTitle>
            {(displayName || displayMssv) && (
              <p className={styles.studentSubtitle}>
                {[
                  displayName ? `Sinh viên: ${displayName}` : null,
                  displayMssv ? `MSSV: ${displayMssv}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
          </div>
          {activeCert && (
            <Space wrap size={8}>
              <Link href="/student/requests">
                <Button icon={<FormOutlined />}>
                  Đề nghị đính chính thông tin
                </Button>
              </Link>
            </Space>
          )}
        </div>

        {!activeCert ? (
          <div className={styles.documentPanel}>
            <div className="py-14 px-6">
              <Empty description="Hiện chưa có văn bằng nào được phát hành cho mã số sinh viên của bạn" />
            </div>
          </div>
        ) : (
          <>
            {/* Bộ chuyển đổi nếu sinh viên được cấp nhiều hơn 1 văn bằng */}
            {initialCertificates.length > 1 && (
              <div
                className={styles.degreeSelector}
                role="tablist"
                aria-label="Danh sách văn bằng được cấp"
              >
                {initialCertificates.map((item, idx) => {
                  const isCurrent = idx === activeIndex;
                  return (
                    <button
                      key={item.uuid}
                      type="button"
                      role="tab"
                      aria-selected={isCurrent}
                      className={
                        styles.degreeTab +
                        (isCurrent ? " " + styles.degreeTabActive : "")
                      }
                      onClick={() => setActiveIndex(idx)}
                    >
                      {item.type} — {item.major} ({item.certNo})
                    </button>
                  );
                })}
              </div>
            )}

            {/* Bố cục chính: Khung xem trực tiếp PDF văn bằng + Bảng trích lục hồ sơ gốc */}
            <div className={styles.mainGrid}>
              {/* Cột trái: Bản điện tử PDF ký số hiển thị ngay khi vào trang */}
              <section
                className={styles.documentPanel}
                aria-label="Bản điện tử văn bằng PDF"
              >
                <div className={styles.panelHeader}>
                  <div className={styles.panelTitleGroup}>
                    <h2 className={styles.panelTitle}>
                      Bản gốc điện tử văn bằng đã ký số
                    </h2>
                    <p className={styles.panelCaption}>
                      {activeCert.type} · Ngành {activeCert.major} · Số hiệu{" "}
                      <strong>{activeCert.certNo}</strong>
                    </p>
                  </div>
                  <Space wrap size={8}>
                    {activeCert.signedPdfAvailable && (
                      <>
                        <Button
                          size="middle"
                          icon={<ExportOutlined />}
                          loading={openingTab}
                          onClick={() => void handleOpenPdfNewTab(activeCert)}
                        >
                          Mở tab riêng
                        </Button>
                        <Button
                          size="middle"
                          icon={<DownloadOutlined />}
                          loading={downloading}
                          onClick={() => void handleDownloadPdf(activeCert)}
                        >
                          Tải PDF ký số
                        </Button>
                      </>
                    )}
                    <Button
                      type="primary"
                      size="middle"
                      icon={<ShareAltOutlined />}
                      onClick={() => openShare(activeCert)}
                    >
                      Chia sẻ xác thực
                    </Button>
                  </Space>
                </div>

                {activeCert.signedPdfAvailable ? (
                  <>
                    <div className={styles.pdfStage}>
                      <iframe
                        key={activeCert.uuid}
                        src={
                          "/api/cert/" +
                          encodeURIComponent(activeCert.uuid) +
                          "/pdf?inline=1#navpanes=0&view=FitH"
                        }
                        title={"Bản PDF văn bằng " + activeCert.certNo}
                        className={styles.pdfFrame}
                      />
                    </div>
                    <div className={styles.pdfFallbackBar}>
                      <span>
                        Tệp PDF gồm 02 trang song ngữ Việt – Anh có nhúng chữ ký
                        số của Nhà trường và mã QR kiểm chứng.
                      </span>
                      <Button
                        type="link"
                        size="small"
                        style={{ padding: 0, height: "auto" }}
                        onClick={() => void handleOpenPdfNewTab(activeCert)}
                      >
                        Xem toàn màn hình →
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className={styles.noPdfNotice}>
                    <p className="mb-3 font-medium text-slate-700">
                      Văn bằng này thuộc dữ liệu sổ gốc đã số hóa và xác thực,
                      chưa đính kèm tệp PDF in phôi điện tử.
                    </p>
                    <Button
                      type="primary"
                      icon={<ShareAltOutlined />}
                      onClick={() => openShare(activeCert)}
                    >
                      Tạo liên kết xác thực trực tuyến
                    </Button>
                  </div>
                )}
              </section>

              {/* Cột phải: Thông tin trích lục văn bằng chính quy */}
              <aside
                className={styles.extractPanel}
                aria-label="Thông tin trích lục văn bằng"
              >
                <div className={styles.panelHeader}>
                  <div className={styles.panelTitleGroup}>
                    <h2 className={styles.panelTitle}>
                      Thông tin trích lục văn bằng
                    </h2>
                    <p className={styles.panelCaption}>
                      Đối chiếu trực tiếp từ Sổ gốc cấp văn bằng
                    </p>
                  </div>
                  <span className={styles.statusValid}>
                    <span className={styles.statusDot} />
                    Đang hiệu lực
                  </span>
                </div>

                <table className={styles.extractTable}>
                  <tbody>
                    <tr>
                      <th scope="row">Họ và tên</th>
                      <td>{activeCert.fullName || "—"}</td>
                    </tr>
                    <tr>
                      <th scope="row">Mã số sinh viên</th>
                      <td>{activeCert.mssv || "—"}</td>
                    </tr>
                    {activeCert.dob && (
                      <tr>
                        <th scope="row">Ngày sinh</th>
                        <td>
                          {registerDate(activeCert.dob) || activeCert.dob}
                        </td>
                      </tr>
                    )}
                    <tr>
                      <th scope="row">Danh hiệu văn bằng</th>
                      <td>{activeCert.type}</td>
                    </tr>
                    <tr>
                      <th scope="row">Ngành đào tạo</th>
                      <td>{activeCert.major}</td>
                    </tr>
                    <tr>
                      <th scope="row">Hạng tốt nghiệp</th>
                      <td>
                        {activeCert.grade || "—"}
                        {activeCert.gpa !== null &&
                          activeCert.gpa !== undefined && (
                            <span
                              style={{
                                fontWeight: 400,
                                color: "#475467",
                                marginLeft: 6,
                              }}
                            >
                              (GPA {activeCert.gpa}/{activeCert.gpaScale || 4})
                            </span>
                          )}
                      </td>
                    </tr>
                    {activeCert.className && (
                      <tr>
                        <th scope="row">Lớp khóa học</th>
                        <td>{activeCert.className}</td>
                      </tr>
                    )}
                    <tr>
                      <th scope="row">Năm tốt nghiệp</th>
                      <td>{activeCert.namTotNghiep || "—"}</td>
                    </tr>
                    <tr>
                      <th scope="row">Số hiệu văn bằng</th>
                      <td>
                        <span className={styles.serialBadge}>
                          {activeCert.certNo}
                        </span>
                      </td>
                    </tr>
                    <tr>
                      <th scope="row">Số vào sổ gốc</th>
                      <td>{activeCert.soVaoSo || "—"}</td>
                    </tr>
                    <tr>
                      <th scope="row">Ngày cấp</th>
                      <td>
                        {registerDate(activeCert.issueDate) ||
                          activeCert.issueDate ||
                          "—"}
                      </td>
                    </tr>
                    {activeCert.decisionNo && (
                      <tr>
                        <th scope="row">Quyết định công nhận TN</th>
                        <td>{activeCert.decisionNo}</td>
                      </tr>
                    )}
                    <tr>
                      <th scope="row">Cơ sở cấp phát</th>
                      <td>
                        {activeCert.institutionName ||
                          "Trường Đại học Thủy Lợi"}
                      </td>
                    </tr>
                    {activeCert.signerName && (
                      <tr>
                        <th scope="row">Người ký văn bằng</th>
                        <td>
                          {activeCert.signerTitle
                            ? `${activeCert.signerTitle} — ${activeCert.signerName}`
                            : activeCert.signerName}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>

                <div className={styles.extractFooter}>
                  <div>
                    <strong>Chứng thực điện tử:</strong> Hồ sơ đã được ký số và
                    ghi nhận bất biến trên sổ cái xác thực văn bằng của Nhà
                    trường.
                  </div>
                  {activeCert.txId && (
                    <div className={styles.txLine}>
                      <span>Mã giao dịch xác thực:</span>
                      <span
                        className={styles.txCode}
                        title={activeCert.txId}
                      >
                        {activeCert.txId}
                      </span>
                      <Button
                        type="text"
                        size="small"
                        icon={<CopyOutlined />}
                        aria-label="Sao chép mã giao dịch"
                        onClick={() => {
                          if (navigator.clipboard && activeCert.txId) {
                            void navigator.clipboard
                              .writeText(activeCert.txId)
                              .then(() =>
                                message.success("Đã sao chép mã giao dịch"),
                              );
                          }
                        }}
                      />
                    </div>
                  )}
                </div>
              </aside>
            </div>
          </>
        )}

        {/* Khối lịch sử chia sẻ liên kết xác thực tinh gọn */}
        <section
          className={styles.sharesPanel}
          aria-label="Lịch sử chia sẻ liên kết xác thực"
        >
          <div className={styles.panelHeader}>
            <div className={styles.panelTitleGroup}>
              <Space size={8} wrap>
                <h2 className={styles.panelTitle}>
                  Liên kết xác thực đã chia sẻ cho đơn vị tuyển dụng
                </h2>
                {shares && shares.summary.total > 0 && (
                  <Space size={4} wrap>
                    <Tag color="blue" style={{ margin: 0 }}>
                      Đang hiệu lực: {shares.summary.active}
                    </Tag>
                    <Tag color="green" style={{ margin: 0 }}>
                      Đã mở xem: {shares.summary.viewed}
                    </Tag>
                  </Space>
                )}
              </Space>
            </div>
            <Space size={8} wrap>
              {activeCert && (
                <Button
                  size="small"
                  type="primary"
                  ghost
                  icon={<ShareAltOutlined />}
                  onClick={() => openShare(activeCert)}
                >
                  Tạo liên kết mới
                </Button>
              )}
              <Button
                size="small"
                icon={<ReloadOutlined />}
                loading={sharesLoading}
                onClick={() => void loadShares()}
              >
                Làm mới
              </Button>
            </Space>
          </div>

          <div className={styles.sharesBody}>
            {!sharesLoading && shareItems.length === 0 ? (
              <div className={styles.emptyShares}>
                <span>
                  Chưa có liên kết chia sẻ nào được tạo. Bạn có thể gửi liên kết
                  xác thực văn bằng có thời hạn trực tiếp tới email nhà tuyển
                  dụng.
                </span>
              </div>
            ) : (
              <Table<ShareAnalyticsItem>
                rowKey="id"
                size="small"
                loading={sharesLoading}
                dataSource={shareItems}
                scroll={{ x: 740 }}
                pagination={
                  shareItems.length > 6
                    ? { pageSize: 6, showSizeChanger: false }
                    : false
                }
                columns={
                  [
                    {
                      title: "Đơn vị / Email nhận",
                      dataIndex: "recipientEmail",
                      render: (email: string, item) => (
                        <div>
                          <Text strong>{email}</Text>
                          <div className="text-xs text-slate-500">
                            Số hiệu {item.certificateNo} · {item.programName}
                          </div>
                        </div>
                      ),
                    },
                    {
                      title: "Trạng thái",
                      dataIndex: "shareStatus",
                      width: 150,
                      render: (status: string) => (
                        <Tag
                          color={shareStatusMeta[status]?.color || "default"}
                        >
                          {shareStatusMeta[status]?.label || status}
                        </Tag>
                      ),
                    },
                    {
                      title: "Lượt đối chiếu gần nhất",
                      width: 175,
                      render: (_, item) =>
                        item.lastAccessedAt ? (
                          <Text className="text-xs">
                            {formatDateTimeVi(item.lastAccessedAt)}
                          </Text>
                        ) : (
                          <Text type="secondary" className="text-xs">
                            Chưa mở xem
                          </Text>
                        ),
                    },
                    {
                      title: "Hiệu lực đến",
                      dataIndex: "expiresAt",
                      width: 165,
                      render: (val: string) => (
                        <Text className="text-xs">{formatDateTimeVi(val)}</Text>
                      ),
                    },
                    {
                      title: "Thao tác",
                      width: 105,
                      render: (_, item) =>
                        item.shareStatus === "ACTIVE" ||
                        item.shareStatus === "VIEWED" ? (
                          <Popconfirm
                            title="Thu hồi liên kết chia sẻ này?"
                            description="Người nhận sẽ không thể dùng liên kết này để đối chiếu văn bằng nữa."
                            okText="Thu hồi"
                            cancelText="Đóng"
                            onConfirm={() => void handleRevokeShare(item.id)}
                          >
                            <Button
                              size="small"
                              danger
                              icon={<StopOutlined />}
                              loading={revokingId === item.id}
                            >
                              Thu hồi
                            </Button>
                          </Popconfirm>
                        ) : (
                          <Text type="secondary" className="text-xs">
                            —
                          </Text>
                        ),
                    },
                  ] satisfies ColumnsType<ShareAnalyticsItem>
                }
              />
            )}
          </div>
        </section>
      </div>

      <Modal
        title="Chia sẻ liên kết xác thực văn bằng"
        open={!!selectedCert}
        width="min(580px, calc(100vw - 24px))"
        onCancel={() => setSelectedCert(null)}
        footer={
          verificationUrl
            ? [
                <Button
                  key="more"
                  icon={<PlusOutlined />}
                  onClick={() => resetShareComposer()}
                >
                  Chia sẻ thêm
                </Button>,
                <Button
                  key="copy"
                  icon={<CopyOutlined />}
                  onClick={() => void handleCopyVerificationLink()}
                >
                  Sao chép liên kết xác thực
                </Button>,
                <Button
                  key="done"
                  type="primary"
                  onClick={() => setSelectedCert(null)}
                >
                  Hoàn tất
                </Button>,
              ]
            : [
                <Button key="close" onClick={() => setSelectedCert(null)}>
                  Hủy
                </Button>,
                <Button
                  key="send"
                  type="primary"
                  icon={<SendOutlined />}
                  loading={sharing}
                  onClick={() => void handleCreateShare()}
                >
                  {recipientEmails.length > 1
                    ? `Gửi liên kết tới ${recipientEmails.length} người nhận`
                    : "Gửi liên kết xác thực"}
                </Button>,
              ]
        }
      >
        {selectedCert && (
          <div className={styles.shareModalBody}>
            {/* Thẻ thông tin văn bằng gọn gàng, sang trọng */}
            <div className={styles.shareDocCard}>
              <div className={styles.shareDocIcon}>
                <SafetyCertificateOutlined />
              </div>
              <div className={styles.shareDocInfo}>
                <p className={styles.shareDocTitle}>
                  {selectedCert.type} — {selectedCert.major}
                </p>
                <p className={styles.shareDocMeta}>
                  {selectedCert.fullName || displayName || "—"} · Số hiệu{" "}
                  <strong>{selectedCert.certNo}</strong> · Cấp ngày{" "}
                  {registerDate(selectedCert.issueDate) ||
                    selectedCert.issueDate ||
                    "—"}
                </p>
              </div>
            </div>

            {!verificationUrl ? (
              <>
                {/* Khung thêm người nhận kèm tự động gợi ý @gmail.com / tên miền */}
                <div className={styles.shareFieldGroup}>
                  <div className={styles.shareFieldHeader}>
                    <label
                      htmlFor="share-recipient-input"
                      className={styles.shareFieldLabel}
                    >
                      Thêm người nhận
                    </label>
                    <span className={styles.shareFieldHintRight}>
                      Hỗ trợ thêm nhiều địa chỉ hoặc dán danh sách email
                    </span>
                  </div>

                  <div className={styles.emailInputWrapper}>
                    <div
                      className={
                        styles.emailSearchBar +
                        (emailError ? " " + styles.emailSearchBarError : "")
                      }
                      onClick={() => emailInputRef.current?.focus()}
                    >
                      <span className={styles.emailLeadIcon}>
                        <MailOutlined />
                      </span>
                      <input
                        id="share-recipient-input"
                        ref={emailInputRef}
                        type="text"
                        inputMode="email"
                        autoComplete="off"
                        value={emailDraft}
                        onFocus={() => setInputFocused(true)}
                        onBlur={() => {
                          setInputFocused(false);
                          if (EMAIL_REGEX.test(emailDraft.trim())) {
                            commitRawEmails(emailDraft);
                          }
                        }}
                        onChange={(e) => {
                          setEmailDraft(e.target.value);
                          setHighlightSuggestIdx(0);
                          setInputFocused(true);
                          if (emailError) setEmailError("");
                        }}
                        onKeyDown={handleEmailInputKeyDown}
                        onPaste={handleEmailInputPaste}
                        placeholder="Nhập tên tài khoản hoặc email (vd: tuyendung)..."
                        className={styles.emailInlineInput}
                      />
                      {emailDraft.trim().length > 0 && (
                        <button
                          type="button"
                          className={styles.emailAddBtn}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            if (
                              showSuggestions &&
                              emailSuggestions[safeSuggestIdx]
                            ) {
                              addSuggestedEmail(
                                emailSuggestions[safeSuggestIdx].email,
                              );
                            } else {
                              commitRawEmails(emailDraft);
                            }
                          }}
                        >
                          <PlusOutlined style={{ fontSize: 11 }} />
                          Thêm
                        </button>
                      )}
                    </div>

                    {/* Bảng tự động gợi ý hậu tố @gmail.com, @outlook.com, @tlu.edu.vn & lịch sử gần đây */}
                    {showSuggestions && (
                      <div
                        className={styles.suggestDropdown}
                        role="listbox"
                        aria-label="Gợi ý địa chỉ email"
                      >
                        {!emailDraft.trim() && (
                          <div className={styles.suggestSectionLabel}>
                            Đã chia sẻ gần đây
                          </div>
                        )}
                        {emailSuggestions.map((item, idx) => {
                          const isActive = idx === safeSuggestIdx;
                          return (
                            <button
                              key={item.email}
                              type="button"
                              role="option"
                              aria-selected={isActive}
                              className={
                                styles.suggestItem +
                                (isActive ? " " + styles.suggestItemActive : "")
                              }
                              onMouseEnter={() => setHighlightSuggestIdx(idx)}
                              onMouseDown={(e) => {
                                e.preventDefault();
                                addSuggestedEmail(item.email);
                              }}
                            >
                              <span className={styles.suggestEmailLeft}>
                                <MailOutlined
                                  style={{ color: "#667085", fontSize: 13 }}
                                />
                                <span className={styles.suggestEmailText}>
                                  {item.localPart}
                                  <span className={styles.suggestDomainBold}>
                                    {item.domainPart}
                                  </span>
                                </span>
                              </span>
                              <span className={styles.suggestBadge}>
                                {item.source === "recent"
                                  ? "Gần đây"
                                  : isActive
                                    ? "Enter ↵"
                                    : "Chọn"}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Hàng chọn nhanh hậu tố email phổ biến 1 chạm */}
                  <div className={styles.suffixQuickBar}>
                    <span className={styles.suffixQuickLabel}>
                      Chèn hậu tố:
                    </span>
                    {QUICK_SUFFIXES.map((suffix) => (
                      <button
                        key={suffix}
                        type="button"
                        className={styles.suffixPill}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          applyQuickSuffix(suffix);
                        }}
                      >
                        {suffix}
                      </button>
                    ))}
                  </div>

                  {emailError && (
                    <p className={styles.emailError}>{emailError}</p>
                  )}

                  {/* Danh sách người nhận đã thêm */}
                  {recipientEmails.length > 0 && (
                    <div className={styles.recipientTray}>
                      <div className={styles.recipientTrayHeader}>
                        <span>
                          Danh sách người nhận ({recipientEmails.length}/
                          {MAX_SHARE_RECIPIENTS})
                        </span>
                        {recipientEmails.length > 1 && (
                          <button
                            type="button"
                            className={styles.clearAllBtn}
                            onClick={() => {
                              setRecipientEmails([]);
                              setEmailError("");
                              emailInputRef.current?.focus();
                            }}
                          >
                            Xóa tất cả
                          </button>
                        )}
                      </div>
                      <div className={styles.recipientChipList}>
                        {recipientEmails.map((email) => (
                          <span key={email} className={styles.emailChip}>
                            <span className={styles.emailChipAvatar}>
                              {email.charAt(0)}
                            </span>
                            <span
                              className={styles.emailChipText}
                              title={email}
                            >
                              {email}
                            </span>
                            <button
                              type="button"
                              className={styles.emailChipRemove}
                              aria-label={`Xóa ${email}`}
                              onClick={() => removeRecipientEmail(email)}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Thanh chọn thời hạn kiểu Segmented Track liền khối */}
                <div className={styles.shareFieldGroup}>
                  <div className={styles.shareFieldHeader}>
                    <span className={styles.shareFieldLabel}>
                      Thời hạn hiệu lực
                    </span>
                    <span className={styles.shareFieldHintRight}>
                      Đến{" "}
                      <strong>
                        {formatDateTimeVi(
                          new Date(
                            Date.now() + expiresInHours * 60 * 60 * 1000,
                          ),
                        )}
                      </strong>
                    </span>
                  </div>

                  <div
                    className={styles.durationTrack}
                    role="radiogroup"
                    aria-label="Thời hạn hiệu lực liên kết"
                  >
                    {DURATION_OPTIONS.map((opt) => {
                      const active = expiresInHours === opt.hours;
                      return (
                        <button
                          key={opt.hours}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={
                            styles.durationOption +
                            (active ? " " + styles.durationOptionActive : "")
                          }
                          onClick={() => setExpiresInHours(opt.hours)}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className={styles.shareFootnote}>
                  <SafetyCertificateOutlined style={{ color: "#0b3d91" }} />
                  <span>
                    Mỗi người nhận được gửi riêng 01 liên kết đối chiếu từ
                    Trường ĐH Thủy Lợi và có thể thu hồi bất kỳ lúc nào.
                  </span>
                </div>
              </>
            ) : (
              /* Khung kết quả phát hành liên kết & mã QR */
              <div className={styles.shareResultPanel}>
                <div className={styles.shareResultHeader}>
                  <span>
                    <CheckCircleFilled style={{ marginRight: 6 }} />
                    {createdShares.length > 1
                      ? `Đã phát hành ${createdShares.length} liên kết xác thực độc lập`
                      : "Đã phát hành liên kết xác thực văn bằng"}
                  </span>
                  {createdShares[activeShareIdx]?.expiresAt && (
                    <span style={{ fontWeight: 500, fontSize: 12 }}>
                      Hiệu lực đến:{" "}
                      {formatDateTimeVi(
                        createdShares[activeShareIdx].expiresAt,
                      )}
                    </span>
                  )}
                </div>

                <div className={styles.shareResultGrid}>
                  <div className={styles.qrCard}>
                    <QRCode
                      value={verificationUrl}
                      size={136}
                      style={{ height: "auto", maxWidth: "100%", width: 136 }}
                    />
                    {createdShares[activeShareIdx] && (
                      <div className={styles.qrRecipientCaption}>
                        Mã QR dành cho:
                        <br />
                        <strong>
                          {createdShares[activeShareIdx].recipientEmail}
                        </strong>
                      </div>
                    )}
                  </div>

                  <div className={styles.shareResultRight}>
                    {createdShares.length > 1 && (
                      <div>
                        <div
                          className={styles.shareFieldLabel}
                          style={{ fontSize: 12.5, marginBottom: 6 }}
                        >
                          Danh sách người nhận ({createdShares.length} email —
                          chọn một dòng để xem QR / sao chép):
                        </div>
                        <div className={styles.recipientResultList}>
                          {createdShares.map((item, idx) => {
                            const selected = idx === activeShareIdx;
                            return (
                              <div
                                key={item.recipientEmail}
                                className={
                                  styles.recipientResultItem +
                                  (selected
                                    ? " " + styles.recipientResultItemActive
                                    : "")
                                }
                                onClick={() => selectShareResult(idx)}
                              >
                                <span
                                  className={styles.recipientResultEmail}
                                  title={item.recipientEmail}
                                >
                                  {item.recipientEmail}
                                </span>
                                <Space size={4}>
                                  <Tag
                                    color={item.emailSent ? "green" : "gold"}
                                    style={{ margin: 0, fontSize: 11 }}
                                  >
                                    {item.emailSent
                                      ? "Đã gửi email"
                                      : "Gửi thủ công"}
                                  </Tag>
                                  <Button
                                    size="small"
                                    type="text"
                                    icon={<CopyOutlined />}
                                    aria-label={`Sao chép liên kết của ${item.recipientEmail}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      selectShareResult(idx);
                                      void handleCopyVerificationLink(
                                        item.shareUrl,
                                      );
                                    }}
                                  />
                                </Space>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {createdShares.length === 1 && createdShares[0] && (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        <span style={{ fontSize: 13, color: "#344054" }}>
                          Người nhận:{" "}
                          <strong>{createdShares[0].recipientEmail}</strong>
                        </span>
                        <Tag
                          color={createdShares[0].emailSent ? "green" : "gold"}
                          style={{ margin: 0 }}
                        >
                          {createdShares[0].emailSent
                            ? "Đã gửi qua Email"
                            : "Chờ gửi thủ công"}
                        </Tag>
                      </div>
                    )}

                    <div>
                      <div
                        style={{
                          fontSize: 12,
                          color: "#667085",
                          marginBottom: 4,
                        }}
                      >
                        Liên kết đối chiếu trực tuyến
                        {createdShares[activeShareIdx]
                          ? ` (${createdShares[activeShareIdx].recipientEmail})`
                          : ""}
                        :
                      </div>
                      <div className={styles.urlBox}>
                        <span
                          className={styles.urlText}
                          title={verificationUrl}
                        >
                          {verificationUrl}
                        </span>
                        <Button
                          size="small"
                          type="primary"
                          ghost
                          icon={<CopyOutlined />}
                          onClick={() => void handleCopyVerificationLink()}
                        >
                          Sao chép
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
