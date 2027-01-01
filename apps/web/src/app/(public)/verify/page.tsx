"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Alert,
  Button,
  Card,
  Col,
  Input,
  Row,
  Space,
  Spin,
  Statistic,
  Table,
  Tabs,
  Tag,
  Typography,
  Upload,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  DownloadOutlined,
  FilePdfOutlined,
  InboxOutlined,
  QrcodeOutlined,
  SafetyCertificateOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import styles from "@/styles/public-pages.module.css";
import DiplomaVerificationResult from "@/components/DiplomaVerificationResult";
import SecureQrVerification from "@/components/SecureQrVerification";
import type { DiplomaVerification } from "@/lib/public-verification";

const { Text } = Typography;

type BulkItem = {
  index: number;
  input: string;
  valid: boolean;
  verificationStatus: string;
  message: string;
  studentName: string | null;
  certificateNo: string | null;
  major: string | null;
  graduationYear: number | null;
  grade: string | null;
  txId: string | null;
};

type BulkResponse = {
  success: boolean;
  summary: {
    total: number;
    valid: number;
    invalid: number;
    revoked: number;
    superseded: number;
    expired: number;
  };
  items: BulkItem[];
  verifiedAt: string;
};

const statusLabels: Record<string, string> = {
  VALID: "HỢP LỆ",
  VERIFIED: "HỢP LỆ",
  EXPIRED: "HẾT HẠN",
  LINK_REVOKED: "LIÊN KẾT HẾT HIỆU LỰC",
  INVALID_FORMAT: "SAI ĐỊNH DẠNG",
  REVOKED: "ĐÃ THU HỒI",
  SUPERSEDED: "ĐÃ THAY THẾ",
  REPLACEMENT_PENDING: "CHỜ THAY THẾ",
  ANCHOR_PENDING: "CHỜ GHI BLOCKCHAIN",
  HASH_MISMATCH: "DỮ LIỆU KHÔNG KHỚP",
  NOT_APPROVED: "CHƯA PHÊ DUYỆT",
  UNAVAILABLE: "CHƯA KIỂM TRA ĐƯỢC",
};
const statusText = (status: string) => statusLabels[status] || "KHÔNG HỢP LỆ";

