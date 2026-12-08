"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Col,
  message,
  Row,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from "antd";
import type { TableColumnsType } from "antd";
import {
  BellOutlined,
  CheckCircleOutlined,
  CloudServerOutlined,
  DatabaseOutlined,
  KeyOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SyncOutlined,
  WarningOutlined,
} from "@ant-design/icons";

const { Text } = Typography;

type PkiCertificateStat = {
  certificateSha256: string;
  certificateSerial: string;
  signerName: string;
  certificateSubject: string;
  certificateIssuer: string;
  validFrom: string;
  validTo: string;
  daysRemaining: number;
  status: "EXPIRED" | "EXPIRING_SOON" | "VALID";
  signatureCount: number;
  lastSignedAt: string;
};

type SystemHealthPayload = {
  database: { status: string; latencyMs: number };
  fabric: {
    enabled: boolean;
    committedAnchors: number;
    pendingAnchors: number;
    failedAnchors: number;
  };
  outbox: {
    pending: number;
    processing: number;
    failed: number;
    completed: number;
    retryExhausted: number;
    oldestPendingMinutes: number;
  };
  pki: {
    totalCertificates: number;
    expiredCount: number;
    expiringSoonCount: number;
    certificates: PkiCertificateStat[];
  };
  runtime: {
    heapUsedMb: number;
    heapTotalMb: number;
    uptimeSeconds: number;
  };
  checkedAt: string;
};

function formatUptime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h > 0 ? `${h} giờ ${m} phút` : `${m} phút`;
}

