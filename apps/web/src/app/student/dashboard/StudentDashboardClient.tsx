// src/app/(student)/dashboard/StudentDashboardClient.tsx
"use client";

import PageTitle from "@/components/PageTitle";

import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useState } from "react";
import {
  Card,
  Row,
  Col,
  Typography,
  Button,
  Modal,
  Space,
  Statistic,
  Table,
  message,
  Empty,
  Tag,
  Input,
  Select,
  Popconfirm,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  EyeOutlined,
  ReloadOutlined,
  ShareAltOutlined,
  StopOutlined,
} from "@ant-design/icons";
import QRCode from "react-qr-code";
import { generateCertPDF } from "@/lib/generateCertPDF";

const { Text, Paragraph } = Typography;

interface CertificateData {
  uuid: string;
  type: string;
  major: string;
  issueDate: string;
  certNo: string;
  txId?: string;
  fullName?: string;
  mssv?: string;
  gpa?: number;
  grade?: string;
  soHieu?: string;
  soVaoSo?: string;
  className?: string;
  namTotNghiep?: number;
  certHash?: string;
  signedPdfAvailable?: boolean;
  pdfSigningMode?: string;
}

interface Props {
  initialCertificates: CertificateData[];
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
  VIEWED: { label: "Đã được xem", color: "green" },
  ACTIVE: { label: "Đang hiệu lực (chưa xem)", color: "blue" },
  EXPIRED: { label: "Đã hết hạn", color: "default" },
  REVOKED: { label: "Đã thu hồi", color: "red" },
};

