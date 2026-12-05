"use client";

import PageTitle from "@/components/PageTitle";
import ImportStudentsClient from "./import/ImportStudentsClient";
import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  Table,
  Button,
  Typography,
  Badge,
  Input,
  Space,
  message,
  Tooltip,
  Drawer,
  Descriptions,
  Spin,
  Alert,
  Tag,
  Modal,
  Form,
  Select,
  Popconfirm,
  Checkbox,
} from "antd";
import {
  DeleteOutlined,
  EditOutlined,
  FileExcelOutlined,
  ReloadOutlined,
  UserAddOutlined,
} from "@ant-design/icons";
import { useRouter } from "next/navigation";

const { Text } = Typography;

type StudentFormValues = {
  name: string;
  email: string;
  studentId?: string;
  createAccount?: boolean;
  dateOfBirth?: string;
  birthPlace?: string;
  gender?: string;
  ethnicity?: string;
  nationality?: string;
  phone?: string;
};

export default function StudentsClient({
  initialData,
}: {
  initialData: any[];
}) {
  const router = useRouter();
  const [data, setData] = useState<any[]>(initialData);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [pagination, setPagination] = useState({
    current: 1,
    pageSize: 20,
    total: 0,
  });
  const [selectedStudent, setSelectedStudent] = useState<any>(null);
  const [studentDetail, setStudentDetail] = useState<any>(null);
  const [studentDetailLoading, setStudentDetailLoading] = useState(false);
  const [studentDetailError, setStudentDetailError] = useState("");
  const [studentForm] = Form.useForm<StudentFormValues>();
  const [studentFormOpen, setStudentFormOpen] = useState(false);
  const [importDrawerOpen, setImportDrawerOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<any>(null);
  const [studentFormLoading, setStudentFormLoading] = useState(false);
  const studentDetailRequestId = useRef(0);

  const fetchStudents = useCallback(async (page = 1, limit = 20, q = "") => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/students?page=${page}&limit=${limit}&search=${encodeURIComponent(q)}`,
      );
      const json = await res.json();
      if (json.success) {
        setData(json.data);
        setPagination((prev) => ({
          ...prev,
          current: page,
          pageSize: limit,
          total: json.total,
        }));
      }
    } catch {
      message.error("Lỗi tải dữ liệu!");
    } finally {
      setLoading(false);
    }
  }, []);

  const openStudentDetail = async (record: any) => {
    const currentRequest = ++studentDetailRequestId.current;
    setSelectedStudent(record);
    setStudentDetail(null);
    setStudentDetailError("");
    setStudentDetailLoading(true);
    try {
      const response = await fetch(
        `/api/students/${encodeURIComponent(record.id)}`,
        { cache: "no-store" },
      );
      const json = await response.json();
      if (!response.ok || json.success === false)
        throw new Error(json.error || "Không tải được chi tiết sinh viên");
      if (currentRequest !== studentDetailRequestId.current) return;
      setStudentDetail(json.data ?? json);
    } catch (error) {
      if (currentRequest === studentDetailRequestId.current)
        setStudentDetailError(
          error instanceof Error
            ? error.message
            : "Không tải được chi tiết sinh viên",
        );
    } finally {
      if (currentRequest === studentDetailRequestId.current)
        setStudentDetailLoading(false);
    }
  };

  const openCreateStudent = () => {
    setEditingStudent(null);
    studentForm.resetFields();
    studentForm.setFieldValue("createAccount", false);
    setStudentFormOpen(true);
  };

  const openEditStudent = () => {
    if (!studentDetail) return;
    setEditingStudent(studentDetail);
    studentForm.setFieldsValue({
      name: studentDetail.name || "",
      email: studentDetail.email || "",
      dateOfBirth: studentDetail.dob || undefined,
      birthPlace: studentDetail.birthPlace || undefined,
      gender: studentDetail.gender || undefined,
      ethnicity: studentDetail.ethnicity || undefined,
      nationality: studentDetail.nationality || undefined,
      phone: studentDetail.phone || undefined,
    });
    setStudentFormOpen(true);
  };

  const submitStudentForm = async (values: StudentFormValues) => {
    setStudentFormLoading(true);
    try {
      const isEditing = !!editingStudent;
      const payload = {
        name: values.name,
        email: values.email,
        ...(isEditing ? {} : { studentId: values.studentId }),
        ...(isEditing ? {} : { createAccount: values.createAccount ?? false }),
        dateOfBirth: values.dateOfBirth || null,
        birthPlace: values.birthPlace || null,
        gender: values.gender || null,
        ethnicity: values.ethnicity || null,
        nationality: values.nationality || null,
        phone: values.phone || null,
      };
      const response = await fetch(
        isEditing
          ? `/api/students/${encodeURIComponent(editingStudent.id)}`
          : "/api/students",
        {
          method: isEditing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const result = await response.json();
      if (!response.ok || !result.success)
        throw new Error(
          result.error || "KhÃ´ng lÆ°u Ä‘Æ°á»£c há»“ sÆ¡ sinh viÃªn",
        );
      message.success(
        isEditing
          ? "ÄÃ£ cÃ¡Âº­p nháº­t há»“ sÆ¡ sinh viÃªn"
          : "ÄÃ£ thÃªm há»“ sÆ¡ sinh viÃªn",
      );
      setStudentFormOpen(false);
      setEditingStudent(null);
      await fetchStudents(1, pagination.pageSize, search);
      if (isEditing && selectedStudent)
        await openStudentDetail(selectedStudent);
    } catch (error) {
      message.error(
        error instanceof Error
          ? error.message
          : "KhÃ´ng lÆ°u Ä‘Æ°á»£c há»“ sÆ¡ sinh viÃªn",
      );
    } finally {
      setStudentFormLoading(false);
    }
  };

  const removeStudent = async (record: any) => {
    try {
      const response = await fetch(
        `/api/students/${encodeURIComponent(record.id)}`,
        { method: "DELETE" },
      );
      const result = await response.json();
      if (!response.ok || !result.success)
        throw new Error(
          result.error || "KhÃ´ng xÃ³a Ä‘Æ°á»£c há»“ sÆ¡ sinh viÃªn",
        );
      message.success("ÄÃ£ xÃ³a há»“ sÆ¡ sinh viÃªn");
      if (selectedStudent?.id === record.id) setSelectedStudent(null);
      await fetchStudents(1, pagination.pageSize, search);
    } catch (error) {
      message.error(
        error instanceof Error
          ? error.message
          : "KhÃ´ng xÃ³a Ä‘Æ°á»£c há»“ sÆ¡ sinh viÃªn",
      );
    }
  };

  useEffect(() => {
    fetchStudents();
  }, [fetchStudents]);

  const columns = [
    {
      title: "Họ và tên",
      dataIndex: "name",
      key: "name",
      render: (text: string) => <Text strong>{text}</Text>,
    },
    { title: "Email", dataIndex: "email", key: "email" },
    {
      title: "MSSV",
      dataIndex: "studentId",
      key: "studentId",
      render: (text: string) => <Text code>{text}</Text>,
    },
    {
      title: "Tài khoản",
      dataIndex: "hasPassword",
      key: "hasPassword",
      render: (has: boolean, record: any) =>
        !record.accountId ? (
          <Badge status="default" text="Chưa có tài khoản" />
        ) : has ? (
          <Badge status="success" text="Đã kích hoạt" />
        ) : (
          <Badge status="default" text="Chưa kích hoạt" />
        ),
    },
    {
      title: "Ngày tạo",
      dataIndex: "createdAt",
      key: "createdAt",
      render: (date: string) =>
        date ? new Date(date).toLocaleDateString("vi-VN") : "N/A",
    },
    {
      title: "Thao tác",
      key: "action",
      render: (_: any, record: any) => (
        <Space>
          <Tooltip title="Xem đầy đủ hồ sơ sinh viên">
            <Button size="small" onClick={() => void openStudentDetail(record)}>
              Chi tiết
            </Button>
          </Tooltip>
          {record.accountId && !record.hasPassword && (
            <Tooltip title="Gửi lại mật khẩu tạm thời qua email">
              <Button
                size="small"
                onClick={async () => {
                  const response = await fetch(
                    `/api/students/${encodeURIComponent(record.id)}/resend-password`,
                    { method: "POST" },
                  );
                  const result = await response.json();
                  if (!response.ok || !result.success)
                    message.error(
                      result.error || "Không gửi lại được mật khẩu",
                    );
                  else message.success("Đã gửi lại mật khẩu tạm thời");
                }}
              >
                Gửi lại mật khẩu
              </Button>
            </Tooltip>
          )}
          <Tooltip title="Xem văn bằng của sinh viên này">
            <Button
              size="small"
              onClick={() =>
                router.push(`/certificates?search=${record.studentId}`)
              }
            >
              Văn bằng
            </Button>
          </Tooltip>
          <Popconfirm
            title="Xóa hồ sơ sinh viên?"
            description="Chỉ xóa được hồ sơ chưa có tài khoản, đào tạo hoặc tốt nghiệp."
            okText="Xóa"
            cancelText="Hủy"
            onConfirm={() => void removeStudent(record)}
            disabled={!record.canDelete}
          >
            <Tooltip
              title={
                record.canDelete
                  ? "Xóa hồ sơ"
                  : "Hồ sơ đã có tài khoản hoặc dữ liệu liên quan"
              }
            >
              <Button
                size="small"
                danger
                icon={<DeleteOutlined />}
                disabled={!record.canDelete}
                aria-label="Xóa hồ sơ sinh viên"
              />
            </Tooltip>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div className="workspace-page">
      <div className="min-w-0">
        <div className="flex flex-wrap justify-between items-center gap-3 mb-6 border-b pb-4">
          <PageTitle>Hồ sơ sinh viên của cơ sở</PageTitle>
          <Space wrap>
            <Button
              icon={<UserAddOutlined />}
              type="primary"
              onClick={openCreateStudent}
            >
              Thêm hồ sơ
            </Button>
            <Button
              icon={<FileExcelOutlined />}
              onClick={() => setImportDrawerOpen(true)}
            >
              Nhập từ Excel
            </Button>
            <Button
              icon={<ReloadOutlined />}
              aria-label="Làm mới danh sách"
              title="Làm mới danh sách"
              onClick={() => fetchStudents(1, pagination.pageSize, search)}
            />
          </Space>
        </div>

        <div className="mb-4">
          <Input.Search
            placeholder="Tìm theo tên, MSSV, email..."
            allowClear
            style={{ width: 400, maxWidth: "100%" }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onSearch={(value) => fetchStudents(1, pagination.pageSize, value)}
          />
          <Drawer
            title={
              studentDetail
                ? `Chi tiết sinh viên — ${studentDetail.name}`
                : `Chi tiết sinh viên — ${selectedStudent?.name || ""}`
            }
            extra={
              studentDetail ? (
                <Button icon={<EditOutlined />} onClick={openEditStudent}>
                  Sửa hồ sơ
                </Button>
              ) : null
            }
            open={!!selectedStudent}
            onClose={() => {
              studentDetailRequestId.current += 1;
              setSelectedStudent(null);
              setStudentDetail(null);
              setStudentDetailError("");
            }}
            width="min(760px, 100vw)"
          >
            {studentDetailLoading ? (
              <div className="flex justify-center py-12">
                <Spin tip="Đang tải hồ sơ sinh viên..." />
              </div>
            ) : studentDetailError ? (
              <Alert
                type="error"
                showIcon
                title="Không tải được chi tiết"
                description={studentDetailError}
              />
            ) : studentDetail ? (
              <Space direction="vertical" size="large" className="w-full">
                <Descriptions
                  title="Thông tin cá nhân"
                  bordered
                  column={1}
                  size="small"
                >
                  <Descriptions.Item label="Họ và tên">
                    {studentDetail.name || "—"}
                  </Descriptions.Item>
                  <Descriptions.Item label="MSSV">
                    {studentDetail.studentId || "—"}
                  </Descriptions.Item>
                  <Descriptions.Item label="Ngày sinh">
                    {studentDetail.dob || "—"}
                  </Descriptions.Item>
                  <Descriptions.Item label="Nơi sinh">
                    {studentDetail.birthPlace || "—"}
                  </Descriptions.Item>
                  <Descriptions.Item label="Giới tính">
                    {studentDetail.gender || "—"}
                  </Descriptions.Item>
                  <Descriptions.Item label="Dân tộc / Quốc tịch">
                    {[studentDetail.ethnicity, studentDetail.nationality]
                      .filter(Boolean)
                      .join(" / ") || "—"}
                  </Descriptions.Item>
                  <Descriptions.Item label="Email / Điện thoại">
                    {[studentDetail.email, studentDetail.phone]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </Descriptions.Item>
                </Descriptions>
                <Descriptions
                  title="Tài khoản truy cập"
                  bordered
                  column={1}
                  size="small"
                >
                  <Descriptions.Item label="Trạng thái">
                    {studentDetail.account ? (
                      <Tag
                        color={studentDetail.account.active ? "green" : "red"}
                      >
                        {studentDetail.account.active
                          ? studentDetail.account.status === "ACTIVE"
                            ? "Đang hoạt động"
                            : "Chờ kích hoạt"
                          : "Đã khóa"}
                      </Tag>
                    ) : (
                      "Chưa có tài khoản"
                    )}
                  </Descriptions.Item>
                  <Descriptions.Item label="Email tài khoản">
                    {studentDetail.account?.email || "—"}
                  </Descriptions.Item>
                  <Descriptions.Item label="Cập nhật gần nhất">
                    {studentDetail.account?.updatedAt
                      ? new Date(
                          studentDetail.account.updatedAt,
                        ).toLocaleString("vi-VN")
                      : "—"}
                  </Descriptions.Item>
                </Descriptions>
                <div>
                  <Typography.Title level={5}>
                    Ngành, lớp và cơ sở
                  </Typography.Title>
                  <Table
                    rowKey="id"
                    size="small"
                    bordered
                    pagination={false}
                    dataSource={studentDetail.enrollments || []}
                    locale={{ emptyText: "Chưa có thông tin đào tạo" }}
                    columns={[
                      {
                        title: "Ngành",
                        render: (_: unknown, row: any) =>
                          row.program?.name || "—",
                      },
                      {
                        title: "Lớp",
                        render: (_: unknown, row: any) =>
                          row.academicClass?.code || "—",
                      },
                      {
                        title: "Cơ sở",
                        render: (_: unknown, row: any) =>
                          row.campus?.name || row.campus?.code || "—",
                      },
                      {
                        title: "Niên khóa",
                        render: (_: unknown, row: any) =>
                          [row.startYear, row.endYear]
                            .filter(Boolean)
                            .join(" - ") ||
                          row.cohortCode ||
                          "—",
                      },
                    ]}
                  />
                </div>
                <div>
                  <Typography.Title level={5}>
                    Tốt nghiệp và văn bằng
                  </Typography.Title>
                  {(studentDetail.graduations || []).map((graduation: any) => (
                    <Descriptions
                      key={graduation.id}
                      className="mb-4"
                      title={`${graduation.graduationYear} — ${graduation.program?.name || "Chưa xác định ngành"}`}
                      bordered
                      column={1}
                      size="small"
                      items={[
                        {
                          key: "gpa",
                          label: "GPA / Xếp loại",
                          children: `${graduation.gpa ?? "—"} / ${graduation.classification || "—"}`,
                        },
                        {
                          key: "degree",
                          label: "Loại bằng",
                          children: graduation.degreeType || "—",
                        },
                        {
                          key: "decision",
                          label: "Quyết định",
                          children: graduation.decision?.documentNumber || "—",
                        },
                        {
                          key: "diplomas",
                          label: "Văn bằng",
                          children: graduation.diplomas?.length ? (
                            <Space wrap>
                              {graduation.diplomas.map((diploma: any) => (
                                <Button
                                  key={diploma.id}
                                  type="link"
                                  size="small"
                                  onClick={() =>
                                    router.push(
                                      `/certificates?search=${encodeURIComponent(diploma.certificateNo)}`,
                                    )
                                  }
                                >
                                  {diploma.certificateNo} · {diploma.status}
                                </Button>
                              ))}
                            </Space>
                          ) : (
                            "Chưa có văn bằng"
                          ),
                        },
                      ]}
                    />
                  ))}
                  {!studentDetail.graduations?.length && (
                    <Typography.Text type="secondary">
                      Chưa có hồ sơ tốt nghiệp.
                    </Typography.Text>
                  )}
                </div>
              </Space>
            ) : null}
          </Drawer>
          <Modal
            title={
              editingStudent ? "Sửa hồ sơ sinh viên" : "Thêm hồ sơ sinh viên"
            }
            open={studentFormOpen}
            onCancel={() => setStudentFormOpen(false)}
            onOk={() => studentForm.submit()}
            confirmLoading={studentFormLoading}
            okText="Lưu"
            cancelText="Hủy"
            width="min(620px, calc(100vw - 24px))"
            destroyOnHidden
          >
            <Form
              form={studentForm}
              layout="vertical"
              onFinish={submitStudentForm}
              preserve={false}
            >
              <Form.Item
                label="Họ và tên"
                name="name"
                rules={[{ required: true, message: "Nhập họ và tên" }]}
              >
                <Input />
              </Form.Item>
              <Form.Item
                label="Email"
                name="email"
                rules={[
                  {
                    required: true,
                    type: "email",
                    message: "Email không hợp lệ",
                  },
                ]}
              >
                <Input />
              </Form.Item>
              {!editingStudent && (
                <Form.Item
                  label="MSSV"
                  name="studentId"
                  rules={[
                    { required: true, message: "Nhập MSSV" },
                    { pattern: /^\d{10}$/, message: "MSSV gồm đúng 10 chữ số" },
                  ]}
                >
                  <Input maxLength={10} inputMode="numeric" />
                </Form.Item>
              )}
              {!editingStudent && (
                <Form.Item name="createAccount" valuePropName="checked">
                  <Checkbox>
                    Tạo luôn tài khoản đăng nhập cho sinh viên
                  </Checkbox>
                </Form.Item>
              )}
              <Form.Item label="Ngày sinh" name="dateOfBirth">
                <Input type="date" />
              </Form.Item>
              <Form.Item label="Nơi sinh" name="birthPlace">
                <Input />
              </Form.Item>
              <Form.Item label="Giới tính" name="gender">
                <Select
                  allowClear
                  options={[
                    { value: "MALE", label: "Nam" },
                    { value: "FEMALE", label: "Nữ" },
                    { value: "OTHER", label: "Khác" },
                  ]}
                />
              </Form.Item>
              <Form.Item label="Dân tộc" name="ethnicity">
                <Input />
              </Form.Item>
              <Form.Item label="Quốc tịch" name="nationality">
                <Input />
              </Form.Item>
              <Form.Item label="Số điện thoại" name="phone">
                <Input inputMode="tel" />
              </Form.Item>
            </Form>
          </Modal>
        </div>

        <Table
          dataSource={data}
          columns={columns}
          rowKey="id"
          bordered
          size="small"
          loading={loading}
          scroll={{ x: 850 }}
          pagination={{
            current: pagination.current,
            pageSize: pagination.pageSize,
            total: pagination.total,
            showSizeChanger: true,
            showTotal: (total) => `Tổng ${total} sinh viên`,
            onChange: (page, pageSize) => fetchStudents(page, pageSize, search),
          }}
        />
        <Drawer
          title="Nhập danh sách sinh viên từ Excel"
          open={importDrawerOpen}
          width="min(920px, 100vw)"
          onClose={() => {
            setImportDrawerOpen(false);
            void fetchStudents(1, pagination.pageSize, search);
          }}
          destroyOnHidden
        >
          <ImportStudentsClient />
        </Drawer>
      </div>
    </div>
  );
}
