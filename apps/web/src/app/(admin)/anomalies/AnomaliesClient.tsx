"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Alert,
  Badge,
  Button,
  Card,
  Col,
  Collapse,
  Descriptions,
  Drawer,
  Empty,
  Input,
  Modal,
  Progress,
  Row,
  Select,
  Space,
  Statistic,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message,
} from "antd";
import type { TableColumnsType } from "antd";
import {
  AuditOutlined,
  BlockOutlined,
  CheckCircleOutlined,
  DownloadOutlined,
  EyeOutlined,
  FileSearchOutlined,
  PlayCircleOutlined,
  RadarChartOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  SecurityScanOutlined,
  ThunderboltOutlined,
  UserSwitchOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import PageTitle from "@/components/PageTitle";
import {
  downloadAuditEvidenceJson,
  printAuditEvidenceReport,
} from "@/lib/audit-evidence";

const { Text, Paragraph } = Typography;

type AnomalyCategory = "INTEGRITY" | "ACADEMIC_DATA" | "BEHAVIOR" | "WORKFLOW";

type RuleMeta = {
  title: string;
  category: AnomalyCategory;
  categoryLabel: string;
  categoryColor: string;
  description: string;
  preventionTip: string;
  recommendedActions: string[];
  actionHref: "explorer" | "certificates" | "pending" | "activity";
};

type RuleCatalogItem = RuleMeta & {
  type: string;
  defaultScore: number;
};

type AlertItem = {
  id: string;
  diplomaId: string;
  type: string;
  category?: AnomalyCategory;
  riskScore: number;
  severity: string;
  ruleVersion: string;
  source: string;
  evidence: Record<string, unknown> | null;
  note: string | null;
  resolvedAt: string | null;
  createdAt: string;
  lastSeenAt: string;
  meta?: RuleMeta;
  resolvedBy?: { displayName: string; email: string } | null;
  diploma?: {
    id: string;
    certificateNo: string;
    registryNo: string;
    status: string;
    workflowStatus: string;
    graduation?: {
      graduationYear?: number;
      gpa?: string | number | null;
      gpaScale?: number;
      classification?: string | null;
      program?: { name: string; code: string } | null;
      student?: { studentCode: string; fullName: string };
    };
  };
};

type CategoryStat = {
  category: AnomalyCategory;
  label: string;
  color: string;
  description: string;
  count: number;
};

type TypeStat = {
  type: string;
  title: string;
  category: AnomalyCategory;
  count: number;
  avgScore: number;
};

type TrendPoint = {
  date: string;
  label: string;
  total: number;
  criticalHigh: number;
};

type AnomalyResponse = {
  items: AlertItem[];
  summary: {
    total: number;
    openTotal: number;
    resolvedTotal: number;
    affectedDiplomas: number;
    critical: number;
    high: number;
    medium: number;
    low: number;
    healthScore: number;
    healthStatus: "HEALTHY" | "ATTENTION" | "DEGRADED" | "CRITICAL";
  };
  insights?: {
    byCategory: CategoryStat[];
    byType: TypeStat[];
    trend: TrendPoint[];
  };
  ruleCatalog?: RuleCatalogItem[];
  telegramConfigured?: boolean;
  ruleVersion: string;
  generatedAt: string;
};

type LiveRiskAssessment = {
  diplomaId: string;
  riskScore: number;
  severity: string;
  signalCount: number;
  signals: Array<{
    type: string;
    category: AnomalyCategory;
    riskScore: number;
    severity: string;
    confidence: number;
    evidence: Record<string, unknown>;
    meta: RuleMeta;
  }>;
  checkedAt: string;
};

const severityColor: Record<string, string> = {
  CRITICAL: "red",
  HIGH: "volcano",
  MEDIUM: "orange",
  LOW: "blue",
};

const severityHex: Record<string, string> = {
  CRITICAL: "#cf1322",
  HIGH: "#d4380d",
  MEDIUM: "#d48806",
  LOW: "#1677ff",
};

const healthStatusMeta: Record<
  string,
  { label: string; color: string; desc: string }
> = {
  HEALTHY: {
    label: "An toàn ổn định",
    color: "green",
    desc: "Không ghi nhận rủi ro vận hành nghiêm trọng.",
  },
  ATTENTION: {
    label: "Cần theo dõi",
    color: "gold",
    desc: "Có một số cảnh báo mức trung bình cần rà soát sớm.",
  },
  DEGRADED: {
    label: "Cảnh báo mức cao",
    color: "volcano",
    desc: "Phát hiện bất thường mức HIGH ảnh hưởng chất lượng vận hành.",
  },
  CRITICAL: {
    label: "Ưu tiên xử lý ngay",
    color: "red",
    desc: "Có cảnh báo CRITICAL (toàn vẹn hash/blockchain hoặc rủi ro cộng hưởng).",
  },
};

const categoryIcon: Record<AnomalyCategory, React.ReactNode> = {
  INTEGRITY: <BlockOutlined />,
  ACADEMIC_DATA: <FileSearchOutlined />,
  BEHAVIOR: <UserSwitchOutlined />,
  WORKFLOW: <AuditOutlined />,
};

const classificationLabels: Record<string, string> = {
  EXCELLENT: "Xuất sắc",
  VERY_GOOD: "Giỏi",
  GOOD: "Khá",
  AVERAGE_GOOD: "Trung bình khá",
  AVERAGE: "Trung bình",
};

const formatTime = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleString("vi-VN") : "Chưa ghi nhận";

function deepLinkForAlert(item: AlertItem): { href: string; label: string } {
  const search = encodeURIComponent(
    item.diploma?.certificateNo || item.diplomaId,
  );
  const target = item.meta?.actionHref || "certificates";
  if (target === "explorer")
    return { href: "/explorer", label: "Mở Đối chiếu Blockchain" };
  if (target === "activity")
    return { href: "/activity", label: "Mở Nhật ký hoạt động" };
  if (target === "pending")
    return { href: "/pending", label: "Mở Hồ sơ chờ xử lý" };
  return {
    href: `/certificates?search=${search}`,
    label: "Mở Sổ văn bằng",
  };
}

function exportAnomaliesCsv(items: AlertItem[]) {
  const headers = [
    "ID",
    "Mức độ",
    "Điểm rủi ro",
    "Nhóm",
    "Loại tín hiệu",
    "Tên cảnh báo",
    "Sinh viên",
    "MSSV",
    "Số hiệu văn bằng",
    "Trạng thái văn bằng",
    "Phát hiện lần đầu",
    "Lần cuối thấy",
    "Ghi chú xử lý",
  ];
  const escape = (val: unknown) => {
    const str = String(val ?? "").replace(/"/g, '""');
    return `"${str}"`;
  };
  const rows = items.map((item) => [
    item.id,
    item.severity,
    item.riskScore,
    item.meta?.categoryLabel || item.category || "",
    item.type,
    item.meta?.title || item.type,
    item.diploma?.graduation?.student?.fullName || "",
    item.diploma?.graduation?.student?.studentCode || "",
    item.diploma?.certificateNo || "",
    item.diploma?.status || "",
    item.createdAt,
    item.lastSeenAt,
    item.note || "",
  ]);
  const csv =
    "\uFEFF" +
    [headers, ...rows].map((row) => row.map(escape).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `ai-anomalies-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export default function AnomaliesClient() {
  const [resolved, setResolved] = useState(false);
  const [severity, setSeverity] = useState<string | undefined>();
  const [category, setCategory] = useState<AnomalyCategory | undefined>();
  const [typeFilter, setTypeFilter] = useState<string | undefined>();
  const [searchText, setSearchText] = useState("");
  const [hideAggregate, setHideAggregate] = useState(false);
  const [scanDays, setScanDays] = useState(30);

  const [data, setData] = useState<AnomalyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [checkingFabric, setCheckingFabric] = useState(false);
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [watchdogLoading, setWatchdogLoading] = useState(false);
  const [watchdogOpen, setWatchdogOpen] = useState(false);
  const [watchdogReport, setWatchdogReport] = useState<{
    checkedAt: string;
    overallStatus: string;
    summary: {
      total: number;
      ok: number;
      expiringSoon: number;
      expiredOrError: number;
    };
    certificates: Array<{
      id: string;
      label: string;
      source: string;
      validTo: string | null;
      daysRemaining: number | null;
      severity: string;
      message: string;
    }>;
  } | null>(null);

  const runCertWatchdog = async () => {
    setWatchdogLoading(true);
    try {
      const response = await fetch("/api/integrity/certificate-watchdog/run", {
        method: "POST",
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Không kiểm tra được chứng thư PKI/Fabric");
      setWatchdogReport(result);
      setWatchdogOpen(true);
      message.success(
        `Đã kiểm tra ${result.summary?.total ?? 0} chứng thư (Trạng thái: ${result.overallStatus}).`,
      );
    } catch (e) {
      message.error(
        e instanceof Error ? e.message : "Không kiểm tra được chứng thư",
      );
    } finally {
      setWatchdogLoading(false);
    }
  };
  const [error, setError] = useState("");

  const [selected, setSelected] = useState<AlertItem | null>(null);
  const [note, setNote] = useState("");
  const [liveRisk, setLiveRisk] = useState<LiveRiskAssessment | null>(null);
  const [checkingLiveRisk, setCheckingLiveRisk] = useState(false);

  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkNote, setBulkNote] = useState("");
  const [bulkSubmitting, setBulkSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        resolved: String(resolved),
        limit: "200",
      });
      if (severity) params.set("severity", severity);
      if (category) params.set("category", category);
      if (typeFilter) params.set("type", typeFilter);
      if (searchText.trim()) params.set("search", searchText.trim());
      const response = await fetch(`/api/integrity/anomalies?${params}`, {
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Không tải được cảnh báo");
      setData(result);
      setSelectedRowKeys([]);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Không tải được cảnh báo",
      );
    } finally {
      setLoading(false);
    }
  }, [resolved, severity, category, typeFilter, searchText]);

  useEffect(() => {
    void load();
  }, [load]);

  const runScan = async () => {
    setScanning(true);
    try {
      const response = await fetch(
        `/api/integrity/anomaly-scan?days=${scanDays}&limit=500`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        },
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Không chạy được scan");
      const autoMsg = result.autoResolved
        ? `, tự động đóng ${result.autoResolved} cảnh báo đã hết hiệu lực`
        : "";
      message.success(
        `Đã quét bất thường ${result.scanned} hồ sơ (${scanDays} ngày): tạo mới ${result.created}, cập nhật ${result.refreshed}${autoMsg}`,
      );
      await load();
    } catch (scanError) {
      message.error(
        scanError instanceof Error
          ? scanError.message
          : "Không chạy được scan",
      );
    } finally {
      setScanning(false);
    }
  };

  const runFabricCheck = async () => {
    setCheckingFabric(true);
    try {
      const response = await fetch(
        `/api/integrity/check?days=${scanDays}&limit=100`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Không đối chiếu được Fabric");
      message.info(
        `Đối chiếu Fabric ${result.checked} văn bằng: ${result.mismatches} sai lệch${
          result.unavailable ? `, ${result.unavailable} không truy vấn được` : ""
        }`,
      );
      await load();
    } catch (checkError) {
      message.error(
        checkError instanceof Error
          ? checkError.message
          : "Không đối chiếu được Fabric",
      );
    } finally {
      setCheckingFabric(false);
    }
  };

  const runTelegramTest = async () => {
    setTestingTelegram(true);
    try {
      const response = await fetch("/api/integrity/telegram-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Không gửi được cảnh báo thử Telegram");
      message.success(result.message || "Đã gửi thông báo thử tới Telegram");
    } catch (err) {
      message.error(
        err instanceof Error
          ? err.message
          : "Không gửi được thông báo Telegram",
      );
    } finally {
      setTestingTelegram(false);
    }
  };

  const runLiveRiskCheck = async (diplomaId: string) => {
    setCheckingLiveRisk(true);
    setLiveRisk(null);
    try {
      const response = await fetch(`/api/integrity/diplomas/${diplomaId}/risk`, {
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Không đánh giá được rủi ro trực tiếp");
      setLiveRisk(result);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Không đánh giá được rủi ro",
      );
    } finally {
      setCheckingLiveRisk(false);
    }
  };

  const updateStatus = async (item: AlertItem, action: "resolve" | "reopen") => {
    if (!note.trim()) {
      message.warning("Hãy nhập ghi chú xử lý trước khi xác nhận");
      return;
    }
    try {
      const response = await fetch(
        `/api/integrity/anomalies/${item.id}/${action}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ note: note.trim() }),
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Không cập nhật được trạng thái");
      message.success(
        action === "resolve"
          ? "Đã xác nhận xử lý cảnh báo"
          : "Đã mở lại cảnh báo",
      );
      setNote("");
      setSelected(null);
      setLiveRisk(null);
      await load();
    } catch (statusError) {
      message.error(
        statusError instanceof Error
          ? statusError.message
          : "Không cập nhật được trạng thái",
      );
    }
  };

  const handleBulkResolve = async () => {
    if (!bulkNote.trim()) {
      message.warning("Hãy nhập ghi chú xử lý hàng loạt");
      return;
    }
    setBulkSubmitting(true);
    try {
      const response = await fetch("/api/integrity/anomalies/bulk-resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: selectedRowKeys.map(String),
          note: bulkNote.trim(),
        }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Không xử lý hàng loạt được");
      message.success(`Đã xác nhận xử lý ${result.resolvedCount} cảnh báo`);
      setBulkModalOpen(false);
      setBulkNote("");
      setSelectedRowKeys([]);
      await load();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Không xử lý hàng loạt được",
      );
    } finally {
      setBulkSubmitting(false);
    }
  };

  const visibleItems = useMemo(() => {
    const list = data?.items || [];
    if (!hideAggregate) return list;
    return list.filter((item) => item.type !== "ANOMALY_RISK");
  }, [data?.items, hideAggregate]);

  const columns: TableColumnsType<AlertItem> = [
    {
      title: "Mức độ & Điểm rủi ro",
      dataIndex: "severity",
      width: 155,
      render: (value: string, item) => (
        <Space direction="vertical" size={2} style={{ width: "100%" }}>
          <Space size={6}>
            <Tag color={severityColor[value] || "default"}>{value}</Tag>
            <Text strong>{item.riskScore}/100</Text>
          </Space>
          <Progress
            percent={item.riskScore}
            showInfo={false}
            size="small"
            strokeColor={severityHex[value] || "#1677ff"}
          />
        </Space>
      ),
    },
    {
      title: "Nhóm & Tín hiệu bất thường",
      dataIndex: "type",
      render: (value: string, item) => {
        const cat = item.category || item.meta?.category || "WORKFLOW";
        return (
          <Space direction="vertical" size={2}>
            <Space size={6} wrap>
              <Tag
                color={item.meta?.categoryColor || "blue"}
                icon={categoryIcon[cat]}
              >
                {item.meta?.categoryLabel || cat}
              </Tag>
              {item.source === "INTEGRITY" && (
                <Tag color="magenta">FABRIC CHECK</Tag>
              )}
              {value === "ANOMALY_RISK" && (
                <Tag color="purple">TỔNG HỢP ĐA TÍN HIỆU</Tag>
              )}
            </Space>
            <Text strong>{item.meta?.title || value}</Text>
            {item.meta?.description && (
              <Text type="secondary" className="text-xs">
                {item.meta.description}
              </Text>
            )}
          </Space>
        );
      },
    },
    {
      title: "Hồ sơ văn bằng",
      width: 240,
      render: (_, item) => {
        const student = item.diploma?.graduation?.student;
        const grad = item.diploma?.graduation;
        return (
          <Space direction="vertical" size={0}>
            <Text strong>{student?.fullName || "Không rõ sinh viên"}</Text>
            <Text type="secondary" className="text-xs">
              MSSV: {student?.studentCode || "—"} · Số hiệu:{" "}
              {item.diploma?.certificateNo || item.diplomaId.slice(0, 8)}
            </Text>
            {(grad?.gpa !== null && grad?.gpa !== undefined) ||
            grad?.classification ? (
              <Text type="secondary" className="text-xs">
                GPA: {grad?.gpa ?? "—"}/{grad?.gpaScale ?? 4} ·{" "}
                {grad?.classification
                  ? classificationLabels[grad.classification] ||
                    grad.classification
                  : "—"}
              </Text>
            ) : null}
          </Space>
        );
      },
    },
    {
      title: "Cập nhật gần nhất",
      dataIndex: "lastSeenAt",
      width: 155,
      render: (val: string) => (
        <Text className="text-xs">{formatTime(val)}</Text>
      ),
    },
    {
      title: "Thao tác",
      width: 130,
      fixed: "right",
      render: (_, item) => (
        <Button
          type="link"
          icon={<EyeOutlined />}
          onClick={() => {
            setSelected(item);
            setNote(item.note || "");
            setLiveRisk(null);
          }}
        >
          Phân tích
        </Button>
      ),
    },
  ];

  const summary = data?.summary;
  const healthMeta =
    healthStatusMeta[summary?.healthStatus || "HEALTHY"] ||
    healthStatusMeta.HEALTHY;

  const toggleSeverityFilter = (target: string) => {
    setSeverity((prev) => (prev === target ? undefined : target));
  };

  const toggleCategoryFilter = (target: AnomalyCategory) => {
    setCategory((prev) => (prev === target ? undefined : target));
  };

  const selectedSubSignals = useMemo(() => {
    if (!selected?.evidence || !Array.isArray(selected.evidence.signals))
      return [];
    return selected.evidence.signals as Array<{
      type: string;
      title?: string;
      category?: AnomalyCategory;
      riskScore: number;
      severity: string;
      confidence?: number;
      evidence?: Record<string, unknown>;
    }>;
  }, [selected]);

  return (
    <div className="workspace-page">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-start gap-4 mb-6">
        <div>
          <Space align="center" size={10} wrap>
            <PageTitle>Phát hiện bất thường & Cảnh báo rủi ro</PageTitle>
            <Tag color="purple" icon={<RadarChartOutlined />}>
              {data?.ruleVersion || "hybrid-rules-v2"}
            </Tag>
          </Space>
          <div className="mt-1">
            <Text type="secondary">
              Kết hợp luật nghiệp vụ, thống kê Z-score & chấm điểm xác suất
              Noisy-OR · Chỉ cảnh báo & gợi ý khắc phục, không tự ý sửa sổ gốc
            </Text>
          </div>
        </div>
        <Space wrap>
          <Select
            value={scanDays}
            onChange={setScanDays}
            style={{ width: 130 }}
            options={[
              { value: 7, label: "Quét 7 ngày" },
              { value: 30, label: "Quét 30 ngày" },
              { value: 90, label: "Quét 90 ngày" },
            ]}
          />
          <Button
            type="primary"
            icon={<PlayCircleOutlined />}
            onClick={() => void runScan()}
            loading={scanning}
          >
            Chạy quét bất thường
          </Button>
          <Tooltip title="Đối chiếu trực tiếp mã băm và trạng thái thu hồi với sổ cái Hyperledger Fabric">
            <Button
              icon={<SecurityScanOutlined />}
              onClick={() => void runFabricCheck()}
              loading={checkingFabric}
            >
              Đối chiếu Fabric
            </Button>
          </Tooltip>
          <Tooltip title="Kiểm tra hạn chứng thư số PDF PAdES và ví Hyperledger Fabric (chạy tự động 07:00 mỗi ngày)">
            <Button
              onClick={() => void runCertWatchdog()}
              loading={watchdogLoading}
            >
              Kiểm tra hạn chứng thư
            </Button>
          </Tooltip>
          <Tooltip
            title={
              data?.telegramConfigured
                ? "Gửi 1 tin nhắn kiểm tra tới Telegram Bot đã cấu hình"
                : "Thêm TELEGRAM_BOT_TOKEN và TELEGRAM_CHAT_ID vào .env của API để bật cảnh báo Telegram tự động"
            }
          >
            <Button
              onClick={() => void runTelegramTest()}
              loading={testingTelegram}
            >
              {data?.telegramConfigured
                ? "Thử cảnh báo Telegram"
                : "Cấu hình Telegram"}
            </Button>
          </Tooltip>
          <Button
            icon={<DownloadOutlined />}
            onClick={() => exportAnomaliesCsv(visibleItems)}
            disabled={!visibleItems.length}
          >
            Xuất CSV
          </Button>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => void load()}
            loading={loading}
          >
            Làm mới
          </Button>
        </Space>
      </div>

      {error && (
        <Alert type="error" showIcon message={error} className="mb-6" />
      )}

      {/* Hero Health Score + Severity Cards */}
      <Row gutter={[16, 16]} className="mb-6">
        <Col xs={24} lg={8}>
          <Card style={{ height: "100%" }}>
            <div className="flex items-center gap-5">
              <Progress
                type="dashboard"
                percent={summary?.healthScore ?? 100}
                size={104}
                strokeColor={
                  (summary?.healthScore ?? 100) >= 85
                    ? "#52c41a"
                    : (summary?.healthScore ?? 100) >= 65
                      ? "#faad14"
                      : "#ff4d4f"
                }
                format={(pct) => (
                  <div className="text-center">
                    <div className="text-xl font-bold">{pct}</div>
                    <div className="text-[10px] text-slate-500">AN TOÀN</div>
                  </div>
                )}
              />
              <div className="flex-1 min-w-0">
                <Space size={6} wrap>
                  <SafetyCertificateOutlined />
                  <Text strong>Chỉ số sức khỏe vận hành</Text>
                </Space>
                <div className="my-1">
                  <Tag color={healthMeta.color}>{healthMeta.label}</Tag>
                </div>
                <Text type="secondary" className="text-xs block">
                  {healthMeta.desc}
                </Text>
                <div className="mt-2 flex gap-4 text-xs text-slate-600">
                  <span>
                    Hồ sơ ảnh hưởng:{" "}
                    <strong>{summary?.affectedDiplomas ?? 0}</strong>
                  </span>
                  <span>
                    Đã xử lý: <strong>{summary?.resolvedTotal ?? 0}</strong>
                  </span>
                </div>
              </div>
            </div>
          </Card>
        </Col>
        <Col xs={12} sm={6} lg={4}>
          <Card
            hoverable
            onClick={() => toggleSeverityFilter("CRITICAL")}
            style={{
              height: "100%",
              borderColor: severity === "CRITICAL" ? "#cf1322" : undefined,
              background: severity === "CRITICAL" ? "#fff1f0" : undefined,
            }}
          >
            <Statistic
              title="CRITICAL"
              value={summary?.critical ?? "—"}
              valueStyle={{ color: "#cf1322", fontWeight: 700 }}
            />
            <Text type="secondary" className="text-xs">
              Điểm 85–100 · Xử lý ngay
            </Text>
          </Card>
        </Col>
        <Col xs={12} sm={6} lg={4}>
          <Card
            hoverable
            onClick={() => toggleSeverityFilter("HIGH")}
            style={{
              height: "100%",
              borderColor: severity === "HIGH" ? "#d4380d" : undefined,
              background: severity === "HIGH" ? "#fff2e8" : undefined,
            }}
          >
            <Statistic
              title="HIGH"
              value={summary?.high ?? "—"}
              valueStyle={{ color: "#d4380d", fontWeight: 700 }}
            />
            <Text type="secondary" className="text-xs">
              Điểm 65–84 · Rủi ro cao
            </Text>
          </Card>
        </Col>
        <Col xs={12} sm={6} lg={4}>
          <Card
            hoverable
            onClick={() => toggleSeverityFilter("MEDIUM")}
            style={{
              height: "100%",
              borderColor: severity === "MEDIUM" ? "#d48806" : undefined,
              background: severity === "MEDIUM" ? "#fffbe6" : undefined,
            }}
          >
            <Statistic
              title="MEDIUM"
              value={summary?.medium ?? "—"}
              valueStyle={{ color: "#d48806", fontWeight: 700 }}
            />
            <Text type="secondary" className="text-xs">
              Điểm 40–64 · Cần kiểm tra
            </Text>
          </Card>
        </Col>
        <Col xs={12} sm={6} lg={4}>
          <Card
            hoverable
            onClick={() => toggleSeverityFilter("LOW")}
            style={{
              height: "100%",
              borderColor: severity === "LOW" ? "#1677ff" : undefined,
              background: severity === "LOW" ? "#e6f4ff" : undefined,
            }}
          >
            <Statistic
              title="LOW"
              value={summary?.low ?? "—"}
              valueStyle={{ color: "#1677ff", fontWeight: 700 }}
            />
            <Text type="secondary" className="text-xs">
              Điểm 0–39 · Lưu ý sớm
            </Text>
          </Card>
        </Col>
      </Row>

      {/* 4 Operational Pillars */}
      {data?.insights?.byCategory && (
        <Row gutter={[16, 16]} className="mb-6">
          {data.insights.byCategory.map((pillar) => {
            const active = category === pillar.category;
            return (
              <Col xs={24} sm={12} xl={6} key={pillar.category}>
                <Card
                  size="small"
                  hoverable
                  onClick={() => toggleCategoryFilter(pillar.category)}
                  style={{
                    height: "100%",
                    borderLeft: `4px solid ${pillar.color}`,
                    background: active ? "#f5f7ff" : undefined,
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Space size={6}>
                        <span style={{ color: pillar.color }}>
                          {categoryIcon[pillar.category]}
                        </span>
                        <Text strong>{pillar.label}</Text>
                      </Space>
                      <div className="text-xs text-slate-500 mt-1">
                        {pillar.description}
                      </div>
                    </div>
                    <Badge
                      count={pillar.count}
                      showZero
                      color={pillar.count > 0 ? pillar.color : "#8c8c8c"}
                    />
                  </div>
                </Card>
              </Col>
            );
          })}
        </Row>
      )}

      {/* Charts Row */}
      <Row gutter={[16, 16]} className="mb-6">
        <Col xs={24} lg={13}>
          <Card
            size="small"
            title="Xu hướng phát hiện bất thường 14 ngày gần nhất"
            style={{ height: "100%" }}
          >
            {data?.insights?.trend?.length ? (
              <div style={{ width: "100%", height: 220 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={data.insights.trend}
                    margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <RechartsTooltip />
                    <Area
                      type="monotone"
                      dataKey="total"
                      name="Tổng tín hiệu"
                      stroke="#1677ff"
                      fill="#e6f4ff"
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="criticalHigh"
                      name="Critical / High"
                      stroke="#cf1322"
                      fill="#ffccc7"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="Chưa có dữ liệu xu hướng"
              />
            )}
          </Card>
        </Col>
        <Col xs={24} lg={11}>
          <Card
            size="small"
            title="Phân bố loại tín hiệu đang mở"
            style={{ height: "100%" }}
          >
            {data?.insights?.byType?.length ? (
              <div style={{ width: "100%", height: 220 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.insights.byType.slice(0, 6)}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 8, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={{ fontSize: 11 }}
                    />
                    <YAxis
                      type="category"
                      dataKey="title"
                      width={165}
                      tick={{ fontSize: 11 }}
                      tickFormatter={(v: string) =>
                        v.length > 26 ? v.slice(0, 25) + "…" : v
                      }
                    />
                    <RechartsTooltip />
                    <Bar
                      dataKey="count"
                      name="Số cảnh báo"
                      radius={[0, 4, 4, 0]}
                    >
                      {data.insights.byType.slice(0, 6).map((entry) => (
                        <Cell
                          key={entry.type}
                          fill={
                            entry.avgScore >= 85
                              ? "#cf1322"
                              : entry.avgScore >= 65
                                ? "#d4380d"
                                : entry.avgScore >= 40
                                  ? "#d48806"
                                  : "#1677ff"
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="Hiện không có tín hiệu bất thường nào đang mở"
              />
            )}
          </Card>
        </Col>
      </Row>

      {/* Main Tabs: Alerts Table & AI Rulebook */}
      <Card>
        <Tabs
          defaultActiveKey="alerts"
          items={[
            {
              key: "alerts",
              label: (
                <Space size={6}>
                  <WarningOutlined />
                  <span>Danh sách cảnh báo rủi ro</span>
                  <Badge count={visibleItems.length} showZero color="#1677ff" />
                </Space>
              ),
              children: (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <Space wrap>
                      <Input
                        allowClear
                        prefix={<SearchOutlined />}
                        placeholder="Tìm tên SV, MSSV, số hiệu..."
                        style={{ width: 240, maxWidth: "100%" }}
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                      />
                      <Select
                        allowClear
                        placeholder="Mức độ"
                        style={{ width: 130, maxWidth: "100%" }}
                        value={severity}
                        onChange={setSeverity}
                        options={["CRITICAL", "HIGH", "MEDIUM", "LOW"].map(
                          (item) => ({ value: item, label: item }),
                        )}
                      />
                      <Select
                        allowClear
                        placeholder="Nhóm vận hành"
                        style={{ width: 190, maxWidth: "100%" }}
                        value={category}
                        onChange={setCategory}
                        options={(data?.insights?.byCategory || []).map(
                          (c) => ({ value: c.category, label: c.label }),
                        )}
                      />
                      <Select
                        allowClear
                        showSearch
                        optionFilterProp="label"
                        placeholder="Loại tín hiệu"
                        style={{ width: 220, maxWidth: "100%" }}
                        value={typeFilter}
                        onChange={setTypeFilter}
                        options={[
                          {
                            value: "ANOMALY_RISK",
                            label: "Tổng hợp rủi ro đa tín hiệu",
                          },
                          ...(data?.ruleCatalog || []).map((r) => ({
                            value: r.type,
                            label: r.title,
                          })),
                        ]}
                      />
                      <Select
                        value={resolved ? "resolved" : "open"}
                        style={{ width: 120 }}
                        onChange={(value) => setResolved(value === "resolved")}
                        options={[
                          { value: "open", label: "Đang mở" },
                          { value: "resolved", label: "Đã xử lý" },
                        ]}
                      />
                    </Space>
                    <Space wrap>
                      <Space size={6}>
                        <Switch
                          size="small"
                          checked={hideAggregate}
                          onChange={setHideAggregate}
                        />
                        <Text type="secondary" className="text-xs">
                          Ẩn dòng tổng hợp
                        </Text>
                      </Space>
                      {!resolved && selectedRowKeys.length > 0 && (
                        <Button
                          type="primary"
                          icon={<CheckCircleOutlined />}
                          onClick={() => setBulkModalOpen(true)}
                        >
                          Xử lý hàng loạt ({selectedRowKeys.length})
                        </Button>
                      )}
                    </Space>
                  </div>

                  <Table<AlertItem>
                    rowKey="id"
                    loading={loading}
                    columns={columns}
                    dataSource={visibleItems}
                    rowSelection={
                      !resolved
                        ? {
                            selectedRowKeys,
                            onChange: setSelectedRowKeys,
                          }
                        : undefined
                    }
                    scroll={{ x: 960 }}
                    locale={{
                      emptyText: (
                        <Empty description="Không có cảnh báo phù hợp với bộ lọc hiện tại" />
                      ),
                    }}
                    pagination={{ pageSize: 20, showSizeChanger: false }}
                  />
                </div>
              ),
            },
            {
              key: "rulebook",
              label: (
                <Space size={6}>
                  <ThunderboltOutlined />
                  <span>Bộ quy tắc & Phòng ngừa vận hành</span>
                  <Tag>{data?.ruleCatalog?.length ?? 20} quy tắc</Tag>
                </Space>
              ),
              children: (
                <div>
                  <Alert
                    type="info"
                    showIcon
                    className="mb-4"
                    message="Cơ chế phòng ngừa thực tế trong vận hành DiplomaChain"
                    description="Hệ thống kết hợp 4 trụ cột: Toàn vẹn Blockchain, Dữ liệu Học vụ & Pháp lý, Hành vi Vận hành (giờ làm việc, đột biến tốc độ, tự duyệt) và Biến động Quy trình. Điểm tổng hợp dùng mô hình xác suất Noisy-OR cộng điểm cộng hưởng đa trụ cột, tự động đóng cảnh báo khi lỗi đã được khắc phục."
                  />
                  <Row gutter={[16, 16]}>
                    {(data?.ruleCatalog || []).map((rule) => (
                      <Col xs={24} md={12} key={rule.type}>
                        <Card
                          size="small"
                          style={{
                            height: "100%",
                            borderTop: `3px solid ${rule.categoryColor}`,
                          }}
                          title={
                            <Space size={6} wrap>
                              <Tag color={rule.categoryColor}>
                                {rule.categoryLabel}
                              </Tag>
                              <Text strong className="text-sm">
                                {rule.title}
                              </Text>
                            </Space>
                          }
                          extra={
                            <Tag
                              color={
                                rule.defaultScore >= 85
                                  ? "red"
                                  : rule.defaultScore >= 65
                                    ? "volcano"
                                    : rule.defaultScore >= 40
                                      ? "orange"
                                      : "blue"
                              }
                            >
                              Trọng số {rule.defaultScore}
                            </Tag>
                          }
                        >
                          <Paragraph className="text-xs mb-2">
                            {rule.description}
                          </Paragraph>
                          <div className="bg-slate-50 rounded p-2 text-xs text-slate-700">
                            <strong>Phòng ngừa: </strong>
                            {rule.preventionTip}
                          </div>
                        </Card>
                      </Col>
                    ))}
                  </Row>
                </div>
              ),
            },
          ]}
        />
      </Card>

      {/* Investigation & Playbook Drawer */}
      <Drawer
        title="Phân tích cảnh báo rủi ro & Hướng dẫn xử lý"
        width={Math.min(
          740,
          typeof window === "undefined" ? 740 : window.innerWidth - 24,
        )}
        open={!!selected}
        onClose={() => {
          setSelected(null);
          setNote("");
          setLiveRisk(null);
        }}
        extra={
          selected && (
            <Space>
              <Tag color={severityColor[selected.severity] || "default"}>
                {selected.severity} · {selected.riskScore}/100
              </Tag>
              {typeof selected.evidence?.confidence === "number" && (
                <Tag color="geekblue">
                  Tin cậy {Math.round(selected.evidence.confidence * 100)}%
                </Tag>
              )}
            </Space>
          )
        }
      >
        {selected && (
          <Space direction="vertical" size="middle" className="w-full">
            {/* Explanation & Prevention */}
            <Alert
              type={
                selected.severity === "CRITICAL" || selected.severity === "HIGH"
                  ? "error"
                  : selected.severity === "MEDIUM"
                    ? "warning"
                    : "info"
              }
              showIcon
              message={selected.meta?.title || selected.type}
              description={
                <div className="space-y-1">
                  <div>{selected.meta?.description}</div>
                  {selected.meta?.preventionTip && (
                    <div className="text-xs opacity-85">
                      <strong>Gợi ý phòng ngừa: </strong>
                      {selected.meta.preventionTip}
                    </div>
                  )}
                </div>
              }
            />

            {/* Recommended Playbook */}
            {selected.meta?.recommendedActions?.length ? (
              <Card
                size="small"
                title="Quy trình kiểm tra & khắc phục khuyến nghị"
              >
                <ol className="list-decimal pl-5 space-y-1 text-sm m-0">
                  {selected.meta.recommendedActions.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
              </Card>
            ) : null}

            {/* Sub-signals breakdown if ANOMALY_RISK */}
            {selectedSubSignals.length > 0 && (
              <Card
                size="small"
                title={`Các tín hiệu thành phần (${selectedSubSignals.length})`}
              >
                <Space direction="vertical" size="small" className="w-full">
                  {selectedSubSignals.map((sig, idx) => (
                    <div
                      key={`${sig.type}-${idx}`}
                      className="border border-slate-200 rounded p-2.5 flex items-start justify-between gap-3"
                    >
                      <div>
                        <Space size={6} wrap>
                          <Tag color={severityColor[sig.severity] || "default"}>
                            {sig.severity} · {sig.riskScore}
                          </Tag>
                          <Text strong>{sig.title || sig.type}</Text>
                        </Space>
                        {sig.evidence && (
                          <pre className="whitespace-pre-wrap break-words text-[11px] text-slate-600 mt-1 mb-0">
                            {JSON.stringify(sig.evidence, null, 2)}
                          </pre>
                        )}
                      </div>
                    </div>
                  ))}
                </Space>
              </Card>
            )}

            {/* Record Details */}
            <Descriptions bordered column={1} size="small">
              <Descriptions.Item label="Sinh viên">
                {selected.diploma?.graduation?.student?.fullName || "Không rõ"}
              </Descriptions.Item>
              <Descriptions.Item label="MSSV">
                {selected.diploma?.graduation?.student?.studentCode ||
                  "Không rõ"}
              </Descriptions.Item>
              <Descriptions.Item label="Ngành đào tạo">
                {selected.diploma?.graduation?.program?.name || "—"}
              </Descriptions.Item>
              <Descriptions.Item label="GPA / Xếp loại">
                {selected.diploma?.graduation?.gpa ?? "—"}/
                {selected.diploma?.graduation?.gpaScale ?? 4} ·{" "}
                {selected.diploma?.graduation?.classification
                  ? classificationLabels[
                      selected.diploma.graduation.classification
                    ] || selected.diploma.graduation.classification
                  : "—"}
              </Descriptions.Item>
              <Descriptions.Item label="Số hiệu / Số vào sổ">
                {selected.diploma?.certificateNo || "—"} /{" "}
                {selected.diploma?.registryNo || "—"}
              </Descriptions.Item>
              <Descriptions.Item label="Trạng thái văn bằng">
                <Tag>{selected.diploma?.status || "—"}</Tag>
                <Tag>{selected.diploma?.workflowStatus || "—"}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Phiên bản quy tắc / Nguồn">
                {selected.ruleVersion} · {selected.source}
              </Descriptions.Item>
              <Descriptions.Item label="Phát hiện lần đầu / Gần nhất">
                {formatTime(selected.createdAt)} →{" "}
                {formatTime(selected.lastSeenAt)}
              </Descriptions.Item>
              {selected.resolvedAt && (
                <Descriptions.Item label="Đã xử lý lúc">
                  {formatTime(selected.resolvedAt)}
                  {selected.resolvedBy?.displayName
                    ? ` · bởi ${selected.resolvedBy.displayName}`
                    : ""}
                </Descriptions.Item>
              )}
            </Descriptions>

            {/* Live Pre-flight Re-check */}
            <Card
              size="small"
              title="Kiểm tra rủi ro trực tiếp trên hồ sơ hiện tại"
              extra={
                <Button
                  size="small"
                  icon={<RadarChartOutlined />}
                  loading={checkingLiveRisk}
                  onClick={() => void runLiveRiskCheck(selected.diplomaId)}
                >
                  Đánh giá lại ngay
                </Button>
              }
            >
              {liveRisk ? (
                <Space direction="vertical" size="small" className="w-full">
                  <Space>
                    <Tag color={severityColor[liveRisk.severity] || "default"}>
                      Điểm hiện tại: {liveRisk.riskScore}/100 (
                      {liveRisk.severity})
                    </Tag>
                    <Text type="secondary" className="text-xs">
                      {liveRisk.signalCount} tín hiệu lúc{" "}
                      {formatTime(liveRisk.checkedAt)}
                    </Text>
                  </Space>
                  {liveRisk.signals.length === 0 ? (
                    <Alert
                      type="success"
                      showIcon
                      message="Hồ sơ hiện tại không còn tín hiệu bất thường nào. Anh có thể xác nhận đóng cảnh báo."
                    />
                  ) : (
                    <ul className="list-disc pl-5 text-xs m-0 space-y-1">
                      {liveRisk.signals.map((s, idx) => (
                        <li key={idx}>
                          <strong>{s.meta.title}</strong> ({s.severity} ·{" "}
                          {s.riskScore}/100)
                        </li>
                      ))}
                    </ul>
                  )}
                </Space>
              ) : (
                <Text type="secondary" className="text-xs">
                  Nhấn &ldquo;Đánh giá lại ngay&rdquo; để hệ thống kiểm tra dữ
                  liệu mới nhất của văn bằng này trong thời gian thực (không ghi
                  đè cảnh báo).
                </Text>
              )}
            </Card>

            {/* Technical Evidence JSON */}
            <Collapse
              size="small"
              items={[
                {
                  key: "raw",
                  label: "Bằng chứng kỹ thuật chi tiết (JSON)",
                  children: (
                    <pre className="whitespace-pre-wrap break-words text-xs m-0">
                      {JSON.stringify(selected.evidence || {}, null, 2)}
                    </pre>
                  ),
                },
              ]}
            />

            {/* Resolution Form */}
            <Input.TextArea
              rows={3}
              maxLength={1000}
              showCount
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Nhập ghi chú kiểm tra và kết luận xử lý (bắt buộc, lưu vào lịch sử đối soát)..."
            />
            <Space wrap>
              {!selected.resolvedAt ? (
                <Button
                  type="primary"
                  icon={<CheckCircleOutlined />}
                  onClick={() => void updateStatus(selected, "resolve")}
                >
                  Xác nhận đã xử lý
                </Button>
              ) : (
                <Button onClick={() => void updateStatus(selected, "reopen")}>
                  Mở lại cảnh báo
                </Button>
              )}
              {(() => {
                const action = deepLinkForAlert(selected);
                return (
                  <Link href={action.href}>
                    <Button>{action.label}</Button>
                  </Link>
                );
              })()}
              <Link href="/activity">
                <Button>Nhật ký hoạt động</Button>
              </Link>
              <Button
                icon={<DownloadOutlined />}
                onClick={() => {
                  void downloadAuditEvidenceJson(selected.diplomaId)
                    .then(() =>
                      message.success("Đã tải gói minh chứng kiểm toán (JSON)"),
                    )
                    .catch((e) =>
                      message.error(
                        e instanceof Error
                          ? e.message
                          : "Không xuất được minh chứng",
                      ),
                    );
                }}
              >
                Minh chứng JSON
              </Button>
              <Button
                icon={<FileSearchOutlined />}
                onClick={() => {
                  void printAuditEvidenceReport(selected.diplomaId).catch((e) =>
                    message.error(
                      e instanceof Error
                        ? e.message
                        : "Không mở được báo cáo kiểm toán",
                    ),
                  );
                }}
              >
                In báo cáo kiểm toán
              </Button>
            </Space>
          </Space>
        )}
      </Drawer>

      {/* Bulk Resolve Modal */}
      <Modal
        title={`Xác nhận xử lý hàng loạt (${selectedRowKeys.length} cảnh báo)`}
        open={bulkModalOpen}
        onCancel={() => setBulkModalOpen(false)}
        onOk={() => void handleBulkResolve()}
        confirmLoading={bulkSubmitting}
        okText="Xác nhận xử lý"
        cancelText="Hủy"
      >
        <Paragraph type="secondary" className="text-xs">
          Ghi chú này sẽ được lưu kèm tài khoản của anh cho toàn bộ{" "}
          {selectedRowKeys.length} cảnh báo đang chọn.
        </Paragraph>
        <Input.TextArea
          rows={3}
          maxLength={1000}
          showCount
          value={bulkNote}
          onChange={(e) => setBulkNote(e.target.value)}
          placeholder="Ví dụ: Đã đối chiếu quyết định tốt nghiệp đợt 1/2026 và xác nhận hợp lệ..."
        />
      </Modal>
      <Modal
        title="Giám sát hạn chứng thư số PKI & Ví Hyperledger Fabric"
        open={watchdogOpen}
        onCancel={() => setWatchdogOpen(false)}
        footer={[
          <Button key="close" onClick={() => setWatchdogOpen(false)}>
            Đóng
          </Button>,
          <Button
            key="rerun"
            type="primary"
            loading={watchdogLoading}
            onClick={() => void runCertWatchdog()}
          >
            Kiểm tra lại
          </Button>,
        ]}
        width="min(760px, 100vw)"
      >
        {watchdogReport && (
          <div className="space-y-3">
            <Alert
              showIcon
              type={
                watchdogReport.overallStatus === "OK"
                  ? "success"
                  : watchdogReport.overallStatus === "NOTICE" ||
                      watchdogReport.overallStatus === "WARNING"
                    ? "warning"
                    : "error"
              }
              title={`Trạng thái tổng thể: ${watchdogReport.overallStatus}`}
              description={`Tổng ${watchdogReport.summary.total} chứng thư · Hợp lệ: ${watchdogReport.summary.ok} · Sắp hết hạn: ${watchdogReport.summary.expiringSoon} · Hết hạn/Lỗi: ${watchdogReport.summary.expiredOrError}`}
            />
            <Table
              size="small"
              rowKey="id"
              pagination={false}
              scroll={{ x: 560 }}
              dataSource={watchdogReport.certificates}
              columns={[
                { title: "Chứng thư", dataIndex: "label" },
                {
                  title: "Mức độ",
                  dataIndex: "severity",
                  width: 110,
                  render: (val: string) => (
                    <Tag
                      color={
                        val === "OK"
                          ? "green"
                          : val === "NOTICE"
                            ? "blue"
                            : val === "WARNING"
                              ? "orange"
                              : "red"
                      }
                    >
                      {val}
                    </Tag>
                  ),
                },
                {
                  title: "Còn lại",
                  dataIndex: "daysRemaining",
                  width: 100,
                  render: (d: number | null) =>
                    d === null ? "—" : `${d} ngày`,
                },
                { title: "Chi tiết", dataIndex: "message" },
              ]}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