export default function StudentDashboardClient({ initialCertificates }: Props) {
  const router = useRouter();
  const [selectedCert, setSelectedCert] = useState<CertificateData | null>(
    null,
  );
  const [recipientEmail, setRecipientEmail] = useState("");
  const [expiresInHours, setExpiresInHours] = useState(72);
  const [shareUrl, setShareUrl] = useState("");
  const [sharing, setSharing] = useState(false);
  const [shares, setShares] = useState<ShareAnalyticsResponse | null>(null);
  const [sharesLoading, setSharesLoading] = useState(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const loadShares = useCallback(async () => {
    setSharesLoading(true);
    try {
      const response = await fetch("/api/shares", { cache: "no-store" });
      const data = await response.json();
      if (response.ok && data.success) {
        setShares(data);
      }
    } catch {
      // Non-blocking analytics panel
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

  function openShare(cert: CertificateData) {
    setSelectedCert(cert);
    setRecipientEmail("");
    setExpiresInHours(72);
    setShareUrl("");
  }

  async function handleCreateShare() {
    if (!selectedCert || !recipientEmail.trim()) {
      message.warning("Vui lòng nhập Gmail của người nhận.");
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
      setShareUrl(url);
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
            ? "Đã tạo, gửi Gmail và tự động sao chép liên kết chia sẻ!"
            : "Đã gửi liên kết tới Gmail người nhận.",
        );
      else
        message.warning(
          copied
            ? "Đã tạo và sao chép liên kết vào bộ nhớ tạm (chưa gửi được email)."
            : "Email chưa gửi được; hãy sao chép liên kết để gửi thủ công.",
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
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      message.success("Đã sao chép liên kết xác thực.");
    } catch {
      message.error("Không sao chép được liên kết. Vui lòng quét mã QR.");
    }
  }

  return (
    <div className="workspace-page">
      <div className="min-w-0">
        <div className="flex flex-wrap justify-between items-start gap-4 mb-6">
          <PageTitle>Văn bằng của tôi</PageTitle>
          <Button onClick={() => router.push("/student/requests")}>
            Yêu cầu chỉnh sửa
          </Button>
          <Button onClick={() => router.push("/student/profile")}>
            Tài khoản
          </Button>
        </div>

        {initialCertificates.length === 0 ? (
          <Empty
            description="Không tìm thấy văn bằng nào đã được cấp phát"
            className="mt-6 bg-white p-6 border border-gray-200"
          />
        ) : (
          initialCertificates.map((cert) => (
            <Card
              key={cert.uuid}
              className="mb-6"
              styles={{ body: { padding: "24px" } }}
            >
              <Row gutter={[24, 24]}>
                <Col span={24}>
                  <Text
                    type="secondary"
                    className="text-xs font-semibold tracking-wider"
                  >
                    MÃ ĐỊNH DANH (UUID)
                  </Text>
                  <div className="font-mono break-all text-base">
                    {cert.uuid}
                  </div>
                </Col>

                <Col xs={24} sm={12} md={8}>
                  <Text
                    type="secondary"
                    className="text-xs font-semibold tracking-wider"
                  >
                    LOẠI VĂN BẰNG
                  </Text>
                  <div className="font-semibold text-gray-800">{cert.type}</div>
                </Col>

                <Col xs={24} sm={12} md={8}>
                  <Text
                    type="secondary"
                    className="text-xs font-semibold tracking-wider"
                  >
                    CHUYÊN NGÀNH
                  </Text>
                  <div className="font-semibold text-gray-800">
                    {cert.major}
                  </div>
                </Col>

                <Col xs={24} sm={12} md={8}>
                  <Text
                    type="secondary"
                    className="text-xs font-semibold tracking-wider"
                  >
                    SỐ HIỆU
                  </Text>
                  <div className="font-semibold text-gray-800">
                    {cert.certNo}
                  </div>
                </Col>

                <Col xs={24} sm={12} md={8}>
                  <Text
                    type="secondary"
                    className="text-xs font-semibold tracking-wider"
                  >
                    NƠI CẤP
                  </Text>
                  <div className="font-semibold text-gray-800">
                    Đại học Thủy Lợi
                  </div>
                </Col>

                <Col xs={24} sm={12} md={8}>
                  <Text
                    type="secondary"
                    className="text-xs font-semibold tracking-wider"
                  >
                    NGÀY CẤP
                  </Text>
                  <div className="font-semibold text-gray-800">
                    {cert.issueDate}
                  </div>
                </Col>

                <Col xs={24} sm={12} md={8}>
                  <Text
                    type="secondary"
                    className="text-xs font-semibold tracking-wider"
                  >
                    TRẠNG THÁI SỔ CÁI
                  </Text>
                  <div className="mt-1">
                    <Tag color="green">ĐÃ XÁC THỰC</Tag>
                  </div>
                </Col>

                <Col xs={24} sm={12} md={8}>
                  <Text
                    type="secondary"
                    className="text-xs font-semibold tracking-wider"
                  >
                    GPA
                  </Text>
                  <div className="font-semibold text-gray-800">{cert.gpa}</div>
                </Col>
                <Col xs={24} sm={12} md={8}>
                  <Text
                    type="secondary"
                    className="text-xs font-semibold tracking-wider"
                  >
                    XẾP LOẠI
                  </Text>
                  <div className="font-semibold text-blue-600">
                    {cert.grade}
                  </div>
                </Col>
                <Col xs={24} sm={12} md={8}>
                  <Text
                    type="secondary"
                    className="text-xs font-semibold tracking-wider"
                  >
                    NĂM TỐT NGHIỆP
                  </Text>
                  <div className="font-semibold text-gray-800">
                    {cert.namTotNghiep}
                  </div>
                </Col>
                <Col
                  span={24}
                  className="text-right mt-4 border-t border-gray-100 pt-4"
                >
                  <Space>
                    <Button
                      size="large"
                      disabled={!cert.signedPdfAvailable}
                      onClick={async () => {
                        try {
                          await generateCertPDF(cert);
                        } catch (error) {
                          message.error(
                            error instanceof Error
                              ? error.message
                              : "Không tải được PDF",
                          );
                        }
                      }}
                    >
                      Tải PDF ký số
                    </Button>
                    <Button
                      type="primary"
                      size="large"
                      icon={<ShareAltOutlined />}
                      onClick={() => openShare(cert)}
                    >
                      Chia sẻ văn bằng
                    </Button>
                  </Space>
                </Col>
              </Row>
            </Card>
          ))
        )}

        {/* Student Share & Verification Analytics */}
        <Card
          className="mt-6"
          title={
            <Space>
              <EyeOutlined />
              <span>Lịch sử chia sẻ & Lượt nhà tuyển dụng xác thực</span>
            </Space>
          }
          extra={
            <Button
              size="small"
              icon={<ReloadOutlined />}
              loading={sharesLoading}
              onClick={() => void loadShares()}
            >
              Làm mới
            </Button>
          }
        >
          <Row gutter={[12, 12]} className="mb-4">
            <Col xs={12} sm={6}>
              <Card size="small">
                <Statistic
                  title="Tổng liên kết đã tạo"
                  value={shares?.summary.total ?? 0}
                />
              </Card>
            </Col>
            <Col xs={12} sm={6}>
              <Card size="small">
                <Statistic
                  title="Đã được xem / xác thực"
                  value={shares?.summary.viewed ?? 0}
                  valueStyle={{ color: "#389e0d" }}
                />
              </Card>
            </Col>
            <Col xs={12} sm={6}>
              <Card size="small">
                <Statistic
                  title="Đang hiệu lực"
                  value={shares?.summary.active ?? 0}
                  valueStyle={{ color: "#1677ff" }}
                />
              </Card>
            </Col>
            <Col xs={12} sm={6}>
              <Card size="small">
                <Statistic
                  title="Đã thu hồi / Hết hạn"
                  value={shares?.summary.revokedOrExpired ?? 0}
                  valueStyle={{ color: "#8c8c8c" }}
                />
              </Card>
            </Col>
          </Row>
          <Table<ShareAnalyticsItem>
            rowKey="id"
            size="small"
            loading={sharesLoading}
            dataSource={shares?.items || []}
            scroll={{ x: 760 }}
            pagination={{ pageSize: 8, showSizeChanger: false }}
            locale={{
              emptyText: (
                <Empty description="Bạn chưa tạo liên kết chia sẻ văn bằng nào" />
              ),
            }}
            columns={
              [
                {
                  title: "Người nhận (Email)",
                  dataIndex: "recipientEmail",
                  render: (email: string, item) => (
                    <Space direction="vertical" size={0}>
                      <Text strong>{email}</Text>
                      <Text type="secondary" className="text-xs">
                        {item.certificateNo} · {item.programName}
                      </Text>
                    </Space>
                  ),
                },
                {
                  title: "Trạng thái",
                  dataIndex: "shareStatus",
                  width: 175,
                  render: (status: string) => (
                    <Tag color={shareStatusMeta[status]?.color || "default"}>
                      {shareStatusMeta[status]?.label || status}
                    </Tag>
                  ),
                },
                {
                  title: "Lượt xem gần nhất",
                  width: 175,
                  render: (_, item) =>
                    item.lastAccessedAt ? (
                      <Text className="text-xs">
                        {new Date(item.lastAccessedAt).toLocaleString("vi-VN")}
                      </Text>
                    ) : (
                      <Text type="secondary" className="text-xs">
                        Chưa có lượt mở
                      </Text>
                    ),
                },
                {
                  title: "Hạn hiệu lực",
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
                  width: 110,
                  render: (_, item) =>
                    item.shareStatus === "ACTIVE" ||
                    item.shareStatus === "VIEWED" ? (
                      <Popconfirm
                        title="Thu hồi liên kết chia sẻ này?"
                        description="Người nhận sẽ không thể dùng liên kết này để xem văn bằng nữa."
                        okText="Thu hồi"
                        cancelText="Hủy"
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
        </Card>
      </div>

      <Modal
        title="Chia sẻ văn bằng"
        open={!!selectedCert}
        onCancel={() => setSelectedCert(null)}
        footer={[
          <Button key="close" onClick={() => setSelectedCert(null)}>
            Đóng
          </Button>,
          <Button
            key="copy"
            disabled={!shareUrl}
            onClick={handleCopyVerificationLink}
          >
            Sao chép liên kết xác thực
          </Button>,
          <Button
            key="send"
            type="primary"
            loading={sharing}
            onClick={handleCreateShare}
          >
            Gửi vào Gmail
          </Button>,
        ]}
      >
        {selectedCert && (
          <div className="flex flex-col items-center gap-4 py-4">
            <Input
              value={recipientEmail}
              onChange={(event) => setRecipientEmail(event.target.value)}
              placeholder="Gmail người nhận"
              type="email"
              size="large"
            />
            <div className="w-full">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <Text type="secondary" className="text-xs">
                  Chọn nhanh thời hạn:
                </Text>
                {[
                  { hours: 24, label: "24 giờ" },
                  { hours: 72, label: "3 ngày" },
                  { hours: 168, label: "7 ngày" },
                  { hours: 336, label: "14 ngày" },
                  { hours: 720, label: "30 ngày" },
                ].map((preset) => (
                  <Button
                    key={preset.hours}
                    size="small"
                    type={expiresInHours === preset.hours ? "primary" : "default"}
                    onClick={() => setExpiresInHours(preset.hours)}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
              <Select
                value={expiresInHours}
                onChange={setExpiresInHours}
                size="large"
                style={{ width: "100%" }}
                options={[
                  { value: 24, label: "Hết hạn sau 24 giờ" },
                  { value: 72, label: "Hết hạn sau 3 ngày" },
                  { value: 168, label: "Hết hạn sau 7 ngày" },
                  { value: 336, label: "Hết hạn sau 14 ngày" },
                  { value: 720, label: "Hết hạn sau 30 ngày" },
                ]}
              />
            </div>
            {shareUrl && (
              <QRCode
                value={shareUrl}
                size={240}
                style={{ height: "auto", maxWidth: "100%", width: 240 }}
              />
            )}
            <Paragraph type="secondary" className="text-center mb-0">
              Quét mã QR hoặc mở liên kết chia sẻ để xác thực văn bằng.
            </Paragraph>
          </div>
        )}
      </Modal>
    </div>
  );
}
