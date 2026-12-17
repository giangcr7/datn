"use client";

import PageTitle from "@/components/PageTitle";
import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  getDiplomaActions,
  getWorkspace,
  type WorkspaceUser,
} from "@/lib/workspace-access";
import { generateCertPDF, openCertPDF } from "@/lib/generateCertPDF";
import { downloadReport } from "@/lib/reports";
import {
  describeRegisterFilters,
  emptyRegisterFilters,
  registerDate,
  registerParams,
  registerStatuses,
  type RegisterFilters,
} from "@/lib/diploma-register";
import {
  Table,
  Button,
  Typography,
  Tag,
  message,
  Modal,
  Space,
  Tooltip,
  Timeline,
  Spin,
  Input,
  Descriptions,
  Dropdown,
  Alert,
  Col,
  Form,
  InputNumber,
  Row,
  Select,
} from "antd";
import {
  SafetyCertificateOutlined,
  CheckCircleFilled,
  CloseCircleFilled,
  ReloadOutlined,
  DownloadOutlined,
  MoreOutlined,
  EyeOutlined,
  HistoryOutlined,
  FileExcelOutlined,
  FilePdfOutlined,
  StopOutlined,
  SwapOutlined,
} from "@ant-design/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import DiplomaDiffPanel from "@/components/DiplomaDiffPanel";
import {
  downloadAuditEvidenceJson,
  printAuditEvidenceReport,
} from "@/lib/audit-evidence";
import RegisterQuickSearch from "@/components/RegisterQuickSearch";
import { replacementEventLabels } from "@/lib/diploma-replacements";

const { Text } = Typography;

const REVOKE_REASON_PRESETS = [
  {
    key: "eligibility",
    label: "Không đủ điều kiện tốt nghiệp",
    text: "Thu hồi do kết quả hậu kiểm xác định người học không đủ điều kiện công nhận tốt nghiệp theo quy chế đào tạo.",
  },
  {
    key: "violation",
    label: "Vi phạm quy chế thi / học vụ",
    text: "Thu hồi do vi phạm nghiêm trọng quy chế thi, kiểm tra hoặc gian lận học thuật trong quá trình đào tạo.",
  },
  {
    key: "invalid_dossier",
    label: "Hồ sơ / chứng chỉ không hợp lệ",
    text: "Thu hồi do hồ sơ xét tuyển hoặc văn bằng, chứng chỉ điều kiện chuẩn đầu ra được xác minh không hợp lệ.",
  },
  {
    key: "inspection",
    label: "Theo kết luận thanh tra / kiểm tra",
    text: "Thu hồi và hủy bỏ hiệu lực văn bằng theo kết luận thanh tra, kiểm tra của cơ quan có thẩm quyền.",
  },
];

function todayVietnameseDate() {
  const now = new Date();
  const d = String(now.getDate()).padStart(2, "0");
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const y = now.getFullYear();
  return `${d}/${m}/${y}`;
}
const eventLabels: Record<string, string> = {
  ...replacementEventLabels,
  IMPORTED_DRAFT: "Hoàn tất rà soát và lưu hồ sơ",
  REVIEWED_ISSUE_DATE: "Đối soát ngày cấp theo hồ sơ gốc",
  REQUESTED: "Lưu hồ sơ chờ xử lý",
  APPROVED: "Cán bộ đã duyệt phát hành",
  CAMPUS_PDF_SIGNED: "Cơ sở đã ký số PDF",
  REJECTED: "Cán bộ từ chối",
  REOPENED: "Mở lại để bổ sung",
  CORRECTED: "Bổ sung hồ sơ sau từ chối",
  RESUBMITTED: "Trình duyệt lại hồ sơ",
  ANCHOR_COMMITTED: "Blockchain đã xác nhận giao dịch",
  ANCHOR_RETRY_REQUESTED: "Yêu cầu khôi phục giao dịch blockchain",
  REVOKED: "Thu hồi văn bằng",
};

