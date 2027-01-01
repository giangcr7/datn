"use client";

import PageTitle from "@/components/PageTitle";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Descriptions,
  Empty,
  Input,
  List,
  Modal,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import {
  CalendarOutlined,
  ClearOutlined,
  DesktopOutlined,
  DownloadOutlined,
  EyeOutlined,
  HistoryOutlined,
  LaptopOutlined,
  MobileOutlined,
  ReloadOutlined,
  SafetyOutlined,
  SearchOutlined,
  TabletOutlined,
} from "@ant-design/icons";
import { workflowJson } from "@/lib/diploma-workflow";
import {
  activityGroups,
  activityLabels,
  activitySearchParams,
  getActivityGroup,
  type ActivityEntry,
  type ActivityFilters,
  type ActivityGroupKey,
  type SecurityAlert,
  type SecurityAlertStatus,
  type SecuritySummary,
  type SessionDevice,
} from "@/lib/activity";
import styles from "./Activity.module.css";

const emptyFilters: ActivityFilters = {
  search: "",
  group: "",
  action: "",
  result: "",
  from: "",
  to: "",
};

type DatePreset = "all" | "today" | "7d" | "30d";

const targetKindLabels: Record<string, string> = {
  diploma: "Văn bằng",
  student: "Sinh viên",
  program: "Ngành đào tạo",
  "diploma-type": "Loại văn bằng",
  "issuance-batch": "Đợt cấp",
  "import-batch": "Đợt nhập dữ liệu",
  "import-row": "Dòng dữ liệu nguồn",
  "change-request": "Yêu cầu chỉnh sửa",
};

const metadataLabels: Record<string, string> = {
  basis: "Căn cứ xử lý",
  batchNumber: "Số đợt phát hành",
  issuanceYear: "Năm phát hành",
  blockNumber: "Số block",
  code: "Mã nghiệp vụ",
  corrections: "Nội dung điều chỉnh",
  academic: "Thông tin học vụ",
  certificateNo: "Số hiệu văn bằng",
  campusName: "Cơ sở quản lý",
  classCode: "Lớp",
  classification: "Xếp loại tốt nghiệp",
  count: "Số lượng",
  dateOfBirth: "Ngày sinh",
  diploma: "Thông tin văn bằng",
  degreeType: "Loại văn bằng",
  emailSent: "Đã gửi email",
  expiresAt: "Thời hạn liên kết",
  fullName: "Họ và tên",
  fullNameLatin: "Họ tên tiếng Anh",
  graduationYear: "Năm tốt nghiệp",
  decisionNumber: "Số quyết định tốt nghiệp",
  diplomaStatus: "Trạng thái văn bằng",
  gpa: "Điểm trung bình (GPA)",
  issueDate: "Ngày cấp",
  issuedOn: "Ngày cấp",
  issuePlace: "Nơi cấp",
  majorNameEn: "Tên ngành tiếng Anh",
  note: "Ghi chú xử lý",
  originType: "Hình thức tạo hồ sơ",
  sourceFile: "Tệp nguồn",
  sheetName: "Trang tính",
  rowNumber: "Dòng dữ liệu",
  importRowStatus: "Trạng thái rà soát",
  reviewedAt: "Thời điểm rà soát",
  previousIssuedOn: "Ngày cấp trước đó",
  programName: "Ngành đào tạo",
  reason: "Lý do",
  recipientEmail: "Email người nhận",
  registryNo: "Số vào sổ",
  student: "Sinh viên",
  studentCode: "MSSV",
  signerName: "Người ký",
  signerTitle: "Chức danh người ký",
  status: "Trạng thái",
  transactionId: "Mã giao dịch blockchain",
  txId: "Mã giao dịch blockchain",
  workflowStatus: "Trạng thái xử lý",
};

