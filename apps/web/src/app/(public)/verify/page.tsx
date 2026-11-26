"use client";

import { Suspense, useEffect, useState } from "react";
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
  SafetyCertificateOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import styles from "@/styles/public-pages.module.css";
import DiplomaVerificationResult from "@/components/DiplomaVerificationResult";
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
    i.verificationStatus,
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
            {item.verificationStatus}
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

function VerifyContent() {
  const searchParams = useSearchParams();
  const shareToken = searchParams.get("share");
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

  return (
    <div className={styles.content}>
      <section className={styles.introduction} aria-labelledby="verify-title">
        <h1 id="verify-title">Xác thực văn bằng được chia sẻ</h1>
        <p>
          Chỉ liên kết do sinh viên chia sẻ mới có quyền xem kết quả xác thực.
          Doanh nghiệp có thể xác thực đơn lẻ hoặc tải danh sách liên kết để đối
          chiếu hàng loạt.
        </p>
      </section>
      <div className={styles.panel}>
        {!shareToken && (
          <>
            <Alert
              showIcon
              type="info"
              title="Xác thực bằng liên kết chia sẻ riêng"
              description="Để bảo vệ dữ liệu cá nhân sinh viên, hệ thống chỉ xác thực qua liên kết chia sẻ có thời hạn. Doanh nghiệp có thể dán nhiều liên kết bên dưới để xác thực hàng loạt."
            />
            <BulkEmployerVerification />
          </>
        )}
        {shareToken && (
          <Spin spinning={loading} description="Đang xác thực văn bằng...">
            {verification && (
              <DiplomaVerificationResult verification={verification} />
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
