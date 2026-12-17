"use client";

import PageTitle from "@/components/PageTitle";
import ReportsPanel from "@/components/ReportsPanel";
import SystemHealthPkiPanel from "@/components/SystemHealthPkiPanel";
import styles from "@/components/DashboardAnalytics.module.css";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Progress,
  Row,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import {
  AreaChartOutlined,
  ArrowRightOutlined,
  AuditOutlined,
  BarChartOutlined,
  BlockOutlined,
  CalendarOutlined,
  FileTextOutlined,
  FolderOpenOutlined,
  FundProjectionScreenOutlined,
  LockOutlined,
  PieChartOutlined,
  ReloadOutlined,
  RiseOutlined,
  SafetyCertificateOutlined,
  SafetyOutlined,
  TeamOutlined,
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
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getWorkspace, type WorkspaceUser } from "@/lib/workspace-access";
import {
  dashboardBatchLink,
  dashboardTasks,
  dashboardTime,
  type DashboardIssued,
  type DashboardOverview,
} from "@/lib/dashboard";

const { Text } = Typography;

const diplomaStatuses: Record<string, { label: string; color: string }> = {
  ACTIVE: { label: "Đã phát hành", color: "green" },
  REVOKED: { label: "Đã thu hồi", color: "red" },
  SUPERSEDED: { label: "Đã thay thế", color: "default" },
};

const PIPELINE_COLORS = [
  "#ef4444",
  "#3b82f6",
  "#8b5cf6",
  "#06b6d4",
  "#f59e0b",
  "#10b981",
];

const SHORT_STAGE_LABELS: Record<string, string> = {
  "Dòng dữ liệu cần rà soát": "Cần rà soát",
  "Dòng sẵn sàng nhập": "Sẵn sàng nhập",
  "Hồ sơ cần tạo văn bằng": "Chờ tạo nháp",
  "Bản nháp cần hoàn thiện": "Hoàn thiện nháp",
  "Hồ sơ chờ duyệt": "Chờ duyệt ký",
  "Hồ sơ chờ blockchain": "Chờ blockchain",
};

const MAJOR_COLORS = [
  "#0057d9",
  "#1d70eb",
  "#0284c7",
  "#0ea5e9",
  "#0d9488",
  "#10b981",
  "#6366f1",
  "#8b5cf6",
  "#f59e0b",
  "#64748b",
];

function compactFileName(name: string) {
  const clean = name.replace(/\.xlsx?$/i, "");
  return clean.length > 22 ? clean.slice(0, 21) + "…" : clean;
}

