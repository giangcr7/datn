"use client";

import { useEffect, useRef, useState } from "react";
import {
  Alert,
  AutoComplete,
  Button,
  Card,
  Col,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tabs,
  Typography,
  message,
} from "antd";
import {
  FileExcelOutlined,
  FilePdfOutlined,
  FileZipOutlined,
} from "@ant-design/icons";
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

const initialFilters = (): ReportFilters => ({
  ...emptyRegisterFilters(),
  grade: "",
});
export default function ReportsPanel() {
  const [filters, setFilters] = useState(initialFilters);
  const [applied, setApplied] = useState(initialFilters);
  const [report, setReport] = useState<ReportOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState<string | null>(null);
  const [majorOptions, setMajorOptions] = useState<{ value: string }[]>([]);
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
          setMajorOptions(unique.map((name) => ({ value: name })));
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
          `Đã tải gói PDF (.zip), nhưng có ${skipped} văn bằng bị bỏ qua (xem chi tiết trong manifest.csv).`,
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
  const columns = [
    {
      title: "Nhóm",
      dataIndex: "name",
      render: (value: string) => reportStatuses[value] || value,
    },
    { title: "Tổng", dataIndex: "total" },
    { title: "Đang hiệu lực", dataIndex: "active" },
    { title: "Đã thu hồi", dataIndex: "revoked" },
    { title: "Đã thay thế", dataIndex: "replaced" },
    {
      title: "Tỷ lệ hiệu lực",
      key: "ratio",
      render: (_: unknown, row: ReportGroup) =>
        row.total > 0 ? ((row.active / row.total) * 100).toFixed(1) + "%" : "0%",
    },
  ];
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
  return (
    <Card title="Báo cáo thống kê" className="mb-6">
      <Typography.Paragraph type="secondary">
        Thống kê văn bằng đã có giao dịch phát hành được xác nhận, gồm cả bản đã
        thu hồi hoặc thay thế. Không tính hồ sơ nháp và giao dịch đang chờ.
      </Typography.Paragraph>
      <Form
        layout="vertical"
        onFinish={() => void load(filters)}
        disabled={loading || !!exporting}
      >
        <Row gutter={[16, 0]}>
          <Col xs={24} sm={12} xl={8}>
            <Form.Item label="Năm tốt nghiệp">
              <InputNumber
                aria-label="Năm tốt nghiệp báo cáo"
                min={1900}
                max={2200}
                precision={0}
                style={{ width: "100%" }}
                value={filters.year ? Number(filters.year) : null}
                onChange={(value) =>
                  setFilters({
                    ...filters,
                    year: value == null ? "" : String(value),
                  })
                }
              />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12} xl={8}>
            <Form.Item label="Ngành đào tạo">
              <AutoComplete
                aria-label="Ngành đào tạo báo cáo"
                options={majorOptions}
                value={filters.major}
                onChange={(value) => setFilters({ ...filters, major: value })}
                filterOption={(inputValue, option) =>
                  (option?.value || "")
                    .toLowerCase()
                    .includes(inputValue.toLowerCase())
                }
                allowClear
                placeholder="Chọn hoặc nhập tên ngành đào tạo..."
              />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12} xl={8}>
            <Form.Item label="Xếp loại">
              <Select
                aria-label="Xếp loại báo cáo"
                allowClear
                placeholder="Tất cả xếp loại"
                value={filters.grade || undefined}
                options={reportGrades.map((value) => ({ value, label: value }))}
                onChange={(value) =>
                  setFilters({ ...filters, grade: value || "" })
                }
              />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12} xl={8}>
            <Form.Item label="Trạng thái">
              <Select
                aria-label="Trạng thái báo cáo"
                allowClear
                placeholder="Tất cả trạng thái"
                value={filters.status || undefined}
                options={Object.entries(reportStatuses).map(
                  ([value, label]) => ({ value, label }),
                )}
                onChange={(value) =>
                  setFilters({ ...filters, status: value || "" })
                }
              />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12} xl={8}>
            <Form.Item label="Đợt cấp văn bằng">
              <Select
                aria-label="Đợt cấp văn bằng báo cáo"
                showSearch
                allowClear
                optionFilterProp="label"
                placeholder="Tất cả đợt cấp"
                value={filters.batchId || undefined}
                options={batchOptions}
                onChange={(value) =>
                  setFilters({ ...filters, batchId: value || "" })
                }
              />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12} xl={8}>
            <Form.Item label="Ngày cấp từ">
              <Input
                aria-label="Ngày cấp từ báo cáo"
                type="date"
                value={filters.issuedFrom}
                onChange={(event) =>
                  setFilters({ ...filters, issuedFrom: event.target.value })
                }
              />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12} xl={8}>
            <Form.Item label="Ngày cấp đến">
              <Input
                aria-label="Ngày cấp đến báo cáo"
                type="date"
                value={filters.issuedTo}
                onChange={(event) =>
                  setFilters({ ...filters, issuedTo: event.target.value })
                }
              />
            </Form.Item>
          </Col>
        </Row>
        <Space wrap className="mb-4">
          <Button type="primary" htmlType="submit" loading={loading}>
            Xem báo cáo
          </Button>
          <Button
            onClick={() => {
              const cleared = initialFilters();
              setFilters(cleared);
              void load(cleared);
            }}
          >
            Xóa bộ lọc
          </Button>
        </Space>
      </Form>
      {error && (
        <Alert
          type="error"
          showIcon
          title="Chưa tải được báo cáo"
          description={error}
          className="mb-4"
        />
      )}
      <Row gutter={[16, 16]} className="mb-4">
        {[
          ["Tổng văn bằng", "total"],
          ["Đang hiệu lực", "active"],
          ["Đã thu hồi", "revoked"],
          ["Đã thay thế", "replaced"],
        ].map(([label, key]) => (
          <Col xs={12} lg={6} key={key}>
            <Statistic
              title={label}
              value={
                report?.summary[key as keyof ReportOverview["summary"]] ?? "—"
              }
            />
          </Col>
        ))}
      </Row>
      {report && (
        <Typography.Paragraph type="secondary">
          {report.filters} · Cập nhật:{" "}
          {new Date(report.generatedAt).toLocaleString("vi-VN", {
            timeZone: "Asia/Ho_Chi_Minh",
          })}
        </Typography.Paragraph>
      )}
      <Space wrap className="mb-3">
        <Button
          icon={<FileExcelOutlined />}
          aria-label="Xuất báo cáo Excel"
          loading={exporting === "statistics-xlsx"}
          disabled={!report || loading || !!exporting}
          onClick={() => void exportFile("statistics", "xlsx")}
        >
          Xuất báo cáo thống kê (Excel)
        </Button>
        <Button
          icon={<FilePdfOutlined />}
          aria-label="Xuất báo cáo PDF"
          loading={exporting === "statistics-pdf"}
          disabled={!report || loading || !!exporting}
          onClick={() => void exportFile("statistics", "pdf")}
        >
          Xuất báo cáo thống kê (PDF)
        </Button>
        <Button
          type="primary"
          icon={<FileExcelOutlined />}
          aria-label="Xuất Sổ gốc lưu trữ Excel"
          loading={exporting === "register-xlsx"}
          disabled={!report || loading || !!exporting}
          onClick={() => void exportFile("register", "xlsx")}
        >
          Xuất Sổ gốc lưu trữ theo lọc (Excel)
        </Button>
        <Button
          icon={<FilePdfOutlined />}
          aria-label="Xuất Sổ gốc lưu trữ PDF"
          loading={exporting === "register-pdf"}
          disabled={!report || loading || !!exporting}
          onClick={() => void exportFile("register", "pdf")}
        >
          Xuất Sổ gốc lưu trữ (PDF)
        </Button>
        <Button
          icon={<FileZipOutlined />}
          aria-label="Tải gói PDF đã ký số ZIP"
          loading={exporting === "pdf-zip"}
          disabled={!report || loading || !!exporting}
          onClick={() => void exportPdfZip()}
        >
          Tải gói PDF đã ký (.zip)
        </Button>
      </Space>
      <Tabs
        items={groups.map((group) => ({
          key: group.key,
          label: group.label,
          children: (
            <Table<ReportGroup>
              rowKey="name"
              size="small"
              loading={loading}
              columns={columns}
              dataSource={report?.[group.key] || []}
              scroll={{ x: 600 }}
              pagination={{ pageSize: 10, showSizeChanger: true }}
              locale={{
                emptyText: error
                  ? "Chưa tải được dữ liệu"
                  : "Không có văn bằng phù hợp",
              }}
            />
          ),
        }))}
      />
    </Card>
  );
}
