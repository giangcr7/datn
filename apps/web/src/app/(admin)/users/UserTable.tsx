// src/app/(admin)/users/UserTable.tsx
"use client";

import PageTitle from "@/components/PageTitle";

import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Drawer,
  Empty,
  Form,
  Input,
  Modal,
  Popconfirm,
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
  BankOutlined,
  CheckCircleOutlined,
  HistoryOutlined,
  KeyOutlined,
  LockOutlined,
  LogoutOutlined,
  PlusOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  UnlockOutlined,
  UserOutlined,
} from "@ant-design/icons";

const { Text } = Typography;

export interface AdminMembershipItem {
  id: string;
  role: "ADMIN" | "UNIVERSITY" | "STUDENT" | "EMPLOYER" | string;
  campusId: string;
  campusCode: string;
  campusName: string;
  isHeadquarters: boolean;
  canApproveDiplomas: boolean;
  active: boolean;
}

export interface AdminUserItem {
  id: string;
  email: string;
  displayName: string;
  active: boolean;
  mustChangePassword: boolean;
  studentCode: string | null;
  activeSessionsCount: number;
  createdAt: string;
  memberships: AdminMembershipItem[];
}

export interface AdminCampusItem {
  id: string;
  code: string;
  name: string;
  fabricMspId: string | null;
  active: boolean;
  isHeadquarters: boolean;
}

export interface AdminInstitutionInfo {
  id: string;
  code: string;
  name: string;
  nameEn: string | null;
  createdAt: string;
  campuses: AdminCampusItem[];
}

interface UserSessionItem {
  id: string;
  familyId: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
}

interface UserAuditItem {
  id: string;
  action: string;
  target?: string | null;
  result?: string | null;
  ip?: string | null;
  createdAt: string;
}

interface UserTableProps {
  initialUsers: AdminUserItem[];
  initialInstitution: AdminInstitutionInfo | null;
  currentUserId: string;
}

const ROLE_LABELS: Record<string, { label: string; color: string }> = {
  ADMIN: { label: "Quản trị viên", color: "purple" },
  UNIVERSITY: { label: "Cán bộ đào tạo", color: "blue" },
  STUDENT: { label: "Sinh viên", color: "green" },
  EMPLOYER: { label: "Doanh nghiệp", color: "orange" },
};

function formatDateTime(value?: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("vi-VN");
}

