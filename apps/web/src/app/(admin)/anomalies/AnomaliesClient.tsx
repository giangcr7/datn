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
  AreaChartOutlined,
  AuditOutlined,
  BarChartOutlined,
  BellOutlined,
  BlockOutlined,
  CheckCircleOutlined,
  ClearOutlined,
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
import styles from "./Anomalies.module.css";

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
  CRITICAL: "#ef4444",
  HIGH: "#f97316",
  MEDIUM: "#f59e0b",
  LOW: "#0057d9",
};

const severityBg: Record<string, string> = {
  CRITICAL: "#fff1f2",
  HIGH: "#fff7ed",
  MEDIUM: "#fffbeb",
  LOW: "#eff6ff",
};

const healthStatusMeta: Record<
  string,
  { label: string; color: string; desc: string }
> = {
  HEALTHY: {
    label: "An toàn ổn định",
    color: "green",
    desc: "Không ghi nhận sai lệch DB–Fabric hay bất thường nghiêm trọng.",
  },
  ATTENTION: {
    label: "Cần theo dõi",
    color: "gold",
    desc: "Có cảnh báo mức trung bình cần rà soát sớm.",
  },
  DEGRADED: {
    label: "Cảnh báo mức cao",
    color: "volcano",
    desc: "Phát hiện bất thường mức HIGH cần kiểm tra nguyên nhân.",
  },
  CRITICAL: {
    label: "Ưu tiên xử lý ngay",
    color: "red",
    desc: "Phát hiện sai lệch toàn vẹn DB–Fabric hoặc rủi ro cộng hưởng nghiêm trọng.",
  },
};

const categoryIcon: Record<AnomalyCategory, React.ReactNode> = {
  INTEGRITY: <BlockOutlined />,
  ACADEMIC_DATA: <FileSearchOutlined />,
  BEHAVIOR: <UserSwitchOutlined />,
  WORKFLOW: <AuditOutlined />,
};

const categoryShortSub: Record<AnomalyCategory, string> = {
  INTEGRITY: "Hash DB ↔ Fabric & Outbox",
  ACADEMIC_DATA: "GPA Z-score, Trùng nhân thân, PKI",
  BEHAVIOR: "Ngoài giờ, Đột biến, Tự duyệt",
  WORKFLOW: "Sửa sau duyệt & Biến động phiên bản",
};

