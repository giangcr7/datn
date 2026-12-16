"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Form,
  Input,
  Result,
  Row,
  Space,
  Tag,
  Typography,
  message,
} from "antd";
import {
  ArrowLeftOutlined,
  FilePdfOutlined,
  FileProtectOutlined,
  FileTextOutlined,
  SafetyCertificateOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import PageTitle from "@/components/PageTitle";
import { openCertPDF } from "@/lib/generateCertPDF";
import { registerDate } from "@/lib/diploma-register";
import { workflowJson } from "@/lib/diploma-workflow";

const { Text } = Typography;

export interface ReplaceSourceDiploma {
  uuid: string;
  fullName: string;
  mssv: string;
  dob?: string | null;
  major?: string | null;
  degreeType?: string | null;
  gpa?: number | string | null;
  gpaScale?: number | null;
  grade?: string | null;
  namTotNghiep?: number | string | null;
  soHieu: string;
  soVaoSo: string;
  issueDate?: string | null;
  decisionNo?: string | null;
  status?: string;
  documentStatus?: string;
  updatedAt: string;
  signedPdfAvailable?: boolean;
  replacement?: {
    soHieu?: string;
    workflowStatus?: string;
  } | null;
}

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

export default function ReplaceDiplomaClient({
  source,
  loadError,
}: {
  source: ReplaceSourceDiploma | null;
  loadError: string;
}) {
  const [form] = Form.useForm<{
    note: string;
    basis: string;
    soHieu: string;
    soVaoSo: string;
    issueDate: string;
  }>();
  const [selectedPreset, setSelectedPreset] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  if (loadError || !source) {
    return (
      <div className="workspace-page">
        <Result
          status="error"
          title="Không tải được thông tin văn bằng gốc"
          subTitle={loadError || "Văn bằng không tồn tại hoặc bạn không có quyền thao tác."}
          extra={
            <Link href="/certificates">
              <Button type="primary" icon={<ArrowLeftOutlined />}>
                Quay lại Sổ văn bằng
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  const eligible =
    source.status === "ON_CHAIN" &&
    source.documentStatus === "ACTIVE" &&
    !source.replacement;

  async function create() {
    if (!source) return;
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
    if (!source) return;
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
    <div className="workspace-page">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <Link
            href="/certificates"
            className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-blue-700 mb-2"
          >
            <ArrowLeftOutlined />
            <span>Quay lại Sổ văn bằng</span>
          </Link>
          <PageTitle>Lập hồ sơ sửa sai và phát hành thay thế</PageTitle>
        </div>
        <Space wrap>
          {source.signedPdfAvailable && (
            <Button
              icon={<FilePdfOutlined />}
              onClick={() => {
                void openCertPDF(source).catch((e) =>
                  message.error(
                    e instanceof Error
                      ? e.message
                      : "Không mở được PDF văn bằng gốc",
                  ),
                );
              }}
            >
              Xem PDF bản gốc
            </Button>
          )}
          <Link href="/pending?view=replacements">
            <Button>Danh sách hồ sơ thay thế</Button>
          </Link>
        </Space>
      </div>

      {!eligible && (
        <Alert
          type="warning"
          showIcon
          className="mb-5"
          title={
            source.replacement
              ? `Văn bằng này đã có hồ sơ thay thế (${source.replacement.soHieu || "đang xử lý"}).`
              : "Văn bằng này hiện không ở trạng thái đang hiệu lực để lập hồ sơ thay thế."
          }
          action={
            source.replacement ? (
              <Link
                href={
                  "/pending?view=replacements&stage=" +
                  (source.replacement.workflowStatus || "DRAFT")
                }
              >
                <Button size="small" type="primary">
                  Mở hồ sơ thay thế
                </Button>
              </Link>
            ) : undefined
          }
        />
      )}

      <Row gutter={[20, 20]} align="top">
        {/* Cột trái: Thông tin văn bằng gốc */}
        <Col xs={24} lg={10}>
          <Card
            style={{
              borderRadius: 14,
              borderColor: "#dbe6f5",
              background: "#f8fbff",
            }}
            title={
              <Space size={8}>
                <SafetyCertificateOutlined style={{ color: "#0057d9" }} />
                <span>Thông tin văn bằng gốc</span>
              </Space>
            }
            extra={
              <Tag color={source.documentStatus === "ACTIVE" ? "green" : "default"} style={{ margin: 0 }}>
                {source.documentStatus === "ACTIVE"
                  ? "Đang hiệu lực"
                  : source.documentStatus || source.status || "—"}
              </Tag>
            }
          >
            <Descriptions bordered size="small" column={1}>
              <Descriptions.Item label="Họ và tên">
                <Text strong>{source.fullName}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="MSSV">
                <Text strong>{source.mssv}</Text>
              </Descriptions.Item>
              {source.dob && (
                <Descriptions.Item label="Ngày sinh">
                  {registerDate(source.dob) || source.dob}
                </Descriptions.Item>
              )}
              {source.major && (
                <Descriptions.Item label="Ngành đào tạo">
                  {source.major}
                </Descriptions.Item>
              )}
              {source.degreeType && (
                <Descriptions.Item label="Loại bằng">
                  {source.degreeType}
                </Descriptions.Item>
              )}
              {(source.grade || source.gpa != null) && (
                <Descriptions.Item label="Xếp loại / GPA">
                  {[
                    source.grade,
                    source.gpa != null
                      ? `GPA ${source.gpa}/${source.gpaScale || 4}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Descriptions.Item>
              )}
              {source.namTotNghiep && (
                <Descriptions.Item label="Năm tốt nghiệp">
                  {source.namTotNghiep}
                </Descriptions.Item>
              )}
              <Descriptions.Item label="Số hiệu gốc">
                <Text code>{source.soHieu || "—"}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Số vào sổ gốc">
                <Text code>{source.soVaoSo || "—"}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Ngày cấp gốc">
                {registerDate(source.issueDate || null) || "Chưa có"}
              </Descriptions.Item>
              {source.decisionNo && (
                <Descriptions.Item label="Quyết định TN">
                  {source.decisionNo}
                </Descriptions.Item>
              )}
            </Descriptions>

            <Alert
              className="mt-4"
              type="info"
              showIcon
              title="Bản gốc vẫn giữ nguyên hiệu lực cho tới khi hồ sơ thay thế được duyệt ký số và phát hành."
            />
          </Card>
        </Col>

        {/* Cột phải: Biểu mẫu lập hồ sơ thay thế */}
        <Col xs={24} lg={14}>
          <Form
            form={form}
            layout="vertical"
            disabled={busy || !eligible}
            initialValues={{
              issueDate: todayLocalIso(),
            }}
          >
            <Card
              className="mb-5"
              style={{ borderRadius: 14, borderColor: "#e6ecf5" }}
              title={
                <Space size={8}>
                  <FileTextOutlined style={{ color: "#0057d9" }} />
                  <span>1. Lý do & Căn cứ pháp lý</span>
                </Space>
              }
            >
              <div className="mb-4">
                <Text
                  type="secondary"
                  style={{ fontSize: 12.5, display: "block", marginBottom: 8 }}
                >
                  Chọn nhanh nhóm lý do chuẩn (có thể chỉnh sửa thêm chi tiết):
                </Text>
                <Space wrap size={[8, 8]}>
                  {REASON_PRESETS.map((preset) => (
                    <Button
                      key={preset.key}
                      size="small"
                      type={
                        selectedPreset === preset.key ? "primary" : "default"
                      }
                      ghost={selectedPreset === preset.key}
                      style={{ borderRadius: 999 }}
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
                      style={{ padding: 0, height: "auto", fontSize: 12.5 }}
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

            <Card
              style={{ borderRadius: 14, borderColor: "#e6ecf5" }}
              title={
                <Space size={8}>
                  <FileProtectOutlined style={{ color: "#0057d9" }} />
                  <span>2. Định danh văn bằng thay thế</span>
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
              <Row gutter={[16, 0]}>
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
                              new Error(
                                "Số hiệu mới phải khác số hiệu bản gốc",
                              ),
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
                              new Error(
                                "Số vào sổ mới phải khác số vào sổ gốc",
                              ),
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

              <div className="flex flex-wrap justify-end gap-3 mt-6 pt-4 border-t border-slate-100">
                <Link href="/certificates">
                  <Button disabled={busy}>Hủy</Button>
                </Link>
                <Button
                  type="primary"
                  size="large"
                  loading={busy}
                  disabled={!eligible}
                  onClick={() => void create()}
                >
                  Lập hồ sơ thay thế
                </Button>
              </div>
            </Card>
          </Form>
        </Col>
      </Row>
    </div>
  );
}
