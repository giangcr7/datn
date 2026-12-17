"use client";

import PageTitle from "@/components/PageTitle";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Alert,
  Button,
  Descriptions,
  Dropdown,
  Form,
  Input,
  Modal,
  Popconfirm,
  Segmented,
  Space,
  Table,
  Tag,
  Timeline,
  Tooltip,
  Typography,
  message,
} from "antd";
import type { MenuProps } from "antd";
import {
  CheckOutlined,
  EditOutlined,
  FilePdfOutlined,
  HistoryOutlined,
  MoreOutlined,
  ReloadOutlined,
  RollbackOutlined,
  SafetyCertificateOutlined,
  SendOutlined,
  SwapOutlined,
  SwapRightOutlined,
} from "@ant-design/icons";
import { workflowJson } from "@/lib/diploma-workflow";
import {
  correctionEventLabels,
  correctionParams,
} from "@/lib/diploma-corrections";
import {
  replacementComparisonFields,
  replacementPrintComparisonFields,
  replacementEventLabels,
  replacementStages,
  type ReplacementDiploma,
  type ReplacementStage,
} from "@/lib/diploma-replacements";
import { dashboardTime } from "@/lib/dashboard";
import CorrectionEditor from "./CorrectionEditor";

type ModalActionKind = "approve" | "reject";

type HistoryEvent = {
  id: string;
  eventType: string;
  createdAt: string;
  reason: string | null;
};

type DiffRow = {
  key: string;
  label: string;
  before: string;
  after: string;
  changed: boolean;
};

const REJECT_QUICK_REASONS = [
  "Cần kiểm tra, chỉnh lại nội dung đính chính trên văn bằng",
  "Cần cập nhật lại số hiệu / số vào sổ hoặc ngày cấp",
  "Cần bổ sung chính xác số và ngày quyết định căn cứ",
];

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  return String(value);
}

function buildComparisonRows(record: ReplacementDiploma | null): DiffRow[] {
  if (!record) return [];
  const mainRows = replacementComparisonFields.map(([key, label]) => {
    const before = formatCellValue(record.previous?.[key]);
    const after = formatCellValue(record[key]);
    return {
      key,
      label,
      before,
      after,
      changed: before !== after,
    };
  });
  const printRows = replacementPrintComparisonFields.map(([key, label]) => {
    const before = formatCellValue(record.previous?.printedDiploma?.[key]);
    const after = formatCellValue(record.printedDiploma?.[key]);
    return {
      key,
      label,
      before,
      after,
      changed: before !== after,
    };
  });
  return [...mainRows, ...printRows];
}

function buildAutoAuditNote(
  record: ReplacementDiploma,
  kind: "submit" | "reopen" | "approve",
  extraNote?: string,
): string {
  const cleanExtra = (extraNote || "").trim();
  if (cleanExtra) return cleanExtra.slice(0, 2000);

  const basis = record.replacementReference?.basis?.trim();
  const reason = record.replacementReference?.reason?.trim();
  const refSummary = basis
    ? `Căn cứ: ${basis}`
    : reason
      ? `Lý do: ${reason}`
      : `Hồ sơ thay thế số ${record.soHieu}`;

  if (kind === "submit") {
    return `Chốt hồ sơ thay thế số ${record.soHieu} sang danh sách chờ ký phát hành. ${refSummary}`.slice(
      0,
      2000,
    );
  }
  if (kind === "reopen") {
    return `Mở lại hồ sơ thay thế số ${record.soHieu} để chỉnh sửa thông tin.`;
  }
  return `Xác nhận đối chiếu và ký số phát hành văn bằng thay thế số ${record.soHieu}. ${refSummary}`.slice(
    0,
    2000,
  );
}

