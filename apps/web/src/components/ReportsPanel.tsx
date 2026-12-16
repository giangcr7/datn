"use client";

import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Input,
  InputNumber,
  Progress,
  Row,
  Segmented,
  Select,
  Table,
  Tabs,
  Tag,
  Tooltip as AntTooltip,
  message,
} from "antd";
import {
  BarChartOutlined,
  CalendarOutlined,
  ClearOutlined,
  FileExcelOutlined,
  FilePdfOutlined,
  FileZipOutlined,
  FilterOutlined,
  PieChartOutlined,
  SearchOutlined,
  TableOutlined,
} from "@ant-design/icons";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { emptyRegisterFilters, registerParams } from "@/lib/diploma-register";
import {
  downloadReport,
  reportError,
  reportGrades,
  reportStatuses,
  type ReportFilters,
  type ReportGroup,
  type ReportOverview,
} from "@/lib/reports";
import styles from "./DashboardAnalytics.module.css";

const initialFilters = (): ReportFilters => ({
  ...emptyRegisterFilters(),
  grade: "",
});

type ViewMode = "both" | "chart" | "table";
type TimePreset = "all" | "month" | "quarter" | "year";

const GRADE_COLORS: Record<string, string> = {
  "Xuất sắc": "#7c3aed",
  Giỏi: "#0057d9",
  Khá: "#10b981",
  "Trung bình khá": "#f59e0b",
  "Trung bình": "#64748b",
};

const STATUS_COLORS: Record<string, string> = {
  ON_CHAIN: "#10b981",
  REVOKED: "#ef4444",
  REPLACED: "#64748b",
};