const categoryBg: Record<AnomalyCategory, string> = {
  INTEGRITY: "#fef2f2",
  ACADEMIC_DATA: "#fff7ed",
  BEHAVIOR: "#f3e8ff",
  WORKFLOW: "#eff6ff",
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

function formatSourceLabel(source: string) {
  if (source === "INTEGRITY") return "Đối chiếu DB–Fabric";
  return "Hậu kiểm quy tắc & Thống kê";
}

function deepLinkForAlert(
  item: AlertItem,
  isAdmin = false,
): { href: string; label: string } {
  const search = encodeURIComponent(
    item.diploma?.certificateNo || item.diplomaId,
  );
  const target = item.meta?.actionHref || "certificates";
  if (target === "explorer")
    return { href: "/explorer", label: "Mở Đối chiếu Blockchain" };
  if (target === "activity")
    return { href: "/activity", label: "Mở Nhật ký hoạt động" };
  if (isAdmin)
    return { href: "/explorer", label: "Mở Giám sát Blockchain" };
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
    "Trụ cột hậu kiểm",
    "Mã tín hiệu",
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
  link.download = `hau-kiem-bat-thuong-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export default function AnomaliesClient({
  isAdmin = false,
}: {
  isAdmin?: boolean;
}) {
  const [resolved, setResolved] = useState(false);
  const [severity, setSeverity] = useState<string | undefined>();
  const [category, setCategory] = useState<AnomalyCategory | undefined>();
  const [typeFilter, setTypeFilter] = useState<string | undefined>();
  const [searchText, setSearchText] = useState("");
  const [hideAggregate, setHideAggregate] = useState(false);
  const [scanDays, setScanDays] = useState(30);
  const [rulebookCategory, setRulebookCategory] = useState<
    AnomalyCategory | "ALL"
  >("ALL");

  const [data, setData] = useState<AnomalyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [checkingFabric, setCheckingFabric] = useState(false);
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [watchdogLoading, setWatchdogLoading] = useState(false);
  const [watchdogTrigger, setWatchdogTrigger] = useState<
    "toolbar" | "modal" | null
  >(null);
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

  const [error, setError] = useState("");
  const [selected, setSelected] = useState<AlertItem | null>(null);
  const [note, setNote] = useState("");
  const [liveRisk, setLiveRisk] = useState<LiveRiskAssessment | null>(null);
  const [checkingLiveRisk, setCheckingLiveRisk] = useState(false);

  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkNote, setBulkNote] = useState("");
  const [bulkSubmitting, setBulkSubmitting] = useState(false);

  const runCertWatchdog = async (trigger: "toolbar" | "modal" = "toolbar") => {
    setWatchdogTrigger(trigger);
    setWatchdogLoading(true);
    try {
      const response = await fetch("/api/integrity/certificate-watchdog/run", {
        method: "POST",
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.error || "Không kiểm tra được chứng thư PKI/Fabric",
        );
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
      setWatchdogTrigger(null);
    }
  };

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
      if (!response.ok) throw new Error(result.error || "Không chạy được quét");
      const autoMsg = result.autoResolved
        ? `, tự động đóng ${result.autoResolved} cảnh báo đã hết hiệu lực`
        : "";
      message.success(
        `Đã hậu kiểm ${result.scanned} hồ sơ (${scanDays} ngày): mới ${result.created}, cập nhật ${result.refreshed}${autoMsg}`,
      );
      await load();
    } catch (scanError) {
      message.error(
        scanError instanceof Error ? scanError.message : "Không chạy được quét",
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
      if (result.mismatches > 0) {
        message.warning(
          `Phát hiện ${result.mismatches} sai lệch DB–Fabric trên ${result.checked} văn bằng đã đối chiếu!`,
        );
      } else {
        message.success(
          `Đối chiếu ${result.checked} văn bằng với Hyperledger Fabric: 0 sai lệch${
            result.unavailable ? ` (${result.unavailable} chưa truy vấn được)` : ""
          }`,
        );
      }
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

  const filteredRules = useMemo(() => {
    const catalog = data?.ruleCatalog || [];
    if (rulebookCategory === "ALL") return catalog;
    return catalog.filter((r) => r.category === rulebookCategory);
  }, [data?.ruleCatalog, rulebookCategory]);

  const hasActiveFilters = Boolean(
    severity || category || typeFilter || searchText.trim(),
  );

  const clearFilters = () => {
    setSeverity(undefined);
    setCategory(undefined);
    setTypeFilter(undefined);
    setSearchText("");
  };

  const summary = data?.summary;
  const openTotal = summary?.openTotal ?? 0;
  const healthMeta =
    healthStatusMeta[summary?.healthStatus || "HEALTHY"] ||
    healthStatusMeta.HEALTHY;

  const severityCards = [
    {
      key: "CRITICAL",
      label: "CRITICAL",
      value: summary?.critical,
      hint: "85–100 · Xử lý ngay",
    },
    {
      key: "HIGH",
      label: "HIGH",
      value: summary?.high,
      hint: "65–84 · Rủi ro cao",
    },
    {
      key: "MEDIUM",
      label: "MEDIUM",
      value: summary?.medium,
      hint: "40–64 · Cần kiểm tra",
    },
    {
      key: "LOW",
      label: "LOW",
      value: summary?.low,
      hint: "0–39 · Lưu ý sớm",
    },
  ];

  const columns: TableColumnsType<AlertItem> = [
    {
      title: "Rủi ro",
      dataIndex: "severity",
      width: 145,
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
            strokeColor={severityHex[value] || "#0057d9"}
          />
        </Space>
      ),
    },
    {
      title: "Trụ cột & Tín hiệu hậu kiểm",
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
                <Tag color="magenta">DB ↔ FABRIC</Tag>
              )}
              {value === "ANOMALY_RISK" && (
                <Tag color="purple">CỘNG HƯỞNG NOISY-OR</Tag>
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
      width: 235,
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
      title: "Cập nhật",
      dataIndex: "lastSeenAt",
      width: 145,
      render: (val: string) => (
        <Text className="text-xs">{formatTime(val)}</Text>
      ),
    },
    {
      title: "Thao tác",
      width: 115,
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
      <div className={styles.heroBar}>
        <div className={styles.titleGroup}>
          <Space align="center" size={10} wrap>
            <PageTitle>Hậu kiểm & Phát hiện bất thường</PageTitle>
            <span className={styles.methodPill}>
              <RadarChartOutlined />
              Hybrid Rules · Z-score · Noisy-OR
            </span>
          </Space>
          <Text type="secondary" style={{ fontSize: 12.5 }}>
            Giám sát toàn vẹn DB ↔ Hyperledger Fabric, hành vi vận hành và chứng
            thư số sau phát hành
          </Text>
        </div>
        <Space wrap size={8}>
          <Select
            value={scanDays}
            onChange={setScanDays}
            style={{ width: 120 }}
            options={[
              { value: 7, label: "7 ngày" },
              { value: 30, label: "30 ngày" },
              { value: 90, label: "90 ngày" },
            ]}
          />
          <Tooltip title="Tính lại SHA-256 trong PostgreSQL và đối chiếu trực tiếp với sổ cái Hyperledger Fabric">
            <Button
              type="primary"
              icon={<SecurityScanOutlined />}
              onClick={() => void runFabricCheck()}
              loading={checkingFabric}
            >
              Đối chiếu DB–Fabric
            </Button>
          </Tooltip>
          <Button
            icon={<PlayCircleOutlined />}
            onClick={() => void runScan()}
            loading={scanning}
          >
            Quét hậu kiểm
          </Button>
          <Tooltip title="Kiểm tra hạn chứng thư số PDF PAdES và ví MSP Hyperledger Fabric">
            <Button
              icon={<SafetyCertificateOutlined />}
              onClick={() => void runCertWatchdog("toolbar")}
              loading={watchdogLoading && watchdogTrigger === "toolbar"}
            >
              Chứng thư PKI
            </Button>
          </Tooltip>
          <Tooltip
            title={
              data?.telegramConfigured
                ? "Gửi tin nhắn kiểm tra tới Telegram Bot cảnh báo"
                : "Cấu hình TELEGRAM_BOT_TOKEN và TELEGRAM_CHAT_ID trong apps/api/.env"
            }
          >
            <Button
              icon={<BellOutlined />}
              onClick={() => void runTelegramTest()}
              loading={testingTelegram}
            >
              Telegram
            </Button>
          </Tooltip>
          <Tooltip title="Xuất danh sách cảnh báo ra file CSV">
            <Button
              icon={<DownloadOutlined />}
              onClick={() => exportAnomaliesCsv(visibleItems)}
              disabled={!visibleItems.length}
            />
          </Tooltip>
          <Tooltip title="Làm mới dữ liệu">
            <Button
              icon={<ReloadOutlined />}
              onClick={() => void load()}
              loading={loading}
            />
          </Tooltip>
        </Space>
      </div>

      {error && (
        <Alert type="error" showIcon title={error} className="mb-5" />
      )}

      {/* Row 1: Health Gauge + 4 Severity Cards */}
      <Row gutter={[16, 16]} className="mb-5">
        <Col xs={24} lg={9}>
          <Card className={styles.heroCard} styles={{ body: { padding: 18 } }}>
            <div className={styles.healthBox}>
              <Progress
                type="dashboard"
                percent={summary?.healthScore ?? 100}
                size={98}
                strokeColor={
                  (summary?.healthScore ?? 100) >= 85
                    ? "#10b981"
                    : (summary?.healthScore ?? 100) >= 65
                      ? "#f59e0b"
                      : "#ef4444"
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
                  <Text strong style={{ fontSize: 15 }}>
                    Sức khỏe toàn vẹn
                  </Text>
                  <Tag color={healthMeta.color}>{healthMeta.label}</Tag>
                </Space>
                <div className="text-xs text-slate-500 mt-1">
                  {healthMeta.desc}
                </div>
                <div className={styles.healthStats}>
                  <div className={styles.healthStatCell}>
                    <span className={styles.healthStatNum}>
                      {summary?.openTotal ?? 0}
                    </span>
                    <span className={styles.healthStatLabel}>Đang mở</span>
                  </div>
                  <div className={styles.healthStatCell}>
                    <span className={styles.healthStatNum}>
                      {summary?.affectedDiplomas ?? 0}
                    </span>
                    <span className={styles.healthStatLabel}>Hồ sơ</span>
                  </div>
                  <div className={styles.healthStatCell}>
                    <span className={styles.healthStatNum}>
                      {summary?.resolvedTotal ?? 0}
                    </span>
                    <span className={styles.healthStatLabel}>Đã đóng</span>
                  </div>
                </div>
              </div>
            </div>
          </Card>
        </Col>

        <Col xs={24} lg={15}>
          <Row gutter={[12, 12]} style={{ height: "100%" }}>
            {severityCards.map((item) => {
              const active = severity === item.key;
              const pct =
                openTotal > 0 && item.value
                  ? Math.round((item.value / openTotal) * 100)
                  : 0;
              return (
                <Col xs={12} sm={6} key={item.key}>
                  <Card
                    className={styles.severityCard}
                    styles={{ body: { padding: 16 } }}
                    onClick={() =>
                      setSeverity((prev) =>
                        prev === item.key ? undefined : item.key,
                      )
                    }
                    style={{
                      borderColor: active ? severityHex[item.key] : undefined,
                      background: active ? severityBg[item.key] : undefined,
                    }}
                  >
                    <div className={styles.severityTop}>
                      <span
                        className={styles.severityLabel}
                        style={{ color: severityHex[item.key] }}
                      >
                        {item.label}
                      </span>
                      {active && (
                        <Tag color={severityColor[item.key]} style={{ margin: 0 }}>
                          Lọc
                        </Tag>
                      )}
                    </div>
                    <div
                      className={styles.severityValue}
                      style={{ color: severityHex[item.key] }}
                    >
                      {item.value ?? "—"}
                    </div>
                    <div className={styles.severityHint}>{item.hint}</div>
                    <div className={styles.severityTrack}>
                      <div
                        className={styles.severityFill}
                        style={{
                          width: `${pct}%`,
                          background: severityHex[item.key],
                        }}
                      />
                    </div>
                  </Card>
                </Col>
              );
            })}
          </Row>
        </Col>
      </Row>

      {/* Row 2: 4 Post-Audit Pillars */}
      {data?.insights?.byCategory && (
        <Row gutter={[12, 12]} className="mb-5">
          {data.insights.byCategory.map((pillar) => {
            const active = category === pillar.category;
            return (
              <Col xs={24} sm={12} xl={6} key={pillar.category}>
                <Card
                  size="small"
                  className={styles.pillarCard}
                  onClick={() =>
                    setCategory((prev) =>
                      prev === pillar.category ? undefined : pillar.category,
                    )
                  }
                  style={{
                    borderLeft: `4px solid ${pillar.color}`,
                    background: active ? "#f4f8ff" : undefined,
                  }}
                >
                  <div className={styles.pillarRow}>
                    <div className={styles.pillarLeft}>
                      <span
                        className={styles.pillarIcon}
                        style={{
                          background: categoryBg[pillar.category],
                          color: pillar.color,
                        }}
                      >
                        {categoryIcon[pillar.category]}
                      </span>
                      <div className="min-w-0">
                        <span className={styles.pillarTitle}>{pillar.label}</span>
                        <span className={styles.pillarSub}>
                          {categoryShortSub[pillar.category]}
                        </span>
                      </div>
                    </div>
                    <Badge
                      count={pillar.count}
                      showZero
                      color={pillar.count > 0 ? pillar.color : "#94a3b8"}
                    />
                  </div>
                </Card>
              </Col>
            );
          })}
        </Row>
      )}

      {/* Row 3: Visual Trend + Distribution / Clean Shield */}
      <Row gutter={[16, 16]} className="mb-5">
        <Col xs={24} lg={13}>
          <Card
            className={styles.sectionCard}
            title={
              <div className={styles.cardTitleRow}>
                <span className={styles.cardTitleIcon}>
                  <AreaChartOutlined />
                </span>
                <span>Xu hướng tín hiệu hậu kiểm (14 ngày)</span>
              </div>
            }
          >
            {data?.insights?.trend?.length ? (
              <div style={{ width: "100%", height: 230 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={data.insights.trend}
                    margin={{ top: 8, right: 14, left: -14, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="anomTotalFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0057d9" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#0057d9" stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="anomCritFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#ef4444" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="#ef4444" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#edf2f7" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11.5, fill: "#64748b" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11.5, fill: "#64748b" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <RechartsTooltip
                      contentStyle={{
                        borderRadius: 10,
                        border: "1px solid #e2e8f0",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="total"
                      name="Tổng tín hiệu"
                      stroke="#0057d9"
                      fill="url(#anomTotalFill)"
                      strokeWidth={2.2}
                    />
                    <Area
                      type="monotone"
                      dataKey="criticalHigh"
                      name="Critical / High"
                      stroke="#ef4444"
                      fill="url(#anomCritFill)"
                      strokeWidth={2.2}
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
            className={styles.sectionCard}
            title={
              <div className={styles.cardTitleRow}>
                <span className={styles.cardTitleIcon}>
                  <BarChartOutlined />
                </span>
                <span>Phân bố tín hiệu đang mở</span>
              </div>
            }
          >
            {data?.insights?.byType?.length ? (
              <div style={{ width: "100%", height: 230 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.insights.byType.slice(0, 6)}
                    layout="vertical"
                    margin={{ top: 4, right: 18, left: 4, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      horizontal={false}
                      stroke="#edf2f7"
                    />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={{ fontSize: 11.5, fill: "#64748b" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="title"
                      width={162}
                      tick={{ fontSize: 11.5, fill: "#334155" }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v: string) =>
                        v.length > 25 ? v.slice(0, 24) + "…" : v
                      }
                    />
                    <RechartsTooltip
                      contentStyle={{
                        borderRadius: 10,
                        border: "1px solid #e2e8f0",
                      }}
                    />
                    <Bar
                      dataKey="count"
                      name="Số cảnh báo"
                      radius={[0, 8, 8, 0]}
                      barSize={20}
                      cursor="pointer"
                      onClick={(entry) => {
                        const t = (entry as { type?: string })?.type;
                        if (t) {
                          setTypeFilter((prev) => (prev === t ? undefined : t));
                        }
                      }}
                    >
                      {data.insights.byType.slice(0, 6).map((entry) => (
                        <Cell
                          key={entry.type}
                          fill={
                            entry.avgScore >= 85
                              ? "#ef4444"
                              : entry.avgScore >= 65
                                ? "#f97316"
                                : entry.avgScore >= 40
                                  ? "#f59e0b"
                                  : "#0057d9"
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className={styles.cleanShield}>
                <span className={styles.cleanShieldIcon}>
                  <SafetyCertificateOutlined />
                </span>
                <Text strong style={{ fontSize: 15, color: "#14532d" }}>
                  Không có bất thường đang mở
                </Text>
                <div className={styles.cleanChecks}>
                  <Tag color="green">Hash DB ↔ Fabric khớp</Tag>
                  <Tag color="blue">Hành vi & Z-score ổn định</Tag>
                  <Tag color="cyan">Watchdog PKI sẵn sàng</Tag>
                </div>
                <Button
                  size="small"
                  type="primary"
                  ghost
                  icon={<SecurityScanOutlined />}
                  loading={checkingFabric}
                  onClick={() => void runFabricCheck()}
                >
                  Chạy đối chiếu DB–Fabric ngay
                </Button>
              </div>
            )}
          </Card>
        </Col>
      </Row>

      {/* Row 4: Alerts Table & Rulebook */}
      <Card className={styles.sectionCard}>
        <Tabs
          defaultActiveKey="alerts"
          items={[
            {
              key: "alerts",
              label: (
                <Space size={6}>
                  <WarningOutlined />
                  <span>Cảnh báo hậu kiểm</span>
                  <Badge count={visibleItems.length} showZero color="#0057d9" />
                </Space>
              ),
              children: (
                <div>
                  <div className={styles.filterBar}>
                    <div className={styles.pillGroup}>
                      <button
                        type="button"
                        className={
                          !resolved ? styles.pillBtnActive : styles.pillBtn
                        }
                        onClick={() => setResolved(false)}
                      >
                        Đang mở ({summary?.openTotal ?? 0})
                      </button>
                      <button
                        type="button"
                        className={
                          resolved ? styles.pillBtnActive : styles.pillBtn
                        }
                        onClick={() => setResolved(true)}
                      >
                        Đã xử lý ({summary?.resolvedTotal ?? 0})
                      </button>
                      {(["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const).map(
                        (lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            className={
                              severity === lvl
                                ? styles.pillBtnActive
                                : styles.pillBtn
                            }
                            onClick={() =>
                              setSeverity((prev) =>
                                prev === lvl ? undefined : lvl,
                              )
                            }
                          >
                            {lvl}
                          </button>
                        ),
                      )}
                      {hasActiveFilters && (
                        <Button
                          size="small"
                          type="link"
                          icon={<ClearOutlined />}
                          onClick={clearFilters}
                        >
                          Xóa lọc
                        </Button>
                      )}
                    </div>

                    <div className={styles.controlsRow}>
                      <Space wrap size={8}>
                        <Input
                          allowClear
                          prefix={<SearchOutlined />}
                          placeholder="Tìm tên SV, MSSV, số hiệu..."
                          style={{ width: 230, maxWidth: "100%" }}
                          value={searchText}
                          onChange={(e) => setSearchText(e.target.value)}
                        />
                        <Select
                          allowClear
                          placeholder="Trụ cột hậu kiểm"
                          style={{ width: 195, maxWidth: "100%" }}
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
                              label: "Tổng hợp rủi ro đa tín hiệu (Noisy-OR)",
                            },
                            ...(data?.ruleCatalog || []).map((r) => ({
                              value: r.type,
                              label: r.title,
                            })),
                          ]}
                        />
                      </Space>
                      <Space wrap size={8}>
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
                  </div>

                  <Table<AlertItem>
                    rowKey="id"
                    size="small"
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
                    scroll={{ x: 940 }}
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
                  <span>Bộ quy tắc hậu kiểm</span>
                  <Tag>{data?.ruleCatalog?.length ?? 20} quy tắc</Tag>
                </Space>
              ),
              children: (
                <div>
                  <div className={styles.pillGroup} style={{ marginBottom: 14 }}>
                    <button
                      type="button"
                      className={
                        rulebookCategory === "ALL"
                          ? styles.pillBtnActive
                          : styles.pillBtn
                      }
                      onClick={() => setRulebookCategory("ALL")}
                    >
                      Tất cả ({data?.ruleCatalog?.length ?? 0})
                    </button>
                    {(data?.insights?.byCategory || []).map((cat) => (
                      <button
                        key={cat.category}
                        type="button"
                        className={
                          rulebookCategory === cat.category
                            ? styles.pillBtnActive
                            : styles.pillBtn
                        }
                        onClick={() => setRulebookCategory(cat.category)}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                  <Row gutter={[14, 14]}>
                    {filteredRules.map((rule) => (
                      <Col xs={24} md={12} key={rule.type}>
                        <Card
                          size="small"
                          style={{
                            height: "100%",
                            borderRadius: 12,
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
        title="Phân tích cảnh báo hậu kiểm & Hướng dẫn xử lý"
        width="min(740px, 100vw)"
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
            <Alert
              type={
                selected.severity === "CRITICAL" || selected.severity === "HIGH"
                  ? "error"
                  : selected.severity === "MEDIUM"
                    ? "warning"
                    : "info"
              }
              showIcon
              title={selected.meta?.title || selected.type}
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

            {selectedSubSignals.length > 0 && (
              <Card
                size="small"
                title={`Các tín hiệu thành phần Noisy-OR (${selectedSubSignals.length})`}
              >
                <Space direction="vertical" size="small" className="w-full">
                  {selectedSubSignals.map((sig, idx) => (
                    <div
                      key={`${sig.type}-${idx}`}
                      className="border border-slate-200 rounded p-2.5 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 w-full">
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
              <Descriptions.Item label="Cơ chế phát hiện">
                {formatSourceLabel(selected.source)} ({selected.ruleVersion})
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

            <Card
              size="small"
              title="Đánh giá lại trực tiếp trên dữ liệu hiện tại"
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
                  <Space wrap>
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
                      title="Hồ sơ hiện tại không còn tín hiệu bất thường. Có thể xác nhận đóng cảnh báo."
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
                  Nhấn &ldquo;Đánh giá lại ngay&rdquo; để kiểm tra dữ liệu mới
                  nhất của văn bằng theo thời gian thực.
                </Text>
              )}
            </Card>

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
                const action = deepLinkForAlert(selected, isAdmin);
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

      {/* Certificate Watchdog Modal */}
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
            loading={watchdogLoading && watchdogTrigger === "modal"}
            onClick={() => void runCertWatchdog("modal")}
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