export default function DashboardClient({
  user,
  initialOverview,
  loadError,
}: {
  user: WorkspaceUser;
  initialOverview: DashboardOverview | null;
  loadError: boolean;
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [aiSummary, setAiSummary] = useState<{
    healthScore: number;
    healthStatus: string;
    critical: number;
    high: number;
    openTotal: number;
    affectedDiplomas: number;
  } | null>(null);
  const [adminSecurity, setAdminSecurity] = useState<{
    failedLogins: number;
    rateLimitedRequests: number;
    openAlerts: number;
  } | null>(null);
  const [adminReloadTick, setAdminReloadTick] = useState(0);

  const workspace = getWorkspace(user);
  const isAdmin = workspace.kind === "admin";
  const approver = workspace.kind === "approver";
  const data = initialOverview;
  const stats = data?.summary;
  const emptyText = data ? "Chưa có dữ liệu" : "Chưa tải được dữ liệu";

  useEffect(() => {
    let active = true;
    fetch("/api/integrity/anomalies?resolved=false&limit=10", {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (active && payload?.summary) {
          setAiSummary({
            healthScore: payload.summary.healthScore ?? 100,
            healthStatus: payload.summary.healthStatus ?? "HEALTHY",
            critical: payload.summary.critical ?? 0,
            high: payload.summary.high ?? 0,
            openTotal: payload.summary.openTotal ?? 0,
            affectedDiplomas: payload.summary.affectedDiplomas ?? 0,
          });
        }
      })
      .catch(() => {});
    if (isAdmin) {
      fetch("/api/activity/security", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((payload) => {
          if (active && payload) {
            const openAlerts = Array.isArray(payload.alerts)
              ? payload.alerts.filter(
                  (a: { status?: string }) =>
                    !a.status ||
                    a.status === "OPEN" ||
                    a.status === "ACKNOWLEDGED",
                ).length
              : 0;
            setAdminSecurity({
              failedLogins: payload.failedLogins ?? 0,
              rateLimitedRequests: payload.rateLimitedRequests ?? 0,
              openAlerts,
            });
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [isAdmin, adminReloadTick]);

  if (isAdmin) {
    const adminModules = [
      {
        href: "/users",
        title: "Tài khoản & Phân quyền",
        desc: "Cấp phát tài khoản cán bộ, khóa/mở khóa, quản lý phiên đăng nhập và tách biệt nhiệm vụ.",
        color: "#722ed1",
        bg: "#f3e8ff",
        icon: <UserSwitchOutlined />,
      },
      {
        href: "/explorer",
        title: "Giám sát Blockchain",
        desc: "Theo dõi khối Hyperledger Fabric, hàng đợi đồng bộ Outbox và xử lý giao dịch treo.",
        color: "#0057d9",
        bg: "#eaf2ff",
        icon: <BlockOutlined />,
      },
      {
        href: "/activity",
        title: "Nhật ký & An ninh",
        desc: "Giám sát đăng nhập bất thường, thiết bị đang hoạt động và xuất nhật ký kiểm toán CSV.",
        color: "#0284c7",
        bg: "#e0f2fe",
        icon: <AuditOutlined />,
      },
      {
        href: "/anomalies",
        title: "Hậu kiểm & Toàn vẹn",
        desc: "Đối chiếu chống sửa lén PostgreSQL–Fabric, cảnh báo hành vi và hạn chứng thư số PKI.",
        color: "#10b981",
        bg: "#ecfdf5",
        icon: <SafetyOutlined />,
      },
    ];

    const securityCards = [
      {
        label: "Điểm toàn vẹn hệ thống",
        value: aiSummary ? `${aiSummary.healthScore}/100` : "—",
        sub:
          aiSummary && aiSummary.openTotal > 0
            ? `${aiSummary.openTotal} cảnh báo hậu kiểm đang mở`
            : "Đồng bộ DB–Fabric ổn định",
        pct: aiSummary?.healthScore ?? 100,
        color:
          (aiSummary?.healthScore ?? 100) >= 85
            ? "#10b981"
            : (aiSummary?.healthScore ?? 100) >= 65
              ? "#f59e0b"
              : "#ef4444",
        bg: "#ecfdf5",
        icon: <SafetyCertificateOutlined />,
      },
      {
        label: "Cảnh báo mức cao / nghiêm trọng",
        value: aiSummary
          ? (aiSummary.critical + aiSummary.high).toLocaleString("vi-VN")
          : "—",
        sub: aiSummary
          ? `${aiSummary.critical} Critical · ${aiSummary.high} High`
          : "Đang tải hậu kiểm",
        pct:
          aiSummary && aiSummary.critical + aiSummary.high > 0
            ? Math.min(100, (aiSummary.critical + aiSummary.high) * 20)
            : 0,
        color:
          aiSummary && aiSummary.critical > 0
            ? "#ef4444"
            : aiSummary && aiSummary.high > 0
              ? "#f59e0b"
              : "#10b981",
        bg:
          aiSummary && aiSummary.critical + aiSummary.high > 0
            ? "#fef2f2"
            : "#ecfdf5",
        icon: <WarningOutlined />,
      },
      {
        label: "Đăng nhập thất bại (24 giờ)",
        value: adminSecurity
          ? adminSecurity.failedLogins.toLocaleString("vi-VN")
          : "—",
        sub: adminSecurity
          ? `${adminSecurity.openAlerts} cảnh báo dò mật khẩu đang mở`
          : "Đang tải an ninh",
        pct: adminSecurity
          ? Math.min(100, adminSecurity.failedLogins * 10)
          : 0,
        color:
          adminSecurity && adminSecurity.openAlerts > 0 ? "#ef4444" : "#0057d9",
        bg: "#eaf2ff",
        icon: <LockOutlined />,
      },
      {
        label: "Yêu cầu bị chặn tần suất (24 giờ)",
        value: adminSecurity
          ? adminSecurity.rateLimitedRequests.toLocaleString("vi-VN")
          : "—",
        sub: "Bảo vệ chống quét tự động (Rate Limit)",
        pct: adminSecurity
          ? Math.min(100, adminSecurity.rateLimitedRequests * 15)
          : 0,
        color: "#722ed1",
        bg: "#f3e8ff",
        icon: <SafetyOutlined />,
      },
    ];

    return (
      <div className="workspace-page">
        <div className={styles.heroBar}>
          <div>
            <PageTitle>Tổng quan quản trị hệ thống</PageTitle>
            <div className={styles.heroMeta}>
              <span className={styles.liveDot} aria-hidden="true" />
              <span>
                Giám sát hạ tầng, tài khoản, an ninh & Blockchain · Tách biệt dữ
                liệu học vụ (ISO/IEC 27001)
              </span>
            </div>
          </div>
          <Button
            type="primary"
            ghost
            icon={<ReloadOutlined />}
            loading={refreshing}
            onClick={() => {
              setAdminReloadTick((v) => v + 1);
              startRefresh(() => router.refresh());
            }}
          >
            Làm mới
          </Button>
        </div>

        <Row gutter={[16, 16]} className="mb-5">
          {securityCards.map((item) => (
            <Col xs={24} sm={12} xl={6} key={item.label}>
              <Card
                className={styles.kpiCard}
                styles={{ body: { padding: 18 } }}
              >
                <div className={styles.kpiTop}>
                  <div>
                    <span className={styles.kpiLabel}>{item.label}</span>
                    <div className={styles.kpiValue}>{item.value}</div>
                  </div>
                  <span
                    className={styles.kpiIcon}
                    style={{ background: item.bg, color: item.color }}
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                </div>
                <div className={styles.kpiFooter}>
                  <div className={styles.kpiTrack}>
                    <div
                      className={styles.kpiFill}
                      style={{ width: `${item.pct}%`, background: item.color }}
                    />
                  </div>
                  <span className={styles.kpiSub}>{item.sub}</span>
                </div>
              </Card>
            </Col>
          ))}
        </Row>

        <SystemHealthPkiPanel isAdmin key={adminReloadTick} />

        <Row gutter={[16, 16]} className="mb-5">
          {adminModules.map((mod) => (
            <Col xs={24} sm={12} xl={6} key={mod.href}>
              <Link href={mod.href} style={{ display: "block", height: "100%" }}>
                <Card
                  hoverable
                  className={styles.chartCard}
                  style={{ height: "100%" }}
                  styles={{ body: { padding: 18 } }}
                >
                  <Space
                    direction="vertical"
                    size={10}
                    style={{ width: "100%" }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <span
                        className={styles.kpiIcon}
                        style={{ background: mod.bg, color: mod.color }}
                      >
                        {mod.icon}
                      </span>
                      <ArrowRightOutlined style={{ color: "#94a3b8" }} />
                    </div>
                    <Text strong style={{ fontSize: 15 }}>
                      {mod.title}
                    </Text>
                    <Text
                      type="secondary"
                      style={{ fontSize: 12.5, lineHeight: 1.5 }}
                    >
                      {mod.desc}
                    </Text>
                  </Space>
                </Card>
              </Link>
            </Col>
          ))}
        </Row>
      </div>
    );
  }

  const totalRecords = stats?.totalRecords ?? 0;
  const registered = stats?.registered ?? 0;
  const activeCount = stats?.active ?? 0;
  const registeredPct =
    totalRecords > 0 ? Math.min(100, Math.round((registered / totalRecords) * 100)) : 0;
  const activePct =
    registered > 0 ? Math.min(100, Math.round((activeCount / registered) * 100)) : 0;
  const monthlyPct =
    registered > 0
      ? Math.min(100, Math.round(((stats?.registeredThisMonth ?? 0) / registered) * 100))
      : 0;
  const studentCoverage =
    (stats?.students ?? 0) > 0
      ? Math.min(100, Math.round((registered / (stats?.students || 1)) * 100))
      : 0;

  const kpiCards = [
    {
      label: "Hồ sơ văn bằng",
      value: stats?.totalRecords,
      sub: stats ? `${registeredPct}% đã vào sổ` : "Chưa tải",
      pct: registeredPct,
      color: "#0057d9",
      bg: "#eaf2ff",
      icon: <FileTextOutlined />,
    },
    {
      label: "Văn bằng trong sổ",
      value: stats?.registered,
      sub: stats ? `${activePct}% hiệu lực` : "Chưa tải",
      pct: activePct,
      color: "#10b981",
      bg: "#ecfdf5",
      icon: <SafetyCertificateOutlined />,
    },
    {
      label: "Ghi nhận tháng này",
      value: stats?.registeredThisMonth,
      sub: stats ? `${monthlyPct}% tổng sổ` : "Chưa tải",
      pct: monthlyPct,
      color: "#7c3aed",
      bg: "#f3e8ff",
      icon: <RiseOutlined />,
    },
    {
      label: "Sinh viên",
      value: stats?.students,
      sub: stats ? `${studentCoverage}% đã cấp` : "Chưa tải",
      pct: studentCoverage,
      color: "#0284c7",
      bg: "#e0f2fe",
      icon: <TeamOutlined />,
    },
  ];

  const statusDistribution = stats
    ? [
        { name: "Đang hiệu lực", value: stats.active, color: "#10b981" },
        { name: "Hồ sơ nháp", value: stats.draftRecords, color: "#3b82f6" },
        {
          name: "Chờ blockchain",
          value: stats.pendingAnchoring,
          color: "#f59e0b",
        },
        { name: "Đã thay thế", value: stats.replaced, color: "#64748b" },
        { name: "Đã thu hồi", value: stats.revoked, color: "#ef4444" },
      ]
    : [];
  const donutData = statusDistribution.filter((item) => item.value > 0);
  const donutTotal = statusDistribution.reduce((sum, item) => sum + item.value, 0);

  const tasks = dashboardTasks(data, approver);
  const pipelineChartData = tasks.map((task, idx) => ({
    shortName: SHORT_STAGE_LABELS[task.label] || task.label,
    fullName: task.label,
    value: task.value ?? 0,
    href: task.href,
    color: PIPELINE_COLORS[idx % PIPELINE_COLORS.length],
  }));

  const yearChartData = [...(data?.byYear || [])].sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  const batchChartData = (data?.imports.batches || []).slice(0, 8).map((batch) => ({
    id: batch.id,
    name: compactFileName(batch.fileName),
    fullName: batch.fileName,
    needsReview: batch.needsReview,
    ready: batch.ready,
    graduationOnly: batch.graduationOnly,
    prepare: batch.prepare,
    href: dashboardBatchLink(batch),
  }));

  const exceptionItems = [
    ...(approver
      ? [
          {
            label: "Thay thế đang soạn",
            value: stats?.replacementDrafts,
            color: "#3b82f6",
            href: "/pending?view=replacements",
          },
          {
            label: "Thay thế chờ duyệt",
            value: stats?.replacementRequested,
            color: "#f59e0b",
            href: "/pending?view=replacements&stage=REQUESTED",
          },
          {
            label: "Thay thế từ chối",
            value: stats?.replacementRejected,
            color: "#ef4444",
            href: "/pending?view=replacements&stage=REJECTED",
          },
          {
            label: "Đang bổ sung",
            value: stats?.reopenedDrafts,
            color: "#0ea5e9",
            href: "/pending?view=rejected&stage=DRAFT",
          },
        ]
      : []),
    {
      label: "Hồ sơ từ chối",
      value: stats?.rejectedRecords,
      color: "#f97316",
      href: approver ? "/pending?view=rejected" : undefined,
    },
  ];

  return (
    <div className="workspace-page">
      <div className={styles.heroBar}>
        <div>
          <PageTitle>Tổng quan</PageTitle>
          <div className={styles.heroMeta}>
            <span className={styles.liveDot} aria-hidden="true" />
            <span>Cập nhật: {dashboardTime(data?.generatedAt)}</span>
          </div>
        </div>
        <Button
          type="primary"
          ghost
          icon={<ReloadOutlined />}
          loading={refreshing}
          onClick={() => startRefresh(() => router.refresh())}
        >
          Làm mới
        </Button>
      </div>

      {loadError && (
        <Alert
          type="error"
          showIcon
          className="mb-5"
          title="Chưa tải được số liệu tổng quan"
          description="Nhấn Làm mới để thử kết nối lại."
        />
      )}

      {!!stats?.failedTransactions && (
        <Alert
          type="warning"
          showIcon
          className="mb-5"
          title={`${stats.failedTransactions} giao dịch blockchain lỗi đồng bộ`}
          action={
            <Link href="/explorer">
              <Button size="small" type="primary" ghost>
                Kiểm tra
              </Button>
            </Link>
          }
        />
      )}

      {/* Row 1: Visual KPI Cards */}
      <Row gutter={[16, 16]} className="mb-5">
        {kpiCards.map((item) => (
          <Col xs={24} sm={12} xl={6} key={item.label}>
            <Card className={styles.kpiCard} styles={{ body: { padding: 18 } }}>
              <div className={styles.kpiTop}>
                <div>
                  <span className={styles.kpiLabel}>{item.label}</span>
                  <div className={styles.kpiValue}>
                    {item.value != null
                      ? item.value.toLocaleString("vi-VN")
                      : "—"}
                  </div>
                </div>
                <span
                  className={styles.kpiIcon}
                  style={{ background: item.bg, color: item.color }}
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
              </div>
              <div className={styles.kpiFooter}>
                <div className={styles.kpiTrack}>
                  <div
                    className={styles.kpiFill}
                    style={{ width: `${item.pct}%`, background: item.color }}
                  />
                </div>
                <span className={styles.kpiSub}>{item.sub}</span>
              </div>
            </Card>
          </Col>
        ))}
      </Row>

      {/* Compact AI Risk Gauge Banner */}
      {aiSummary && (
        <Card
          className="mb-5"
          size="small"
          style={{
            borderRadius: 14,
            borderColor:
              aiSummary.critical > 0
                ? "#ffa39e"
                : aiSummary.high > 0
                  ? "#ffd591"
                  : "#b7eb8f",
            background:
              aiSummary.critical > 0
                ? "#fff1f0"
                : aiSummary.high > 0
                  ? "#fffbe6"
                  : "#f6ffed",
          }}
        >
          <div className={styles.healthStrip}>
            <div className={styles.healthLeft}>
              <Progress
                type="circle"
                percent={aiSummary.healthScore}
                size={48}
                strokeColor={
                  aiSummary.healthScore >= 85
                    ? "#10b981"
                    : aiSummary.healthScore >= 65
                      ? "#f59e0b"
                      : "#ef4444"
                }
              />
              <div>
                <Space size={8} wrap>
                  {aiSummary.critical > 0 || aiSummary.high > 0 ? (
                    <WarningOutlined style={{ color: "#cf1322" }} />
                  ) : (
                    <SafetyCertificateOutlined style={{ color: "#15803d" }} />
                  )}
                  <Text strong>An toàn vận hành</Text>
                  {aiSummary.critical > 0 && (
                    <Tag color="red">{aiSummary.critical} Critical</Tag>
                  )}
                  {aiSummary.high > 0 && (
                    <Tag color="volcano">{aiSummary.high} High</Tag>
                  )}
                  {aiSummary.openTotal > 0 ? (
                    <Tag color="gold">
                      {aiSummary.openTotal} cảnh báo / {aiSummary.affectedDiplomas} hồ sơ
                    </Tag>
                  ) : (
                    <Tag color="green">Ổn định · 0 cảnh báo</Tag>
                  )}
                </Space>
              </div>
            </div>
            <Link href="/anomalies">
              <Button
                size="small"
                type={
                  aiSummary.critical > 0 || aiSummary.high > 0
                    ? "primary"
                    : "default"
                }
                danger={aiSummary.critical > 0}
                icon={<ArrowRightOutlined />}
              >
                Hậu kiểm & Cảnh báo
              </Button>
            </Link>
          </div>
        </Card>
      )}

      {/* Row 2: Area Trend Chart + Status Donut Chart */}
      <Row gutter={[16, 16]} className="mb-5">
        <Col xs={24} lg={14}>
          <Card
            className={styles.chartCard}
            title={
              <div className={styles.cardTitleRow}>
                <span className={styles.cardTitleIcon}>
                  <AreaChartOutlined />
                </span>
                <span>Xu hướng phát hành (6 tháng)</span>
              </div>
            }
            extra={
              !!stats?.undatedRegistrations && (
                <Tag color="default">
                  +{stats.undatedRegistrations} chưa có ngày
                </Tag>
              )
            }
          >
            {data?.byMonth.length ? (
              <div style={{ width: "100%", height: 270 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={data.byMonth}
                    margin={{ top: 10, right: 16, left: -12, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="dashTrendFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0068ff" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#0068ff" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#edf2f7" />
                    <XAxis
                      dataKey="month"
                      tick={{ fontSize: 12, fill: "#64748b" }}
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
                        boxShadow: "0 8px 24px rgba(15,35,66,0.1)",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      name="Văn bằng phát hành"
                      stroke="#0057d9"
                      strokeWidth={2.5}
                      fill="url(#dashTrendFill)"
                      dot={{ r: 4, fill: "#0057d9", strokeWidth: 2, stroke: "#ffffff" }}
                      activeDot={{ r: 6 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <Empty description={emptyText} />
            )}
          </Card>
        </Col>

        <Col xs={24} lg={10}>
          <Card
            className={styles.chartCard}
            title={
              <div className={styles.cardTitleRow}>
                <span className={styles.cardTitleIcon}>
                  <PieChartOutlined />
                </span>
                <span>Cơ cấu trạng thái văn bằng</span>
              </div>
            }
          >
            {donutData.length ? (
              <>
                <div className={styles.donutWrap}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={donutData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={62}
                        outerRadius={92}
                        paddingAngle={3}
                      >
                        {donutData.map((entry) => (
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
                      {donutTotal.toLocaleString("vi-VN")}
                    </span>
                    <span className={styles.donutCenterLabel}>Tổng bản ghi</span>
                  </div>
                </div>
                <div className={styles.legendGrid}>
                  {statusDistribution.map((item) => (
                    <div key={item.name} className={styles.legendItem}>
                      <span className={styles.legendLeft}>
                        <span
                          className={styles.legendDot}
                          style={{ background: item.color }}
                        />
                        <span>{item.name}</span>
                      </span>
                      <span className={styles.legendCount}>{item.value}</span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <Empty description={emptyText} />
            )}
          </Card>
        </Col>
      </Row>

      {/* Row 3: Pipeline Chart (replaces text task cards) + By-Year Column Chart (replaces year table) */}
      <Row gutter={[16, 16]} className="mb-5">
        <Col xs={24} lg={13}>
          <Card
            className={styles.chartCard}
            title={
              <div className={styles.cardTitleRow}>
                <span className={styles.cardTitleIcon}>
                  <FundProjectionScreenOutlined />
                </span>
                <span>
                  {approver ? "Tiến độ xử lý hồ sơ" : "Theo dõi phát hành"}
                </span>
              </div>
            }
            extra={
              <Text type="secondary" style={{ fontSize: 12 }}>
                Bấm từng bước để xử lý
              </Text>
            }
          >
            {data ? (
              <>
                <div
                  style={{
                    width: "100%",
                    height: Math.max(170, pipelineChartData.length * 36),
                  }}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={pipelineChartData}
                      layout="vertical"
                      margin={{ top: 4, right: 24, left: 4, bottom: 4 }}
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
                        dataKey="shortName"
                        width={118}
                        tick={{ fontSize: 12, fill: "#334155" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        formatter={(val) => [val, "Số lượng"]}
                        labelFormatter={(_, payload) =>
                          payload?.[0]?.payload?.fullName || ""
                        }
                        contentStyle={{
                          borderRadius: 10,
                          border: "1px solid #e2e8f0",
                        }}
                      />
                      <Bar
                        dataKey="value"
                        radius={[0, 8, 8, 0]}
                        barSize={20}
                        cursor="pointer"
                        onClick={(entry) => {
                          const target = (entry as { href?: string })?.href;
                          if (target) router.push(target);
                        }}
                      >
                        {pipelineChartData.map((item) => (
                          <Cell key={item.shortName} fill={item.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className={styles.stageGrid}>
                  {pipelineChartData.map((stage) => (
                    <Link
                      key={stage.shortName}
                      href={stage.href}
                      className={styles.stageChip}
                    >
                      <span className={styles.stageChipLabel}>
                        <span
                          className={styles.legendDot}
                          style={{ background: stage.color }}
                        />
                        <span>{stage.shortName}</span>
                      </span>
                      <span className={styles.stageChipValue}>
                        {stage.value}
                      </span>
                    </Link>
                  ))}
                </div>

                <div className={styles.exceptionStrip}>
                  {exceptionItems.map((item) =>
                    item.href ? (
                      <Link
                        key={item.label}
                        href={item.href}
                        className={styles.exceptionPill}
                      >
                        <span
                          className={styles.legendDot}
                          style={{ background: item.color }}
                        />
                        <span>{item.label}:</span>
                        <strong>{item.value ?? "—"}</strong>
                      </Link>
                    ) : (
                      <span key={item.label} className={styles.exceptionPill}>
                        <span
                          className={styles.legendDot}
                          style={{ background: item.color }}
                        />
                        <span>{item.label}:</span>
                        <strong>{item.value ?? "—"}</strong>
                      </span>
                    ),
                  )}
                </div>
              </>
            ) : (
              <Empty description={emptyText} />
            )}
          </Card>
        </Col>

        <Col xs={24} lg={11}>
          <Card
            className={styles.chartCard}
            title={
              <div className={styles.cardTitleRow}>
                <span className={styles.cardTitleIcon}>
                  <CalendarOutlined />
                </span>
                <span>Văn bằng theo năm tốt nghiệp</span>
              </div>
            }
          >
            {yearChartData.length ? (
              <div style={{ width: "100%", height: 280 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={yearChartData}
                    margin={{ top: 10, right: 12, left: -12, bottom: 4 }}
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
                    <Bar
                      dataKey="value"
                      name="Văn bằng"
                      fill="#0057d9"
                      radius={[8, 8, 0, 0]}
                      maxBarSize={44}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <Empty description={emptyText} />
            )}
          </Card>
        </Col>
      </Row>

      {/* Row 4: By Major Chart + Stacked Batch Bottleneck Chart */}
      <Row gutter={[16, 16]} className="mb-5">
        <Col xs={24} lg={approver && batchChartData.length ? 13 : 24}>
          <Card
            className={styles.chartCard}
            title={
              <div className={styles.cardTitleRow}>
                <span className={styles.cardTitleIcon}>
                  <BarChartOutlined />
                </span>
                <span>Phân bổ theo ngành đào tạo</span>
              </div>
            }
            extra={
              !!data &&
              data.byMajor.length > 10 && (
                <Tag color="blue">Top 10 ngành</Tag>
              )
            }
          >
            {data?.byMajor.length ? (
              <div
                style={{
                  width: "100%",
                  height: Math.max(240, Math.min(data.byMajor.length, 10) * 36),
                }}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.byMajor.slice(0, 10)}
                    layout="vertical"
                    margin={{ top: 4, right: 24, left: 4, bottom: 4 }}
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
                      width={150}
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
                      dataKey="value"
                      name="Văn bằng"
                      radius={[0, 8, 8, 0]}
                      barSize={20}
                    >
                      {data.byMajor.slice(0, 10).map((entry, idx) => (
                        <Cell
                          key={entry.name}
                          fill={MAJOR_COLORS[idx % MAJOR_COLORS.length]}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <Empty description={emptyText} />
            )}
          </Card>
        </Col>

        {approver && !!batchChartData.length && (
          <Col xs={24} lg={11}>
            <Card
              className={styles.chartCard}
              title={
                <div className={styles.cardTitleRow}>
                  <span className={styles.cardTitleIcon}>
                    <FolderOpenOutlined />
                  </span>
                  <span>Đợt nhập hồ sơ cần xử lý</span>
                </div>
              }
              extra={<Link href="/import">Tất cả đợt</Link>}
            >
              <div
                style={{
                  width: "100%",
                  height: Math.max(220, batchChartData.length * 42),
                }}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={batchChartData}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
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
                      width={126}
                      tick={{ fontSize: 11.5, fill: "#334155" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      labelFormatter={(_, payload) =>
                        payload?.[0]?.payload?.fullName || ""
                      }
                      contentStyle={{
                        borderRadius: 10,
                        border: "1px solid #e2e8f0",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="needsReview"
                      name="Rà soát"
                      stackId="batch"
                      fill="#ef4444"
                    />
                    <Bar
                      dataKey="ready"
                      name="Chờ nhập"
                      stackId="batch"
                      fill="#3b82f6"
                    />
                    <Bar
                      dataKey="graduationOnly"
                      name="Tạo nháp"
                      stackId="batch"
                      fill="#8b5cf6"
                    />
                    <Bar
                      dataKey="prepare"
                      name="Bản nháp"
                      stackId="batch"
                      fill="#f59e0b"
                      radius={[0, 6, 6, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className={styles.batchQuickList}>
                {batchChartData.map((batch) => (
                  <Link
                    key={batch.id}
                    href={batch.href}
                    className={styles.batchPill}
                    title={batch.fullName}
                  >
                    <span>{batch.name}</span>
                    <ArrowRightOutlined />
                  </Link>
                ))}
              </div>
            </Card>
          </Col>
        )}
      </Row>

      {/* Row 5: Interactive Visual Reports Studio */}
      <ReportsPanel />

      {/* Row 6: Compact Recent Ledger */}
      <Card
        className={styles.chartCard}
        style={{ marginBottom: 24 }}
        title="Văn bằng ghi nhận gần đây"
        extra={<Link href="/certificates">Mở sổ văn bằng →</Link>}
      >
        <Table<DashboardIssued>
          rowKey="id"
          size="small"
          dataSource={data?.recentIssued || []}
          pagination={false}
          scroll={{ x: 720 }}
          locale={{ emptyText }}
          columns={[
            {
              title: "Họ tên",
              dataIndex: "fullName",
              render: (value: string | null) => value || "—",
            },
            {
              title: "MSSV",
              dataIndex: "mssv",
              render: (value: string | null) => value || "—",
            },
            {
              title: "Số hiệu",
              dataIndex: "certificateNo",
              render: (value: string | null) =>
                value ? (
                  <Link
                    href={
                      "/certificates?" + new URLSearchParams({ search: value })
                    }
                  >
                    {value}
                  </Link>
                ) : (
                  "—"
                ),
            },
            {
              title: "Trạng thái",
              dataIndex: "status",
              render: (value: string) => {
                const status = diplomaStatuses[value];
                return (
                  <Tag color={status?.color}>{status?.label || value}</Tag>
                );
              },
            },
            {
              title: "Ghi nhận lúc",
              dataIndex: "committedAt",
              render: (value: string | null) => dashboardTime(value),
            },
          ]}
        />
      </Card>
    </div>
  );
}