export default function SystemHealthPkiPanel({
  isAdmin = false,
}: {
  isAdmin?: boolean;
}) {
  const [health, setHealth] = useState<SystemHealthPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [runningWatchdog, setRunningWatchdog] = useState(false);
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [error, setError] = useState("");
  const [actionNotice, setActionNotice] = useState<{
    type: "success" | "info" | "warning" | "error";
    text: string;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/integrity/system-health", {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Không tải được trạng thái hạ tầng");
      setHealth(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không tải được trạng thái hạ tầng",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const runWatchdog = useCallback(async () => {
    setRunningWatchdog(true);
    setActionNotice(null);
    try {
      const response = await fetch("/api/integrity/certificate-watchdog/run", {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Không thể chạy kiểm tra chứng thư PKI");
      const summary =
        data?.summary ||
        `Đã kiểm tra chứng thư số PKI (${Array.isArray(data?.certificates) ? data.certificates.length : 0} chứng thư cấu hình).`;
      setActionNotice({ type: "success", text: summary });
      message.success("Đã hoàn tất kiểm tra chứng thư số PKI");
      await load();
    } catch (err) {
      const text =
        err instanceof Error ? err.message : "Lỗi chạy kiểm tra chứng thư PKI";
      setActionNotice({ type: "error", text });
      message.error(text);
    } finally {
      setRunningWatchdog(false);
    }
  }, [load]);

  const sendTelegramTest = useCallback(async () => {
    setTestingTelegram(true);
    setActionNotice(null);
    try {
      const response = await fetch("/api/integrity/telegram-test", {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Không gửi được cảnh báo thử Telegram");
      const text =
        data?.message ||
        (data?.sent
          ? "Đã gửi tin nhắn kiểm thử tới kênh Telegram quản trị."
          : "Chưa cấu hình Telegram Bot (TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID).");
      setActionNotice({ type: data?.sent === false ? "warning" : "success", text });
      message.info(text);
    } catch (err) {
      const text =
        err instanceof Error ? err.message : "Lỗi kiểm thử kênh Telegram";
      setActionNotice({ type: "error", text });
      message.error(text);
    } finally {
      setTestingTelegram(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const certColumns: TableColumnsType<PkiCertificateStat> = [
    {
      title: "Chủ thể / Người ký",
      render: (_, item) => (
        <Space direction="vertical" size={0}>
          <Text strong>{item.signerName}</Text>
          <Text type="secondary" className="text-xs font-mono">
            Serial: {item.certificateSerial}
          </Text>
        </Space>
      ),
    },
    {
      title: "Hiệu lực chứng thư số",
      render: (_, item) => (
        <Text className="text-xs">
          {new Date(item.validFrom).toLocaleDateString("vi-VN")} →{" "}
          <strong>{new Date(item.validTo).toLocaleDateString("vi-VN")}</strong>
        </Text>
      ),
    },
    {
      title: "Còn lại",
      width: 150,
      render: (_, item) =>
        item.status === "EXPIRED" ? (
          <Tag color="red" icon={<WarningOutlined />}>
            Đã hết hạn ({Math.abs(item.daysRemaining)} ngày)
          </Tag>
        ) : item.status === "EXPIRING_SOON" ? (
          <Tag color="orange" icon={<WarningOutlined />}>
            Sắp hết hạn ({item.daysRemaining} ngày)
          </Tag>
        ) : (
          <Tag color="green" icon={<CheckCircleOutlined />}>
            Còn {item.daysRemaining} ngày
          </Tag>
        ),
    },
    {
      title: "Số văn bằng đã ký",
      dataIndex: "signatureCount",
      width: 140,
    },
  ];

  return (
    <Card
      className="mb-6"
      title={
        <Space>
          <CloudServerOutlined />
          <span>Giám sát Sức khỏe Hạ tầng, Hàng đợi Outbox & Hạn Chứng thư số PKI</span>
        </Space>
      }
      extra={
        <Space wrap>
          {health && (
            <Text type="secondary" className="text-xs">
              Kiểm tra lúc{" "}
              {new Date(health.checkedAt).toLocaleTimeString("vi-VN")}
            </Text>
          )}
          {isAdmin && (
            <>
              <Button
                size="small"
                icon={<SafetyCertificateOutlined />}
                loading={runningWatchdog}
                onClick={() => void runWatchdog()}
              >
                Quét chứng thư PKI
              </Button>
              <Button
                size="small"
                icon={<BellOutlined />}
                loading={testingTelegram}
                onClick={() => void sendTelegramTest()}
              >
                Thử Telegram
              </Button>
            </>
          )}
          <Button
            size="small"
            icon={<ReloadOutlined />}
            loading={loading}
            onClick={() => void load()}
          >
            Kiểm tra lại
          </Button>
        </Space>
      }
    >
      {actionNotice && (
        <Alert
          type={actionNotice.type}
          showIcon
          closable
          onClose={() => setActionNotice(null)}
          message={actionNotice.text}
          className="mb-4"
        />
      )}
      {error && <Alert type="warning" showIcon message={error} className="mb-4" />}
      {health && (
        <>
          {(health.pki.expiredCount > 0 ||
            health.pki.expiringSoonCount > 0 ||
            health.outbox.retryExhausted > 0) && (
            <Alert
              type={
                health.pki.expiredCount > 0 || health.outbox.retryExhausted > 0
                  ? "error"
                  : "warning"
              }
              showIcon
              className="mb-4"
              message="Cảnh báo vận hành hạ tầng & chứng thư số"
              description={[
                health.pki.expiredCount > 0
                  ? `${health.pki.expiredCount} chứng thư số ký PDF đã hết hạn.`
                  : "",
                health.pki.expiringSoonCount > 0
                  ? `${health.pki.expiringSoonCount} chứng thư số sắp hết hạn trong vòng 60 ngày — cần gia hạn trước đợt cấp bằng tới.`
                  : "",
                health.outbox.retryExhausted > 0
                  ? `${health.outbox.retryExhausted} tác vụ Outbox đã hết lượt thử lại đồng bộ blockchain.`
                  : "",
              ]
                .filter(Boolean)
                .join(" ")}
            />
          )}

          <Row gutter={[16, 16]} className="mb-4">
            <Col xs={24} sm={12} xl={6}>
              <Card size="small" style={{ height: "100%" }}>
                <Space className="mb-2">
                  <DatabaseOutlined style={{ color: "#1677ff" }} />
                  <Text strong>PostgreSQL</Text>
                  <Tag color="green">{health.database.status}</Tag>
                </Space>
                <Statistic
                  title="Độ trễ truy vấn"
                  value={health.database.latencyMs}
                  suffix="ms"
                />
                <Text type="secondary" className="text-xs">
                  Heap API: {health.runtime.heapUsedMb}/{health.runtime.heapTotalMb} MB · Uptime:{" "}
                  {formatUptime(health.runtime.uptimeSeconds)}
                </Text>
              </Card>
            </Col>

            <Col xs={24} sm={12} xl={6}>
              <Card size="small" style={{ height: "100%" }}>
                <Space className="mb-2">
                  <CloudServerOutlined style={{ color: "#722ed1" }} />
                  <Text strong>Hyperledger Fabric</Text>
                  <Tag color={health.fabric.enabled ? "green" : "orange"}>
                    {health.fabric.enabled ? "ĐANG BẬT" : "CHẾ ĐỘ OFFLINE"}
                  </Tag>
                </Space>
                <Statistic
                  title="Anchor đã COMMITTED"
                  value={health.fabric.committedAnchors}
                />
                <Text type="secondary" className="text-xs">
                  Đang chờ: {health.fabric.pendingAnchors} · Lỗi:{" "}
                  <strong
                    style={{
                      color:
                        health.fabric.failedAnchors > 0 ? "#cf1322" : undefined,
                    }}
                  >
                    {health.fabric.failedAnchors}
                  </strong>
                </Text>
              </Card>
            </Col>

            <Col xs={24} sm={12} xl={6}>
              <Card size="small" style={{ height: "100%" }}>
                <Space className="mb-2">
                  <SyncOutlined style={{ color: "#08979c" }} />
                  <Text strong>Hàng đợi Outbox</Text>
                  <Tag
                    color={
                      health.outbox.failed > 0 || health.outbox.retryExhausted > 0
                        ? "red"
                        : health.outbox.pending > 0
                          ? "gold"
                          : "green"
                    }
                  >
                    {health.outbox.failed > 0 ? "CÓ LỖI" : "ỔN ĐỊNH"}
                  </Tag>
                </Space>
                <Statistic
                  title="Đang chờ / Xử lý"
                  value={health.outbox.pending + health.outbox.processing}
                />
                <Text type="secondary" className="text-xs">
                  Hoàn tất: {health.outbox.completed} · Hết lượt thử:{" "}
                  {health.outbox.retryExhausted}
                  {health.outbox.oldestPendingMinutes > 0
                    ? ` · Trễ nhất: ${health.outbox.oldestPendingMinutes} phút`
                    : ""}
                </Text>
              </Card>
            </Col>

            <Col xs={24} sm={12} xl={6}>
              <Card size="small" style={{ height: "100%" }}>
                <Space className="mb-2">
                  <KeyOutlined style={{ color: "#d46b08" }} />
                  <Text strong>Chứng thư số PKI</Text>
                  <Tag
                    color={
                      health.pki.expiredCount > 0
                        ? "red"
                        : health.pki.expiringSoonCount > 0
                          ? "orange"
                          : "green"
                    }
                  >
                    {health.pki.totalCertificates} chứng thư
                  </Tag>
                </Space>
                <Statistic
                  title="Sắp hết hạn / Hết hạn"
                  value={`${health.pki.expiringSoonCount} / ${health.pki.expiredCount}`}
                  valueStyle={{
                    color:
                      health.pki.expiredCount > 0
                        ? "#cf1322"
                        : health.pki.expiringSoonCount > 0
                          ? "#d48806"
                          : "#389e0d",
                  }}
                />
                <Text type="secondary" className="text-xs">
                  Cảnh báo sớm trước 60 ngày hết hạn chứng thư ký PDF
                </Text>
              </Card>
            </Col>
          </Row>

          {health.pki.certificates.length > 0 && (
            <Table<PkiCertificateStat>
              rowKey="certificateSha256"
              size="small"
              columns={certColumns}
              dataSource={health.pki.certificates}
              pagination={false}
              scroll={{ x: 640 }}
            />
          )}
        </>
      )}
    </Card>
  );
}