function exportBulkCsv(items: BulkItem[]) {
  const headers = [
    "STT",
    "Trạng thái",
    "Mã kết quả",
    "Họ tên sinh viên",
    "Số hiệu văn bằng",
    "Ngành",
    "Năm TN",
    "Xếp loại",
    "Mã giao dịch Fabric",
    "Thông báo",
  ];
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = items.map((i) => [
    i.index,
    i.valid ? "HỢP LỆ" : "KHÔNG HỢP LỆ",
    statusText(i.verificationStatus),
    i.studentName || "",
    i.certificateNo || "",
    i.major || "",
    i.graduationYear || "",
    i.grade || "",
    i.txId || "",
    i.message,
  ]);
  const csv =
    "\uFEFF" +
    [headers, ...rows].map((row) => row.map(esc).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `ket-qua-xac-thuc-hang-loat-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function BulkEmployerVerification() {
  const [rawInput, setRawInput] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<BulkResponse | null>(null);

  const parseLines = (text: string) =>
    text
      .split(/[\r\n,;]+/)
      .map((line) => line.trim())
      .filter((line) => line.length > 8 && !line.toLowerCase().startsWith("link"));

  const handleRunBulk = async () => {
    const tokens = parseLines(rawInput);
    if (!tokens.length) {
      message.warning(
        "Vui lòng dán ít nhất 1 liên kết chia sẻ hoặc tải lên tệp CSV/TXT.",
      );
      return;
    }
    if (tokens.length > 50) {
      message.info("Hệ thống xử lý tối đa 50 liên kết mỗi lượt xác thực.");
    }
    setRunning(true);
    try {
      const response = await fetch("/api/shares/verify-bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tokens: tokens.slice(0, 50) }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Không thể xác thực hàng loạt");
      }
      setResult(data);
      message.success(
        `Đã xác thực ${data.summary.total} liên kết: ${data.summary.valid} hợp lệ, ${data.summary.invalid} không hợp lệ`,
      );
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Không thể xác thực hàng loạt",
      );
    } finally {
      setRunning(false);
    }
  };

  const columns: ColumnsType<BulkItem> = [
    { title: "#", dataIndex: "index", width: 52 },
    {
      title: "Kết quả",
      width: 145,
      render: (_, item) =>
        item.valid ? (
          <Tag color="green" icon={<CheckCircleOutlined />}>
            HỢP LỆ
          </Tag>
        ) : (
          <Tag color="red" icon={<CloseCircleOutlined />}>
            {statusText(item.verificationStatus)}
          </Tag>
        ),
    },
    {
      title: "Sinh viên & Văn bằng",
      render: (_, item) =>
        item.studentName || item.certificateNo ? (
          <Space direction="vertical" size={0}>
            <Text strong>{item.studentName || "—"}</Text>
            <Text type="secondary" className="text-xs">
              Số hiệu: {item.certificateNo || "—"} · {item.major || "—"}
              {item.graduationYear ? ` (${item.graduationYear})` : ""}
            </Text>
          </Space>
        ) : (
          <Text type="secondary" className="text-xs">
            {item.input}
          </Text>
        ),
    },
    {
      title: "Chi tiết đối chiếu",
      dataIndex: "message",
      render: (msg: string, item) => (
        <Space direction="vertical" size={0}>
          <Text className="text-xs">{msg}</Text>
          {item.txId && (
            <Text type="secondary" className="text-[11px] font-mono">
              Fabric TX: {item.txId.slice(0, 18)}…
            </Text>
          )}
        </Space>
      ),
    },
  ];

  return (
    <Card
      className="mt-6"
      title={
        <Space>
          <SafetyCertificateOutlined />
          <span>Xác thực văn bằng hàng loạt cho Doanh nghiệp / Tuyển dụng</span>
        </Space>
      }
      extra={
        <Upload
          accept=".csv,.txt"
          showUploadList={false}
          beforeUpload={(file) => {
            const reader = new FileReader();
            reader.onload = () => {
              const text = String(reader.result || "");
              setRawInput((prev) => (prev ? prev + "\n" + text : text));
              message.success(`Đã đọc danh sách từ tệp ${file.name}`);
            };
            reader.readAsText(file);
            return false;
          }}
        >
          <Button icon={<UploadOutlined />} size="small">
            Tải tệp CSV / TXT
          </Button>
        </Upload>
      }
    >
      <Text type="secondary" className="block mb-3 text-sm">
        Dán danh sách các liên kết chia sẻ (hoặc mã token) do ứng viên cung cấp,
        mỗi dòng 1 liên kết (tối đa 50 hồ sơ/lượt). Hệ thống đối chiếu trực tiếp
        trên Hyperledger Fabric và chữ ký số PKI.
      </Text>
      <Input.TextArea
        rows={5}
        value={rawInput}
        onChange={(e) => setRawInput(e.target.value)}
        placeholder={
          "https://.../verify?share=token_ung_vien_1\nhttps://.../verify?share=token_ung_vien_2"
        }
      />
      <Space className="mt-3" wrap>
        <Button
          type="primary"
          loading={running}
          icon={<SafetyCertificateOutlined />}
          onClick={() => void handleRunBulk()}
        >
          Xác thực hàng loạt ({Math.min(50, parseLines(rawInput).length)} liên
          kết)
        </Button>
        {result && (
          <Button
            icon={<DownloadOutlined />}
            onClick={() => exportBulkCsv(result.items)}
          >
            Xuất báo cáo CSV
          </Button>
        )}
        {rawInput && (
          <Button
            onClick={() => {
              setRawInput("");
              setResult(null);
            }}
          >
            Xóa danh sách
          </Button>
        )}
      </Space>

      {result && (
        <div className="mt-6">
          <Row gutter={[12, 12]} className="mb-4">
            <Col xs={12} sm={6}>
              <Card size="small">
                <Statistic title="Tổng kiểm tra" value={result.summary.total} />
              </Card>
            </Col>
            <Col xs={12} sm={6}>
              <Card size="small">
                <Statistic
                  title="Hợp lệ"
                  value={result.summary.valid}
                  valueStyle={{ color: "#389e0d" }}
                />
              </Card>
            </Col>
            <Col xs={12} sm={6}>
              <Card size="small">
                <Statistic
                  title="Không hợp lệ"
                  value={result.summary.invalid}
                  valueStyle={{ color: "#cf1322" }}
                />
              </Card>
            </Col>
            <Col xs={12} sm={6}>
              <Card size="small">
                <Statistic
                  title="Hết hạn / Thu hồi link"
                  value={result.summary.expired}
                  valueStyle={{ color: "#d48806" }}
                />
              </Card>
            </Col>
          </Row>
          <Table<BulkItem>
            rowKey="index"
            size="small"
            columns={columns}
            dataSource={result.items}
            pagination={{ pageSize: 10, showSizeChanger: false }}
            scroll={{ x: 700 }}
          />
        </div>
      )}
    </Card>
  );
}

function PdfDropVerification() {
  const [checking, setChecking] = useState(false);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState<DiplomaVerification | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [needsLogin, setNeedsLogin] = useState(false);

  async function verifyPdfFile(file: File) {
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      message.warning("Vui lòng chọn tệp có định dạng .pdf");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      message.warning("Tệp PDF không được vượt quá 10 MB");
      return;
    }
    setChecking(true);
    setFileName(file.name);
    setResult(null);
    setErrorMsg("");
    setNeedsLogin(false);
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch("/api/verify/pdf", {
        method: "POST",
        body: form,
        cache: "no-store",
      });
      const data = await response.json();
      if (response.status === 401) {
        setNeedsLogin(true);
        setErrorMsg(
          "Vui lòng đăng nhập tài khoản Sinh viên, Cán bộ hoặc Quản trị viên để sử dụng công cụ đối chiếu tệp PDF ký số.",
        );
        return;
      }
      if (!response.ok || !data.success) {
        throw new Error(data.error || data.message || "Không thể xác thực PDF");
      }
      setResult(data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Không thể xác thực tệp PDF",
      );
    } finally {
      setChecking(false);
    }
  }

  return (
    <Card
      className="mt-4"
      title={
        <Space>
          <FilePdfOutlined style={{ color: "#cf1322" }} />
          <span>Kiểm tra tệp PDF văn bằng thật / giả (Đối chiếu SHA-256 & PKI)</span>
        </Space>
      }
    >
      <Text type="secondary" className="block mb-4 text-sm">
        Kéo thả hoặc chọn tệp PDF văn bằng để hệ thống băm SHA-256 toàn bộ file
        và đối chiếu trực tiếp với bản ký số PKI gốc + sổ cái Hyperledger
        Fabric. Bất kỳ chỉnh sửa 1 byte nào trên PDF đều sẽ bị phát hiện.
      </Text>
      <Upload.Dragger
        accept=".pdf,application/pdf"
        multiple={false}
        showUploadList={false}
        disabled={checking}
        beforeUpload={(file) => {
          void verifyPdfFile(file);
          return false;
        }}
      >
        <p className="ant-upload-drag-icon">
          <InboxOutlined />
        </p>
        <p className="ant-upload-text">
          Nhấn hoặc kéo thả tệp PDF văn bằng vào khu vực này
        </p>
        <p className="ant-upload-hint">
          Hỗ trợ tệp .pdf tối đa 10 MB · Không lưu trữ tệp tải lên
        </p>
      </Upload.Dragger>

      {checking && (
        <div className="mt-4 text-center">
          <Spin description={`Đang băm SHA-256 và đối chiếu tệp ${fileName}...`} />
        </div>
      )}

      {errorMsg && (
        <Alert
          className="mt-4"
          type={needsLogin ? "warning" : "error"}
          showIcon
          message={needsLogin ? "Yêu cầu đăng nhập" : "Không thể xác thực PDF"}
          description={errorMsg}
          action={
            needsLogin ? (
              <Link href="/login">
                <Button size="small" type="primary">
                  Đăng nhập ngay
                </Button>
              </Link>
            ) : undefined
          }
        />
      )}

      {result && (
        <div className="mt-5">
          {result.isValid ? (
            <Alert
              type="success"
              showIcon
              className="mb-4"
              message={`TỆP PDF HỢP LỆ — KHỚP 100% BẢN KÝ SỐ GỐC (${fileName})`}
              description="Mã băm SHA-256 của tệp PDF trùng khớp hoàn toàn với bản đã ký số PKI và đã được neo trên Hyperledger Fabric."
            />
          ) : (
            <Alert
              type="error"
              showIcon
              className="mb-4"
              message={`CẢNH BÁO: TỆP PDF KHÔNG HỢP LỆ / NGHI VẤN GIẢ MẠO (${fileName})`}
              description={`${result.message || "Tệp không khớp bản ký số gốc."} (Mã kết quả: ${result.verificationStatus || "INVALID"})`}
            />
          )}
          {result.isValid && <DiplomaVerificationResult verification={result} />}
        </div>
      )}
    </Card>
  );
}

function VerifyContent() {
  const searchParams = useSearchParams();
  const shareToken = searchParams.get("share");
  const legacyProof = searchParams.has("proof");
  const requestedTab = searchParams.get("tab");
  const [loading, setLoading] = useState(Boolean(shareToken));
  const [verification, setVerification] = useState<DiplomaVerification | null>(
    null,
  );
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!shareToken) {
      setLoading(false);
      return;
    }
    let disposed = false;
    void (async () => {
      try {
        const response = await fetch("/api/shares/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: shareToken }),
          cache: "no-store",
        });
        const data = await response.json();
        if (!response.ok || !data.success)
          throw new Error(
            data.error || data.message || "Liên kết không còn hiệu lực.",
          );
        if (!disposed) setVerification(data);
      } catch (error) {
        if (!disposed)
          setErrorMsg(
            error instanceof Error
              ? error.message
              : "Không thể xác thực văn bằng từ liên kết này.",
          );
      } finally {
        if (!disposed) setLoading(false);
      }
    })();
    return () => {
      disposed = true;
    };
  }, [shareToken]);

  const [quickInput, setQuickInput] = useState("");
  const [activeTab, setActiveTab] = useState(
    requestedTab === "pdf" || requestedTab === "bulk" || requestedTab === "qr"
      ? requestedTab
      : "qr",
  );

  useEffect(() => {
    if (
      requestedTab === "pdf" ||
      requestedTab === "bulk" ||
      requestedTab === "qr"
    ) {
      setActiveTab(requestedTab);
    }
  }, [requestedTab]);

  function handleQuickVerify(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed) return;
    let extractedToken = trimmed;
    try {
      const parsed = new URL(trimmed);
      const fromQuery = parsed.searchParams.get("share");
      if (fromQuery) extractedToken = fromQuery;
    } catch {
      // Raw token or code
    }
    window.location.href = `/verify?share=${encodeURIComponent(extractedToken)}`;
  }

  const isWideShareResult = Boolean(shareToken && verification?.isValid);

  return (
    <div
      className={
        isWideShareResult
          ? `${styles.content} ${styles.wideContent}`
          : styles.content
      }
    >
      <section className={styles.introduction} aria-labelledby="verify-title">
        <h1 id="verify-title">Xác thực văn bằng được chia sẻ</h1>
        <p>
          Chỉ liên kết do sinh viên chia sẻ mới có quyền xem kết quả xác thực và
          bản gốc điện tử PDF ký số. Doanh nghiệp có thể xác thực đơn lẻ hoặc tải
          danh sách liên kết để đối chiếu hàng loạt.
        </p>
      </section>
      <div
        className={
          isWideShareResult
            ? `${styles.panel} ${styles.widePanel}`
            : styles.panel
        }
      >
        {!shareToken && legacyProof && (
          <Alert
            showIcon
            type="info"
            className="mb-4"
            title="Chế độ bảo vệ dữ liệu văn bằng cá nhân"
            description="Đường dẫn tra cứu công khai cũ (?proof=...) đã được thay thế bằng liên kết chia sẻ riêng tư có thời hạn (?share=...) do chính sinh viên cấp. Nếu bạn là sinh viên, vui lòng đăng nhập Cổng văn bằng sinh viên để xem PDF ký số và tạo liên kết chia sẻ."
            action={
              <Link href="/login/student">
                <Button size="small" type="primary">
                  Đăng nhập Cổng sinh viên
                </Button>
              </Link>
            }
          />
        )}
        {!shareToken && (
          <>
            <Card size="small" className="mb-4" style={{ background: "#f8fafc" }}>
              <div className="flex flex-col gap-2">
                <Text strong>Xác thực nhanh bằng liên kết hoặc mã chia sẻ</Text>
                <div className="flex flex-wrap gap-2">
                  <Input.Search
                    value={quickInput}
                    onChange={(e) => setQuickInput(e.target.value)}
                    onSearch={(val) => handleQuickVerify(val)}
                    placeholder="Dán liên kết /verify?share=... hoặc mã chia sẻ của sinh viên"
                    enterButton="Xác thực ngay"
                    allowClear
                    style={{ flex: "1 1 260px" }}
                  />
                  <Button
                    icon={<FilePdfOutlined />}
                    onClick={() => setActiveTab("pdf")}
                  >
                    Kéo-thả tệp PDF
                  </Button>
                </div>
              </div>
            </Card>
            <Tabs
              className="mt-4"
              activeKey={activeTab}
              onChange={setActiveTab}
              items={[
                {
                  key: "qr",
                  label: (
                    <Space size={6}>
                      <QrcodeOutlined />
                      <span>Quét mã QR bảo mật</span>
                    </Space>
                  ),
                  children: <SecureQrVerification />,
                },
                {
                  key: "bulk",
                  label: (
                    <Space size={6}>
                      <SafetyCertificateOutlined />
                      <span>Xác thực hàng loạt (Doanh nghiệp)</span>
                    </Space>
                  ),
                  children: <BulkEmployerVerification />,
                },
                {
                  key: "pdf",
                  label: (
                    <Space size={6}>
                      <FilePdfOutlined />
                      <span>Kiểm tra tệp PDF thật / giả</span>
                    </Space>
                  ),
                  children: <PdfDropVerification />,
                },
              ]}
            />
          </>
        )}
        {shareToken && (
          <Spin spinning={loading} description="Đang xác thực văn bằng...">
            {verification && (
              <DiplomaVerificationResult
                verification={verification}
                shareToken={shareToken}
              />
            )}
            {errorMsg && (
              <Alert
                showIcon
                type="error"
                title="Liên kết xác thực không hợp lệ"
                description={errorMsg}
              />
            )}
            {!loading && !verification && !errorMsg && (
              <Text type="secondary">Không có dữ liệu xác thực.</Text>
            )}
          </Spin>
        )}
      </div>
    </div>
  );
}

export default function VerifyPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center" role="status">
          Đang tải...
        </div>
      }
    >
      <VerifyContent />
    </Suspense>
  );
}