/** Technical / internal keys that clutter the business activity detail view */
const hiddenTechnicalKeys = new Set([
  "actorId",
  "institutionId",
  "anchorId",
  "batchId",
  "changeRequestId",
  "diplomaId",
  "diplomaIds",
  "eventType",
  "outboxId",
  "previousAttempts",
  "previousError",
  "programId",
  "recheckedRowIds",
  "replacementId",
  "requestId",
  "sourceHash",
  "sourceId",
  "sourceRowId",
  "version",
  "schemaVersion",
  "familyId",
  "sessionId",
]);

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const statusLabels: Record<string, Record<string, string>> = {
  originType: { ISSUANCE: "Cấp mới", DIGITIZATION: "Số hóa văn bằng đã cấp" },
  importRowStatus: {
    READY: "Sẵn sàng",
    NEEDS_REVIEW: "Cần rà soát",
    IMPORTED: "Đã nhập",
    SKIPPED: "Đã bỏ qua",
  },
  diplomaStatus: {
    DRAFT: "Bản nháp",
    ACTIVE: "Đang hiệu lực",
    REVOKED: "Đã thu hồi",
    SUPERSEDED: "Đã thay thế",
  },
  workflowStatus: {
    DRAFT: "Bản nháp",
    REQUESTED: "Chờ duyệt",
    APPROVED: "Đã duyệt",
    REJECTED: "Đã từ chối",
  },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const timeLabel = (value: string) =>
  new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

function formatDateLocal(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function dateRangeForPreset(preset: DatePreset): { from: string; to: string } {
  if (preset === "all") return { from: "", to: "" };
  const now = new Date();
  const today = formatDateLocal(now);
  if (preset === "today") return { from: today, to: today };
  const days = preset === "7d" ? 6 : 29;
  const start = new Date(now);
  start.setDate(start.getDate() - days);
  return { from: formatDateLocal(start), to: today };
}

type ParsedDevice = {
  title: string;
  deviceType: "mobile" | "tablet" | "desktop";
  deviceTypeLabel: string;
  browser: string | null;
  os: string | null;
};

function parseDeviceInfo(ua: string | null | undefined): ParsedDevice | null {
  const raw = ua?.trim();
  if (!raw || raw.toLowerCase() === "node") return null;

  const browser = /coc_coc_browser/i.test(raw)
    ? "Cốc Cốc"
    : /Edg\//i.test(raw)
      ? "Microsoft Edge"
      : /OPR\/|Opera/i.test(raw)
        ? "Opera"
        : /Chrome\//i.test(raw) && !/Chromium/i.test(raw)
          ? "Google Chrome"
          : /Firefox\//i.test(raw)
            ? "Firefox"
            : /Safari\//i.test(raw) && !/Chrome/i.test(raw)
              ? "Safari"
              : null;

  const isTablet = /iPad|Tablet|PlayBook|Silk/i.test(raw);
  const isMobile = !isTablet && /iPhone|Android.*Mobile|Mobile/i.test(raw);
  const deviceType: ParsedDevice["deviceType"] = isTablet
    ? "tablet"
    : isMobile
      ? "mobile"
      : "desktop";
  const deviceTypeLabel = isTablet
    ? "Máy tính bảng"
    : isMobile
      ? "Điện thoại"
      : "Máy tính";

  const os = /iPhone/i.test(raw)
    ? "iPhone (iOS)"
    : /iPad/i.test(raw)
      ? "iPad (iPadOS)"
      : /Android/i.test(raw)
        ? "Android"
        : /Windows NT 10\.0/i.test(raw)
          ? "Windows 10/11"
          : /Windows/i.test(raw)
            ? "Windows"
            : /Mac OS X|Macintosh/i.test(raw)
              ? "macOS"
              : /Linux/i.test(raw)
                ? "Linux"
                : null;

  const parts = [browser, os].filter(Boolean);
  const title = parts.length
    ? `${parts.join(" · ")} (${deviceTypeLabel})`
    : raw.length > 60
      ? raw.slice(0, 58) + "…"
      : raw;

  return { title, deviceType, deviceTypeLabel, browser, os };
}

function friendlyDeviceLabel(ua: string | null | undefined): string | null {
  return parseDeviceInfo(ua)?.title || null;
}

function deviceIcon(type: ParsedDevice["deviceType"] | undefined) {
  if (type === "mobile") return <MobileOutlined style={{ color: "#0057d9" }} />;
  if (type === "tablet") return <TabletOutlined style={{ color: "#0057d9" }} />;
  return <LaptopOutlined style={{ color: "#0057d9" }} />;
}

/** Returns human-readable target text, or null if absent/UUID/unknown */
function resolveTarget(entry: ActivityEntry): string | null {
  if (entry.targetLabel?.trim()) return entry.targetLabel.trim();
  const raw = entry.target?.trim();
  if (!raw || uuidPattern.test(raw) || raw.toLowerCase() === "unknown") {
    return null;
  }
  return raw;
}

function resolveTargetKind(entry: ActivityEntry): string | null {
  if (!entry.targetKind) return null;
  return targetKindLabels[entry.targetKind] || entry.targetKind;
}

function cleanBusinessMetadata(value: unknown): unknown {
  if (value === null || value === undefined || value === "") return undefined;
  if (typeof value === "string" && uuidPattern.test(value.trim()))
    return undefined;
  if (Array.isArray(value)) {
    const items = value
      .map(cleanBusinessMetadata)
      .filter((item) => item !== undefined);
    return items.length ? items : undefined;
  }
  if (isRecord(value)) {
    const entries = Object.entries(value).flatMap(([key, child]) => {
      if (hiddenTechnicalKeys.has(key) || /Id$|Ids$|Hash$/.test(key)) {
        if (key !== "txId" && key !== "transactionId") return [];
      }
      const filtered = cleanBusinessMetadata(child);
      return filtered === undefined ? [] : [[key, filtered]];
    });
    return entries.length ? Object.fromEntries(entries) : undefined;
  }
  return value;
}

const metadataLabel = (key: string) =>
  metadataLabels[key] ||
  key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/^./, (character) => character.toUpperCase());

function metadataText(key: string, value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Có" : "Không";
  if (typeof value === "number")
    return /Year$/.test(key) ? String(value) : value.toLocaleString("vi-VN");
  if (typeof value !== "string") return String(value);

  if (statusLabels[key]?.[value]) return statusLabels[key][value];

  if (/At$|Date$|On$/.test(key) && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T00:00:00+07:00`).toLocaleDateString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
    });
  }
  if (
    /At$|Date$|On$/.test(key) &&
    /^\d{4}-\d{2}-\d{2}T/.test(value) &&
    !Number.isNaN(new Date(value).getTime())
  ) {
    return timeLabel(value);
  }
  return value;
}

function MetadataValue({
  fieldKey,
  value,
}: {
  fieldKey: string;
  value: unknown;
}): ReactNode {
  if (Array.isArray(value)) {
    if (value.length === 0) return <Typography.Text>—</Typography.Text>;
    return (
      <Space direction="vertical" size={6} className="w-full">
        {value.map((item, index) => (
          <div
            key={`${fieldKey}-${index}`}
            className="rounded border border-solid border-slate-200 bg-slate-50 px-3 py-1.5"
          >
            <MetadataValue fieldKey={`${fieldKey}-${index}`} value={item} />
          </div>
        ))}
      </Space>
    );
  }

  if (isRecord(value)) {
    const entries = Object.entries(value);
    if (entries.length === 0) return <Typography.Text>—</Typography.Text>;
    return (
      <Descriptions
        bordered
        size="small"
        column={1}
        className="w-full"
        items={entries.map(([key, child]) => ({
          key,
          label: metadataLabel(key),
          children: <MetadataValue fieldKey={key} value={child} />,
        }))}
      />
    );
  }

  const text = metadataText(fieldKey, value);
  const copyText =
    typeof value === "string" && value.length >= 36 ? value : undefined;
  return (
    <Typography.Text
      className="block break-all"
      copyable={copyText ? { text: copyText } : undefined}
    >
      {text}
    </Typography.Text>
  );
}

type DiffRow = {
  key: string;
  field: string;
  before: unknown;
  after: unknown;
};

function flattenValue(
  value: unknown,
  prefix: string,
  result: Record<string, unknown>,
) {
  if (isRecord(value)) {
    Object.entries(value).forEach(([key, child]) => {
      if (hiddenTechnicalKeys.has(key)) return;
      flattenValue(child, prefix ? `${prefix}.${key}` : key, result);
    });
    return;
  }
  result[prefix || "Giá trị"] = value;
}

function changed(before: unknown, after: unknown) {
  try {
    return JSON.stringify(before) !== JSON.stringify(after);
  } catch {
    return String(before) !== String(after);
  }
}

function buildDiffRows(before: unknown, after: unknown): DiffRow[] {
  const beforeFlat: Record<string, unknown> = {};
  const afterFlat: Record<string, unknown> = {};
  flattenValue(before, "", beforeFlat);
  flattenValue(after, "", afterFlat);
  return Array.from(
    new Set([...Object.keys(beforeFlat), ...Object.keys(afterFlat)]),
  )
    .filter((key) => {
      const b = beforeFlat[key];
      const a = afterFlat[key];
      if (!changed(b, a)) return false;
      if (
        (typeof b === "string" && uuidPattern.test(b)) ||
        (typeof a === "string" && uuidPattern.test(a))
      ) {
        return false;
      }
      return true;
    })
    .map((key) => ({
      key,
      field: key.split(".").map(metadataLabel).join(" / "),
      before: beforeFlat[key],
      after: afterFlat[key],
    }));
}

function buildChangeListRows(value: unknown): DiffRow[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item, index) => {
    if (!isRecord(item) || !("before" in item) || !("after" in item)) return [];
    const field =
      typeof item.field === "string" ? item.field : `Trường ${index + 1}`;
    if (hiddenTechnicalKeys.has(field)) return [];
    return changed(item.before, item.after)
      ? [
          {
            key: `change-${index}`,
            field: metadataLabel(field),
            before: item.before,
            after: item.after,
          },
        ]
      : [];
  });
}

function SecurityAlertItem({
  alert,
  onStatusChange,
  statusLoading,
}: {
  alert: SecurityAlert;
  onStatusChange: (id: string, status: SecurityAlertStatus) => void;
  statusLoading: SecurityAlertStatus | null;
}) {
  const isIp = alert.kind === "IP_FAILURE_BURST";
  const isRateLimit = alert.kind === "RATE_LIMIT_BURST";
  const status = alert.status || "OPEN";
  const alertStatusLabels: Record<SecurityAlertStatus, string> = {
    OPEN: "Mới",
    ACKNOWLEDGED: "Đã xem",
    RESOLVED: "Đã xử lý",
    DISMISSED: "Đã bỏ qua",
  };
  const statusColors: Record<SecurityAlertStatus, string> = {
    OPEN: "red",
    ACKNOWLEDGED: "blue",
    RESOLVED: "green",
    DISMISSED: "default",
  };
  return (
    <List.Item
      actions={[
        ...(status === "OPEN"
          ? [
              <Button
                key="acknowledge"
                size="small"
                loading={statusLoading === "ACKNOWLEDGED"}
                onClick={() => onStatusChange(alert.id, "ACKNOWLEDGED")}
              >
                Đã xem
              </Button>,
            ]
          : []),
        ...(status === "OPEN" || status === "ACKNOWLEDGED"
          ? [
              <Button
                key="resolve"
                size="small"
                type="primary"
                loading={statusLoading === "RESOLVED"}
                onClick={() => onStatusChange(alert.id, "RESOLVED")}
              >
                Đã xử lý
              </Button>,
            ]
          : [
              <Button
                key="reopen"
                size="small"
                loading={statusLoading === "OPEN"}
                onClick={() => onStatusChange(alert.id, "OPEN")}
              >
                Mở lại
              </Button>,
            ]),
      ]}
    >
      <List.Item.Meta
        title={
          <Space wrap>
            <Tag color={alert.severity === "HIGH" ? "red" : "orange"}>
              {alert.severity === "HIGH" ? "Mức cao" : "Cần chú ý"}
            </Tag>
            <Tag color={statusColors[status]}>{alertStatusLabels[status]}</Tag>
            <Typography.Text strong>
              {isRateLimit
                ? "Vượt giới hạn tần suất truy cập"
                : isIp
                  ? "IP đăng nhập thất bại dồn dập"
                  : "Tài khoản bị thử mật khẩu nhiều lần"}
            </Typography.Text>
          </Space>
        }
        description={
          <Space direction="vertical" size={2}>
            <Typography.Text>
              {alert.subjectType === "IP" ? "Địa chỉ IP" : "Tài khoản"}:{" "}
              <Typography.Text code>{alert.subject}</Typography.Text> ·{" "}
              <strong>
                {alert.count} {isRateLimit ? "lượt bị chặn" : "lần thất bại"}
              </strong>{" "}
              trong {alert.windowMinutes} phút
            </Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {timeLabel(alert.firstAt)} → {timeLabel(alert.lastAt)}
            </Typography.Text>
            {alert.statusNote && (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Ghi chú: {alert.statusNote} ({alert.statusChangedBy})
              </Typography.Text>
            )}
          </Space>
        }
      />
    </List.Item>
  );
}

interface ActivityPage {
  data: ActivityEntry[];
  total: number;
}

export default function ActivityClient() {
  const [filters, setFilters] = useState(emptyFilters);
  const [searchDraft, setSearchDraft] = useState("");
  const [datePreset, setDatePreset] = useState<DatePreset>("all");
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [pagination, setPagination] = useState({ page: 1, limit: 20 });
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<ActivityEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<ActivityEntry | null>(null);
  const selectedId = selected?.id;
  const [related, setRelated] = useState<ActivityEntry[]>([]);
  const [relatedLoading, setRelatedLoading] = useState(false);
  const [security, setSecurity] = useState<SecuritySummary | null>(null);
  const [securityLoading, setSecurityLoading] = useState(true);
  const [securityError, setSecurityError] = useState("");
  const [securityActionId, setSecurityActionId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<SessionDevice[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsError, setSessionsError] = useState("");
  const [sessionActionId, setSessionActionId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const params = activitySearchParams(
      filters,
      pagination.page,
      pagination.limit,
    );
    workflowJson<ActivityPage>(`/api/activity?${params}`, {
      signal: controller.signal,
    })
      .then((result) => {
        setData(result.data);
        setTotal(result.total);
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) {
          setData([]);
          setTotal(0);
          setError(
            failure instanceof Error
              ? failure.message
              : "Không tải được nhật ký",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filters, pagination, refresh]);

  useEffect(() => {
    const controller = new AbortController();
    setSecurityLoading(true);
    setSecurityError("");
    workflowJson<SecuritySummary>("/api/activity/security", {
      signal: controller.signal,
    })
      .then(setSecurity)
      .catch((failure: unknown) => {
        if (!controller.signal.aborted)
          setSecurityError(
            failure instanceof Error
              ? failure.message
              : "Không tải được cảnh báo an ninh",
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setSecurityLoading(false);
      });
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => {
    const controller = new AbortController();
    setSessionsLoading(true);
    setSessionsError("");
    workflowJson<{ data: SessionDevice[] }>("/api/activity/sessions", {
      signal: controller.signal,
    })
      .then((result) => setSessions(result.data))
      .catch((failure: unknown) => {
        if (!controller.signal.aborted)
          setSessionsError(
            failure instanceof Error
              ? failure.message
              : "Không tải được phiên đăng nhập",
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setSessionsLoading(false);
      });
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => {
    if (!selectedId) {
      setRelated([]);
      return;
    }
    const controller = new AbortController();
    setRelatedLoading(true);
    setRelated([]);
    workflowJson<{ data: ActivityEntry[] }>(
      `/api/activity/${encodeURIComponent(selectedId)}/related`,
      { signal: controller.signal },
    )
      .then((result) => {
        if (!controller.signal.aborted) setRelated(result.data);
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setRelatedLoading(false);
      });
    return () => controller.abort();
  }, [selectedId]);

  function updateFilters(patch: Partial<ActivityFilters>) {
    const next = { ...filters, ...patch };
    if (next.from && next.to && next.from > next.to) {
      setError("Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.");
      return;
    }
    setError("");
    setFilters(next);
    setPagination((previous) => ({ ...previous, page: 1 }));
  }

  function selectDatePreset(preset: DatePreset) {
    setDatePreset(preset);
    const range = dateRangeForPreset(preset);
    updateFilters(range);
  }

  function clearAllFilters() {
    setSearchDraft("");
    setDatePreset("all");
    setShowDatePicker(false);
    setError("");
    setFilters(emptyFilters);
    setPagination({ page: 1, limit: 20 });
  }

  async function updateSecurityAlertStatus(
    id: string,
    status: SecurityAlertStatus,
  ) {
    setSecurityActionId(`${id}:${status}`);
    try {
      await workflowJson(`/api/activity/security/${id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      setRefresh((value) => value + 1);
    } catch (failure) {
      setSecurityError(
        failure instanceof Error
          ? failure.message
          : "Không cập nhật được cảnh báo",
      );
    } finally {
      setSecurityActionId(null);
    }
  }

  async function revokeSession(sessionId: string) {
    setSessionActionId(sessionId);
    try {
      await workflowJson(`/api/activity/sessions/${sessionId}`, {
        method: "DELETE",
      });
      setRefresh((value) => value + 1);
    } catch (failure) {
      setSessionsError(
        failure instanceof Error ? failure.message : "Không thu hồi được phiên",
      );
    } finally {
      setSessionActionId(null);
    }
  }

  const diffRows = useMemo(() => {
    if (!selected?.metadata) return [];
    return [
      ...buildDiffRows(selected.metadata.before, selected.metadata.after),
      ...buildChangeListRows(selected.metadata.changes),
    ];
  }, [selected]);

  const detailMetadata = useMemo(() => {
    if (!selected?.metadata) return null;
    const entries = Object.entries(selected.metadata).filter(
      ([key]) =>
        key !== "before" &&
        key !== "after" &&
        (key !== "changes" || !diffRows.length),
    );
    const cleaned = cleanBusinessMetadata(Object.fromEntries(entries));
    return isRecord(cleaned) && Object.keys(cleaned).length ? cleaned : null;
  }, [selected, diffRows]);

  const cleanReferences = useMemo(() => {
    if (!selected?.references?.length) return [];
    return selected.references
      .map((reference) => {
        const cleaned = cleanBusinessMetadata(reference.details);
        if (!isRecord(cleaned) || !Object.keys(cleaned).length) return null;
        return { reference, details: cleaned };
      })
      .filter(
        (
          item,
        ): item is {
          reference: ActivityEntry["references"][number];
          details: Record<string, unknown>;
        } => item !== null,
      );
  }, [selected]);

  const hasActiveFilters = Boolean(
    filters.search ||
      filters.group ||
      filters.action ||
      filters.result ||
      filters.from ||
      filters.to,
  );

  const groupedActionOptions = useMemo(() => {
    const groups = filters.group
      ? activityGroups.filter((g) => g.key === filters.group)
      : activityGroups;
    return groups.map((group) => ({
      label: group.label,
      options: group.actions.map((code) => ({
        value: code,
        label: activityLabels[code] || code,
      })),
    }));
  }, [filters.group]);

  function selectGroup(nextGroup: ActivityGroupKey | "") {
    updateFilters({
      group: filters.group === nextGroup ? "" : nextGroup,
      action: "",
    });
  }

  const openSecurityCount =
    security?.alerts.filter((a) => a.status === "OPEN").length ?? 0;

  const selectedTarget = selected ? resolveTarget(selected) : null;
  const selectedTargetKind = selected ? resolveTargetKind(selected) : null;
  const selectedDevice = selected
    ? friendlyDeviceLabel(selected.userAgent)
    : null;

  return (
    <div className="workspace-page">
      <div className={styles.heroBar}>
        <div>
          <PageTitle>Nhật ký hoạt động</PageTitle>
          <Typography.Text type="secondary" style={{ fontSize: 12.5 }}>
            Theo dõi thao tác nghiệp vụ, cảnh báo đăng nhập và thiết bị đang
            hoạt động
          </Typography.Text>
        </div>
        <Space wrap size={8}>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => setRefresh((value) => value + 1)}
            loading={loading || securityLoading}
          >
            Làm mới
          </Button>
          <Tooltip title="Xuất nhật ký hoạt động theo bộ lọc hiện tại ra tệp CSV">
            <Button
              icon={<DownloadOutlined />}
              onClick={async () => {
                try {
                  const params = new URLSearchParams();
                  if (filters.action) {
                    params.set("action", filters.action);
                  } else if (filters.group) {
                    const grp = activityGroups.find(
                      (g) => g.key === filters.group,
                    );
                    if (grp?.actions.length) {
                      params.set("actions", grp.actions.join(","));
                    }
                  }
                  if (filters.result) params.set("result", filters.result);
                  if (filters.search.trim())
                    params.set("search", filters.search.trim());
                  if (filters.from) params.set("from", filters.from);
                  if (filters.to) params.set("to", filters.to);
                  const res = await fetch(
                    `/api/activity/export${params.toString() ? `?${params.toString()}` : ""}`,
                    { cache: "no-store" },
                  );
                  if (!res.ok) {
                    const errData = await res.json().catch(() => ({}));
                    throw new Error(
                      errData.error || "Không thể xuất nhật ký hoạt động CSV",
                    );
                  }
                  const blob = await res.blob();
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `NhatKyKiemToan_${new Date().toISOString().slice(0, 10)}.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                } catch (err) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : "Không thể xuất nhật ký kiểm toán",
                  );
                }
              }}
            >
              Xuất CSV
            </Button>
          </Tooltip>
        </Space>
      </div>

      <Card className={styles.mainCard}>
        <Tabs
          defaultActiveKey="logs"
          items={[
            {
              key: "logs",
              label: (
                <Space size={6}>
                  <HistoryOutlined />
                  <span>Lịch sử thao tác</span>
                  <Badge count={total} overflowCount={999} color="#0057d9" />
                </Space>
              ),
              children: (
                <div>
                  <form
                    className={styles.filterPanel}
                    onSubmit={(event) => {
                      event.preventDefault();
                      updateFilters({ search: searchDraft });
                    }}
                  >
                    <div className={styles.pillRow}>
                      <span className={styles.pillLabel}>Nhóm:</span>
                      <button
                        type="button"
                        className={
                          !filters.group
                            ? styles.pillBtnActive
                            : styles.pillBtn
                        }
                        onClick={() => updateFilters({ group: "", action: "" })}
                      >
                        Tất cả
                      </button>
                      {activityGroups.map((group) => {
                        const active = filters.group === group.key;
                        return (
                          <button
                            key={group.key}
                            type="button"
                            className={
                              active ? styles.pillBtnActive : styles.pillBtn
                            }
                            onClick={() => selectGroup(group.key)}
                          >
                            <span
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: "50%",
                                background: active ? "#ffffff" : group.hex,
                                flexShrink: 0,
                              }}
                            />
                            {group.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className={styles.pillRow}>
                      <span className={styles.pillLabel}>Kết quả:</span>
                      {(
                        [
                          ["", "Tất cả"],
                          ["SUCCESS", "Thành công"],
                          ["FAILED", "Thất bại"],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={label}
                          type="button"
                          className={
                            filters.result === val
                              ? styles.pillBtnActive
                              : styles.pillBtn
                          }
                          onClick={() => updateFilters({ result: val })}
                        >
                          {label}
                        </button>
                      ))}

                      <span
                        className={styles.pillLabel}
                        style={{ marginLeft: 8 }}
                      >
                        Thời gian:
                      </span>
                      {(
                        [
                          ["all", "Tất cả"],
                          ["today", "Hôm nay"],
                          ["7d", "7 ngày"],
                          ["30d", "30 ngày"],
                        ] as [DatePreset, string][]
                      ).map(([preset, label]) => (
                        <button
                          key={preset}
                          type="button"
                          className={
                            datePreset === preset
                              ? styles.pillBtnActive
                              : styles.pillBtn
                          }
                          onClick={() => selectDatePreset(preset)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className={styles.controlsRow}>
                      <Input
                        allowClear
                        className={styles.searchInput}
                        maxLength={255}
                        prefix={<SearchOutlined />}
                        placeholder="Tìm theo email, tên sinh viên, số hiệu..."
                        value={searchDraft}
                        onChange={(e) => {
                          setSearchDraft(e.target.value);
                          if (!e.target.value) updateFilters({ search: "" });
                        }}
                      />
                      <Select
                        allowClear
                        showSearch
                        optionFilterProp="label"
                        className={styles.actionSelect}
                        placeholder={
                          filters.group
                            ? "Chọn thao tác trong nhóm..."
                            : "Chọn hoạt động chi tiết..."
                        }
                        value={filters.action || undefined}
                        options={groupedActionOptions}
                        onChange={(value) =>
                          updateFilters({ action: value || "" })
                        }
                      />
                      <Button
                        icon={<CalendarOutlined />}
                        onClick={() => setShowDatePicker((prev) => !prev)}
                      >
                        {showDatePicker ? "Ẩn ngày" : "Chọn ngày"}
                      </Button>
                      <Button
                        type="primary"
                        htmlType="submit"
                        icon={<SearchOutlined />}
                      >
                        Tìm
                      </Button>
                      {hasActiveFilters && (
                        <Button
                          icon={<ClearOutlined />}
                          onClick={clearAllFilters}
                        >
                          Xóa lọc
                        </Button>
                      )}
                    </div>

                    {showDatePicker && (
                      <div className={styles.dateRow}>
                        <span className={styles.pillLabel}>Từ ngày:</span>
                        <Input
                          type="date"
                          style={{ width: 160 }}
                          value={filters.from}
                          onChange={(e) => {
                            setDatePreset("all");
                            updateFilters({ from: e.target.value });
                          }}
                        />
                        <span className={styles.pillLabel}>Đến ngày:</span>
                        <Input
                          type="date"
                          style={{ width: 160 }}
                          value={filters.to}
                          onChange={(e) => {
                            setDatePreset("all");
                            updateFilters({ to: e.target.value });
                          }}
                        />
                      </div>
                    )}
                  </form>

                  {error && (
                    <Alert
                      showIcon
                      type="error"
                      title={error}
                      className="mb-4"
                    />
                  )}

                  <Table<ActivityEntry>
                    rowKey="id"
                    size="small"
                    dataSource={data}
                    loading={loading}
                    scroll={{ x: 880 }}
                    pagination={{
                      current: pagination.page,
                      pageSize: pagination.limit,
                      total,
                      showSizeChanger: true,
                      pageSizeOptions: [20, 50, 100],
                      showTotal: (count) => `${count} hoạt động`,
                      onChange: (page, limit) => setPagination({ page, limit }),
                    }}
                    columns={[
                      {
                        title: "Thời điểm",
                        dataIndex: "createdAt",
                        render: timeLabel,
                        width: 155,
                      },
                      {
                        title: "Người thực hiện",
                        key: "actor",
                        width: 220,
                        render: (_, entry: ActivityEntry) => (
                          <div className={styles.actorCell}>
                            {entry.actorName ? (
                              <>
                                <span className={styles.actorName}>
                                  {entry.actorName}
                                </span>
                                <span className={styles.actorEmail}>
                                  {entry.actorEmail}
                                </span>
                              </>
                            ) : (
                              <span className={styles.actorName}>
                                {entry.actorEmail}
                              </span>
                            )}
                          </div>
                        ),
                      },
                      {
                        title: "Hoạt động",
                        dataIndex: "action",
                        width: 260,
                        render: (value: string) => {
                          const group = getActivityGroup(value);
                          return (
                            <Space direction="vertical" size={2}>
                              {group && (
                                <Tag
                                  color={group.color}
                                  style={{
                                    margin: 0,
                                    fontSize: 11,
                                    lineHeight: "18px",
                                  }}
                                >
                                  {group.label}
                                </Tag>
                              )}
                              <Typography.Text strong style={{ fontSize: 13 }}>
                                {activityLabels[value] || value}
                              </Typography.Text>
                            </Space>
                          );
                        },
                      },
                      {
                        title: "Đối tượng",
                        key: "target",
                        render: (_, entry: ActivityEntry) => {
                          const target = resolveTarget(entry);
                          if (!target) {
                            return (
                              <Typography.Text type="secondary">
                                —
                              </Typography.Text>
                            );
                          }
                          return (
                            <Typography.Text ellipsis={{ tooltip: target }}>
                              {target}
                            </Typography.Text>
                          );
                        },
                      },
                      {
                        title: "Kết quả",
                        dataIndex: "result",
                        width: 115,
                        render: (value: string) => (
                          <Tag color={value === "SUCCESS" ? "green" : "red"}>
                            {value === "SUCCESS" ? "Thành công" : "Thất bại"}
                          </Tag>
                        ),
                      },
                      {
                        title: "",
                        key: "detail",
                        width: 84,
                        fixed: "right",
                        render: (_, entry) => (
                          <Button
                            type="link"
                            size="small"
                            icon={<EyeOutlined />}
                            onClick={() => setSelected(entry)}
                          >
                            Xem
                          </Button>
                        ),
                      },
                    ]}
                  />
                </div>
              ),
            },
            {
              key: "security",
              label: (
                <Space size={6}>
                  <SafetyOutlined />
                  <span>An ninh đăng nhập (24h)</span>
                  <Badge
                    count={openSecurityCount}
                    showZero
                    color={openSecurityCount > 0 ? "#ef4444" : "#10b981"}
                  />
                </Space>
              ),
              children: (
                <div>
                  {securityError && (
                    <Alert
                      showIcon
                      type="warning"
                      title={securityError}
                      className="mb-4"
                    />
                  )}
                  {security && (
                    <>
                      <div className={styles.securityStats}>
                        <div className={styles.securityStatCard}>
                          <div className={styles.securityStatLabel}>
                            Đăng nhập thất bại (24h)
                          </div>
                          <div className={styles.securityStatValue}>
                            {security.failedLogins}
                          </div>
                        </div>
                        <div className={styles.securityStatCard}>
                          <div className={styles.securityStatLabel}>
                            Request bị chặn tần suất
                          </div>
                          <div className={styles.securityStatValue}>
                            {security.rateLimitedRequests}
                          </div>
                        </div>
                        <div className={styles.securityStatCard}>
                          <div className={styles.securityStatLabel}>
                            Cảnh báo cần xử lý
                          </div>
                          <div
                            className={styles.securityStatValue}
                            style={{
                              color:
                                openSecurityCount > 0 ? "#ef4444" : "#10b981",
                            }}
                          >
                            {openSecurityCount}
                          </div>
                        </div>
                      </div>

                      {security.alerts.length ? (
                        <List
                          bordered
                          size="small"
                          dataSource={security.alerts}
                          renderItem={(alert) => (
                            <SecurityAlertItem
                              alert={alert}
                              onStatusChange={updateSecurityAlertStatus}
                              statusLoading={
                                securityActionId?.startsWith(`${alert.id}:`)
                                  ? (securityActionId.split(
                                      ":",
                                    )[1] as SecurityAlertStatus)
                                  : null
                              }
                            />
                          )}
                        />
                      ) : (
                        <Alert
                          showIcon
                          type="success"
                          title="Chưa phát hiện đăng nhập bất thường trong 24 giờ gần nhất"
                        />
                      )}
                    </>
                  )}
                </div>
              ),
            },
            {
              key: "sessions",
              label: (
                <Space size={6}>
                  <DesktopOutlined />
                  <span>Phiên đăng nhập</span>
                  <Badge count={sessions.length} showZero color="#0284c7" />
                </Space>
              ),
              children: (
                <div>
                  {sessionsError && (
                    <Alert
                      showIcon
                      type="warning"
                      title={sessionsError}
                      className="mb-4"
                    />
                  )}
                  {!sessionsLoading &&
                    sessions.length === 0 &&
                    !sessionsError && (
                      <Empty description="Không có phiên đăng nhập đang hoạt động" />
                    )}
                  {sessions.length > 0 && (
                    <List
                      bordered
                      size="small"
                      loading={sessionsLoading}
                      dataSource={sessions}
                      renderItem={(session) => {
                        const effectiveUa =
                          session.userAgent &&
                          session.userAgent.trim().toLowerCase() !== "node"
                            ? session.userAgent
                            : session.current && typeof navigator !== "undefined"
                              ? navigator.userAgent
                              : null;
                        const parsed = parseDeviceInfo(effectiveUa);
                        const deviceTitle =
                          parsed?.title || "Phiên web (chưa ghi nhận thiết bị)";
                        return (
                          <List.Item
                            actions={[
                              <Button
                                key="revoke"
                                danger
                                size="small"
                                disabled={session.current}
                                loading={sessionActionId === session.id}
                                onClick={() =>
                                  Modal.confirm({
                                    title: "Thu hồi phiên đăng nhập này?",
                                    content:
                                      "Thiết bị sẽ phải đăng nhập lại ở lần truy cập tiếp theo.",
                                    okText: "Thu hồi",
                                    okButtonProps: { danger: true },
                                    cancelText: "Hủy",
                                    onOk: () => revokeSession(session.id),
                                  })
                                }
                              >
                                {session.current ? "Đang dùng" : "Thu hồi"}
                              </Button>,
                            ]}
                          >
                            <List.Item.Meta
                              title={
                                <Space wrap size={6}>
                                  {deviceIcon(parsed?.deviceType)}
                                  <Typography.Text strong>
                                    {deviceTitle}
                                  </Typography.Text>
                                  {session.current && (
                                    <Tag color="blue" style={{ margin: 0 }}>
                                      Thiết bị đang dùng
                                    </Tag>
                                  )}
                                  {session.ip && (
                                    <Tag style={{ margin: 0 }}>
                                      IP: {session.ip}
                                    </Tag>
                                  )}
                                </Space>
                              }
                              description={
                                <Typography.Text
                                  type="secondary"
                                  style={{ fontSize: 12 }}
                                >
                                  Đăng nhập: {timeLabel(session.createdAt)} ·
                                  Hết hạn: {timeLabel(session.expiresAt)}
                                </Typography.Text>
                              }
                            />
                          </List.Item>
                        );
                      }}
                    />
                  )}
                </div>
              ),
            },
          ]}
        />
      </Card>

      {/* Clean, Selective Activity Detail Modal */}
      <Modal
        title="Chi tiết hoạt động"
        open={!!selected}
        onCancel={() => setSelected(null)}
        footer={null}
        width="min(680px, 100vw)"
      >
        {selected && (
          <Space direction="vertical" size={14} className="w-full">
            <div className={styles.summaryStrip}>
              <div>
                <Space size={8} wrap>
                  {(() => {
                    const group = getActivityGroup(selected.action);
                    return group ? (
                      <Tag color={group.color} style={{ margin: 0 }}>
                        {group.label}
                      </Tag>
                    ) : null;
                  })()}
                  <span className={styles.summaryTitle}>
                    {activityLabels[selected.action] || selected.action}
                  </span>
                </Space>
                <div className={styles.summaryTime}>
                  {timeLabel(selected.createdAt)}
                </div>
              </div>
              <Tag
                color={selected.result === "SUCCESS" ? "green" : "red"}
                style={{ margin: 0, fontSize: 13, padding: "2px 10px" }}
              >
                {selected.result === "SUCCESS" ? "Thành công" : "Thất bại"}
              </Tag>
            </div>

            <Descriptions bordered column={1} size="small">
              <Descriptions.Item label="Người thực hiện">
                {selected.actorName
                  ? `${selected.actorName} (${selected.actorEmail})`
                  : selected.actorEmail}
              </Descriptions.Item>
              {selectedTargetKind && (
                <Descriptions.Item label="Loại hồ sơ">
                  <Tag color="blue" style={{ margin: 0 }}>
                    {selectedTargetKind}
                  </Tag>
                </Descriptions.Item>
              )}
              {selectedTarget && (
                <Descriptions.Item label="Đối tượng">
                  <Typography.Text strong>{selectedTarget}</Typography.Text>
                </Descriptions.Item>
              )}
              {selected.ip && (
                <Descriptions.Item label="Địa chỉ IP">
                  {selected.ip}
                </Descriptions.Item>
              )}
              {selectedDevice && (
                <Descriptions.Item label="Thiết bị">
                  {selectedDevice}
                </Descriptions.Item>
              )}
            </Descriptions>

            {selected.errorMessage && (
              <Alert
                showIcon
                type="error"
                title="Chi tiết lỗi"
                description={selected.errorMessage}
              />
            )}

            {cleanReferences.length > 0 && (
              <Card
                size="small"
                className={styles.detailSection}
                title="Hồ sơ liên quan"
              >
                <Space direction="vertical" size={10} className="w-full">
                  {cleanReferences.map(({ reference, details }, index) => (
                    <div key={`${reference.key}-${index}`}>
                      <Typography.Text
                        strong
                        style={{ display: "block", marginBottom: 6 }}
                      >
                        {reference.key === "target" &&
                        selected.targetKind === "import-row"
                          ? "Dòng dữ liệu nguồn"
                          : reference.key === "graduationId"
                            ? "Hồ sơ tốt nghiệp"
                            : reference.key === "replacementId"
                              ? "Văn bằng thay thế"
                              : "Thông tin văn bằng"}
                      </Typography.Text>
                      <MetadataValue fieldKey="details" value={details} />
                    </div>
                  ))}
                </Space>
              </Card>
            )}

            {diffRows.length > 0 && (
              <Card
                size="small"
                className={styles.detailSection}
                title="Nội dung đã thay đổi"
              >
                <Table<DiffRow>
                  rowKey="key"
                  size="small"
                  pagination={false}
                  scroll={{ x: 520 }}
                  dataSource={diffRows}
                  columns={[
                    { title: "Trường", dataIndex: "field", width: 170 },
                    {
                      title: "Trước",
                      dataIndex: "before",
                      render: (value: unknown, row) => (
                        <MetadataValue fieldKey={row.field} value={value} />
                      ),
                    },
                    {
                      title: "Sau",
                      dataIndex: "after",
                      render: (value: unknown, row) => (
                        <MetadataValue fieldKey={row.field} value={value} />
                      ),
                    },
                  ]}
                />
              </Card>
            )}

            {detailMetadata && (
              <Card
                size="small"
                className={styles.detailSection}
                title="Thông tin bổ sung"
              >
                <MetadataValue fieldKey="metadata" value={detailMetadata} />
              </Card>
            )}

            {!relatedLoading && related.length > 0 && (
              <Card
                size="small"
                className={styles.detailSection}
                title={`Hoạt động liên quan (${related.length})`}
              >
                <List
                  size="small"
                  dataSource={related.slice(0, 8)}
                  renderItem={(entry) => {
                    const relTarget = resolveTarget(entry);
                    return (
                      <List.Item
                        actions={[
                          <Button
                            key="view"
                            type="link"
                            size="small"
                            onClick={() => setSelected(entry)}
                          >
                            Xem
                          </Button>,
                        ]}
                      >
                        <List.Item.Meta
                          title={
                            <Space wrap size={6}>
                              <Typography.Text style={{ fontSize: 12.5 }}>
                                {timeLabel(entry.createdAt)}
                              </Typography.Text>
                              <Tag style={{ margin: 0 }}>
                                {activityLabels[entry.action] || entry.action}
                              </Tag>
                              <Tag
                                color={
                                  entry.result === "SUCCESS" ? "green" : "red"
                                }
                                style={{ margin: 0 }}
                              >
                                {entry.result === "SUCCESS"
                                  ? "Thành công"
                                  : "Thất bại"}
                              </Tag>
                            </Space>
                          }
                          description={
                            <Typography.Text
                              type="secondary"
                              style={{ fontSize: 12 }}
                            >
                              {relTarget
                                ? `${relTarget} · ${entry.actorEmail}`
                                : entry.actorEmail}
                            </Typography.Text>
                          }
                        />
                      </List.Item>
                    );
                  }}
                />
              </Card>
            )}
          </Space>
        )}
      </Modal>
    </div>
  );
}
