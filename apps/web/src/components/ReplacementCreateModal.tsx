"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Drawer,
  Form,
  Input,
  Row,
  Space,
  Tag,
  Typography,
  message,
} from "antd";
import {
  FileProtectOutlined,
  FileTextOutlined,
  SafetyCertificateOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import { workflowJson } from "@/lib/diploma-workflow";

const { Text } = Typography;

type ReplacementReasonPreset = {
  key: string;
  label: string;
  text: string;
};

const REASON_PRESETS: ReplacementReasonPreset[] = [
  {
    key: "personal",
    label: "Sai thông tin cá nhân",
    text: "Đính chính sai sót thông tin cá nhân (họ tên / ngày sinh) đối chiếu theo hồ sơ gốc.",
  },
  {
    key: "academic",
    label: "Sai thông tin học vụ",
    text: "Đính chính sai sót thông tin học vụ (ngành đào tạo / xếp loại / điểm GPA) theo quyết định công nhận tốt nghiệp.",
  },
  {
    key: "print",
    label: "Sai thông tin in phôi",
    text: "Điều chỉnh thông tin in phôi hoặc nội dung song ngữ trên văn bằng đã phát hành.",
  },
  {
    key: "decision",
    label: "Theo quyết định đính chính",
    text: "Cấp văn bằng thay thế theo quyết định đính chính của Trường Đại học Thủy Lợi.",
  },
  {
    key: "technical",
    label: "Lỗi kỹ thuật / hư hỏng",
    text: "Cấp thay thế văn bằng do lỗi kỹ thuật trong quá trình ký số hoặc phát hành.",
  },
];

function todayLocalIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function todayVietnamese() {
  const now = new Date();
  const d = String(now.getDate()).padStart(2, "0");
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const y = now.getFullYear();
  return `${d}/${m}/${y}`;
}

function suggestNextCode(original: string | null | undefined) {
  const base = (original || "").trim();
  if (!base) return "";
  const match = base.match(/^(.*)-TT(\d+)$/i);
  if (match) {
    return `${match[1]}-TT${Number(match[2]) + 1}`;
  }
  return `${base}-TT1`;
}

export default function ReplacementCreateModal({
  source,
  onClose,
}: {
  source: {
    uuid: string;
    fullName: string;
    mssv: string;
    soHieu: string;
    soVaoSo: string;
    updatedAt: string;
    major?: string | null;
    grade?: string | null;
    namTotNghiep?: number | string | null;
  };
  onClose: () => void;
}) {
  const [form] = Form.useForm<{
    note: string;
    basis: string;
    soHieu: string;
    soVaoSo: string;
    issueDate: string;
  }>();
  const [selectedPreset, setSelectedPreset] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function create() {
    const values = await form.validateFields().catch(() => null);
    if (!values) return;
    setBusy(true);
    try {
      await workflowJson("/api/cert/replacements/" + source.uuid + "/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          expectedUpdatedAt: source.updatedAt,
        }),
      });
      message.success(
        "Đã lập hồ sơ thay thế. Văn bằng gốc vẫn giữ hiệu lực cho tới khi duyệt bản mới.",
      );
      onClose();
      router.push("/pending?view=replacements");
    } catch (error) {
      message.error(
        error instanceof Error
          ? error.message
          : "Không lập được hồ sơ thay thế",
      );
    } finally {
      setBusy(false);
    }
  }

  function applyReasonPreset(preset: ReplacementReasonPreset) {
    setSelectedPreset(preset.key);
    form.setFieldValue("note", preset.text);
  }

  function applySuggestedNumbers() {
    const nextSoHieu = suggestNextCode(source.soHieu);
    const nextSoVaoSo = suggestNextCode(source.soVaoSo);
    form.setFieldsValue({
      ...(nextSoHieu ? { soHieu: nextSoHieu } : {}),
      ...(nextSoVaoSo ? { soVaoSo: nextSoVaoSo } : {}),
    });
  }

  function insertBasisTemplate() {
    form.setFieldValue(
      "basis",
      `Quyết định số .../QĐ-ĐHTL ngày ${todayVietnamese()} về việc đính chính và cấp thay thế văn bằng`,
    );
  }

  const required = [
    {
      required: true,
      whitespace: true,
      message: "Vui lòng nhập thông tin này",
    },
  ];

  return (
    <Drawer
      open
      title="Lập hồ sơ sửa sai và phát hành thay thế"
      width="min(660px, 100vw)"
      onClose={() => {
        if (!busy) onClose();
      }}
      maskClosable={!busy}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button disabled={busy} onClick={onClose}>
            Đóng
          </Button>
          <Button
            type="primary"
            loading={busy}
            onClick={() => void create()}
          >
            Lập hồ sơ thay thế
          </Button>
        </div>
      }
    >
      <Space direction="vertical" size={16} className="w-full">
        {/* Khối 1: Tóm tắt văn bằng gốc */}
        <Card
          size="small"
          style={{
            borderRadius: 12,
            borderColor: "#dbe6f5",
            background: "#f8fbff",
          }}
          title={
            <Space size={6}>
              <SafetyCertificateOutlined style={{ color: "#0057d9" }} />
              <span>1. Thông tin văn bằng gốc</span>
            </Space>
          }
          extra={
            <Tag color="green" style={{ margin: 0 }}>
              Đang hiệu lực
            </Tag>
          }
        >
          <Descriptions size="small" column={{ xs: 1, sm: 2 }}>
            <Descriptions.Item label="Sinh viên">
              <Text strong>{source.fullName}</Text>
            </Descriptions.Item>
            <Descriptions.Item label="MSSV">
              <Text strong>{source.mssv}</Text>
            </Descriptions.Item>
            <Descriptions.Item label="Số hiệu gốc">
              <Text code>{source.soHieu || "—"}</Text>
            </Descriptions.Item>
            <Descriptions.Item label="Số vào sổ gốc">
              <Text code>{source.soVaoSo || "—"}</Text>
            </Descriptions.Item>
            {source.major && (
              <Descriptions.Item label="Ngành đào tạo">
                {source.major}
              </Descriptions.Item>
            )}
            {(source.grade || source.namTotNghiep) && (
              <Descriptions.Item label="Xếp loại / Năm TN">
                {[source.grade, source.namTotNghiep].filter(Boolean).join(" · ")}
              </Descriptions.Item>
            )}
          </Descriptions>
          <Alert
            className="mt-3"
            type="info"
            showIcon
            title="Văn bằng gốc vẫn còn hiệu lực cho tới khi bản thay thế được duyệt ký số."
          />
        </Card>

        <Form
          form={form}
          layout="vertical"
          disabled={busy}
          initialValues={{
            issueDate: todayLocalIso(),
          }}
        >
          {/* Khối 2: Lý do & Căn cứ pháp lý */}
          <Card
            size="small"
            className="mb-4"
            style={{ borderRadius: 12, borderColor: "#e6ecf5" }}
            title={
              <Space size={6}>
                <FileTextOutlined style={{ color: "#0057d9" }} />
                <span>2. Lý do & Căn cứ pháp lý</span>
              </Space>
            }
          >
            <div className="mb-3">
              <Text
                type="secondary"
                style={{ fontSize: 12, display: "block", marginBottom: 6 }}
              >
                Chọn nhanh nhóm lý do chuẩn (có thể chỉnh sửa thêm chi tiết):
              </Text>
              <Space wrap size={[6, 6]}>
                {REASON_PRESETS.map((preset) => (
                  <Button
                    key={preset.key}
                    size="small"
                    type={selectedPreset === preset.key ? "primary" : "default"}
                    ghost={selectedPreset === preset.key}
                    style={{ borderRadius: 999, fontSize: 12 }}
                    onClick={() => applyReasonPreset(preset)}
                  >
                    {preset.label}
                  </Button>
                ))}
              </Space>
            </div>

            <Form.Item
              name="note"
              label="Lý do sửa sai / thay thế"
              rules={required}
            >
              <Input.TextArea
                maxLength={2000}
                rows={3}
                showCount
                placeholder="Chọn nhanh nhóm lý do ở trên hoặc mô tả cụ thể nội dung cần sửa..."
              />
            </Form.Item>

            <Form.Item
              name="basis"
              label={
                <Space size={8}>
                  <span>Căn cứ thay thế (số, ngày quyết định / biên bản)</span>
                  <Button
                    type="link"
                    size="small"
                    style={{ padding: 0, height: "auto", fontSize: 12 }}
                    onClick={insertBasisTemplate}
                  >
                    Chèn mẫu QĐ
                  </Button>
                </Space>
              }
              rules={required}
              style={{ marginBottom: 0 }}
            >
              <Input.TextArea
                maxLength={2000}
                rows={2}
                placeholder={`Ví dụ: Quyết định số .../QĐ-ĐHTL ngày ${todayVietnamese()} về việc đính chính văn bằng`}
              />
            </Form.Item>
          </Card>

          {/* Khối 3: Thông tin định danh bản thay thế */}
          <Card
            size="small"
            style={{ borderRadius: 12, borderColor: "#e6ecf5" }}
            title={
              <Space size={6}>
                <FileProtectOutlined style={{ color: "#0057d9" }} />
                <span>3. Định danh văn bằng thay thế</span>
              </Space>
            }
            extra={
              <Button
                size="small"
                type="link"
                icon={<ThunderboltOutlined />}
                onClick={applySuggestedNumbers}
              >
                Gợi ý số kế tiếp
              </Button>
            }
          >
            <Row gutter={[12, 0]}>
              <Col xs={24} sm={12}>
                <Form.Item
                  name="soHieu"
                  label="Số hiệu văn bằng mới"
                  extra={
                    source.soHieu ? `Bản gốc: ${source.soHieu}` : undefined
                  }
                  rules={[
                    ...required,
                    {
                      validator: (_, value) => {
                        if (
                          value &&
                          source.soHieu &&
                          value.trim() === source.soHieu.trim()
                        ) {
                          return Promise.reject(
                            new Error("Số hiệu mới phải khác số hiệu bản gốc"),
                          );
                        }
                        return Promise.resolve();
                      },
                    },
                  ]}
                >
                  <Input
                    maxLength={120}
                    placeholder={
                      source.soHieu
                        ? `Ví dụ: ${suggestNextCode(source.soHieu)}`
                        : "Nhập số hiệu mới"
                    }
                  />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12}>
                <Form.Item
                  name="soVaoSo"
                  label="Số vào sổ mới"
                  extra={
                    source.soVaoSo ? `Bản gốc: ${source.soVaoSo}` : undefined
                  }
                  rules={[
                    ...required,
                    {
                      validator: (_, value) => {
                        if (
                          value &&
                          source.soVaoSo &&
                          value.trim() === source.soVaoSo.trim()
                        ) {
                          return Promise.reject(
                            new Error("Số vào sổ mới phải khác số vào sổ gốc"),
                          );
                        }
                        return Promise.resolve();
                      },
                    },
                  ]}
                >
                  <Input
                    maxLength={180}
                    placeholder={
                      source.soVaoSo
                        ? `Ví dụ: ${suggestNextCode(source.soVaoSo)}`
                        : "Nhập số vào sổ mới"
                    }
                  />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12}>
                <Form.Item
                  name="issueDate"
                  label="Ngày cấp bản thay thế"
                  rules={required}
                  style={{ marginBottom: 0 }}
                >
                  <Input type="date" />
                </Form.Item>
              </Col>
            </Row>
          </Card>
        </Form>
      </Space>
    </Drawer>
  );
}