export default function ReplacementsClient({
  initialStage,
}: {
  initialStage: ReplacementStage;
}) {
  const [stage, setStage] = useState<ReplacementStage>(initialStage);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [data, setData] = useState<ReplacementDiploma[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState<ReplacementDiploma | null>(null);
  const [comparison, setComparison] = useState<ReplacementDiploma | null>(null);
  const [modalAction, setModalAction] = useState<{
    record: ReplacementDiploma;
    kind: ModalActionKind;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [quickBusyId, setQuickBusyId] = useState<string | null>(null);
  const [actionForm] = Form.useForm<{ note?: string }>();
  const [history, setHistory] = useState<{
    id: string;
    events: HistoryEvent[];
    loading: boolean;
    error: string;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    workflowJson<{
      data: ReplacementDiploma[];
      pagination: { total: number; totalPages: number };
    }>(
      "/api/cert/replacements?" + correctionParams(stage, search, page, limit),
      { signal: controller.signal },
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        setData(result.data);
        setTotal(result.pagination.total);
        if (page > Math.max(1, result.pagination.totalPages))
          setPage(Math.max(1, result.pagination.totalPages));
      })
      .catch((failure) => {
        if (!controller.signal.aborted) {
          setData([]);
          setTotal(0);
          setError(
            failure instanceof Error
              ? failure.message
              : "Không tải được hồ sơ thay thế",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [stage, search, page, limit, revision]);

  const refresh = () => setRevision((value) => value + 1);

  const hasAnchorPending = useMemo(
    () =>
      stage === "APPROVED" &&
      data.some((record) => record.status === "ANCHOR_PENDING"),
    [stage, data],
  );

  // Tự động đồng bộ ngầm mỗi 1.5s khi còn hồ sơ đang neo sổ cái (ANCHOR_PENDING)
  // để tự chuyển sang "Đã phát hành" + hiện nút Xem PDF mà không bắt bấm Làm mới tay.
  useEffect(() => {
    if (!hasAnchorPending) return;
    let cancelled = false;
    const timer = window.setInterval(() => {
      workflowJson<{
        data: ReplacementDiploma[];
        pagination: { total: number; totalPages: number };
      }>("/api/cert/replacements?" + correctionParams(stage, search, page, limit))
        .then((result) => {
          if (cancelled) return;
          setData(result.data);
          setTotal(result.pagination.total);
          if (
            !result.data.some((record) => record.status === "ANCHOR_PENDING")
          ) {
            window.dispatchEvent(new Event("diplomachain:inbox-sync"));
          }
        })
        .catch(() => undefined);
    }, 1500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [hasAnchorPending, stage, search, page, limit]);

  const approveChangedRows = useMemo(() => {
    if (!modalAction || modalAction.kind !== "approve") return [];
    return buildComparisonRows(modalAction.record).filter((row) => row.changed);
  }, [modalAction]);

  // 1-click transition for 'submit' (Chốt hồ sơ) and 'reopen' (Mở lại sửa) without forcing manual note input
  async function quickTransition(
    record: ReplacementDiploma,
    kind: "submit" | "reopen",
  ) {
    setQuickBusyId(record.uuid);
    try {
      await workflowJson(
        "/api/cert/replacements/" + record.uuid + "/" + kind,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            note: buildAutoAuditNote(record, kind),
            expectedUpdatedAt: record.updatedAt,
          }),
        },
      );
      if (kind === "submit") {
        message.success(
          "Đã chốt hồ sơ sang danh sách Chờ ký phát hành.",
        );
        setStage("REQUESTED");
      } else {
        message.success("Đã mở lại hồ sơ về mục Đang soạn để chỉnh sửa.");
        setStage("DRAFT");
      }
      setPage(1);
      refresh();
    } catch (failure) {
      message.error(
        failure instanceof Error ? failure.message : "Không xử lý được hồ sơ",
      );
      refresh();
    } finally {
      setQuickBusyId(null);
    }
  }

  async function confirmModalAction() {
    if (!modalAction) return;
    const values = await actionForm.validateFields().catch(() => null);
    if (!values) return;

    const note =
      modalAction.kind === "approve"
        ? buildAutoAuditNote(modalAction.record, "approve", values.note)
        : (values.note || "").trim();

    if (!note) return;

    setBusy(true);
    try {
      await workflowJson(
        "/api/cert/replacements/" +
          modalAction.record.uuid +
          "/" +
          modalAction.kind,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            note,
            expectedUpdatedAt: modalAction.record.updatedAt,
          }),
        },
      );
      message.success(
        modalAction.kind === "approve"
          ? "Đã ký phát hành văn bằng thay thế và ghi nhận thu hồi bản cũ trên Blockchain."
          : "Đã trả hồ sơ về trạng thái Cần sửa lại.",
      );
      setStage(modalAction.kind === "approve" ? "APPROVED" : "REJECTED");
      setPage(1);
      setModalAction(null);
      refresh();
    } catch (failure) {
      message.error(
        failure instanceof Error ? failure.message : "Không xử lý được hồ sơ",
      );
      refresh();
    } finally {
      setBusy(false);
    }
  }

  async function openHistory(record: ReplacementDiploma) {
    setHistory({ id: record.uuid, events: [], loading: true, error: "" });
    try {
      const result = await workflowJson<{ history: HistoryEvent[] }>(
        "/api/cert/" + record.uuid + "/history",
      );
      setHistory((current) =>
        current?.id === record.uuid
          ? { ...current, events: result.history, loading: false }
          : current,
      );
    } catch (failure) {
      setHistory((current) =>
        current?.id === record.uuid
          ? {
              ...current,
              error:
                failure instanceof Error
                  ? failure.message
                  : "Không tải được lịch sử",
              loading: false,
            }
          : current,
      );
    }
  }

  return (
    <div className="workspace-section">
      <div className="mb-4">
        <PageTitle level={2}>Sửa sai và phát hành văn bằng thay thế</PageTitle>
      </div>
      <Space wrap className="mb-4" size={10}>
        <Segmented<ReplacementStage>
          aria-label="Trạng thái hồ sơ thay thế"
          value={stage}
          options={replacementStages}
          onChange={(value) => {
            setStage(value);
            setPage(1);
          }}
        />
        <Input.Search
          placeholder="Họ tên, MSSV, số hiệu, số vào sổ"
          allowClear
          enterButton="Tìm"
          onSearch={(value) => {
            setSearch(value);
            setPage(1);
          }}
          style={{ width: 300, maxWidth: "100%" }}
        />
        <Button icon={<ReloadOutlined />} onClick={refresh} loading={loading}>
          Làm mới
        </Button>
        <Link href="/certificates">Về Sổ văn bằng</Link>
      </Space>
      {error && <Alert className="mb-4" type="error" showIcon title={error} />}
      <Table<ReplacementDiploma>
        rowKey="uuid"
        dataSource={data}
        loading={loading}
        scroll={{ x: 1220 }}
        locale={{
          emptyText: error
            ? "Chưa tải được dữ liệu"
            : "Chưa có hồ sơ thay thế ở trạng thái này",
        }}
        pagination={{
          current: page,
          pageSize: limit,
          total,
          showSizeChanger: true,
          pageSizeOptions: [10, 20, 50, 100],
          onChange: (current, size) => {
            setPage(size === limit ? current : 1);
            setLimit(size);
          },
        }}
        columns={[
          {
            title: "Hồ sơ thay thế",
            key: "student",
            width: 230,
            render: (_, record) => (
              <>
                <Typography.Text strong>{record.fullName}</Typography.Text>
                <br />
                MSSV: {record.mssv}
                <br />
                Mới: {record.soHieu} · {record.soVaoSo}
              </>
            ),
          },
          {
            title: "Văn bằng gốc",
            key: "source",
            width: 190,
            render: (_, record) => (
              <>
                <Link
                  href={
                    "/certificates?search=" +
                    encodeURIComponent(record.replaces?.certificateNo || "")
                  }
                >
                  {record.replaces?.certificateNo || "Chưa ghi nhận"}
                </Link>
                <br />
                Sổ: {record.replaces?.registryNo}
                <br />
                {record.previous?.fullName}
              </>
            ),
          },
          {
            title: "Lý do và căn cứ",
            key: "basis",
            width: 300,
            render: (_, record) => (
              <>
                <Typography.Paragraph
                  style={{ whiteSpace: "pre-wrap", marginBottom: 4 }}
                >
                  {record.replacementReference?.reason}
                </Typography.Paragraph>
                <Typography.Text type="secondary" style={{ fontSize: 12.5 }}>
                  {record.replacementReference?.basis}
                </Typography.Text>
                {record.rejection?.reason && (
                  <Alert
                    className="mt-2"
                    type="warning"
                    title={"Cần sửa: " + record.rejection.reason}
                  />
                )}
              </>
            ),
          },
          {
            title: "Tình trạng",
            key: "status",
            width: 210,
            render: (_, record) =>
              stage === "APPROVED" ? (
                <Tag color={record.status === "ON_CHAIN" ? "green" : "orange"}>
                  {record.status === "ON_CHAIN"
                    ? "Đã phát hành"
                    : record.status === "ANCHOR_PENDING"
                      ? "Chờ đồng bộ blockchain"
                      : record.status === "REPLACED"
                        ? "Đã được thay thế tiếp"
                        : "Đã thu hồi"}
                </Tag>
              ) : record.correctionErrors.length ? (
                <ul className="m-0 pl-4 text-xs text-red-600">
                  {record.correctionErrors.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : stage === "REQUESTED" ? (
                <Tag color="green">Sẵn sàng ký phát hành</Tag>
              ) : stage === "REJECTED" ? (
                <Tag color="orange">Chờ mở lại chỉnh sửa</Tag>
              ) : (
                <Tag color="blue">Đủ thông tin · Bản nháp</Tag>
              ),
          },
          {
            title: "Thao tác",
            key: "actions",
            width: 230,
            render: (_, record) => {
              const hasErrors = !!record.correctionErrors.length;
              const isRowBusy = quickBusyId === record.uuid;
              const openModal = (kind: ModalActionKind) => {
                actionForm.resetFields();
                setModalAction({ record, kind });
              };
              const openPreviewPdf = () =>
                window.open(
                  "/api/cert/" + record.uuid + "/preview",
                  "_blank",
                  "noopener,noreferrer",
                );
              const openFinalPdf = () =>
                window.open(
                  "/api/cert/" + record.uuid + "/pdf",
                  "_blank",
                  "noopener,noreferrer",
                );

              const menuItems: MenuProps["items"] = [
                ...(stage === "DRAFT" && !hasErrors
                  ? [
                      {
                        key: "edit",
                        icon: <EditOutlined />,
                        label: "Sửa thông tin",
                        onClick: () => setEditor(record),
                      },
                    ]
                  : []),
                ...(stage === "DRAFT" || stage === "REQUESTED"
                  ? [
                      {
                        key: "compare",
                        icon: <SwapOutlined />,
                        label: "Đối chiếu chi tiết",
                        onClick: () => setComparison(record),
                      },
                    ]
                  : []),
                {
                  key: "history",
                  icon: <HistoryOutlined />,
                  label: "Lịch sử xử lý",
                  onClick: () => void openHistory(record),
                },
                ...(stage === "REQUESTED"
                  ? [
                      { type: "divider" as const },
                      {
                        key: "reject",
                        danger: true,
                        label: "Trả lại để sửa",
                        onClick: () => openModal("reject"),
                      },
                    ]
                  : []),
              ];

              return (
                <Space size={6}>
                  {stage === "DRAFT" &&
                    (hasErrors ? (
                      <Button
                        type="primary"
                        size="small"
                        icon={<EditOutlined />}
                        onClick={() => setEditor(record)}
                      >
                        Sửa thông tin
                      </Button>
                    ) : (
                      <Popconfirm
                        title="Chốt hồ sơ sang Chờ ký phát hành?"
                        description={`Khóa bản nháp ${record.soHieu} (${record.fullName}) để chuyển sang bước ký số.`}
                        okText="Chốt ngay"
                        cancelText="Hủy"
                        okButtonProps={{ loading: isRowBusy }}
                        onConfirm={() =>
                          void quickTransition(record, "submit")
                        }
                      >
                        <Tooltip title="Khóa bản nháp để chuyển sang danh sách Chờ ký phát hành (không cần nhập lại lý do)">
                          <Button
                            type="primary"
                            size="small"
                            icon={<SendOutlined />}
                            loading={isRowBusy}
                          >
                            Chốt hồ sơ
                          </Button>
                        </Tooltip>
                      </Popconfirm>
                    ))}

                  {stage === "REQUESTED" && (
                    <Tooltip title="Kiểm tra đối chiếu lần cuối và ký số phát hành">
                      <Button
                        type="primary"
                        size="small"
                        icon={<CheckOutlined />}
                        disabled={hasErrors}
                        onClick={() => openModal("approve")}
                      >
                        Ký phát hành
                      </Button>
                    </Tooltip>
                  )}

                  {stage === "REJECTED" && (
                    <Popconfirm
                      title="Mở lại hồ sơ để chỉnh sửa?"
                      description={`Chuyển hồ sơ ${record.soHieu} về mục Đang soạn để cập nhật thông tin.`}
                      okText="Mở lại"
                      cancelText="Hủy"
                      okButtonProps={{ loading: isRowBusy }}
                      onConfirm={() => void quickTransition(record, "reopen")}
                    >
                      <Button
                        type="primary"
                        size="small"
                        icon={<RollbackOutlined />}
                        loading={isRowBusy}
                      >
                        Mở lại sửa
                      </Button>
                    </Popconfirm>
                  )}

                  {stage === "APPROVED" && record.status === "ON_CHAIN" && (
                    <Button
                      type="primary"
                      size="small"
                      icon={<FilePdfOutlined />}
                      onClick={openFinalPdf}
                    >
                      Xem PDF
                    </Button>
                  )}

                  {(stage === "DRAFT" || stage === "REQUESTED") &&
                    !hasErrors && (
                      <Tooltip title="Xem trước file PDF văn bằng thay thế">
                        <Button
                          size="small"
                          icon={<FilePdfOutlined />}
                          onClick={openPreviewPdf}
                        >
                          PDF
                        </Button>
                      </Tooltip>
                    )}

                  {(stage === "REJECTED" || stage === "APPROVED") && (
                    <Tooltip title="Đối chiếu văn bằng gốc và bản thay thế">
                      <Button
                        size="small"
                        icon={<SwapOutlined />}
                        onClick={() => setComparison(record)}
                      >
                        Đối chiếu
                      </Button>
                    </Tooltip>
                  )}

                  <Dropdown menu={{ items: menuItems }} trigger={["click"]}>
                    <Button
                      size="small"
                      aria-label="Thao tác khác"
                      title="Thao tác khác"
                      icon={<MoreOutlined />}
                    />
                  </Dropdown>
                </Space>
              );
            },
          },
        ]}
      />

      {editor && (
        <CorrectionEditor
          replacement
          record={{ ...editor, workflowStatus: "DRAFT", rejection: null }}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            refresh();
          }}
        />
      )}

      {/* Hộp thoại đối chiếu đầy đủ */}
      <Modal
        open={!!comparison}
        title="Đối chiếu văn bằng gốc và văn bằng thay thế"
        width="min(980px, calc(100vw - 24px))"
        footer={null}
        onCancel={() => setComparison(null)}
      >
        <Table
          pagination={false}
          size="small"
          scroll={{ x: 600 }}
          rowKey="key"
          dataSource={buildComparisonRows(comparison)}
          columns={[
            { title: "Thông tin", dataIndex: "label", width: 200 },
            { title: "Văn bằng gốc", dataIndex: "before" },
            {
              title: "Văn bằng thay thế",
              key: "after",
              render: (_, row) => (
                <Space size={6} wrap>
                  <Typography.Text
                    strong={row.changed}
                    style={row.changed ? { color: "#0057d9" } : undefined}
                  >
                    {row.after}
                  </Typography.Text>
                  {row.changed && (
                    <Tag
                      color="blue"
                      style={{ margin: 0, fontSize: 11, borderRadius: 999 }}
                    >
                      Đã đổi
                    </Tag>
                  )}
                </Space>
              ),
            },
          ]}
        />
        <Descriptions
          className="mt-4"
          bordered
          size="small"
          column={1}
          items={[
            {
              key: "reason",
              label: "Lý do đính chính",
              children: comparison?.replacementReference?.reason || "—",
            },
            {
              key: "basis",
              label: "Căn cứ pháp lý",
              children: comparison?.replacementReference?.basis || "—",
            },
          ]}
        />
      </Modal>

      {/* Hộp thoại Ký phát hành (kiểm tra lần cuối, không bắt gõ lại) & Trả lại sửa */}
      <Modal
        open={!!modalAction}
        title={
          modalAction?.kind === "approve"
            ? "Kiểm tra lần cuối & Ký phát hành văn bằng thay thế"
            : "Trả hồ sơ về trạng thái Cần sửa lại"
        }
        width={
          modalAction?.kind === "approve"
            ? "min(760px, calc(100vw - 24px))"
            : "min(520px, calc(100vw - 24px))"
        }
        confirmLoading={busy}
        onOk={() => void confirmModalAction()}
        onCancel={() => {
          if (!busy) setModalAction(null);
        }}
        okText={
          modalAction?.kind === "approve"
            ? "Xác nhận ký & phát hành"
            : "Trả lại để sửa"
        }
        okButtonProps={
          modalAction?.kind === "reject" ? { danger: true } : undefined
        }
        cancelText="Đóng"
        maskClosable={!busy}
        cancelButtonProps={{ disabled: busy }}
      >
        {modalAction?.kind === "approve" ? (
          <div>
            {/* Tóm tắt định danh + nút Xem trước PDF */}
            <div
              className="flex flex-wrap items-center justify-between gap-3 p-3 mb-4 rounded-xl"
              style={{ background: "#f8fbff", border: "1px solid #dbe6f5" }}
            >
              <div>
                <Space size={8} wrap>
                  <SafetyCertificateOutlined style={{ color: "#0057d9" }} />
                  <Typography.Text strong style={{ fontSize: 15 }}>
                    {modalAction.record.fullName}
                  </Typography.Text>
                  <Tag style={{ margin: 0 }}>MSSV {modalAction.record.mssv}</Tag>
                </Space>
                <div className="text-xs text-slate-600 mt-1">
                  Số hiệu cũ:{" "}
                  <Typography.Text code>
                    {modalAction.record.replaces?.certificateNo || "—"}
                  </Typography.Text>{" "}
                  <SwapRightOutlined /> Số hiệu mới:{" "}
                  <Typography.Text code strong>
                    {modalAction.record.soHieu}
                  </Typography.Text>{" "}
                  (Vào sổ: {modalAction.record.soVaoSo})
                </div>
              </div>
              <Button
                icon={<FilePdfOutlined />}
                onClick={() =>
                  window.open(
                    "/api/cert/" + modalAction.record.uuid + "/preview",
                    "_blank",
                    "noopener,noreferrer",
                  )
                }
              >
                Xem trước PDF mới
              </Button>
            </div>

            {/* Bảng các mục thay đổi so với bản gốc */}
            <div className="mb-4">
              <Typography.Text
                strong
                style={{ display: "block", marginBottom: 8, fontSize: 13 }}
              >
                Các thông tin thay đổi so với văn bằng gốc (
                {approveChangedRows.length} mục):
              </Typography.Text>
              <Table
                pagination={false}
                size="small"
                scroll={{ x: 480 }}
                rowKey="key"
                dataSource={approveChangedRows}
                locale={{
                  emptyText: "Cấp lại giữ nguyên nội dung học vụ",
                }}
                columns={[
                  { title: "Mục thông tin", dataIndex: "label", width: 170 },
                  {
                    title: "Bản gốc",
                    dataIndex: "before",
                    render: (val: string) => (
                      <Typography.Text delete type="secondary">
                        {val}
                      </Typography.Text>
                    ),
                  },
                  {
                    title: "Bản thay thế mới",
                    dataIndex: "after",
                    render: (val: string) => (
                      <Typography.Text strong style={{ color: "#0057d9" }}>
                        {val}
                      </Typography.Text>
                    ),
                  },
                ]}
              />
            </div>

            {/* Lý do & Căn cứ đã lưu */}
            <Descriptions
              bordered
              size="small"
              column={1}
              className="mb-4"
              items={[
                {
                  key: "reason",
                  label: "Lý do đính chính",
                  children:
                    modalAction.record.replacementReference?.reason || "—",
                },
                {
                  key: "basis",
                  label: "Căn cứ quyết định",
                  children:
                    modalAction.record.replacementReference?.basis || "—",
                },
              ]}
            />

            <Alert
              className="mb-3"
              type="warning"
              showIcon
              title={`Khi xác nhận, văn bằng gốc (${modalAction.record.replaces?.certificateNo || "bản cũ"}) sẽ ngừng hiệu lực và thu hồi trên Blockchain, đồng thời ký số phát hành bản mới.`}
            />

            <Form form={actionForm} disabled={busy} layout="vertical">
              <Form.Item
                name="note"
                label="Ghi chú thêm vào nhật ký ký số (không bắt buộc)"
                style={{ marginBottom: 0 }}
              >
                <Input
                  maxLength={2000}
                  placeholder="Để trống để hệ thống tự ghi nhận theo căn cứ quyết định ở trên"
                />
              </Form.Item>
            </Form>
          </div>
        ) : (
          <div>
            <Typography.Paragraph className="mb-3">
              Hồ sơ: <strong>{modalAction?.record.fullName}</strong> · Số hiệu
              mới: <Typography.Text code>{modalAction?.record.soHieu}</Typography.Text>
            </Typography.Paragraph>
            <div className="mb-3">
              <Typography.Text
                type="secondary"
                style={{ fontSize: 12, display: "block", marginBottom: 6 }}
              >
                Chọn nhanh nội dung cần chỉnh sửa:
              </Typography.Text>
              <Space wrap size={[6, 6]}>
                {REJECT_QUICK_REASONS.map((reasonText) => (
                  <Button
                    key={reasonText}
                    size="small"
                    style={{ borderRadius: 999 }}
                    onClick={() => actionForm.setFieldValue("note", reasonText)}
                  >
                    {reasonText}
                  </Button>
                ))}
              </Space>
            </div>
            <Form form={actionForm} disabled={busy} layout="vertical">
              <Form.Item
                name="note"
                label="Nội dung cần sửa lại"
                rules={[
                  {
                    required: true,
                    whitespace: true,
                    message: "Vui lòng ghi ngắn gọn nội dung cần sửa lại",
                  },
                ]}
                style={{ marginBottom: 0 }}
              >
                <Input.TextArea
                  maxLength={2000}
                  rows={3}
                  showCount
                  placeholder="Ghi rõ mục thông tin cần kiểm tra hoặc sửa lại..."
                />
              </Form.Item>
            </Form>
          </div>
        )}
      </Modal>

      <Modal
        open={!!history}
        title="Lịch sử hồ sơ thay thế"
        width="min(560px, calc(100vw - 24px))"
        footer={null}
        onCancel={() => setHistory(null)}
      >
        {history?.loading ? (
          "Đang tải lịch sử…"
        ) : history?.error ? (
          <Alert type="error" title={history.error} />
        ) : (
          <Timeline
            items={history?.events.map((event) => ({
              key: event.id,
              content: (
                <>
                  <strong>
                    {replacementEventLabels[event.eventType] ||
                      correctionEventLabels[event.eventType] ||
                      event.eventType}
                  </strong>
                  <br />
                  {dashboardTime(event.createdAt)}
                  <Typography.Paragraph style={{ whiteSpace: "pre-wrap" }}>
                    {event.reason}
                  </Typography.Paragraph>
                </>
              ),
            }))}
          />
        )}
      </Modal>
    </div>
  );
}