export default function UserTable({
  initialUsers,
  initialInstitution,
  currentUserId,
}: UserTableProps) {
  const [users, setUsers] = useState<AdminUserItem[]>(initialUsers);
  const [institution, setInstitution] = useState<AdminInstitutionInfo | null>(
    initialInstitution,
  );
  const [loading, setLoading] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  // Create user modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createForm] = Form.useForm();
  const watchedCreateRole = Form.useWatch("role", createForm);

  // Reset password modal
  const [resetTarget, setResetTarget] = useState<AdminUserItem | null>(null);
  const [resetting, setResetting] = useState(false);
  const [resetForm] = Form.useForm();

  // Detail drawer (sessions + audit logs)
  const [detailTarget, setDetailTarget] = useState<AdminUserItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [sessions, setSessions] = useState<UserSessionItem[]>([]);
  const [audits, setAudits] = useState<UserAuditItem[]>([]);

  // Institution update form
  const [savingInstitution, setSavingInstitution] = useState(false);
  const [institutionForm] = Form.useForm();

  const reloadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/users", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không tải được tài khoản");
      setUsers(data);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Không tải được danh sách tài khoản",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadUserDetails = useCallback(async (user: AdminUserItem) => {
    setDetailTarget(user);
    setDetailLoading(true);
    setSessions([]);
    setAudits([]);
    try {
      const [sessionsRes, auditsRes] = await Promise.all([
        fetch(`/api/admin/users/${user.id}/sessions`, { cache: "no-store" }),
        fetch(`/api/admin/users/${user.id}/audit`, { cache: "no-store" }),
      ]);
      const sessionsData = await sessionsRes.json().catch(() => ({}));
      const auditsData = await auditsRes.json().catch(() => []);
      if (sessionsRes.ok && Array.isArray(sessionsData.sessions)) {
        setSessions(sessionsData.sessions);
      }
      if (auditsRes.ok) {
        setAudits(Array.isArray(auditsData) ? auditsData : auditsData.data || []);
      }
    } catch {
      message.warning("Không thể tải đầy đủ phiên đăng nhập hoặc nhật ký");
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const handleCreateUser = async (values: {
    email: string;
    displayName: string;
    password: string;
    role: "ADMIN" | "UNIVERSITY";
    campusId?: string;
    canApproveDiplomas?: boolean;
  }) => {
    setCreating(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể tạo tài khoản");
      message.success(`Đã tạo tài khoản ${data.email}`);
      setCreateOpen(false);
      createForm.resetFields();
      await reloadUsers();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Không thể tạo tài khoản",
      );
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStatus = async (user: AdminUserItem) => {
    try {
      const res = await fetch(`/api/admin/users/${user.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          active: !user.active,
          reason: user.active
            ? "Khóa tài khoản từ trung tâm quản trị"
            : "Mở khóa tài khoản từ trung tâm quản trị",
        }),
      });
      const data = await res.json();
      if (!res.ok)
        throw new Error(data.error || "Không thể cập nhật trạng thái tài khoản");
      message.success(data.message || "Đã cập nhật trạng thái tài khoản");
      await reloadUsers();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Lỗi cập nhật trạng thái",
      );
    }
  };

  const handleToggleApprovePermission = async (
    user: AdminUserItem,
    nextValue: boolean,
  ) => {
    try {
      const res = await fetch(`/api/admin/users/${user.id}/permission`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          canApproveDiplomas: nextValue,
          reason: nextValue
            ? "Cấp quyền duyệt văn bằng từ trung tâm quản trị"
            : "Thu hồi quyền duyệt văn bằng từ trung tâm quản trị",
        }),
      });
      const data = await res.json();
      if (!res.ok)
        throw new Error(data.error || "Không thể cập nhật quyền duyệt");
      message.success(data.message || "Đã cập nhật quyền duyệt văn bằng");
      await reloadUsers();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Lỗi cập nhật quyền duyệt",
      );
    }
  };

  const handleResetPassword = async (values: {
    newPassword: string;
    reason?: string;
  }) => {
    if (!resetTarget) return;
    setResetting(true);
    try {
      const res = await fetch(
        `/api/admin/users/${resetTarget.id}/reset-password`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(values),
        },
      );
      const data = await res.json();
      if (!res.ok)
        throw new Error(data.error || "Không thể đặt lại mật khẩu");
      message.success(data.message || "Đã đặt lại mật khẩu tạm thành công");
      setResetTarget(null);
      resetForm.resetFields();
      await reloadUsers();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Lỗi đặt lại mật khẩu",
      );
    } finally {
      setResetting(false);
    }
  };

  const handleForceLogout = async (user: AdminUserItem) => {
    try {
      const res = await fetch(`/api/admin/users/${user.id}/force-logout`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok)
        throw new Error(data.error || "Không thể thu hồi phiên đăng nhập");
      message.success(data.message || "Đã cưỡng chế đăng xuất toàn bộ phiên");
      await reloadUsers();
      if (detailTarget?.id === user.id) {
        await loadUserDetails(user);
      }
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Lỗi thu hồi phiên đăng nhập",
      );
    }
  };

  const handleRevokeOneSession = async (sessionId: string) => {
    if (!detailTarget) return;
    try {
      const res = await fetch(
        `/api/admin/users/${detailTarget.id}/sessions/${sessionId}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể thu hồi phiên");
      message.success("Đã thu hồi phiên đăng nhập");
      await Promise.all([reloadUsers(), loadUserDetails(detailTarget)]);
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Lỗi thu hồi phiên");
    }
  };

  const handleSaveInstitution = async (values: {
    name: string;
    nameEn?: string;
  }) => {
    setSavingInstitution(true);
    try {
      const res = await fetch("/api/admin/users/institution", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await res.json();
      if (!res.ok)
        throw new Error(data.error || "Không thể cập nhật thông tin đơn vị");
      setInstitution((prev) =>
        prev ? { ...prev, name: data.name, nameEn: data.nameEn } : prev,
      );
      message.success("Đã cập nhật thông tin đơn vị (đã ghi Audit Log)");
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Lỗi cập nhật thông tin đơn vị",
      );
    } finally {
      setSavingInstitution(false);
    }
  };

  const stats = useMemo(() => {
    const total = users.length;
    const active = users.filter((u) => u.active).length;
    const locked = total - active;
    const openSessions = users.reduce(
      (sum, u) => sum + (u.activeSessionsCount || 0),
      0,
    );
    return { total, active, locked, openSessions };
  }, [users]);

  const filteredData = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    return users.filter((user) => {
      const matchesQuery =
        !query ||
        user.displayName.toLowerCase().includes(query) ||
        user.email.toLowerCase().includes(query) ||
        (user.studentCode || "").toLowerCase().includes(query);
      const matchesRole =
        roleFilter === "ALL" ||
        user.memberships.some((m) => m.role === roleFilter);
      const matchesStatus =
        statusFilter === "ALL" ||
        (statusFilter === "ACTIVE" && user.active) ||
        (statusFilter === "LOCKED" && !user.active);
      return matchesQuery && matchesRole && matchesStatus;
    });
  }, [users, searchText, roleFilter, statusFilter]);

  const columns: TableColumnsType<AdminUserItem> = [
    {
      title: "Tài khoản",
      key: "account",
      width: 260,
      sorter: (a, b) => a.displayName.localeCompare(b.displayName),
      render: (_, user) => (
        <Space direction="vertical" size={0}>
          <Space size={6} wrap>
            <Text strong>{user.displayName}</Text>
            {user.id === currentUserId && <Tag color="cyan">Bạn</Tag>}
          </Space>
          <Text type="secondary" className="text-xs">
            {user.email}
          </Text>
          {user.studentCode && (
            <Text type="secondary" className="text-xs">
              MSSV: {user.studentCode}
            </Text>
          )}
        </Space>
      ),
    },
    {
      title: "Vai trò & Đơn vị",
      key: "memberships",
      width: 240,
      render: (_, user) => (
        <Space direction="vertical" size={4}>
          {user.memberships.map((m) => {
            const roleInfo = ROLE_LABELS[m.role] || {
              label: m.role,
              color: "default",
            };
            return (
              <Space key={m.id} size={4} wrap>
                <Tag color={roleInfo.color}>{roleInfo.label}</Tag>
                <Text type="secondary" className="text-xs">
                  {m.campusName}
                </Text>
                {m.role === "UNIVERSITY" && m.isHeadquarters && (
                  <Tag
                    color={m.canApproveDiplomas ? "gold" : "default"}
                    icon={<SafetyCertificateOutlined />}
                  >
                    {m.canApproveDiplomas ? "Quyền duyệt bằng" : "Chưa cấp duyệt"}
                  </Tag>
                )}
              </Space>
            );
          })}
        </Space>
      ),
    },
    {
      title: "Trạng thái",
      key: "status",
      width: 170,
      render: (_, user) => (
        <Space direction="vertical" size={4}>
          <Tag
            color={user.active ? "success" : "error"}
            icon={user.active ? <CheckCircleOutlined /> : <LockOutlined />}
          >
            {user.active ? "ĐANG HOẠT ĐỘNG" : "ĐÃ KHÓA"}
          </Tag>
          {user.mustChangePassword && (
            <Tag color="warning">Bắt buộc đổi MK</Tag>
          )}
        </Space>
      ),
    },
    {
      title: "Phiên mở",
      dataIndex: "activeSessionsCount",
      key: "activeSessionsCount",
      width: 100,
      align: "center",
      render: (count: number) => (
        <Tag color={count > 0 ? "blue" : "default"}>{count}</Tag>
      ),
    },
    {
      title: "Thao tác quản trị",
      key: "actions",
      width: 270,
      render: (_, user) => {
        const isSelf = user.id === currentUserId;
        const hqOfficer = user.memberships.find(
          (m) => m.role === "UNIVERSITY" && m.isHeadquarters,
        );
        return (
          <Space size={6} wrap>
            <Tooltip title="Xem phiên đăng nhập & nhật ký hoạt động">
              <Button
                size="small"
                icon={<HistoryOutlined />}
                onClick={() => void loadUserDetails(user)}
              >
                Phiên & Log
              </Button>
            </Tooltip>

            {hqOfficer && (
              <Popconfirm
                title={
                  hqOfficer.canApproveDiplomas
                    ? "Thu hồi quyền duyệt văn bằng?"
                    : "Cấp quyền duyệt và phát hành văn bằng?"
                }
                description="Quyền mới sẽ có hiệu lực ngay và được ghi Audit Log."
                okText="Xác nhận"
                cancelText="Hủy"
                onConfirm={() =>
                  void handleToggleApprovePermission(
                    user,
                    !hqOfficer.canApproveDiplomas,
                  )
                }
              >
                <Button size="small" icon={<SafetyCertificateOutlined />}>
                  {hqOfficer.canApproveDiplomas ? "Gỡ duyệt" : "Cấp duyệt"}
                </Button>
              </Popconfirm>
            )}

            <Tooltip title="Đặt lại mật khẩu tạm (bắt buộc đổi khi đăng nhập)">
              <Button
                size="small"
                icon={<KeyOutlined />}
                onClick={() => {
                  setResetTarget(user);
                  resetForm.resetFields();
                }}
              >
                Đặt lại MK
              </Button>
            </Tooltip>

            <Popconfirm
              title={
                user.active
                  ? `Khóa tài khoản ${user.email}?`
                  : `Mở khóa tài khoản ${user.email}?`
              }
              description={
                user.active
                  ? "Toàn bộ phiên đăng nhập của tài khoản này sẽ bị thu hồi ngay."
                  : "Tài khoản sẽ có thể đăng nhập lại hệ thống."
              }
              okText="Xác nhận"
              cancelText="Hủy"
              disabled={isSelf}
              onConfirm={() => void handleToggleStatus(user)}
            >
              <Button
                size="small"
                danger={user.active}
                disabled={isSelf}
                icon={user.active ? <LockOutlined /> : <UnlockOutlined />}
              >
                {user.active ? "Khóa" : "Mở khóa"}
              </Button>
            </Popconfirm>
          </Space>
        );
      },
    },
  ];

  const campusColumns: TableColumnsType<AdminCampusItem> = [
    { title: "Mã cơ sở", dataIndex: "code", key: "code", width: 120 },
    { title: "Tên cơ sở", dataIndex: "name", key: "name" },
    {
      title: "Fabric MSP ID",
      dataIndex: "fabricMspId",
      key: "fabricMspId",
      render: (value: string | null) =>
        value ? <Tag color="purple">{value}</Tag> : "—",
    },
    {
      title: "Vai trò cơ sở",
      dataIndex: "isHeadquarters",
      key: "isHeadquarters",
      render: (hq: boolean) =>
        hq ? <Tag color="gold">Cơ sở chính</Tag> : <Tag>Cơ sở thành viên</Tag>,
    },
    {
      title: "Trạng thái",
      dataIndex: "active",
      key: "active",
      render: (active: boolean) => (
        <Tag color={active ? "green" : "default"}>
          {active ? "Đang hoạt động" : "Ngưng sử dụng"}
        </Tag>
      ),
    },
  ];

  return (
    <div>
      <div className="flex flex-wrap justify-between items-start gap-4 mb-6">
        <div>
          <PageTitle>Tài khoản, Phân quyền & Đơn vị</PageTitle>
          <Text type="secondary">
            Quản lý tài khoản nội bộ, quyền duyệt văn bằng, phiên đăng nhập và
            thông tin đơn vị. Mọi thay đổi đều được ghi Audit Log.
          </Text>
        </div>
        <Space wrap>
          <Button
            icon={<ReloadOutlined />}
            loading={loading}
            onClick={() => void reloadUsers()}
          >
            Làm mới
          </Button>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              createForm.resetFields();
              createForm.setFieldsValue({
                role: "UNIVERSITY",
                campusId: institution?.campuses.find((c) => c.isHeadquarters)
                  ?.id,
                canApproveDiplomas: false,
              });
              setCreateOpen(true);
            }}
          >
            Tạo tài khoản
          </Button>
        </Space>
      </div>

      <Row gutter={[16, 16]} className="mb-6">
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic
              title="Tổng tài khoản"
              value={stats.total}
              prefix={<UserOutlined />}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic
              title="Đang hoạt động"
              value={stats.active}
              valueStyle={{ color: "#389e0d" }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic
              title="Đã khóa"
              value={stats.locked}
              valueStyle={{ color: stats.locked > 0 ? "#cf1322" : undefined }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic
              title="Phiên đang mở"
              value={stats.openSessions}
              valueStyle={{ color: "#1677ff" }}
            />
          </Card>
        </Col>
      </Row>

      <Tabs
        defaultActiveKey="users"
        items={[
          {
            key: "users",
            label: (
              <Space size={6}>
                <UserOutlined />
                <span>Danh sách tài khoản ({users.length})</span>
              </Space>
            ),
            children: (
              <Card>
                <div className="flex flex-wrap gap-3 mb-4">
                  <Input
                    placeholder="Tìm theo tên, email hoặc MSSV..."
                    prefix={<SearchOutlined className="text-gray-400" />}
                    style={{ width: "100%", maxWidth: 320 }}
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    allowClear
                  />
                  <Select
                    value={roleFilter}
                    onChange={setRoleFilter}
                    style={{ minWidth: 170 }}
                    options={[
                      { value: "ALL", label: "Tất cả vai trò" },
                      { value: "ADMIN", label: "Quản trị viên" },
                      { value: "UNIVERSITY", label: "Cán bộ đào tạo" },
                      { value: "STUDENT", label: "Sinh viên" },
                    ]}
                  />
                  <Select
                    value={statusFilter}
                    onChange={setStatusFilter}
                    style={{ minWidth: 160 }}
                    options={[
                      { value: "ALL", label: "Mọi trạng thái" },
                      { value: "ACTIVE", label: "Đang hoạt động" },
                      { value: "LOCKED", label: "Đã khóa" },
                    ]}
                  />
                </div>

                <Table<AdminUserItem>
                  rowKey="id"
                  loading={loading}
                  columns={columns}
                  dataSource={filteredData}
                  scroll={{ x: 960 }}
                  bordered
                  pagination={{
                    pageSize: 10,
                    position: ["bottomCenter"],
                    showTotal: (total, range) =>
                      `Hiển thị ${range[0]}-${range[1]} / ${total} tài khoản`,
                  }}
                  locale={{
                    emptyText: "Không tìm thấy tài khoản nào phù hợp",
                  }}
                />
              </Card>
            ),
          },
          {
            key: "institution",
            label: (
              <Space size={6}>
                <BankOutlined />
                <span>Đơn vị & Cơ sở</span>
              </Space>
            ),
            children: institution ? (
              <Space direction="vertical" size={16} style={{ width: "100%" }}>
                <Card title="Thông tin Trường / Đơn vị quản lý văn bằng">
                  <Form
                    form={institutionForm}
                    layout="vertical"
                    initialValues={{
                      name: institution.name,
                      nameEn: institution.nameEn || "",
                    }}
                    onFinish={(values) => void handleSaveInstitution(values)}
                  >
                    <Row gutter={[16, 0]}>
                      <Col xs={24} md={6}>
                        <Form.Item label="Mã đơn vị">
                          <Input value={institution.code} disabled />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={9}>
                        <Form.Item
                          label="Tên đơn vị (Tiếng Việt)"
                          name="name"
                          rules={[
                            {
                              required: true,
                              message: "Vui lòng nhập tên đơn vị",
                            },
                          ]}
                        >
                          <Input placeholder="Tên trường bằng tiếng Việt" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={9}>
                        <Form.Item label="Tên đơn vị (Tiếng Anh)" name="nameEn">
                          <Input placeholder="English institution name" />
                        </Form.Item>
                      </Col>
                    </Row>
                    <Button
                      type="primary"
                      htmlType="submit"
                      loading={savingInstitution}
                    >
                      Lưu thông tin đơn vị
                    </Button>
                  </Form>
                </Card>

                <Card title="Danh sách Cơ sở & Danh tính Fabric MSP">
                  <Table<AdminCampusItem>
                    rowKey="id"
                    columns={campusColumns}
                    dataSource={institution.campuses}
                    pagination={false}
                    scroll={{ x: 680 }}
                    bordered
                  />
                </Card>
              </Space>
            ) : (
              <Card>
                <Empty description="Không tải được thông tin đơn vị" />
              </Card>
            ),
          },
        ]}
      />

      {/* Modal Tạo tài khoản */}
      <Modal
        title="Tạo tài khoản nội bộ mới"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        footer={null}
        width="min(520px, 100vw)"
        destroyOnClose
      >
        <Alert
          type="info"
          showIcon
          className="mb-4"
          message="Tài khoản mới sẽ tự động bật yêu cầu đổi mật khẩu ở lần đăng nhập đầu tiên."
        />
        <Form
          form={createForm}
          layout="vertical"
          onFinish={(values) => void handleCreateUser(values)}
        >
          <Form.Item
            label="Họ và tên"
            name="displayName"
            rules={[{ required: true, message: "Vui lòng nhập họ tên" }]}
          >
            <Input placeholder="VD: Nguyễn Văn A" />
          </Form.Item>
          <Form.Item
            label="Email đăng nhập"
            name="email"
            rules={[
              { required: true, message: "Vui lòng nhập email" },
              { type: "email", message: "Email không đúng định dạng" },
            ]}
          >
            <Input placeholder="canbo@tlu.edu.vn" />
          </Form.Item>
          <Form.Item
            label="Mật khẩu tạm ban đầu"
            name="password"
            extra="Ít nhất 6 ký tự, gồm chữ in hoa và ký tự đặc biệt."
            rules={[
              { required: true, message: "Vui lòng nhập mật khẩu tạm" },
              { min: 6, message: "Tối thiểu 6 ký tự" },
            ]}
          >
            <Input.Password placeholder="Nhập mật khẩu tạm..." />
          </Form.Item>
          <Row gutter={12}>
            <Col xs={24} sm={12}>
              <Form.Item
                label="Vai trò"
                name="role"
                rules={[{ required: true }]}
              >
                <Select
                  options={[
                    { value: "UNIVERSITY", label: "Cán bộ đào tạo (UNIVERSITY)" },
                    { value: "ADMIN", label: "Quản trị viên (ADMIN)" },
                  ]}
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item label="Cơ sở trực thuộc" name="campusId">
                <Select
                  options={(institution?.campuses || [])
                    .filter((c) => c.active)
                    .map((c) => ({
                      value: c.id,
                      label: `${c.name}${c.isHeadquarters ? " (Chính)" : ""}`,
                    }))}
                />
              </Form.Item>
            </Col>
          </Row>
          {watchedCreateRole === "UNIVERSITY" && (
            <Form.Item
              label="Cấp quyền duyệt và phát hành văn bằng"
              name="canApproveDiplomas"
              valuePropName="checked"
              extra="Chỉ áp dụng khi gán cho cơ sở chính."
            >
              <Switch checkedChildren="Có" unCheckedChildren="Không" />
            </Form.Item>
          )}
          <Space className="w-full justify-end">
            <Button onClick={() => setCreateOpen(false)}>Hủy</Button>
            <Button type="primary" htmlType="submit" loading={creating}>
              Tạo tài khoản
            </Button>
          </Space>
        </Form>
      </Modal>

      {/* Modal Đặt lại mật khẩu */}
      <Modal
        title={`Đặt lại mật khẩu: ${resetTarget?.email || ""}`}
        open={!!resetTarget}
        onCancel={() => setResetTarget(null)}
        footer={null}
        width="min(480px, 100vw)"
        destroyOnClose
      >
        <Alert
          type="warning"
          showIcon
          className="mb-4"
          message="Đặt lại mật khẩu sẽ thu hồi toàn bộ phiên đăng nhập cũ và yêu cầu người dùng đổi mật khẩu mới."
        />
        <Form
          form={resetForm}
          layout="vertical"
          onFinish={(values) => void handleResetPassword(values)}
        >
          <Form.Item
            label="Mật khẩu tạm mới"
            name="newPassword"
            extra="Ít nhất 6 ký tự, có chữ in hoa và ký tự đặc biệt."
            rules={[
              { required: true, message: "Vui lòng nhập mật khẩu tạm mới" },
              { min: 6, message: "Tối thiểu 6 ký tự" },
            ]}
          >
            <Input.Password placeholder="Nhập mật khẩu tạm mới..." />
          </Form.Item>
          <Form.Item label="Lý do (ghi vào Audit Log)" name="reason">
            <Input.TextArea
              rows={2}
              placeholder="VD: Cán bộ yêu cầu cấp lại mật khẩu"
            />
          </Form.Item>
          <Space className="w-full justify-end">
            <Button onClick={() => setResetTarget(null)}>Hủy</Button>
            <Button type="primary" htmlType="submit" loading={resetting}>
              Xác nhận đặt lại
            </Button>
          </Space>
        </Form>
      </Modal>

      {/* Drawer Chi tiết phiên & Nhật ký theo tài khoản */}
      <Drawer
        title={
          detailTarget
            ? `Giám sát tài khoản: ${detailTarget.displayName}`
            : "Giám sát tài khoản"
        }
        open={!!detailTarget}
        onClose={() => setDetailTarget(null)}
        width="min(720px, 100vw)"
        extra={
          detailTarget &&
          detailTarget.id !== currentUserId && (
            <Popconfirm
              title="Cưỡng chế đăng xuất tất cả phiên?"
              description="Tất cả Refresh Token và Access Token hiện tại sẽ bị vô hiệu hóa."
              okText="Đăng xuất tất cả"
              cancelText="Hủy"
              onConfirm={() => void handleForceLogout(detailTarget)}
            >
              <Button size="small" danger icon={<LogoutOutlined />}>
                Đăng xuất tất cả
              </Button>
            </Popconfirm>
          )
        }
      >
        {detailTarget && (
          <>
            <Descriptions
              size="small"
              bordered
              column={{ xs: 1, sm: 2 }}
              className="mb-4"
            >
              <Descriptions.Item label="Email">
                {detailTarget.email}
              </Descriptions.Item>
              <Descriptions.Item label="Trạng thái">
                <Tag color={detailTarget.active ? "success" : "error"}>
                  {detailTarget.active ? "ĐANG HOẠT ĐỘNG" : "ĐÃ KHÓA"}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Ngày tạo">
                {formatDateTime(detailTarget.createdAt)}
              </Descriptions.Item>
              <Descriptions.Item label="Phiên đang mở">
                {sessions.length}
              </Descriptions.Item>
            </Descriptions>

            <Tabs
              defaultActiveKey="sessions"
              items={[
                {
                  key: "sessions",
                  label: `Phiên đăng nhập (${sessions.length})`,
                  children: (
                    <Table<UserSessionItem>
                      rowKey="id"
                      size="small"
                      loading={detailLoading}
                      dataSource={sessions}
                      pagination={false}
                      scroll={{ x: 560 }}
                      locale={{ emptyText: "Không có phiên đăng nhập đang mở" }}
                      columns={[
                        {
                          title: "IP / Thiết bị",
                          key: "device",
                          render: (_, item) => (
                            <Space direction="vertical" size={0}>
                              <Text strong>{item.ipAddress || "Không rõ IP"}</Text>
                              <Text
                                type="secondary"
                                className="text-xs"
                                ellipsis={{ tooltip: item.userAgent || "" }}
                                style={{ maxWidth: 240 }}
                              >
                                {item.userAgent || "—"}
                              </Text>
                            </Space>
                          ),
                        },
                        {
                          title: "Đăng nhập lúc",
                          dataIndex: "createdAt",
                          width: 145,
                          render: (v: string) => (
                            <Text className="text-xs">{formatDateTime(v)}</Text>
                          ),
                        },
                        {
                          title: "Hết hạn",
                          dataIndex: "expiresAt",
                          width: 145,
                          render: (v: string) => (
                            <Text className="text-xs">{formatDateTime(v)}</Text>
                          ),
                        },
                        {
                          title: "",
                          key: "revoke",
                          width: 90,
                          render: (_, item) => (
                            <Popconfirm
                              title="Thu hồi phiên này?"
                              okText="Thu hồi"
                              cancelText="Hủy"
                              onConfirm={() =>
                                void handleRevokeOneSession(item.id)
                              }
                            >
                              <Button size="small" danger>
                                Thu hồi
                              </Button>
                            </Popconfirm>
                          ),
                        },
                      ]}
                    />
                  ),
                },
                {
                  key: "audit",
                  label: `Nhật ký hoạt động (${audits.length})`,
                  children: (
                    <Table<UserAuditItem>
                      rowKey="id"
                      size="small"
                      loading={detailLoading}
                      dataSource={audits}
                      pagination={{ pageSize: 10 }}
                      scroll={{ x: 540 }}
                      locale={{ emptyText: "Chưa có nhật ký hoạt động" }}
                      columns={[
                        {
                          title: "Thời gian",
                          dataIndex: "createdAt",
                          width: 150,
                          render: (v: string) => (
                            <Text className="text-xs">{formatDateTime(v)}</Text>
                          ),
                        },
                        {
                          title: "Hành động",
                          dataIndex: "action",
                          render: (v: string) => <Tag color="blue">{v}</Tag>,
                        },
                        {
                          title: "Kết quả",
                          dataIndex: "result",
                          width: 100,
                          render: (v?: string | null) => (
                            <Tag
                              color={
                                v === "FAILURE" || v === "DENIED"
                                  ? "red"
                                  : "green"
                              }
                            >
                              {v || "SUCCESS"}
                            </Tag>
                          ),
                        },
                        {
                          title: "IP",
                          dataIndex: "ip",
                          width: 120,
                          render: (v?: string | null) => v || "—",
                        },
                      ]}
                    />
                  ),
                },
              ]}
            />
          </>
        )}
      </Drawer>
    </div>
  );
}