function formatDateLocal(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function rangeForPreset(preset: TimePreset): {
  issuedFrom: string;
  issuedTo: string;
} {
  if (preset === "all") return { issuedFrom: "", issuedTo: "" };
  const now = new Date();
  const today = formatDateLocal(now);
  if (preset === "month") {
    return {
      issuedFrom: formatDateLocal(new Date(now.getFullYear(), now.getMonth(), 1)),
      issuedTo: today,
    };
  }
  if (preset === "quarter") {
    const qMonth = Math.floor(now.getMonth() / 3) * 3;
    return {
      issuedFrom: formatDateLocal(new Date(now.getFullYear(), qMonth, 1)),
      issuedTo: today,
    };
  }
  return {
    issuedFrom: formatDateLocal(new Date(now.getFullYear(), 0, 1)),
    issuedTo: today,
  };
}

export default function ReportsPanel() {
  const [filters, setFilters] = useState(initialFilters);
  const [applied, setApplied] = useState(initialFilters);
  const [report, setReport] = useState<ReportOverview | null>(null);
  const [availableYears, setAvailableYears] = useState<string[]>([]);
  const [timePreset, setTimePreset] = useState<TimePreset>("all");
  const [showCustomDates, setShowCustomDates] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("both");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState<string | null>(null);
  const [majorOptions, setMajorOptions] = useState<
    { value: string; label: string }[]
  >([]);
  const [batchOptions, setBatchOptions] = useState<
    { value: string; label: string }[]
  >([]);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/catalog/programs", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : []))
      .then((items: { name?: string }[]) => {
        if (active && Array.isArray(items)) {
          const unique = Array.from(
            new Set(items.map((item) => item.name?.trim()).filter(Boolean)),
          ) as string[];
          setMajorOptions(unique.map((name) => ({ value: name, label: name })));
        }
      })
      .catch(() => {});
    fetch("/api/reports/batches", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : []))
      .then(
        (
          items: {
            id?: string;
            code?: string;
            name?: string;
            issuanceYear?: number | null;
          }[],
        ) => {
          if (active && Array.isArray(items)) {
            setBatchOptions(
              items
                .filter((item) => item.id)
                .map((item) => ({
                  value: item.id!,
                  label: `${item.code ? `[${item.code}] ` : ""}${item.name || "Đợt cấp"}${item.issuanceYear ? ` (${item.issuanceYear})` : ""}`,
                })),
            );
          }
        },
      )
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function load(next: ReportFilters) {
    if (next.issuedFrom && next.issuedTo && next.issuedFrom > next.issuedTo) {
      message.error("Ngày cấp từ phải trước hoặc bằng ngày cấp đến");
      return;
    }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    setReport(null);
    try {
      const response = await fetch(
        "/api/reports/overview?" + registerParams(next),
        { cache: "no-store", signal: controller.signal },
      );
      if (!response.ok) throw new Error(await reportError(response));
      const result: ReportOverview = await response.json();
      if (!controller.signal.aborted) {
        setReport(result);
        setApplied({ ...next });
        if (!next.year && result.byYear.length) {
          const years = [...result.byYear]
            .map((item) => item.name)
            .filter((name) => /^\d{4}$/.test(name))
            .sort((a, b) => Number(b) - Number(a))
            .slice(0, 6);
          if (years.length) setAvailableYears(years);
        }
      }
    } catch (failure) {
      if (!controller.signal.aborted)
        setError(
          failure instanceof Error ? failure.message : "Chưa tải được báo cáo",
        );
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    void load(initialFilters());
    return () => request.current?.abort();
  }, []);

  function applyQuickFilter(patch: Partial<ReportFilters>) {
    if (loading || exporting) return;
    const next = { ...filters, ...patch };
    setFilters(next);
    void load(next);
  }

  function applyTimePreset(preset: TimePreset) {
    if (loading || exporting) return;
    setTimePreset(preset);
    const range = rangeForPreset(preset);
    applyQuickFilter(range);
  }

  function clearAll() {
    const cleared = initialFilters();
    setTimePreset("all");
    setShowCustomDates(false);
    setFilters(cleared);
    void load(cleared);
  }

  async function exportFile(
    kind: "statistics" | "register",
    format: "xlsx" | "pdf",
  ) {
    if (exporting || loading || !report) return;
    const key = `${kind}-${format}`;
    setExporting(key);
    try {
      await downloadReport(kind, format, applied);
      message.success(
        kind === "register"
          ? "Đã xuất Sổ gốc cấp phát văn bằng lưu trữ"
          : "Đã xuất báo cáo thống kê",
      );
    } catch (failure) {
      message.error(
        failure instanceof Error ? failure.message : "Không xuất được báo cáo",
      );
    } finally {
      setExporting(null);
    }
  }

  async function exportPdfZip() {
    if (exporting || loading || !report) return;
    setExporting("pdf-zip");
    try {
      const response = await fetch(
        "/api/reports/export-pdfs?" + registerParams(applied),
        { cache: "no-store" },
      );
      if (!response.ok) throw new Error(await reportError(response));
      const skipped = Number(response.headers.get("x-skipped-count") || "0");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `GoiVanBangKySo_${new Date().toISOString().slice(0, 10)}.zip`;
      link.click();
      URL.revokeObjectURL(url);
      if (skipped > 0) {
        message.warning(
          `Đã tải gói PDF (.zip), có ${skipped} văn bằng bị bỏ qua (xem manifest.csv).`,
        );
      } else {
        message.success("Đã tải gói PDF đã ký số (.zip kèm manifest.csv)");
      }
    } catch (failure) {
      message.error(
        failure instanceof Error
          ? failure.message
          : "Không tải được gói PDF đã ký số",
      );
    } finally {
      setExporting(null);
    }
  }

  const hasActiveFilters = Boolean(
    applied.year ||
      applied.major ||
      applied.grade ||
      applied.status ||
      applied.batchId ||
      applied.issuedFrom ||
      applied.issuedTo,
  );

  const totalCount = report?.summary.total ?? 0;
  const pctOf = (value: number) =>
    totalCount > 0 ? Math.round((value / totalCount) * 100) : 0;

  const summaryCards = [
    {
      key: "total",
      label: "Tổng văn bằng",
      value: report?.summary.total,
      pct: report ? 100 : 0,
      color: "#0057d9",
      bg: "#eaf2ff",
    },
    {
      key: "active",
      label: "Đang hiệu lực",
      value: report?.summary.active,
      pct: report ? pctOf(report.summary.active) : 0,
      color: "#10b981",
      bg: "#ecfdf5",
    },
    {
      key: "revoked",
      label: "Đã thu hồi",
      value: report?.summary.revoked,
      pct: report ? pctOf(report.summary.revoked) : 0,
      color: "#ef4444",
      bg: "#fef2f2",
    },
    {
      key: "replaced",
      label: "Đã thay thế",
      value: report?.summary.replaced,
      pct: report ? pctOf(report.summary.replaced) : 0,
      color: "#64748b",
      bg: "#f1f5f9",
    },
  ];

  const columns = [
    {
      title: "Nhóm",
      dataIndex: "name",
      render: (value: string) => (
        <span style={{ fontWeight: 600, color: "#0f2342" }}>
          {reportStatuses[value] || value}
        </span>
      ),
    },
    { title: "Tổng", dataIndex: "total", align: "right" as const, width: 84 },
    {
      title: "Hiệu lực",
      dataIndex: "active",
      align: "right" as const,
      width: 90,
      render: (v: number) => <Tag color="green">{v}</Tag>,
    },
    {
      title: "Thu hồi",
      dataIndex: "revoked",
      align: "right" as const,
      width: 84,
      render: (v: number) => (v > 0 ? <Tag color="red">{v}</Tag> : <span>0</span>),
    },
    {
      title: "Thay thế",
      dataIndex: "replaced",
      align: "right" as const,
      width: 88,
    },
    {
      title: "Tỷ lệ hiệu lực",
      key: "ratio",
      width: 150,
      render: (_: unknown, row: ReportGroup) => {
        const percent =
          row.total > 0 ? Number(((row.active / row.total) * 100).toFixed(1)) : 0;
        return (
          <Progress
            percent={percent}
            size="small"
            strokeColor={
              percent >= 90 ? "#10b981" : percent >= 70 ? "#f59e0b" : "#ef4444"
            }
          />
        );
      },
    },
  ];

  function renderGroupChart(
    key: keyof Pick<ReportOverview, "byYear" | "byMajor" | "byGrade" | "byStatus">,
    rows: ReportGroup[],
  ) {
    if (!rows.length) {
      return (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            error ? "Chưa tải được dữ liệu" : "Không có văn bằng phù hợp"
          }
        />
      );
    }

    if (key === "byYear") {
      const sorted = [...rows].sort((a, b) => a.name.localeCompare(b.name));
      return (
        <div className={styles.reportChartBox}>
          <div className={styles.chartHintBar}>
            <span>Bấm vào cột năm để lọc nhanh theo năm đó</span>
          </div>
          <div style={{ width: "100%", height: 250 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={sorted}
                margin={{ top: 8, right: 16, left: -12, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#edf2f7"
                />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: "#475569" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: 10,
                    border: "1px solid #e2e8f0",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar
                  dataKey="active"
                  name="Đang hiệu lực"
                  stackId="year"
                  fill="#10b981"
                  maxBarSize={42}
                  cursor="pointer"
                  onClick={(entry) => {
                    const yearName = (entry as { name?: string })?.name;
                    if (yearName && /^\d{4}$/.test(yearName)) {
                      applyQuickFilter({
                        year: applied.year === yearName ? "" : yearName,
                      });
                    }
                  }}
                />
                <Bar
                  dataKey="replaced"
                  name="Đã thay thế"
                  stackId="year"
                  fill="#64748b"
                  maxBarSize={42}
                />
                <Bar
                  dataKey="revoked"
                  name="Đã thu hồi"
                  stackId="year"
                  fill="#ef4444"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={42}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      );
    }

    if (key === "byMajor") {
      const topRows = rows.slice(0, 10);
      return (
        <div className={styles.reportChartBox}>
          <div className={styles.chartHintBar}>
            <span>Bấm vào thanh ngành để lọc chi tiết</span>
            {rows.length > 10 && <Tag color="blue">Top 10 / {rows.length} ngành</Tag>}
          </div>
          <div
            style={{
              width: "100%",
              height: Math.max(220, topRows.length * 36),
            }}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={topRows}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 4, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  horizontal={false}
                  stroke="#edf2f7"
                />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={156}
                  tick={{ fontSize: 12, fill: "#334155" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: 10,
                    border: "1px solid #e2e8f0",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar
                  dataKey="active"
                  name="Đang hiệu lực"
                  stackId="major"
                  fill="#0057d9"
                  barSize={18}
                  cursor="pointer"
                  onClick={(entry) => {
                    const majorName = (entry as { name?: string })?.name;
                    if (majorName) {
                      applyQuickFilter({
                        major: applied.major === majorName ? "" : majorName,
                      });
                    }
                  }}
                />
                <Bar
                  dataKey="replaced"
                  name="Đã thay thế"
                  stackId="major"
                  fill="#94a3b8"
                  barSize={18}
                />
                <Bar
                  dataKey="revoked"
                  name="Đã thu hồi"
                  stackId="major"
                  fill="#ef4444"
                  radius={[0, 6, 6, 0]}
                  barSize={18}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      );
    }

    if (key === "byGrade") {
      return (
        <div className={styles.reportChartBox}>
          <div className={styles.chartHintBar}>
            <span>Bấm vào xếp loại để lọc nhanh</span>
          </div>
          <Row gutter={[16, 16]} align="middle">
            <Col xs={24} md={10}>
              <div className={styles.donutWrap}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={rows}
                      dataKey="total"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={88}
                      paddingAngle={3}
                      cursor="pointer"
                      onClick={(entry) => {
                        const gradeName = (entry as { name?: string })?.name;
                        if (gradeName && reportGrades.includes(gradeName)) {
                          applyQuickFilter({
                            grade: applied.grade === gradeName ? "" : gradeName,
                          });
                        }
                      }}
                    >
                      {rows.map((entry) => (
                        <Cell
                          key={entry.name}
                          fill={GRADE_COLORS[entry.name] || "#0284c7"}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        borderRadius: 10,
                        border: "1px solid #e2e8f0",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className={styles.donutCenter}>
                  <span className={styles.donutCenterNum}>
                    {totalCount.toLocaleString("vi-VN")}
                  </span>
                  <span className={styles.donutCenterLabel}>Xếp loại</span>
                </div>
              </div>
            </Col>
            <Col xs={24} md={14}>
              <div style={{ width: "100%", height: 220 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={rows}
                    layout="vertical"
                    margin={{ top: 4, right: 20, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      horizontal={false}
                      stroke="#edf2f7"
                    />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={{ fontSize: 12, fill: "#64748b" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={116}
                      tick={{ fontSize: 12, fill: "#334155" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        borderRadius: 10,
                        border: "1px solid #e2e8f0",
                      }}
                    />
                    <Bar
                      dataKey="total"
                      name="Văn bằng"
                      radius={[0, 8, 8, 0]}
                      barSize={20}
                      cursor="pointer"
                      onClick={(entry) => {
                        const gradeName = (entry as { name?: string })?.name;
                        if (gradeName && reportGrades.includes(gradeName)) {
                          applyQuickFilter({
                            grade: applied.grade === gradeName ? "" : gradeName,
                          });
                        }
                      }}
                    >
                      {rows.map((entry) => (
                        <Cell
                          key={entry.name}
                          fill={GRADE_COLORS[entry.name] || "#0284c7"}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Col>
          </Row>
        </div>
      );
    }

    const statusRows = rows.map((row) => ({
      ...row,
      displayName: reportStatuses[row.name] || row.name,
      color: STATUS_COLORS[row.name] || "#0057d9",
    }));

    return (
      <div className={styles.reportChartBox}>
        <Row gutter={[16, 16]} align="middle">
          <Col xs={24} md={10}>
            <div className={styles.donutWrap}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusRows}
                    dataKey="total"
                    nameKey="displayName"
                    cx="50%"
                    cy="50%"
                    innerRadius={58}
                    outerRadius={88}
                    paddingAngle={3}
                  >
                    {statusRows.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      borderRadius: 10,
                      border: "1px solid #e2e8f0",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className={styles.donutCenter}>
                <span className={styles.donutCenterNum}>
                  {totalCount.toLocaleString("vi-VN")}
                </span>
                <span className={styles.donutCenterLabel}>Trạng thái</span>
              </div>
            </div>
          </Col>
          <Col xs={24} md={14}>
            <div className={styles.legendGrid}>
              {statusRows.map((row) => (
                <div key={row.name} className={styles.legendItem}>
                  <span className={styles.legendLeft}>
                    <span
                      className={styles.legendDot}
                      style={{ background: row.color }}
                    />
                    <span>{row.displayName}</span>
                  </span>
                  <span className={styles.legendCount}>
                    {row.total} ({pctOf(row.total)}%)
                  </span>
                </div>
              ))}
            </div>
          </Col>
        </Row>
      </div>
    );
  }

  const groups: {
    key: keyof Pick<
      ReportOverview,
      "byYear" | "byMajor" | "byGrade" | "byStatus"
    >;
    label: string;
  }[] = [
    { key: "byYear", label: "Theo năm" },
    { key: "byMajor", label: "Theo ngành" },
    { key: "byGrade", label: "Theo xếp loại" },
    { key: "byStatus", label: "Theo trạng thái" },
  ];

  const busy = loading || !!exporting;

  return (
    <Card
      className={styles.chartCard}
      style={{ marginBottom: 24 }}
      title={
        <div className={styles.reportHeader}>
          <div className={styles.cardTitleRow}>
            <span className={styles.cardTitleIcon}>
              <PieChartOutlined />
            </span>
            <span>Báo cáo thống kê</span>
          </div>
          {report && (
            <Tag color="blue" style={{ margin: 0, fontWeight: 500 }}>
              {report.filters}
            </Tag>
          )}
        </div>
      }
      extra={
        <Segmented<ViewMode>
          size="small"
          value={viewMode}
          onChange={setViewMode}
          options={[
            { value: "both", icon: <BarChartOutlined />, label: "Trực quan" },
            { value: "chart", icon: <PieChartOutlined />, label: "Biểu đồ" },
            { value: "table", icon: <TableOutlined />, label: "Bảng" },
          ]}
        />
      }
    >
      {/* 1-Click Visual Filter Studio */}
      <form
        className={styles.filterStudio}
        onSubmit={(event) => {
          event.preventDefault();
          void load(filters);
        }}
      >
        <div className={styles.chipRow}>
          <span className={styles.chipGroupLabel}>Trạng thái:</span>
          <button
            type="button"
            disabled={busy}
            className={
              !filters.status ? styles.filterChipActive : styles.filterChip
            }
            onClick={() => applyQuickFilter({ status: "" })}
          >
            Tất cả
          </button>
          {Object.entries(reportStatuses).map(([value, label]) => (
            <button
              key={value}
              type="button"
              disabled={busy}
              className={
                filters.status === value
                  ? styles.filterChipActive
                  : styles.filterChip
              }
              onClick={() =>
                applyQuickFilter({
                  status: filters.status === value ? "" : value,
                })
              }
            >
              <span
                className={styles.legendDot}
                style={{
                  background:
                    filters.status === value
                      ? "#ffffff"
                      : STATUS_COLORS[value] || "#0057d9",
                }}
              />
              {label}
            </button>
          ))}
        </div>

        <div className={styles.chipRow}>
          <span className={styles.chipGroupLabel}>Thời gian:</span>
          {(
            [
              ["all", "Toàn bộ"],
              ["month", "Tháng này"],
              ["quarter", "Quý này"],
              ["year", "Năm nay"],
            ] as [TimePreset, string][]
          ).map(([preset, label]) => (
            <button
              key={preset}
              type="button"
              disabled={busy}
              className={
                timePreset === preset
                  ? styles.filterChipActive
                  : styles.filterChip
              }
              onClick={() => applyTimePreset(preset)}
            >
              {label}
            </button>
          ))}

          {!!availableYears.length && (
            <>
              <span
                className={styles.chipGroupLabel}
                style={{ marginLeft: 8 }}
              >
                Năm TN:
              </span>
              {availableYears.map((year) => (
                <button
                  key={year}
                  type="button"
                  disabled={busy}
                  className={
                    filters.year === year
                      ? styles.filterChipActive
                      : styles.filterChip
                  }
                  onClick={() =>
                    applyQuickFilter({
                      year: filters.year === year ? "" : year,
                    })
                  }
                >
                  {year}
                </button>
              ))}
            </>
          )}
        </div>

        <div className={styles.chipRow}>
          <span className={styles.chipGroupLabel}>Xếp loại:</span>
          <button
            type="button"
            disabled={busy}
            className={
              !filters.grade ? styles.filterChipActive : styles.filterChip
            }
            onClick={() => applyQuickFilter({ grade: "" })}
          >
            Tất cả
          </button>
          {reportGrades.map((grade) => (
            <button
              key={grade}
              type="button"
              disabled={busy}
              className={
                filters.grade === grade
                  ? styles.filterChipActive
                  : styles.filterChip
              }
              onClick={() =>
                applyQuickFilter({
                  grade: filters.grade === grade ? "" : grade,
                })
              }
            >
              {grade}
            </button>
          ))}
        </div>

        <div className={styles.compactControls}>
          <Select
            aria-label="Ngành đào tạo báo cáo"
            className={styles.compactControl}
            showSearch
            allowClear
            disabled={busy}
            optionFilterProp="label"
            placeholder="Chọn ngành đào tạo"
            value={filters.major || undefined}
            options={majorOptions}
            onChange={(value) => applyQuickFilter({ major: value || "" })}
          />
          <Select
            aria-label="Đợt cấp văn bằng báo cáo"
            className={styles.compactControl}
            showSearch
            allowClear
            disabled={busy}
            optionFilterProp="label"
            placeholder="Chọn đợt cấp"
            value={filters.batchId || undefined}
            options={batchOptions}
            onChange={(value) => applyQuickFilter({ batchId: value || "" })}
          />
          <InputNumber
            aria-label="Năm tốt nghiệp báo cáo"
            className={styles.compactYear}
            min={1900}
            max={2200}
            precision={0}
            disabled={busy}
            placeholder="Năm khác..."
            value={filters.year ? Number(filters.year) : null}
            onChange={(value) =>
              setFilters({
                ...filters,
                year: value == null ? "" : String(value),
              })
            }
          />
          <Button
            type="default"
            icon={<CalendarOutlined />}
            disabled={busy}
            onClick={() => setShowCustomDates((prev) => !prev)}
          >
            {showCustomDates ? "Ẩn ngày" : "Khoảng ngày"}
          </Button>
          <Button
            type="primary"
            htmlType="submit"
            icon={<SearchOutlined />}
            loading={loading}
          >
            Xem báo cáo
          </Button>
          {hasActiveFilters && (
            <Button
              icon={<ClearOutlined />}
              disabled={busy}
              onClick={clearAll}
            >
              Xóa lọc
            </Button>
          )}
        </div>

        {showCustomDates && (
          <div className={styles.dateDrawer}>
            <span className={styles.chipGroupLabel}>
              <FilterOutlined /> Từ ngày:
            </span>
            <Input
              aria-label="Ngày cấp từ báo cáo"
              type="date"
              disabled={busy}
              style={{ width: 160 }}
              value={filters.issuedFrom}
              onChange={(event) => {
                setTimePreset("all");
                setFilters({ ...filters, issuedFrom: event.target.value });
              }}
            />
            <span className={styles.chipGroupLabel}>Đến ngày:</span>
            <Input
              aria-label="Ngày cấp đến báo cáo"
              type="date"
              disabled={busy}
              style={{ width: 160 }}
              value={filters.issuedTo}
              onChange={(event) => {
                setTimePreset("all");
                setFilters({ ...filters, issuedTo: event.target.value });
              }}
            />
          </div>
        )}
      </form>

      {error && (
        <Alert
          type="error"
          showIcon
          title="Chưa tải được báo cáo"
          description={error}
          className="mb-4"
        />
      )}

      {/* Visual Metric Summary Strip */}
      <Row gutter={[12, 12]} className="mb-4">
        {summaryCards.map((card) => (
          <Col xs={12} lg={6} key={card.key}>
            <div className={styles.reportMetricCard}>
              <div className={styles.reportMetricLabel}>{card.label}</div>
              <div className={styles.reportMetricRow}>
                <span
                  className={styles.reportMetricValue}
                  style={{ color: card.color }}
                >
                  {card.value != null
                    ? card.value.toLocaleString("vi-VN")
                    : "—"}
                </span>
                {report && card.key !== "total" && (
                  <span
                    className={styles.reportMetricPct}
                    style={{ background: card.bg, color: card.color }}
                  >
                    {card.pct}%
                  </span>
                )}
              </div>
              <div className={styles.kpiTrack} style={{ marginTop: 8 }}>
                <div
                  className={styles.kpiFill}
                  style={{ width: `${card.pct}%`, background: card.color }}
                />
              </div>
            </div>
          </Col>
        ))}
      </Row>

      {/* Compact Export Bar */}
      <div className={styles.exportStrip} style={{ marginBottom: 14 }}>
        <AntTooltip title="Xuất bảng tổng hợp thống kê dạng Excel">
          <Button
            size="small"
            icon={<FileExcelOutlined />}
            aria-label="Xuất báo cáo Excel"
            loading={exporting === "statistics-xlsx"}
            disabled={!report || busy}
            onClick={() => void exportFile("statistics", "xlsx")}
          >
            Excel thống kê
          </Button>
        </AntTooltip>
        <AntTooltip title="Xuất báo cáo thống kê dạng PDF">
          <Button
            size="small"
            icon={<FilePdfOutlined />}
            aria-label="Xuất báo cáo PDF"
            loading={exporting === "statistics-pdf"}
            disabled={!report || busy}
            onClick={() => void exportFile("statistics", "pdf")}
          >
            PDF thống kê
          </Button>
        </AntTooltip>
        <AntTooltip title="Xuất sổ gốc cấp phát văn bằng theo bộ lọc hiện tại">
          <Button
            size="small"
            type="primary"
            icon={<FileExcelOutlined />}
            aria-label="Xuất Sổ gốc lưu trữ Excel"
            loading={exporting === "register-xlsx"}
            disabled={!report || busy}
            onClick={() => void exportFile("register", "xlsx")}
          >
            Sổ gốc Excel
          </Button>
        </AntTooltip>
        <AntTooltip title="Xuất sổ gốc cấp phát văn bằng dạng PDF">
          <Button
            size="small"
            icon={<FilePdfOutlined />}
            aria-label="Xuất Sổ gốc lưu trữ PDF"
            loading={exporting === "register-pdf"}
            disabled={!report || busy}
            onClick={() => void exportFile("register", "pdf")}
          >
            Sổ gốc PDF
          </Button>
        </AntTooltip>
        <AntTooltip title="Tải toàn bộ file PDF đã ký số theo bộ lọc (.zip)">
          <Button
            size="small"
            icon={<FileZipOutlined />}
            aria-label="Tải gói PDF đã ký số ZIP"
            loading={exporting === "pdf-zip"}
            disabled={!report || busy}
            onClick={() => void exportPdfZip()}
          >
            Gói PDF (.zip)
          </Button>
        </AntTooltip>
      </div>

      {/* Chart-First Interactive Group Tabs */}
      <Tabs
        items={groups.map((group) => {
          const rows = report?.[group.key] || [];
          return {
            key: group.key,
            label: group.label,
            children: (
              <div>
                {viewMode !== "table" && renderGroupChart(group.key, rows)}
                {viewMode !== "chart" && (
                  <Table<ReportGroup>
                    rowKey="name"
                    size="small"
                    loading={loading}
                    columns={columns}
                    dataSource={rows}
                    scroll={{ x: 600 }}
                    pagination={{
                      pageSize: 8,
                      hideOnSinglePage: true,
                      showSizeChanger: true,
                    }}
                    locale={{
                      emptyText: error
                        ? "Chưa tải được dữ liệu"
                        : "Không có văn bằng phù hợp",
                    }}
                  />
                )}
              </div>
            ),
          };
        })}
      />
    </Card>
  );
}