export default function CertificatesClient({
  user,
  initialSearch = "",
}: {
  user: WorkspaceUser;
  initialSearch?: string;
}) {
  const router = useRouter();
  const workspace = getWorkspace(user);
  const [detailRecord, setDetailRecord] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [loadingVerify, setLoadingVerify] = useState<Record<string, boolean>>(
    {},
  );
  const [auditRecord, setAuditRecord] = useState<any>(null);
  const [revokeRecord, setRevokeRecord] = useState<any>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [revokeBasis, setRevokeBasis] = useState("");
  const [revokeConfirmCode, setRevokeConfirmCode] = useState("");
  const [revoking, setRevoking] = useState(false);
  const [auditHistory, setAuditHistory] = useState<any[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [certData, setCertData] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [filters, setFilters] = useState(() =>
    emptyRegisterFilters(initialSearch),
  );
  const [appliedFilters, setAppliedFilters] = useState(() =>
    emptyRegisterFilters(initialSearch),
  );
  const [loadError, setLoadError] = useState("");
  const [exporting, setExporting] = useState<"xlsx" | "pdf" | null>(null);
  const requestId = useRef(0);
  const registerAbort = useRef<AbortController | null>(null);
  const detailCache = useRef(new Map<string, any>());
  const detailRequestId = useRef(0);
  const [pagination, setPagination] = useState({
    current: 1,
    pageSize: 20,
    total: 0,
  });

  const exportRegister = async (format: "xlsx" | "pdf") => {
    if (exporting || loading || !pagination.total) return;
    setExporting(format);
    try {
      message.loading({ content: "Đang xuất sổ phát hành...", key: "export" });
      await downloadReport("register", format, appliedFilters);
      message.success({ content: "Đã xuất sổ phát hành", key: "export" });
    } catch (error) {
      message.error({
        content:
          error instanceof Error
            ? error.message
            : "Không xuất được sổ phát hành",
        key: "export",
      });
    } finally {
      setExporting(null);
    }
  };

  const fetchCerts = useCallback(
    async (page: number, limit: number, nextFilters: RegisterFilters) => {
      const currentRequest = ++requestId.current;
      registerAbort.current?.abort();
      const controller = new AbortController();
      registerAbort.current = controller;
      setLoading(true);
      setLoadError("");
      try {
        const res = await fetch(
          `/api/certificates?${registerParams(nextFilters, page, limit)}`,
          { cache: "no-store", signal: controller.signal },
        );
        const json = await res.json();
        if (currentRequest !== requestId.current) return;
        if (!res.ok || !json.success)
          throw new Error(json.error || "Không tải được sổ văn bằng");
        setCertData(json.data);
        setPagination({
          current: page,
          pageSize: limit,
          total: json.pagination.total,
        });
      } catch (error) {
        if (currentRequest !== requestId.current) return;
        setLoadError(
          error instanceof Error ? error.message : "Không kết nối được máy chủ",
        );
        setCertData([]);
        setPagination({ current: 1, pageSize: limit, total: 0 });
      } finally {
        if (currentRequest === requestId.current) setLoading(false);
      }
    },
    [],
  );

  const cancelPendingFetch = useCallback(() => {
    requestId.current++;
    registerAbort.current?.abort();
  }, []);

  useEffect(() => {
    const initialFilters = emptyRegisterFilters(initialSearch);
    setFilters(initialFilters);
    setAppliedFilters(initialFilters);
    void fetchCerts(1, 20, initialFilters);
    return cancelPendingFetch;
  }, [fetchCerts, initialSearch, cancelPendingFetch]);

  const applyFilters = (nextSearch?: string) => {
    if (
      filters.issuedFrom &&
      filters.issuedTo &&
      filters.issuedFrom > filters.issuedTo
    ) {
      message.warning("Ngày cấp từ phải trước hoặc bằng ngày cấp đến");
      return;
    }
    const nextFilters = { ...filters, search: nextSearch ?? filters.search };
    setFilters(nextFilters);
    setAppliedFilters(nextFilters);
    void fetchCerts(1, pagination.pageSize, nextFilters);
  };

  const refreshCertificates = async () => {
    setRefreshing(true);
    try {
      await fetchCerts(pagination.current, pagination.pageSize, appliedFilters);
    } finally {
      setRefreshing(false);
    }
  };

  React.useEffect(() => {
    if (!auditRecord) return;
    setAuditLoading(true);
    setAuditHistory([]);
    fetch(`/api/audit?certUUID=${auditRecord.uuid}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setAuditHistory(d.history);
        else message.error("Lỗi: " + d.error);
      })
      .catch(() => message.error("Không thể tải lịch sử xử lý hồ sơ"))
      .finally(() => setAuditLoading(false));
  }, [auditRecord]);

  const resetRevokeModal = () => {
    setRevokeRecord(null);
    setRevokeReason("");
    setRevokeBasis("");
    setRevokeConfirmCode("");
  };

  const handleRevoke = async () => {
    if (!revokeRecord) return;
    const cleanReason = revokeReason.trim();
    const cleanBasis = revokeBasis.trim();
    const expectedCode = (
      revokeRecord.soHieu ||
      revokeRecord.mssv ||
      ""
    ).trim();
    if (!cleanReason) {
      message.warning("Vui lòng nhập hoặc chọn lý do thu hồi văn bằng!");
      return;
    }
    if (!cleanBasis) {
      message.warning(
        "Vui lòng nhập số, ngày quyết định căn cứ thu hồi văn bằng!",
      );
      return;
    }
    if (expectedCode && revokeConfirmCode.trim() !== expectedCode) {
      message.warning(
        `Vui lòng nhập chính xác "${expectedCode}" để xác nhận thu hồi!`,
      );
      return;
    }
    const composedReason = `${cleanReason}${cleanReason.endsWith(".") ? "" : "."} Căn cứ: ${cleanBasis}`.slice(
      0,
      2000,
    );
    setRevoking(true);
    try {
      const res = await fetch("/api/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          certUUID: revokeRecord.uuid,
          reason: composedReason,
        }),
      });
      const data = await res.json();
      if (data.success) {
        message.success(
          "Đã thu hồi văn bằng và gửi giao dịch hủy hiệu lực lên sổ cái Blockchain!",
        );
        detailCache.current.delete(revokeRecord.uuid);
        resetRevokeModal();
        await fetchCerts(
          pagination.current,
          pagination.pageSize,
          appliedFilters,
        );
      } else {
        message.error("Lỗi: " + data.error);
      }
    } catch {
      message.error("Lỗi kết nối máy chủ!");
    } finally {
      setRevoking(false);
    }
  };

  const handleVerify = async (record: any) => {
    setLoadingVerify((prev) => ({ ...prev, [record.uuid]: true }));
    try {
      const res = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          record.proof || {
            uuid: record.uuid,
            certUUID: record.uuid,
            certHash: record.certHash,
            fullName: record.fullName,
            mssv: record.mssv,
            major: record.major,
            gpa: record.gpa,
            grade: record.grade,
            issueDate: record.issueDate,
            soHieu: record.soHieu,
            soVaoSo: record.soVaoSo,
            className: record.className,
            namTotNghiep: record.namTotNghiep,
          },
        ),
      });
      const result = await res.json();

      if (!result.success) {
        Modal.error({
          title: "Lỗi xác thực",
          content: result.error || "Không thể kết nối hệ thống xác thực.",
        });
        return;
      }

      const { isValid, details } = result;

      Modal[isValid ? "success" : "error"]({
        title: isValid ? (
          <span>
            <CheckCircleFilled style={{ color: "#52c41a", marginRight: 8 }} />
            Văn bằng hợp lệ
          </span>
        ) : (
          <span>
            <CloseCircleFilled style={{ color: "#ff4d4f", marginRight: 8 }} />
            CHƯA XÁC MINH ĐƯỢC
          </span>
        ),
        width: 560,
        content: (
          <div style={{ fontSize: 13 }}>
            <p
              style={{
                marginBottom: 12,
                color: isValid ? "#389e0d" : "#cf1322",
                fontWeight: 500,
              }}
            >
              {result.message}
            </p>
            {details && (
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <tbody>
                  {[
                    ["Sinh viên", details.studentName],
                    ["Ngành đào tạo", details.major],
                    ["Số hiệu văn bằng", details.soHieu],
                    ["Số vào sổ", details.soVaoSo],
                    ["Năm tốt nghiệp", details.namTotNghiep],
                  ].map(([label, value]) => (
                    <tr
                      key={label}
                      style={{ borderBottom: "1px solid #f0f0f0" }}
                    >
                      <td
                        style={{
                          padding: "6px 8px",
                          color: "#888",
                          width: 130,
                        }}
                      >
                        {label}
                      </td>
                      <td style={{ padding: "6px 8px", fontWeight: 500 }}>
                        {value || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ),
      });
    } catch {
      message.error("Lỗi kết nối server xác thực!");
    } finally {
      setLoadingVerify((prev) => ({ ...prev, [record.uuid]: false }));
    }
  };

  const openCertificateDetail = async (record: any) => {
    const currentRequest = ++detailRequestId.current;
    const cached = detailCache.current.get(record.uuid);
    setDetailRecord(cached || record);
    setDetailLoading(!cached);
    setDetailError("");
    try {
      const response = await fetch(`/api/cert/${encodeURIComponent(record.uuid)}`, {
        cache: "no-store",
      });
      const json = await response.json();
      if (!response.ok || json.success === false)
        throw new Error(json.error || "Không tải được chi tiết văn bằng");
      if (currentRequest !== detailRequestId.current) return;
      const detail = json.data ?? json;
      detailCache.current.set(record.uuid, detail);
      setDetailRecord(detail);
    } catch (error) {
      if (currentRequest === detailRequestId.current && !cached)
        setDetailError(
          error instanceof Error
            ? error.message
            : "Không tải được chi tiết văn bằng",
        );
    } finally {
      if (currentRequest === detailRequestId.current) setDetailLoading(false);
    }
  };

  const statusLabels = registerStatuses;

  const columns = [
    {
      title: "STT",
      key: "index",
      width: 65,
      render: (_value: unknown, _record: unknown, index: number) =>
        (pagination.current - 1) * pagination.pageSize + index + 1,
    },
    { title: "Họ và tên", dataIndex: "fullName", key: "fullName", width: 180 },
    {
      title: "MSSV",
      dataIndex: "mssv",
      key: "mssv",
      width: 120,
      render: (v: string) => v || <i style={{ color: "#bbb" }}>—</i>,
    },
    { title: "Ngành đào tạo", dataIndex: "major", key: "major" },
    {
      title: "Năm tốt nghiệp",
      dataIndex: "namTotNghiep",
      key: "namTotNghiep",
      width: 110,
    },
    { title: "Xếp loại", dataIndex: "grade", key: "grade", width: 130 },
    { title: "Số hiệu", dataIndex: "soHieu", key: "soHieu", width: 180 },
    { title: "Số vào sổ", dataIndex: "soVaoSo", key: "soVaoSo", width: 180 },
    {
      title: "Ngày cấp",
      dataIndex: "issueDate",
      key: "issueDate",
      width: 110,
      render: (value: string | null) => registerDate(value) || "Chưa có",
    },
    {
      title: "Quyết định tốt nghiệp",
      dataIndex: "decisionNo",
      key: "decisionNo",
      width: 180,
      render: (value: string | null) => value || "—",
    },
    {
      title: "Trạng thái",
      dataIndex: "status",
      key: "status",
      width: 160,
      render: (status: string) => (
        <Tag color={statusLabels[status]?.color || "default"}>
          {statusLabels[status]?.label || status}
        </Tag>
      ),
    },
    {
      title: "Thao tác",
      key: "action",
      width: 240,
      render: (_: any, record: any) => {
        const actions = getDiplomaActions(user, record);
        const isStaff = user.role === "university" || user.role === "admin";
        const canAccessPdf =
          (actions.view || actions.share) &&
          ["ON_CHAIN", "REVOKED", "REPLACED"].includes(record.status || "");
        const hasArchivedPdf =
          isStaff &&
          !!record.signedPdfHash &&
          ["REPLACED", "REVOKED"].includes(record.status || "");
        const hasReplacementPdf =
          record.status === "REPLACED" &&
          !!record.replacement?.committed &&
          !!record.replacement?.uuid;
        const canOpenRowPdf =
          !!record.signedPdfAvailable ||
          hasArchivedPdf ||
          (!isStaff && hasReplacementPdf);

        const openRowPdf = async () => {
          try {
            if (record.signedPdfAvailable) {
              await openCertPDF(record, "issued");
            } else if (hasArchivedPdf) {
              await openCertPDF(record, "archive");
            } else if (hasReplacementPdf) {
              await openCertPDF(
                { uuid: record.replacement.uuid },
                "issued",
              );
            }
          } catch (error) {
            message.error(
              error instanceof Error
                ? error.message
                : "Không mở được PDF văn bằng",
            );
          }
        };

        const items = [
          {
            key: "detail",
            icon: <EyeOutlined />,
            label: "Chi tiết",
            onClick: () => void openCertificateDetail(record),
          },
          ...(hasReplacementPdf
            ? [
                {
                  key: "view-replacement-pdf",
                  icon: <FilePdfOutlined />,
                  label: `Xem PDF bản thay thế mới (${record.replacement.soHieu})`,
                  onClick: async () => {
                    try {
                      await openCertPDF(
                        { uuid: record.replacement.uuid },
                        "issued",
                      );
                    } catch (error) {
                      message.error(
                        error instanceof Error
                          ? error.message
                          : "Không mở được PDF bản thay thế",
                      );
                    }
                  },
                },
              ]
            : []),
          ...(canAccessPdf && record.signedPdfAvailable
            ? [
                {
                  key: "download-pdf",
                  icon: <DownloadOutlined />,
                  label: "Tải PDF đã ký số",
                  onClick: async () => {
                    try {
                      await generateCertPDF(record, undefined, "issued");
                    } catch (error) {
                      message.error(
                        error instanceof Error
                          ? error.message
                          : "Không tải được PDF",
                      );
                    }
                  },
                },
              ]
            : []),
          ...(canAccessPdf && hasArchivedPdf
            ? [
                {
                  key: "download-archive-pdf",
                  icon: <DownloadOutlined />,
                  label: "Tải PDF gốc lưu trữ",
                  onClick: async () => {
                    try {
                      await generateCertPDF(record, undefined, "archive");
                    } catch (error) {
                      message.error(
                        error instanceof Error
                          ? error.message
                          : "Không tải được PDF gốc lưu trữ",
                      );
                    }
                  },
                },
              ]
            : []),
          ...(actions.history
            ? [
                {
                  key: "history",
                  icon: <HistoryOutlined />,
                  label: "Lịch sử xử lý",
                  onClick: () => setAuditRecord(record),
                },
              ]
            : []),
          ...(actions.replace
            ? [
                {
                  key: "replacement",
                  icon: <SwapOutlined />,
                  label: "Sửa sai và phát hành thay thế",
                  onClick: () =>
                    router.push(
                      "/certificates/" +
                        encodeURIComponent(record.uuid) +
                        "/replace",
                    ),
                },
              ]
            : []),
          ...(record.replacement && workspace.kind === "approver"
            ? [
                {
                  key: "replacement-file",
                  icon: <SwapOutlined />,
                  label: "Xem hồ sơ thay thế",
                  onClick: () => {
                    window.location.href =
                      "/pending?view=replacements&stage=" +
                      record.replacement.workflowStatus;
                  },
                },
              ]
            : []),
          ...(actions.revoke
            ? [
                { type: "divider" as const },
                {
                  key: "revoke",
                  danger: true,
                  icon: <StopOutlined />,
                  label: "Thu hồi & hủy bỏ văn bằng",
                  onClick: () => {
                    setRevokeRecord(record);
                    setRevokeReason("");
                    setRevokeBasis("");
                    setRevokeConfirmCode("");
                  },
                },
              ]
            : []),
        ];
        return (
          <Space>
            {actions.verify && (
              <Button
                type="primary"
                size="small"
                icon={<SafetyCertificateOutlined />}
                loading={loadingVerify[record.uuid]}
                onClick={() => handleVerify(record)}
              >
                Xác thực
              </Button>
            )}
            {canAccessPdf && (
              <Tooltip
                title={
                  record.signedPdfAvailable
                    ? "Xem trực tiếp file PDF văn bằng đã ký số"
                    : hasArchivedPdf
                      ? record.status === "REPLACED"
                        ? `Xem bản PDF gốc lưu trữ (đã được thay thế${record.replacement?.soHieu ? ` bởi ${record.replacement.soHieu}` : ""})`
                        : "Xem bản PDF gốc lưu trữ (văn bằng đã bị thu hồi)"
                      : hasReplacementPdf
                        ? `Mở PDF văn bằng thay thế mới (${record.replacement.soHieu})`
                        : "Chưa có PDF phát hành"
                }
              >
                <Button
                  size="small"
                  aria-label="Xem PDF văn bằng"
                  icon={<FilePdfOutlined />}
                  disabled={!canOpenRowPdf}
                  onClick={() => void openRowPdf()}
                >
                  {!isStaff && hasReplacementPdf ? "PDF mới" : "PDF"}
                </Button>
              </Tooltip>
            )}
            <Dropdown menu={{ items }} trigger={["click"]}>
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
  ];

  return (
    <div className="workspace-page">
      {workspace.kind === "approver" && (
        <div className="mb-4">
          <Link href="/pending?view=replacements">
            Quản lý hồ sơ sửa sai và phát hành thay thế
          </Link>
        </div>
      )}
      <Modal
        open={!!detailRecord}
        onCancel={() => {
          detailRequestId.current += 1;
          setDetailRecord(null);
          setDetailError("");
        }}
        footer={null}
        title={
          detailRecord
            ? `Chi tiết văn bằng${detailRecord.soHieu ? ` — ${detailRecord.soHieu}` : ""}`
            : "Chi tiết văn bằng"
        }
        width="min(820px, calc(100vw - 24px))"
      >
        {detailLoading ? (
          <div className="flex justify-center py-12">
            <Spin tip="Đang tải đầy đủ thông tin văn bằng..." />
          </div>
        ) : detailError ? (
          <Alert
            type="error"
            showIcon
            title="Không tải được chi tiết"
            description={detailError}
          />
        ) : detailRecord ? (
          <>
            {detailRecord.replaces && (
              <Alert
                className="mb-4"
                type="info"
                showIcon
                title={
                  "Văn bằng thay thế cho số hiệu " +
                  detailRecord.replaces.certificateNo
                }
              />
            )}
            {detailRecord.replacement && (
              <Alert
                className="mb-4"
                type="warning"
                showIcon
                title={"Có hồ sơ thay thế: " + detailRecord.replacement.soHieu}
                description={
                  detailRecord.replacement.committed
                    ? "Văn bằng thay thế đã được ghi nhận. Bản cũ không còn hiệu lực."
                    : detailRecord.status === "REPLACED"
                      ? "Bản cũ đã ngừng hiệu lực. Văn bằng thay thế đang chờ đồng bộ."
                      : "Hồ sơ thay thế đang được xử lý; bản cũ chưa tự ngừng hiệu lực."
                }
              />
            )}
            <Descriptions
              title="Thông tin chính"
              column={1}
              bordered
              size="small"
              items={[
                {
                  key: "student",
                  label: "Sinh viên",
                  children: detailRecord.fullName,
                },
                {
                  key: "mssv",
                  label: "Mã sinh viên",
                  children: detailRecord.mssv,
                },
                {
                  key: "dob",
                  label: "Ngày sinh",
                  children: registerDate(detailRecord.dob) || "—",
                },
                {
                  key: "campus",
                  label: "Cơ sở lập hồ sơ",
                  children: detailRecord.campusName || detailRecord.org,
                },
                {
                  key: "issuer",
                  label: "Đơn vị phát hành",
                  children: detailRecord.issuingCampusName || "Chưa phát hành",
                },
                {
                  key: "major",
                  label: "Ngành đào tạo",
                  children: detailRecord.major,
                },
                {
                  key: "gpa",
                  label: "GPA",
                  children: detailRecord.gpa ?? "Nguồn không có",
                },
                {
                  key: "grade",
                  label: "Xếp loại",
                  children: detailRecord.grade || "—",
                },
                {
                  key: "year",
                  label: "Năm tốt nghiệp",
                  children: detailRecord.namTotNghiep,
                },
                {
                  key: "number",
                  label: "Số hiệu văn bằng",
                  children: detailRecord.soHieu,
                },
                {
                  key: "registry",
                  label: "Số vào sổ",
                  children: detailRecord.soVaoSo,
                },
                {
                  key: "date",
                  label: "Ngày cấp",
                  children:
                    registerDate(detailRecord.issueDate) || "Chưa xác nhận",
                },
                {
                  key: "decision",
                  label: "Quyết định tốt nghiệp",
                  children:
                    [
                      detailRecord.decisionNo,
                      registerDate(detailRecord.decisionDate),
                    ]
                      .filter(Boolean)
                      .join(" — ") || "—",
                },
                {
                  key: "revocation",
                  label: "Thông tin thu hồi",
                  children:
                    detailRecord.status === "REVOKED"
                      ? detailRecord.revokedReason || "—"
                      : "Không có",
                },
                {
                  key: "status",
                  label: "Trạng thái",
                  children:
                    statusLabels[detailRecord.status]?.label ||
                    detailRecord.status,
                },
                {
                  key: "reason",
                  label: "Lý do thu hồi",
                  children: detailRecord.revokedReason || "—",
                },
                {
                  key: "transaction",
                  label: "Giao dịch blockchain",
                  children: detailRecord.txId ? (
                    <Text copyable style={{ wordBreak: "break-all" }}>
                      {detailRecord.txId}
                    </Text>
                  ) : (
                    "Chưa có giao dịch được xác nhận"
                  ),
                },
              ]}
            />
            <Descriptions
              className="mt-4"
              title="Trạng thái xử lý và blockchain"
              column={1}
              bordered
              size="small"
              items={[
                {
                  key: "workflow",
                  label: "Trạng thái quy trình",
                  children: detailRecord.workflowStatus || "—",
                },
                {
                  key: "anchor",
                  label: "Trạng thái ghi blockchain",
                  children: detailRecord.anchorStatus || "Chưa có",
                },
                {
                  key: "version",
                  label: "Phiên bản dữ liệu",
                  children: detailRecord.version ?? "—",
                },
                {
                  key: "hash",
                  label: "Mã băm văn bằng",
                  children: detailRecord.certHash ? (
                    <Text copyable style={{ wordBreak: "break-all" }}>
                      {detailRecord.certHash}
                    </Text>
                  ) : (
                    "Chưa có"
                  ),
                },
                {
                  key: "issuerMsp",
                  label: "MSP đơn vị phát hành",
                  children: detailRecord.issuerMspId || "—",
                },
              ]}
            />
            <Descriptions
              className="mt-4"
              title="PDF và chữ ký số"
              column={1}
              bordered
              size="small"
              items={[
                {
                  key: "pdf",
                  label: "PDF phát hành",
                  children: detailRecord.signedPdfAvailable
                    ? "Có thể tải bản đã ký số"
                    : detailRecord.signedPdfHash &&
                        detailRecord.status === "REPLACED"
                      ? "Bản gốc lưu trữ (đã ngừng hiệu lực do được thay thế)"
                      : detailRecord.signedPdfHash &&
                          detailRecord.status === "REVOKED"
                        ? "Bản gốc lưu trữ (đã ngừng hiệu lực do bị thu hồi)"
                        : "Chưa đủ điều kiện phát hành hoặc chưa có PDF ký số",
                },
                {
                  key: "mode",
                  label: "Chế độ ký",
                  children: detailRecord.pdfSigningMode || "—",
                },
                {
                  key: "signatureCount",
                  label: "Số chữ ký",
                  children: detailRecord.pdfSignatureCount ?? 0,
                },
                {
                  key: "signatures",
                  label: "Người ký và thời điểm",
                  children: detailRecord.pdfSignatures?.length
                    ? detailRecord.pdfSignatures
                        .map(
                          (signature: any) =>
                            `${signature.signatureOrder}. ${signature.signerName || "Không rõ"} · ${signature.signedAt ? new Date(signature.signedAt).toLocaleString("vi-VN") : "Chưa ghi nhận"}`,
                        )
                        .join("; ")
                    : "Chưa có chữ ký",
                },
                {
                  key: "pdfHash",
                  label: "Mã băm PDF",
                  children: detailRecord.signedPdfHash ? (
                    <Text copyable style={{ wordBreak: "break-all" }}>
                      {detailRecord.signedPdfHash}
                    </Text>
                  ) : (
                    "Chưa có"
                  ),
                },
              ]}
            />
            <Descriptions
              className="mt-4"
              title="Nguồn dữ liệu và thời gian xử lý"
              column={1}
              bordered
              size="small"
              items={[
                {
                  key: "source",
                  label: "Nguồn dữ liệu",
                  children: detailRecord.sourceFileName || "Hồ sơ lập riêng",
                },
                {
                  key: "row",
                  label: "Vị trí nguồn",
                  children: detailRecord.sourceSheet
                    ? `${detailRecord.sourceSheet} · dòng ${detailRecord.sourceRowNumber ?? "—"}`
                    : "—",
                },
                {
                  key: "requested",
                  label: "Gửi yêu cầu",
                  children: detailRecord.requestedAt
                    ? new Date(detailRecord.requestedAt).toLocaleString("vi-VN")
                    : "—",
                },
                {
                  key: "approved",
                  label: "Duyệt phát hành",
                  children: detailRecord.approvedAt
                    ? new Date(detailRecord.approvedAt).toLocaleString("vi-VN")
                    : "—",
                },
                {
                  key: "updated",
                  label: "Cập nhật gần nhất",
                  children: detailRecord.updatedAt
                    ? new Date(detailRecord.updatedAt).toLocaleString("vi-VN")
                    : "—",
                },
              ]}
            />
            {(detailRecord.replaces ||
              detailRecord.replacement ||
              (detailRecord.version && detailRecord.version > 1)) && (
              <DiplomaDiffPanel diplomaId={detailRecord.uuid} />
            )}
            <div className="mt-4 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <Text type="secondary" className="text-xs">
                Hồ sơ minh chứng kiểm toán trọn gói (kèm SHA-256, Fabric TX, PKI
                & Đánh giá rủi ro):
              </Text>
              <Space wrap>
                {detailRecord.signedPdfAvailable && (
                  <>
                    <Button
                      type="primary"
                      size="small"
                      icon={<FilePdfOutlined />}
                      onClick={() => {
                        void openCertPDF(detailRecord, "issued").catch((e) =>
                          message.error(
                            e instanceof Error
                              ? e.message
                              : "Không mở được PDF văn bằng",
                          ),
                        );
                      }}
                    >
                      Xem PDF văn bằng
                    </Button>
                    <Button
                      size="small"
                      icon={<DownloadOutlined />}
                      onClick={() => {
                        void generateCertPDF(
                          detailRecord,
                          undefined,
                          "issued",
                        ).catch((e) =>
                          message.error(
                            e instanceof Error
                              ? e.message
                              : "Không tải được PDF văn bằng",
                          ),
                        );
                      }}
                    >
                      Tải PDF đã ký số
                    </Button>
                  </>
                )}
                {!detailRecord.signedPdfAvailable &&
                  (user.role === "university" || user.role === "admin") &&
                  !!detailRecord.signedPdfHash &&
                  ["REPLACED", "REVOKED"].includes(
                    detailRecord.status || "",
                  ) && (
                    <>
                      <Button
                        size="small"
                        icon={<FilePdfOutlined />}
                        onClick={() => {
                          void openCertPDF(detailRecord, "archive").catch((e) =>
                            message.error(
                              e instanceof Error
                                ? e.message
                                : "Không mở được PDF gốc lưu trữ",
                            ),
                          );
                        }}
                      >
                        Xem PDF gốc (lưu trữ)
                      </Button>
                      <Button
                        size="small"
                        icon={<DownloadOutlined />}
                        onClick={() => {
                          void generateCertPDF(
                            detailRecord,
                            undefined,
                            "archive",
                          ).catch((e) =>
                            message.error(
                              e instanceof Error
                                ? e.message
                                : "Không tải được PDF gốc lưu trữ",
                            ),
                          );
                        }}
                      >
                        Tải PDF gốc lưu trữ
                      </Button>
                    </>
                  )}
                {detailRecord.status === "REPLACED" &&
                  detailRecord.replacement?.committed &&
                  detailRecord.replacement?.uuid && (
                    <Button
                      type="primary"
                      size="small"
                      icon={<FilePdfOutlined />}
                      onClick={() => {
                        void openCertPDF(
                          { uuid: detailRecord.replacement.uuid },
                          "issued",
                        ).catch((e) =>
                          message.error(
                            e instanceof Error
                              ? e.message
                              : "Không mở được PDF bản thay thế mới",
                          ),
                        );
                      }}
                    >
                      Xem PDF bản thay thế ({detailRecord.replacement.soHieu})
                    </Button>
                  )}
                <Button
                  size="small"
                  onClick={() => {
                    void downloadAuditEvidenceJson(detailRecord.uuid)
                      .then(() =>
                        message.success(
                          "Đã tải gói minh chứng kiểm toán (JSON)",
                        ),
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
                  Tải minh chứng JSON
                </Button>
                <Button
                  size="small"
                  type="primary"
                  onClick={() => {
                    void printAuditEvidenceReport(detailRecord.uuid).catch(
                      (e) =>
                        message.error(
                          e instanceof Error
                            ? e.message
                            : "Không mở được báo cáo kiểm toán",
                        ),
                    );
                  }}
                >
                  In báo cáo kiểm toán (PDF)
                </Button>
              </Space>
            </div>
          </>
        ) : null}
      </Modal>
      <div className="min-w-0">
        <div className="min-w-0">
          <div className="mb-5">
            <PageTitle>
              {
                workspace.links.find((link) => link.path === "/certificates")
                  ?.label
              }
            </PageTitle>
          </div>
          <Form
            layout="vertical"
            onFinish={() => applyFilters()}
            disabled={!!exporting}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-x-4">
              <Form.Item
                label="Tìm kiếm nhanh"
                htmlFor="register-search"
                className="md:col-span-2"
              >
                <RegisterQuickSearch
                  id="register-search"
                  filters={filters}
                  disabled={!!exporting}
                  onSubmit={applyFilters}
                  onChange={(value) =>
                    setFilters((previous) => ({
                      ...previous,
                      search: value,
                    }))
                  }
                />
              </Form.Item>
              <Form.Item label="Năm tốt nghiệp" htmlFor="register-year">
                <InputNumber
                  id="register-year"
                  placeholder="Tất cả năm"
                  min={1900}
                  max={2200}
                  precision={0}
                  style={{ width: "100%" }}
                  value={filters.year ? Number(filters.year) : null}
                  onChange={(value) =>
                    setFilters((previous) => ({
                      ...previous,
                      year: value == null ? "" : String(value),
                    }))
                  }
                />
              </Form.Item>
              <Form.Item label="Ngành đào tạo" htmlFor="register-major">
                <Input
                  id="register-major"
                  placeholder="Nhập tên ngành"
                  allowClear
                  maxLength={255}
                  value={filters.major}
                  onChange={(event) =>
                    setFilters((previous) => ({
                      ...previous,
                      major: event.target.value,
                    }))
                  }
                />
              </Form.Item>
              <Form.Item
                label="Quyết định tốt nghiệp"
                htmlFor="register-decision"
              >
                <Input
                  id="register-decision"
                  placeholder="Nhập số quyết định"
                  allowClear
                  maxLength={120}
                  value={filters.decision}
                  onChange={(event) =>
                    setFilters((previous) => ({
                      ...previous,
                      decision: event.target.value,
                    }))
                  }
                />
              </Form.Item>
              <Form.Item label="Trạng thái văn bằng" htmlFor="register-status">
                <Select
                  id="register-status"
                  placeholder="Tất cả trạng thái"
                  allowClear
                  value={filters.status || undefined}
                  options={Object.entries(registerStatuses).map(
                    ([value, status]) => ({ value, label: status.label }),
                  )}
                  onChange={(value) =>
                    setFilters((previous) => ({
                      ...previous,
                      status: value || "",
                    }))
                  }
                />
              </Form.Item>
              <Form.Item label="Ngày cấp từ" htmlFor="register-issued-from">
                <Input
                  id="register-issued-from"
                  type="date"
                  value={filters.issuedFrom}
                  onChange={(event) =>
                    setFilters((previous) => ({
                      ...previous,
                      issuedFrom: event.target.value,
                    }))
                  }
                />
              </Form.Item>
              <Form.Item label="Ngày cấp đến" htmlFor="register-issued-to">
                <Input
                  id="register-issued-to"
                  type="date"
                  value={filters.issuedTo}
                  onChange={(event) =>
                    setFilters((previous) => ({
                      ...previous,
                      issuedTo: event.target.value,
                    }))
                  }
                />
              </Form.Item>
            </div>
            <Space wrap className="mb-4">
              <Button type="primary" htmlType="submit" loading={loading}>
                Tra cứu
              </Button>
              <Button
                onClick={() => {
                  const cleared = emptyRegisterFilters();
                  setFilters(cleared);
                  setAppliedFilters(cleared);
                  void fetchCerts(1, pagination.pageSize, cleared);
                }}
              >
                Xóa bộ lọc
              </Button>
            </Space>
          </Form>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Typography.Text type="secondary" className="flex-1">
              {describeRegisterFilters(appliedFilters)} · {pagination.total} văn
              bằng
            </Typography.Text>
            <Tooltip title="Xuất toàn bộ kết quả theo bộ lọc đang áp dụng">
              <Button
                icon={<FileExcelOutlined />}
                aria-label="Xuất Excel"
                onClick={() => void exportRegister("xlsx")}
                loading={exporting === "xlsx"}
                disabled={loading || !pagination.total || !!loadError}
              >
                Xuất Excel
              </Button>
            </Tooltip>
            <Tooltip title="Xuất sổ phát hành PDF theo bộ lọc đang áp dụng">
              <Button
                icon={<FilePdfOutlined />}
                aria-label="Xuất sổ PDF"
                onClick={() => void exportRegister("pdf")}
                loading={exporting === "pdf"}
                disabled={loading || !pagination.total || !!loadError}
              >
                Xuất sổ PDF
              </Button>
            </Tooltip>
            <Tooltip title="Làm mới">
              <Button
                icon={<ReloadOutlined />}
                aria-label="Làm mới"
                loading={refreshing}
                disabled={!!exporting}
                onClick={() => void refreshCertificates()}
              />
            </Tooltip>
          </div>
          {loadError && (
            <Alert type="error" showIcon title={loadError} className="mb-4" />
          )}
          <Table
            dataSource={certData}
            columns={columns}
            rowKey="uuid"
            bordered
            size="small"
            loading={loading}
            scroll={{ x: 1900 }}
            locale={{
              emptyText: loadError
                ? "Chưa tải được sổ văn bằng"
                : "Không có văn bằng phù hợp. Hồ sơ chưa phát hành được xử lý tại Hồ sơ cấp văn bằng.",
            }}
            pagination={{
              current: pagination.current,
              pageSize: pagination.pageSize,
              total: pagination.total,
              showSizeChanger: true,
              disabled: !!exporting,
              pageSizeOptions: ["10", "20", "50", "100"],
              showTotal: (total) => `Tổng ${total} văn bằng`,
              onChange: (page, pageSize) =>
                fetchCerts(page, pageSize, appliedFilters),
            }}
            rowClassName={(record) =>
              record.status === "REVOKED"
                ? "bg-red-50"
                : record.status !== "ON_CHAIN"
                  ? "bg-yellow-50"
                  : ""
            }
          />
        </div>
      </div>
      <Modal
        open={!!revokeRecord}
        onCancel={() => {
          if (!revoking) resetRevokeModal();
        }}
        maskClosable={!revoking}
        title={
          <Space size={10}>
            <StopOutlined style={{ color: "#dc2626", fontSize: 18 }} />
            <span style={{ fontSize: 17, fontWeight: 700 }}>
              Thu hồi & hủy hiệu lực văn bằng
              {revokeRecord?.soHieu ? ` — ${revokeRecord.soHieu}` : ""}
            </span>
          </Space>
        }
        width="min(1000px, calc(100vw - 24px))"
        okText="Xác nhận thu hồi vĩnh viễn"
        okButtonProps={{
          danger: true,
          size: "large",
          loading: revoking,
          disabled:
            !revokeRecord ||
            !revokeReason.trim() ||
            !revokeBasis.trim() ||
            Boolean(
              (revokeRecord?.soHieu || revokeRecord?.mssv || "").trim() &&
                revokeConfirmCode.trim() !==
                  (revokeRecord?.soHieu || revokeRecord?.mssv || "").trim(),
            ),
        }}
        cancelButtonProps={{ disabled: revoking, size: "large" }}
        cancelText="Đóng"
        onOk={() => void handleRevoke()}
        centered
      >
        {revokeRecord && (
          <div className="pt-2">
            <Alert
              type="error"
              showIcon
              className="mb-4"
              title="Hủy hiệu lực vĩnh viễn trên Sổ văn bằng và sổ cái Blockchain"
              description="Thao tác này không thể hoàn tác. Văn bằng sẽ bị chấm dứt hiệu lực pháp lý, khóa tải bản PDF ký số và mọi tra cứu mã QR hoặc tệp PDF công khai đều hiển thị cảnh báo Đã bị thu hồi."
            />

            <Row gutter={[20, 16]} align="top">
              {/* Cột trái: Hồ sơ pháp lý của văn bằng + chuyển hướng Sửa sai */}
              <Col xs={24} lg={10}>
                <div
                  className="p-4 rounded-xl"
                  style={{
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                  }}
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <Text strong style={{ fontSize: 14 }}>
                      Thông tin văn bằng bị thu hồi
                    </Text>
                    {revokeRecord.signedPdfAvailable && (
                      <Button
                        size="small"
                        icon={<FilePdfOutlined />}
                        onClick={() => {
                          void openCertPDF(revokeRecord).catch((e) =>
                            message.error(
                              e instanceof Error
                                ? e.message
                                : "Không mở được PDF văn bằng",
                            ),
                          );
                        }}
                      >
                        Xem PDF
                      </Button>
                    )}
                  </div>

                  <Descriptions bordered size="middle" column={1}>
                    <Descriptions.Item label="Người được cấp">
                      <Text strong style={{ fontSize: 14 }}>
                        {revokeRecord.fullName || "—"}
                      </Text>
                    </Descriptions.Item>
                    <Descriptions.Item label="MSSV">
                      <Text strong>{revokeRecord.mssv || "—"}</Text>
                    </Descriptions.Item>
                    <Descriptions.Item label="Số hiệu văn bằng">
                      <Text code strong style={{ fontSize: 13.5 }}>
                        {revokeRecord.soHieu || "—"}
                      </Text>
                    </Descriptions.Item>
                    <Descriptions.Item label="Số vào sổ gốc">
                      <Text code>{revokeRecord.soVaoSo || "—"}</Text>
                    </Descriptions.Item>
                    <Descriptions.Item label="Ngành đào tạo">
                      {revokeRecord.major || "—"}
                    </Descriptions.Item>
                    <Descriptions.Item label="Năm TN / Ngày cấp">
                      {[
                        revokeRecord.namTotNghiep
                          ? `Năm ${revokeRecord.namTotNghiep}`
                          : null,
                        registerDate(revokeRecord.issueDate || null),
                      ]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </Descriptions.Item>
                  </Descriptions>

                  {getDiplomaActions(user, revokeRecord).replace && (
                    <div
                      className="mt-3 p-3 rounded-xl"
                      style={{
                        background: "#eff6ff",
                        border: "1px solid #bfdbfe",
                      }}
                    >
                      <div className="text-xs text-slate-700 mb-2 leading-relaxed">
                        <strong>Lưu ý nghiệp vụ:</strong> Nếu chỉ cần sửa thông
                        tin in sai (họ tên, ngày sinh, xếp loại, điểm...), không
                        thu hồi hủy bỏ mà dùng luồng cấp thay thế:
                      </div>
                      <Button
                        block
                        type="primary"
                        ghost
                        icon={<SwapOutlined />}
                        disabled={revoking}
                        onClick={() => {
                          const targetUuid = revokeRecord.uuid;
                          resetRevokeModal();
                          router.push(
                            "/certificates/" +
                              encodeURIComponent(targetUuid) +
                              "/replace",
                          );
                        }}
                      >
                        Chuyển sang Sửa sai & phát hành thay thế
                      </Button>
                    </div>
                  )}
                </div>
              </Col>

              {/* Cột phải: Biểu mẫu nhập Lý do, Quyết định căn cứ và Chốt xác nhận */}
              <Col xs={24} lg={14}>
                <div className="mb-4">
                  <Text
                    type="secondary"
                    style={{
                      fontSize: 13,
                      display: "block",
                      marginBottom: 8,
                    }}
                  >
                    Chọn nhanh nhóm lý do thu hồi theo quy chế:
                  </Text>
                  <Space wrap size={[8, 8]}>
                    {REVOKE_REASON_PRESETS.map((preset) => {
                      const active = revokeReason.trim() === preset.text;
                      return (
                        <Button
                          key={preset.key}
                          type={active ? "primary" : "default"}
                          danger={active}
                          ghost={active}
                          style={{ borderRadius: 999 }}
                          disabled={revoking}
                          onClick={() => setRevokeReason(preset.text)}
                        >
                          {preset.label}
                        </Button>
                      );
                    })}
                  </Space>
                </div>

                <div className="mb-4">
                  <div className="text-sm font-semibold mb-1.5">
                    1. Lý do thu hồi văn bằng{" "}
                    <span className="text-red-500">*</span>
                  </div>
                  <Input.TextArea
                    rows={4}
                    maxLength={1200}
                    showCount
                    disabled={revoking}
                    style={{ fontSize: 14 }}
                    placeholder="Chọn nhóm lý do phía trên hoặc mô tả cụ thể sai phạm / lý do thu hồi..."
                    value={revokeReason}
                    onChange={(e) => setRevokeReason(e.target.value)}
                  />
                </div>

                <div className="mb-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <span className="text-sm font-semibold">
                      2. Căn cứ pháp lý (Số, ngày Quyết định thu hồi){" "}
                      <span className="text-red-500">*</span>
                    </span>
                    <Button
                      type="link"
                      size="small"
                      style={{ padding: 0, height: "auto", fontSize: 13 }}
                      disabled={revoking}
                      onClick={() =>
                        setRevokeBasis(
                          `Quyết định số .../QĐ-ĐHTL ngày ${todayVietnameseDate()} của Hiệu trưởng Trường Đại học Thủy Lợi về việc thu hồi và hủy bỏ văn bằng${revokeRecord.soHieu ? ` số ${revokeRecord.soHieu}` : ""}`,
                        )
                      }
                    >
                      Chèn mẫu QĐ thu hồi
                    </Button>
                  </div>
                  <Input.TextArea
                    rows={2}
                    maxLength={600}
                    disabled={revoking}
                    style={{ fontSize: 14 }}
                    placeholder={`Ví dụ: Quyết định số .../QĐ-ĐHTL ngày ${todayVietnameseDate()} về việc thu hồi văn bằng`}
                    value={revokeBasis}
                    onChange={(e) => setRevokeBasis(e.target.value)}
                  />
                </div>

                {(revokeRecord.soHieu || revokeRecord.mssv) && (
                  <div
                    className="p-3.5 rounded-xl"
                    style={{
                      background: "#fff5f5",
                      border: "1px solid #fecaca",
                    }}
                  >
                    <div className="text-sm font-medium text-red-900 mb-2">
                      3. Xác nhận chống thao tác nhầm — nhập đúng{" "}
                      {revokeRecord.soHieu ? "Số hiệu văn bằng" : "MSSV"}{" "}
                      <Text code strong style={{ fontSize: 13.5 }}>
                        {revokeRecord.soHieu || revokeRecord.mssv}
                      </Text>{" "}
                      để mở khóa:
                    </div>
                    <Input
                      size="large"
                      disabled={revoking}
                      placeholder={`Nhập chính xác: ${revokeRecord.soHieu || revokeRecord.mssv}`}
                      value={revokeConfirmCode}
                      onChange={(e) => setRevokeConfirmCode(e.target.value)}
                    />
                  </div>
                )}
              </Col>
            </Row>
          </div>
        )}
      </Modal>
      <Modal
        open={!!auditRecord}
        onCancel={() => {
          setAuditRecord(null);
          setAuditHistory([]);
        }}
        footer={null}
        title={auditRecord ? "Lịch sử xử lý — " + auditRecord.fullName : ""}
        width={700}
        centered
      >
        {auditLoading ? (
          <div className="text-center py-8">
            <Spin size="large" />
          </div>
        ) : (
          <div className="p-4">
            <Timeline
              items={auditHistory.map((event, index) => ({
                color:
                  event.eventType === "REJECTED" ||
                  event.eventType === "REVOKED"
                    ? "red"
                    : "blue",
                children: (
                  <div key={event.id || index}>
                    <div className="font-bold text-sm">
                      {eventLabels[event.eventType] || event.eventType}
                    </div>
                    <div className="text-xs text-gray-500 mt-1">
                      Thời gian:{" "}
                      {event.timestamp
                        ? new Date(event.timestamp).toLocaleString("vi-VN")
                        : "—"}
                    </div>
                    {event.reason && (
                      <div className="text-sm mt-1">Lý do: {event.reason}</div>
                    )}
                    {event.txId && (
                      <div
                        className="text-xs text-gray-500 mt-1"
                        style={{ wordBreak: "break-all" }}
                      >
                        TxID: <code>{event.txId}</code>
                      </div>
                    )}
                  </div>
                ),
              }))}
            />
            {auditHistory.length === 0 && !auditLoading && (
              <div className="text-center text-gray-400 py-4">
                Chưa có sự kiện xử lý hồ sơ
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
