"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Button,
  Empty,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  CopyOutlined,
  DownloadOutlined,
  ExportOutlined,
  FormOutlined,
  ReloadOutlined,
  ShareAltOutlined,
  StopOutlined,
} from "@ant-design/icons";
import QRCode from "react-qr-code";
import PageTitle from "@/components/PageTitle";
import { generateCertPDF, openCertPDF } from "@/lib/generateCertPDF";
import { registerDate } from "@/lib/diploma-register";
import styles from "./StudentDashboard.module.css";

const { Text, Paragraph } = Typography;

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

export default function StudentDashboardClient({
  initialCertificates,
  studentName = "",
  studentMssv = "",
}: Props) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedCert, setSelectedCert] =
    useState<StudentCertificateItem | null>(null);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [expiresInHours, setExpiresInHours] = useState(72);
  const [verificationUrl, setVerificationUrl] = useState("");
  const [sharing, setSharing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [openingTab, setOpeningTab] = useState(false);
  const [shares, setShares] = useState<ShareAnalyticsResponse | null>(null);
  const [sharesLoading, setSharesLoading] = useState(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);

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

  function openShare(cert: StudentCertificateItem) {
    setSelectedCert(cert);
    setRecipientEmail("");
    setExpiresInHours(72);
    setVerificationUrl("");
  }

  async function handleCreateShare() {
    if (!selectedCert || !recipientEmail.trim()) {
      message.warning("Vui lòng nhập địa chỉ email của đơn vị nhận.");
      return;
    }
    setSharing(true);
    try {
      const response = await fetch("/api/shares", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          diplomaId: selectedCert.uuid,
          recipientEmail: recipientEmail.trim(),
          expiresInHours,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success)
        throw new Error(data.error || "Không tạo được liên kết chia sẻ.");
      const url = data.shareUrl || "";
      setVerificationUrl(url);
      void loadShares();
      let copied = false;
      if (url && typeof navigator !== "undefined" && navigator.clipboard) {
        try {
          await navigator.clipboard.writeText(url);
          copied = true;
        } catch {
          // Clipboard permission may be restricted
        }
      }
      if (data.emailSent)
        message.success(
          copied
            ? "Đã gửi email xác thực và sao chép liên kết vào bộ nhớ tạm."
            : "Đã gửi liên kết xác thực tới email người nhận.",
        );
      else
        message.warning(
          copied
            ? "Đã tạo và sao chép liên kết xác thực (chưa gửi được email)."
            : "Email chưa gửi được; vui lòng sao chép liên kết để gửi trực tiếp.",
        );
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

  async function handleCopyVerificationLink() {
    if (!verificationUrl) return;
    try {
      await navigator.clipboard.writeText(verificationUrl);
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
                            {new Date(item.lastAccessedAt).toLocaleString(
                              "vi-VN",
                            )}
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
                        <Text className="text-xs">
                          {new Date(val).toLocaleString("vi-VN")}
                        </Text>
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
        title={
          selectedCert
            ? `Chia sẻ liên kết xác thực văn bằng (${selectedCert.certNo})`
            : "Chia sẻ liên kết xác thực văn bằng"
        }
        open={!!selectedCert}
        width="min(520px, calc(100vw - 24px))"
        onCancel={() => setSelectedCert(null)}
        footer={[
          <Button key="close" onClick={() => setSelectedCert(null)}>
            Đóng
          </Button>,
          <Button
            key="copy"
            disabled={!verificationUrl}
            onClick={() => void handleCopyVerificationLink()}
          >
            Sao chép liên kết xác thực
          </Button>,
          <Button
            key="send"
            type="primary"
            loading={sharing}
            onClick={() => void handleCreateShare()}
          >
            Tạo &amp; gửi qua Email
          </Button>,
        ]}
      >
        {selectedCert && (
          <div className="flex flex-col gap-3.5 py-2">
            <div>
              <div className="text-sm font-medium mb-1">
                Email đơn vị tuyển dụng / người nhận
              </div>
              <Input
                value={recipientEmail}
                onChange={(event) => setRecipientEmail(event.target.value)}
                placeholder="Ví dụ: tuyendung@congty.vn"
                type="email"
                size="large"
              />
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <span className="text-sm font-medium">
                  Thời hạn hiệu lực liên kết
                </span>
                <Space size={4} wrap>
                  {[
                    { hours: 24, label: "24 giờ" },
                    { hours: 72, label: "3 ngày" },
                    { hours: 168, label: "7 ngày" },
                    { hours: 720, label: "30 ngày" },
                  ].map((preset) => (
                    <Button
                      key={preset.hours}
                      size="small"
                      type={
                        expiresInHours === preset.hours ? "primary" : "default"
                      }
                      onClick={() => setExpiresInHours(preset.hours)}
                    >
                      {preset.label}
                    </Button>
                  ))}
                </Space>
              </div>
              <Select
                value={expiresInHours}
                onChange={setExpiresInHours}
                size="large"
                style={{ width: "100%" }}
                options={[
                  { value: 24, label: "Hiệu lực trong 24 giờ" },
                  { value: 72, label: "Hiệu lực trong 3 ngày" },
                  { value: 168, label: "Hiệu lực trong 7 ngày" },
                  { value: 336, label: "Hiệu lực trong 14 ngày" },
                  { value: 720, label: "Hiệu lực trong 30 ngày" },
                ]}
              />
            </div>

            {verificationUrl && (
              <div className="flex flex-col items-center gap-2 pt-2 border-t border-slate-100">
                <QRCode
                  value={verificationUrl}
                  size={200}
                  style={{ height: "auto", maxWidth: "100%", width: 200 }}
                />
                <Paragraph type="secondary" className="text-center text-xs mb-0">
                  Quét mã QR hoặc gửi liên kết đã sao chép để đơn vị tiếp nhận
                  đối chiếu trực tuyến.
                </Paragraph>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
