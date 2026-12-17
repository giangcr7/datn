"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Drawer,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Pagination,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Timeline,
  Typography,
  message,
} from "antd";
import {
  CheckOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  EyeOutlined,
  FilePdfOutlined,
  PaperClipOutlined,
  PlusOutlined,
  ReloadOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import PageTitle from "./PageTitle";
import {
  changeFieldLabels,
  degreeTypeLabels,
  formatDiplomaFieldDisplay,
  requestStatusLabels,
  workdeskFetch,
  type ChangeRequestAttachment,
  type DiplomaChangeRequest,
} from "@/lib/change-requests";
import styles from "./ChangeRequestsWorkspace.module.css";

interface EligibleDiploma {
  id: string;
  certificateNo: string;
  registryNo: string;
  current: Record<string, unknown>;
  activeRequestId: string | null;
}

interface ProgramOption {
  id: string;
  code: string;
  name: string;
  nameEn: string | null;
}

interface DiplomaTypeOption {
  code: string;
  name: string;
  nameEn: string | null;
}

interface EligibleResponse {
  data: EligibleDiploma[];
  programs?: ProgramOption[];
  diplomaTypes?: DiplomaTypeOption[];
}

interface DraftEvidenceFile {
  uid: string;
  field?: EditableField;
  basisLabel: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  base64Data: string;
  previewUrl: string;
}

const MAX_EVIDENCE_SIZE = 4 * 1024 * 1024;
const MAX_TOTAL_ATTACHMENTS = 6;
const ACCEPTED_EVIDENCE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolveUrl, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolveUrl(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Không đọc được tệp đã chọn"));
    reader.readAsDataURL(file);
  });
}

const ORDERED_FIELDS = [
  "mssv",
  "fullName",
  "dob",
  "degreeType",
  "major",
  "grade",
  "gpa",
  "className",
  "namTotNghiep",
] as const;

type EditableField = (typeof ORDERED_FIELDS)[number];

const GRADE_OPTIONS = [
  "Xuất sắc",
  "Giỏi",
  "Khá",
  "Trung bình khá",
  "Trung bình",
];

const DEFAULT_DEGREE_TYPES = ["Cử nhân", "Kỹ sư", "Thạc sĩ", "Tiến sĩ"];

const FIELD_BASIS_PRESETS: Record<
  EditableField,
  {
    options: string[];
    refPlaceholder?: string;
  }
> = {
  mssv: {
    options: [
      "Thẻ sinh viên",
      "Quyết định trúng tuyển / Hồ sơ nhập học",
      "Tài khoản Cổng đào tạo",
    ],
    refPlaceholder: "Ghi chú thêm mã lớp / khóa tuyển sinh (không bắt buộc)",
  },
  fullName: {
    options: [
      "Căn cước công dân (CCCD)",
      "Giấy khai sinh bản gốc",
      "Quyết định cải chính hộ tịch",
    ],
    refPlaceholder: "Số CCCD hoặc số Giấy khai sinh (không bắt buộc)",
  },
  dob: {
    options: [
      "Căn cước công dân (CCCD)",
      "Giấy khai sinh bản gốc",
      "Trích lục hộ tịch",
    ],
    refPlaceholder: "Số CCCD đối chiếu (không bắt buộc)",
  },
  degreeType: {
    options: [
      "Quyết định công nhận tốt nghiệp",
      "Chương trình đào tạo chuẩn của khóa",
    ],
    refPlaceholder: "Số Quyết định tốt nghiệp nếu có (không bắt buộc)",
  },
  major: {
    options: [
      "Quyết định công nhận tốt nghiệp",
      "Quyết định trúng tuyển / Chuyển ngành",
    ],
    refPlaceholder: "Số Quyết định hoặc mã ngành (không bắt buộc)",
  },
  grade: {
    options: [
      "Bảng điểm toàn khóa có xác nhận",
      "Quyết định công nhận tốt nghiệp",
    ],
    refPlaceholder: "Điểm GPA trên bảng điểm nếu kèm theo (không bắt buộc)",
  },
  gpa: {
    options: [
      "Bảng điểm toàn khóa có xác nhận",
      "Biên bản Hội đồng xét tốt nghiệp",
    ],
  },
  className: {
    options: [
      "Quyết định phân lớp sinh viên",
      "Danh sách công nhận tốt nghiệp",
    ],
  },
  namTotNghiep: {
    options: [
      "Quyết định công nhận tốt nghiệp",
      "Biên bản Hội đồng xét tốt nghiệp",
    ],
    refPlaceholder: "Số Quyết định tốt nghiệp (không bắt buộc)",
  },
};

const colors: Record<string, string> = {
  PENDING: "gold",
  IN_REVIEW: "blue",
  NEEDS_INFORMATION: "orange",
  RESOLVED: "green",
  REJECTED: "red",
  CANCELLED: "default",
};

const date = (value: string) => new Date(value).toLocaleString("vi-VN");

function toTitleCaseVietnamese(text: string): string {
  return text
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toLocaleUpperCase("vi-VN") + word.slice(1).toLocaleLowerCase("vi-VN"))
    .join(" ");
}

function normalizeCurrentValue(field: EditableField, raw: unknown): string {
  if (raw === null || raw === undefined || raw === "") return "";
  const text = String(raw).trim().normalize("NFC");
  if (!text) return "";
  if (field === "degreeType") return degreeTypeLabels[text] || text;
  if (field === "gpa") {
    const num = Number(text);
    return Number.isFinite(num) ? num.toFixed(2) : text;
  }
  return text;
}

function parseDobParts(iso: string): { y: string; m: string; d: string } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (match) return { y: match[1], m: match[2], d: match[3] };
  return { y: "2003", m: "01", d: "01" };
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

type WorkflowStepVisualState = "done" | "active" | "warn" | "error" | "pending";

interface StudentWorkflowStep {
  key: string;
  label: string;
  desc: string;
  state: WorkflowStepVisualState;
}

function shortDate(value: string): string {
  return new Date(value).toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function buildStudentWorkflowSteps(
  record: DiplomaChangeRequest,
): StudentWorkflowStep[] {
  const sentDate = shortDate(record.createdAt);

  if (record.status === "CANCELLED") {
    return [
      {
        key: "submit",
        label: "Gửi đề nghị & minh chứng",
        desc: `Đã gửi ngày ${sentDate}`,
        state: "done",
      },
      {
        key: "cancelled",
        label: "Đã rút đề nghị",
        desc: "Sinh viên đã chủ động rút hồ sơ đính chính",
        state: "pending",
      },
      {
        key: "issue",
        label: "Ký số & Cấp văn bằng mới",
        desc: "Đã dừng quy trình xử lý",
        state: "pending",
      },
      {
        key: "complete",
        label: "Hoàn tất cấp lại",
        desc: "Giữ nguyên văn bằng hiện tại",
        state: "pending",
      },
    ];
  }

  let reviewStep: StudentWorkflowStep;
  if (record.status === "PENDING") {
    reviewStep =
      record.revision > 1
        ? {
            key: "review",
            label: "Chờ thẩm định bổ sung",
            desc: "Đã gửi bổ sung · Chờ Phòng Đào tạo kiểm tra",
            state: "active",
          }
        : {
            key: "review",
            label: "Chờ Phòng Đào tạo tiếp nhận",
            desc: "Hồ sơ đã vào hàng đợi xử lý của nhà trường",
            state: "active",
          };
  } else if (record.status === "NEEDS_INFORMATION") {
    reviewStep = {
      key: "review",
      label: "Cần bổ sung minh chứng",
      desc: "Phòng Đào tạo đề nghị cung cấp thêm căn cứ",
      state: "warn",
    };
  } else if (record.status === "REJECTED") {
    reviewStep = {
      key: "review",
      label: "Không đủ cơ sở chấp thuận",
      desc: "Xem lý do phản hồi từ Phòng Đào tạo bên dưới",
      state: "error",
    };
  } else if (record.status === "IN_REVIEW" && !record.replacement) {
    reviewStep = {
      key: "review",
      label: "Đang thẩm định & đối chiếu",
      desc: "Phòng Đào tạo đang đối chiếu sổ gốc và minh chứng",
      state: "active",
    };
  } else {
    reviewStep = {
      key: "review",
      label: "Đã thẩm định hợp lệ",
      desc: "Phòng Đào tạo đã xác nhận nội dung đính chính",
      state: "done",
    };
  }

  let issueStep: StudentWorkflowStep;
  if (record.status === "RESOLVED") {
    issueStep = {
      key: "issue",
      label: "Đã ký số & ghi sổ cái",
      desc: record.replacement?.certificateNo
        ? `Văn bằng mới: ${record.replacement.certificateNo}`
        : "Đã phát hành văn bằng thay thế",
      state: "done",
    };
  } else if (record.status === "IN_REVIEW" && record.replacement) {
    issueStep = {
      key: "issue",
      label: "Đang lập & ký số văn bằng mới",
      desc: record.replacement.certificateNo
        ? `Hồ sơ thay thế: ${record.replacement.certificateNo}`
        : "Đang trình ký phát hành lên sổ cái",
      state: "active",
    };
  } else {
    issueStep = {
      key: "issue",
      label: "Ký số & Cấp văn bằng mới",
      desc: "Thực hiện sau khi Phòng Đào tạo thẩm định",
      state: "pending",
    };
  }

  const completeStep: StudentWorkflowStep =
    record.status === "RESOLVED"
      ? {
          key: "complete",
          label: "Đã hoàn tất cấp lại",
          desc: "Bản PDF văn bằng mới đã sẵn sàng sử dụng",
          state: "done",
        }
      : {
          key: "complete",
          label: "Hoàn tất cấp lại",
          desc: "Nhận văn bằng điện tử đã đính chính",
          state: "pending",
        };

  return [
    {
      key: "submit",
      label: "Gửi đề nghị & minh chứng",
      desc: `Đã gửi ngày ${sentDate}`,
      state: "done",
    },
    reviewStep,
    issueStep,
    completeStep,
  ];
}

export default function ChangeRequestsWorkspace({
  student,
  initialStatus,
}: {
  student: boolean;
  initialStatus?: string;
}) {
  const [records, setRecords] = useState<DiplomaChangeRequest[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<string | undefined>(initialStatus);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<DiplomaChangeRequest | null>(null);
  const [creating, setCreating] = useState(false);
  const [eligible, setEligible] = useState<EligibleDiploma[]>([]);
  const [programs, setPrograms] = useState<ProgramOption[]>([]);
  const [diplomaTypes, setDiplomaTypes] = useState<DiplomaTypeOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [action, setAction] = useState<string>();
  const [actionForm] = Form.useForm();

  // State chuyên biệt cho Modal tạo phiếu đề nghị của sinh viên
  const [selectedDiplomaId, setSelectedDiplomaId] = useState<string>();
  const [selectedFields, setSelectedFields] = useState<EditableField[]>([]);
  const [draftValues, setDraftValues] = useState<
    Partial<Record<EditableField, string>>
  >({});
  const [fieldBasis, setFieldBasis] = useState<
    Partial<Record<EditableField, string>>
  >({});
  const [fieldRefs, setFieldRefs] = useState<
    Partial<Record<EditableField, string>>
  >({});
  const [draftFiles, setDraftFiles] = useState<DraftEvidenceFile[]>([]);
  const [supplementFiles, setSupplementFiles] = useState<DraftEvidenceFile[]>(
    [],
  );
  const [dragField, setDragField] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<{
    title: string;
    url: string;
    isPdf: boolean;
    downloadUrl?: string;
  } | null>(null);
  const [extraNote, setExtraNote] = useState("");

  const diploma = useMemo(
    () => eligible.find((item) => item.id === selectedDiplomaId),
    [eligible, selectedDiplomaId],
  );

  const degreeChoices = useMemo(() => {
    const names = (diplomaTypes || [])
      .map((item) => item.name?.trim())
      .filter(Boolean);
    return Array.from(new Set([...DEFAULT_DEGREE_TYPES, ...names]));
  }, [diplomaTypes]);

  const sequence = useRef(0);
  const reload = useCallback(async () => {
    const current = ++sequence.current;
    setLoading(true);
    try {
      const result = await workdeskFetch<{
        data: DiplomaChangeRequest[];
        total: number;
      }>(
        "/api/change-requests?page=" +
          page +
          "&limit=10" +
          (status ? "&status=" + status : ""),
      );
      if (sequence.current !== current) return;
      setRecords(result.data);
      setTotal(result.total);
      setError("");
      setSelected((previous) =>
        previous
          ? result.data.find((item) => item.id === previous.id) || previous
          : null,
      );
    } catch (failure) {
      if (sequence.current === current) setError((failure as Error).message);
    } finally {
      if (sequence.current === current) setLoading(false);
    }
  }, [page, status]);

  const invalidate = useCallback(() => {
    sequence.current += 1;
  }, []);

  useEffect(() => {
    void reload();
    return invalidate;
  }, [reload, invalidate]);

  useEffect(() => {
    if (!student || typeof window === "undefined") return;
    const handleAutoRefresh = () => {
      void reload();
    };
    window.addEventListener("focus", handleAutoRefresh);
    window.addEventListener("diplomachain:inbox-sync", handleAutoRefresh);
    return () => {
      window.removeEventListener("focus", handleAutoRefresh);
      window.removeEventListener("diplomachain:inbox-sync", handleAutoRefresh);
    };
  }, [student, reload]);

  function initDiplomaSelection(target: EligibleDiploma | undefined) {
    setSelectedDiplomaId(target?.id);
    setSelectedFields([]);
    setDraftValues({});
    setFieldBasis({});
    setFieldRefs({});
    setDraftFiles([]);
    setExtraNote("");
  }

  async function addEvidenceFiles(
    fileList: FileList | null,
    target: "create" | "supplement",
    field?: EditableField,
    basisLabel = "Minh chứng đối chiếu",
  ) {
    if (!fileList || fileList.length === 0) return;
    const currentList = target === "create" ? draftFiles : supplementFiles;
    const incoming: DraftEvidenceFile[] = [];

    for (const file of Array.from(fileList)) {
      if (currentList.length + incoming.length >= MAX_TOTAL_ATTACHMENTS) {
        message.warning(
          `Mỗi lần gửi đính kèm tối đa ${MAX_TOTAL_ATTACHMENTS} tệp minh chứng.`,
        );
        break;
      }
      const lowerName = file.name.toLowerCase();
      const mimeOk =
        ACCEPTED_EVIDENCE_MIMES.has(file.type.toLowerCase()) ||
        /\.(jpe?g|png|webp|pdf)$/i.test(lowerName);
      if (!mimeOk) {
        message.error(
          `Tệp "${file.name}" không đúng định dạng. Chỉ chấp nhận ảnh JPG, PNG, WEBP hoặc PDF.`,
        );
        continue;
      }
      if (file.size > MAX_EVIDENCE_SIZE) {
        message.error(
          `Tệp "${file.name}" vượt quá 4 MB (${formatFileSize(file.size)}). Vui lòng chọn ảnh/PDF dưới 4 MB.`,
        );
        continue;
      }
      try {
        const dataUrl = await readFileAsDataUrl(file);
        const commaIdx = dataUrl.indexOf(",");
        const base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
        const isPdf =
          file.type === "application/pdf" || lowerName.endsWith(".pdf");
        incoming.push({
          uid: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          field,
          basisLabel,
          fileName: file.name,
          mimeType: isPdf ? "application/pdf" : file.type || "image/jpeg",
          byteSize: file.size,
          base64Data,
          previewUrl: dataUrl,
        });
      } catch {
        message.error(`Không đọc được tệp "${file.name}".`);
      }
    }

    if (!incoming.length) return;
    if (target === "create") {
      setDraftFiles((prev) => [...prev, ...incoming]);
    } else {
      setSupplementFiles((prev) => [...prev, ...incoming]);
    }
  }

  function removeDraftFile(uid: string, target: "create" | "supplement") {
    if (target === "create") {
      setDraftFiles((prev) => prev.filter((item) => item.uid !== uid));
    } else {
      setSupplementFiles((prev) => prev.filter((item) => item.uid !== uid));
    }
  }

  async function openCreate() {
    setLoading(true);
    try {
      const result = await workdeskFetch<EligibleResponse>(
        "/api/change-requests/eligible",
      );
      const list = result.data || [];
      setEligible(list);
      setPrograms(result.programs || []);
      setDiplomaTypes(result.diplomaTypes || []);
      const firstAvailable =
        list.find((item) => !item.activeRequestId) || list[0];
      initDiplomaSelection(firstAvailable);
      setCreating(true);
    } catch (failure) {
      message.error((failure as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function toggleWrongField(field: EditableField) {
    if (!diploma || diploma.activeRequestId) return;
    setSelectedFields((prev) => {
      if (prev.includes(field)) {
        setDraftFiles((files) => files.filter((f) => f.field !== field));
        return prev.filter((item) => item !== field);
      }
      const currentVal = normalizeCurrentValue(field, diploma.current[field]);
      setDraftValues((vals) => ({
        ...vals,
        [field]:
          vals[field] !== undefined
            ? vals[field]
            : field === "dob" && !currentVal
              ? "2003-01-01"
              : currentVal,
      }));
      setFieldBasis((bases) => ({
        ...bases,
        [field]: bases[field] || FIELD_BASIS_PRESETS[field].options[0],
      }));
      return [...prev, field];
    });
  }

  function setFieldValue(field: EditableField, nextValue: string) {
    setDraftValues((prev) => ({ ...prev, [field]: nextValue }));
  }

  function updateDobPart(part: "d" | "m" | "y", val: string) {
    const currentIso =
      draftValues.dob ||
      normalizeCurrentValue("dob", diploma?.current.dob) ||
      "2003-01-01";
    const parts = parseDobParts(currentIso);
    const next = { ...parts, [part]: val };
    const maxDay = daysInMonth(Number(next.y), Number(next.m));
    if (Number(next.d) > maxDay) {
      next.d = String(maxDay).padStart(2, "0");
    }
    setFieldValue("dob", `${next.y}-${next.m}-${next.d}`);
  }

  // Kiểm tra tính hợp lệ của từng trường đã chọn
  const fieldValidations = useMemo(() => {
    if (!diploma) return [];
    return selectedFields.map((field) => {
      const currentNorm = normalizeCurrentValue(field, diploma.current[field]);
      const rawNext = (draftValues[field] ?? "").trim().normalize("NFC");
      let validFormat = rawNext.length > 0 && rawNext.length <= 255;
      let formatHint = "";

      if (field === "mssv" && rawNext) {
        validFormat = /^[A-Za-z0-9._-]{3,32}$/.test(rawNext);
        if (!validFormat)
          formatHint = "Mã số sinh viên gồm 3–32 ký tự chữ/số, không dấu cách.";
      } else if (field === "dob" && rawNext) {
        validFormat = /^\d{4}-\d{2}-\d{2}$/.test(rawNext);
      } else if (field === "gpa" && rawNext) {
        const g = Number(rawNext);
        validFormat = Number.isFinite(g) && g > 0 && g <= 10;
        if (!validFormat) formatHint = "Điểm GPA phải nằm trong khoảng 0.01 – 10.00.";
      } else if (field === "namTotNghiep" && rawNext) {
        const y = Number(rawNext);
        validFormat = /^\d{4}$/.test(rawNext) && y >= 1950 && y <= new Date().getFullYear() + 1;
      }

      const formattedNext =
        field === "gpa" && validFormat ? Number(rawNext).toFixed(2) : rawNext;
      const isChanged = formattedNext !== "" && formattedNext !== currentNorm;

      return {
        field,
        currentNorm,
        nextValue: formattedNext,
        validFormat,
        isChanged,
        formatHint,
      };
    });
  }, [diploma, draftValues, selectedFields]);

  // Tự động tổng hợp nội dung đơn đề nghị chuẩn hành chính đại học
  const composedReason = useMemo(() => {
    if (!diploma || fieldValidations.length === 0) return "";
    const lines = fieldValidations.map((item) => {
      const label = changeFieldLabels[item.field];
      const oldDisplay = formatDiplomaFieldDisplay(
        item.field,
        diploma.current[item.field],
      );
      const newDisplay = item.nextValue
        ? formatDiplomaFieldDisplay(item.field, item.nextValue)
        : "(chưa điền)";
      const basis =
        fieldBasis[item.field] || FIELD_BASIS_PRESETS[item.field].options[0];
      const ref = fieldRefs[item.field]?.trim();
      const attachedForField = draftFiles.filter((f) => f.field === item.field);
      const attachNote = attachedForField.length
        ? `, đính kèm ${attachedForField.length} tệp: ${attachedForField.map((f) => f.fileName).join(", ")}`
        : "";
      return `- ${label}: đang ghi "${oldDisplay}" → đề nghị đính chính thành "${newDisplay}" (Căn cứ đối chiếu: ${basis}${ref ? ` — ${ref}` : ""}${attachNote}).`;
    });

    const header = `Đề nghị Phòng Đào tạo kiểm tra và đính chính thông tin văn bằng số hiệu ${diploma.certificateNo} (số vào sổ ${diploma.registryNo}):`;
    const noteLine = extraNote.trim()
      ? `\nGhi chú bổ sung của sinh viên: ${extraNote.trim()}`
      : "";
    return `${header}\n${lines.join("\n")}${noteLine}`.slice(0, 2000);
  }, [diploma, draftFiles, extraNote, fieldBasis, fieldRefs, fieldValidations]);

  const canSubmitCreate =
    !!diploma &&
    !diploma.activeRequestId &&
    fieldValidations.length > 0 &&
    fieldValidations.every((item) => item.validFormat && item.isChanged) &&
    composedReason.trim().length >= 10;

  async function createRequest() {
    if (!diploma || !canSubmitCreate) return;
    setSaving(true);
    try {
      await workdeskFetch("/api/change-requests", {
        diplomaId: diploma.id,
        reason: composedReason,
        changes: fieldValidations.map((item) => ({
          field: item.field,
          value: item.nextValue,
          basis:
            fieldBasis[item.field] ||
            FIELD_BASIS_PRESETS[item.field].options[0],
        })),
        ...(draftFiles.length > 0
          ? {
              attachments: draftFiles.map((file) => ({
                field: file.field,
                basisLabel:
                  (file.field && fieldBasis[file.field]) || file.basisLabel,
                fileName: file.fileName,
                fileData: file.base64Data,
              })),
            }
          : {}),
      });
      setCreating(false);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("diplomachain:inbox-sync"));
      }
      message.success("Đã gửi phiếu đề nghị đính chính đến Phòng Đào tạo");
      await reload();
    } catch (failure) {
      message.error((failure as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function applyAction() {
    if (!selected || !action) return;
    const values = await actionForm.validateFields();
    setSaving(true);
    try {
      const updated = await workdeskFetch<DiplomaChangeRequest>(
        "/api/change-requests/" + selected.id + "/action",
        {
          status: action,
          expectedRevision: selected.revision,
          note: values.note,
          ...(action === "RESOLVED"
            ? { resolvedDiplomaId: selected.replacement?.id }
            : {}),
          ...(student && action === "PENDING" && supplementFiles.length > 0
            ? {
                attachments: supplementFiles.map((file) => ({
                  basisLabel: "Minh chứng bổ sung",
                  fileName: file.fileName,
                  fileData: file.base64Data,
                })),
              }
            : {}),
        },
      );
      setSelected(updated);
      setAction(undefined);
      setSupplementFiles([]);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("diplomachain:inbox-sync"));
      }
      message.success("Đã cập nhật yêu cầu");
      await reload();
    } catch (failure) {
      message.error((failure as Error).message);
      await reload();
    } finally {
      setSaving(false);
    }
  }

  const studentActions = !selected || !student
    ? []
    : selected.status === "NEEDS_INFORMATION"
      ? ["PENDING", "CANCELLED"]
      : selected.status === "PENDING"
        ? ["CANCELLED"]
        : [];

  const actionLabels: Record<string, string> = {
    IN_REVIEW: "Chuyển trạng thái đang xử lý",
    NEEDS_INFORMATION: "Yêu cầu bổ sung",
    RESOLVED: "Xác nhận hoàn tất yêu cầu",
    REJECTED: "Từ chối yêu cầu",
    CANCELLED: "Rút yêu cầu",
    PENDING: "Gửi thông tin bổ sung",
  };

  const officerPresetNotes: Record<string, string[]> = {
    NEEDS_INFORMATION: [
      "Ảnh chụp giấy tờ minh chứng bị mờ hoặc thiếu thông tin, vui lòng chụp rõ nét bản gốc.",
      "Vui lòng đính kèm bản chụp Căn cước công dân hoặc Giấy khai sinh bản gốc để đối chiếu.",
      "Thông tin đề nghị sửa chưa khớp với giấy tờ minh chứng đính kèm, đề nghị kiểm tra lại.",
    ],
    REJECTED: [
      "Thông tin trên văn bằng đã cấp khớp hoàn toàn với sổ gốc và hồ sơ học vụ lưu tại trường.",
      "Giấy tờ cung cấp không đủ cơ sở pháp lý để đính chính thông tin trên văn bằng tốt nghiệp.",
    ],
  };

  const currentYear = new Date().getFullYear();
  const yearOptions = useMemo(
    () =>
      Array.from({ length: 45 }, (_, idx) => {
        const y = String(currentYear + 1 - idx);
        return { value: y, label: `Năm ${y}` };
      }),
    [currentYear],
  );
  const birthYearOptions = useMemo(
    () =>
      Array.from({ length: 65 }, (_, idx) => {
        const y = String(currentYear - 16 - idx);
        return { value: y, label: `Năm ${y}` };
      }),
    [currentYear],
  );

  return (
    <div className="workspace-page">
      {student ? (
        <>
          <div className={styles.studentTopBar}>
            <div>
              <PageTitle>Yêu cầu chỉnh sửa của tôi</PageTitle>
              <p className={styles.studentSubtitle}>
                Theo dõi trực tiếp tiến trình Phòng Đào tạo tiếp nhận, thẩm định
                minh chứng và cấp lại văn bằng điện tử thay thế.
              </p>
            </div>
            <Space wrap>
              {status && (
                <Tag
                  color={colors[status] || "blue"}
                  closable
                  onClose={(e) => {
                    e.preventDefault();
                    setStatus(undefined);
                    setPage(1);
                  }}
                  style={{ margin: 0, padding: "4px 10px", fontSize: 12.5 }}
                >
                  Đang xem: {requestStatusLabels[status] || status}
                </Tag>
              )}
              <Button
                type="primary"
                icon={<PlusOutlined aria-hidden="true" />}
                onClick={() => void openCreate()}
                disabled={loading}
              >
                Gửi yêu cầu
              </Button>
            </Space>
          </div>

          {error && (
            <Alert
              type="error"
              showIcon
              title={error}
              style={{ marginBottom: 16 }}
            />
          )}

          {loading && records.length === 0 ? (
            <Card>
              <div style={{ padding: "36px 0", textAlign: "center" }}>
                <Spin tip="Đang tải hồ sơ đề nghị đính chính..." />
              </div>
            </Card>
          ) : records.length === 0 ? (
            <div className={styles.emptyGuideCard}>
              <h3 className={styles.emptyGuideTitle}>
                {status
                  ? `Không có hồ sơ nào ở trạng thái "${requestStatusLabels[status] || status}"`
                  : "Bạn chưa gửi đề nghị đính chính văn bằng nào"}
              </h3>
              <p className={styles.emptyGuideDesc}>
                {status
                  ? "Bạn có thể xóa điều kiện lọc để xem toàn bộ lịch sử đề nghị đính chính đã gửi."
                  : "Khi phát hiện thông tin trên văn bằng chưa chính xác so với giấy tờ gốc (CCCD, Giấy khai sinh, Quyết định tốt nghiệp...), bạn gửi phiếu đề nghị kèm ảnh/PDF minh chứng để Phòng Đào tạo đối chiếu và cấp lại văn bằng mới."}
              </p>
              <div
                className={styles.workflowTrack}
                style={{ width: "100%", maxWidth: 880, textAlign: "left" }}
              >
                {[
                  {
                    n: 1,
                    title: "Chọn trường sai & Đính kèm minh chứng",
                    desc: "Chọn trực tiếp mục cần sửa trên văn bằng",
                  },
                  {
                    n: 2,
                    title: "Phòng Đào tạo thẩm định",
                    desc: "Đối chiếu sổ gốc và giấy tờ pháp lý",
                  },
                  {
                    n: 3,
                    title: "Ký số & Ghi sổ cái văn bằng mới",
                    desc: "Thu hồi bản sai và phát hành bản đính chính",
                  },
                  {
                    n: 4,
                    title: "Nhận văn bằng điện tử mới",
                    desc: "Tải PDF ký số và chia sẻ xác thực ngay",
                  },
                ].map((step) => (
                  <div key={step.n} className={styles.workflowStep}>
                    <span className={styles.workflowDot}>{step.n}</span>
                    <div className={styles.workflowStepText}>
                      <div className={styles.workflowStepLabel}>
                        {step.title}
                      </div>
                      <div className={styles.workflowStepDesc}>{step.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
              <Space wrap>
                {status && (
                  <Button
                    onClick={() => {
                      setStatus(undefined);
                      setPage(1);
                    }}
                  >
                    Xem tất cả hồ sơ
                  </Button>
                )}
                <Button
                  type="primary"
                  icon={<PlusOutlined aria-hidden="true" />}
                  onClick={() => void openCreate()}
                  disabled={loading}
                >
                  Tạo phiếu đề nghị đính chính
                </Button>
              </Space>
            </div>
          ) : (
            <div className={styles.studentDossierList}>
              {records.map((record) => {
                const steps = buildStudentWorkflowSteps(record);
                const attCount =
                  record.attachments?.length ||
                  record.changes.reduce(
                    (sum, c) => sum + (c.attachments?.length || 0),
                    0,
                  );
                const latestSchoolEvent = [...(record.events || [])]
                  .reverse()
                  .find((ev) => ev.actorLabel === "Nhà trường" && ev.note);
                const stepClassMap: Record<WorkflowStepVisualState, string> = {
                  done: styles.workflowStepDone,
                  active: styles.workflowStepActive,
                  warn: styles.workflowStepWarn,
                  error: styles.workflowStepError,
                  pending: "",
                };

                return (
                  <div
                    key={record.id}
                    data-row-key={record.id}
                    className={`${styles.dossierCard} ${
                      record.status === "NEEDS_INFORMATION"
                        ? styles.dossierCardWarn
                        : ""
                    }`}
                  >
                    <div className={styles.dossierHeader}>
                      <div>
                        <div className={styles.dossierTitleRow}>
                          <span className={styles.dossierCertBadge}>
                            Văn bằng số hiệu {record.certificateNo}
                          </span>
                          <span className={styles.dossierRegText}>
                            · Số vào sổ: {record.registryNo}
                          </span>
                          {attCount > 0 && (
                            <Tag
                              icon={<PaperClipOutlined />}
                              color="geekblue"
                              style={{ margin: 0 }}
                            >
                              {attCount} minh chứng
                            </Tag>
                          )}
                        </div>
                        <div className={styles.dossierTimeMeta}>
                          Ngày gửi: {date(record.createdAt)} · Cập nhật gần
                          nhất: {date(record.updatedAt)}
                        </div>
                      </div>
                      <Tag
                        color={colors[record.status]}
                        style={{
                          margin: 0,
                          padding: "4px 11px",
                          fontSize: 13,
                          fontWeight: 600,
                        }}
                      >
                        {requestStatusLabels[record.status] || record.status}
                      </Tag>
                    </div>

                    <div
                      className={styles.workflowTrack}
                      aria-label="Tiến trình xử lý hồ sơ đính chính"
                    >
                      {steps.map((step, idx) => (
                        <div
                          key={step.key}
                          className={`${styles.workflowStep} ${stepClassMap[step.state]}`}
                        >
                          <span className={styles.workflowDot}>
                            {step.state === "done" ? (
                              <CheckOutlined style={{ fontSize: 11 }} />
                            ) : step.state === "warn" ||
                              step.state === "error" ? (
                              "!"
                            ) : (
                              idx + 1
                            )}
                          </span>
                          <div className={styles.workflowStepText}>
                            <div className={styles.workflowStepLabel}>
                              {step.label}
                            </div>
                            <div className={styles.workflowStepDesc}>
                              {step.desc}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className={styles.dossierChangesBox}>
                      {record.changes.map((change) => (
                        <div
                          key={change.field}
                          className={styles.dossierChangeItem}
                        >
                          <div className={styles.dossierChangeMain}>
                            <span className={styles.dossierFieldTag}>
                              {changeFieldLabels[change.field] || change.field}:
                            </span>
                            <span className={styles.dossierOldVal}>
                              {formatDiplomaFieldDisplay(
                                change.field,
                                change.before,
                              )}
                            </span>
                            <span className={styles.dossierArrow}>→</span>
                            <span className={styles.dossierNewVal}>
                              {formatDiplomaFieldDisplay(
                                change.field,
                                change.after,
                              )}
                            </span>
                          </div>
                          {change.basis && (
                            <span className={styles.dossierBasisSub}>
                              Căn cứ: {change.basis}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>

                    {latestSchoolEvent && (
                      <div
                        className={`${styles.schoolFeedbackBox} ${
                          record.status === "NEEDS_INFORMATION"
                            ? styles.schoolFeedbackWarn
                            : record.status === "REJECTED"
                              ? styles.schoolFeedbackError
                              : record.status === "RESOLVED"
                                ? styles.schoolFeedbackSuccess
                                : ""
                        }`}
                      >
                        <strong>Phản hồi từ Phòng Đào tạo:</strong>{" "}
                        {latestSchoolEvent.note}
                      </div>
                    )}

                    <div className={styles.dossierFooter}>
                      <Typography.Text
                        type="secondary"
                        style={{ fontSize: 12.5 }}
                      >
                        {record.status === "NEEDS_INFORMATION"
                          ? "Vui lòng gửi bổ sung thông tin hoặc tải thêm ảnh/PDF minh chứng để Phòng Đào tạo tiếp tục xử lý."
                          : record.status === "RESOLVED"
                            ? "Văn bằng đính chính đã được phát hành chính thức trên cổng sinh viên."
                            : record.status === "PENDING"
                              ? "Hồ sơ đang chờ Phòng Đào tạo tiếp nhận đối chiếu."
                              : record.status === "IN_REVIEW"
                                ? "Phòng Đào tạo đang xử lý hồ sơ đính chính của bạn."
                                : "Xem chi tiết biên bản và lịch sử xử lý hồ sơ."}
                      </Typography.Text>
                      <Space wrap>
                        {record.status === "NEEDS_INFORMATION" && (
                          <Button
                            type="primary"
                            onClick={() => {
                              setSelected(record);
                              actionForm.resetFields();
                              setSupplementFiles([]);
                              setAction("PENDING");
                            }}
                          >
                            Bổ sung hồ sơ ngay
                          </Button>
                        )}
                        {record.status === "RESOLVED" && (
                          <Link href="/student/dashboard">
                            <Button type="primary">Xem văn bằng mới</Button>
                          </Link>
                        )}
                        {(record.status === "PENDING" ||
                          record.status === "NEEDS_INFORMATION") && (
                          <Button
                            danger
                            onClick={() => {
                              setSelected(record);
                              actionForm.resetFields();
                              setSupplementFiles([]);
                              setAction("CANCELLED");
                            }}
                          >
                            Rút đề nghị
                          </Button>
                        )}
                        <Button onClick={() => setSelected(record)}>
                          Chi tiết
                        </Button>
                      </Space>
                    </div>
                  </div>
                );
              })}

              {total > 10 && (
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <Pagination
                    current={page}
                    total={total}
                    pageSize={10}
                    showSizeChanger={false}
                    onChange={setPage}
                  />
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="mb-4">
            <PageTitle>Yêu cầu chỉnh sửa văn bằng</PageTitle>
          </div>
          <Card>
            <Space wrap style={{ marginBottom: 20 }}>
              <Select
                aria-label="Lọc trạng thái yêu cầu"
                placeholder="Tất cả trạng thái"
                allowClear
                value={status}
                style={{ width: 220 }}
                options={Object.entries(requestStatusLabels).map(
                  ([value, label]) => ({ value, label }),
                )}
                onChange={(value) => {
                  setStatus(value);
                  setPage(1);
                }}
              />
              <Button
                icon={<ReloadOutlined aria-hidden="true" />}
                onClick={() => void reload()}
                loading={loading}
              >
                Tải lại
              </Button>
            </Space>
            {error && (
              <Alert
                type="error"
                showIcon
                title={error}
                style={{ marginBottom: 16 }}
              />
            )}
            <Table<DiplomaChangeRequest>
              rowKey="id"
              loading={loading}
              dataSource={records}
              scroll={{ x: 780 }}
              pagination={{
                current: page,
                total,
                pageSize: 10,
                showSizeChanger: false,
                onChange: setPage,
              }}
              columns={[
                {
                  title: "Sinh viên",
                  key: "student",
                  render: (_: unknown, record: DiplomaChangeRequest) => (
                    <>
                      <strong>{record.studentName}</strong>
                      <br />
                      {record.studentCode}
                    </>
                  ),
                },
                {
                  title: "Văn bằng",
                  dataIndex: "certificateNo",
                  render: (value, record) => (
                    <>
                      <strong>{value}</strong>
                      <br />
                      <Typography.Text type="secondary">
                        {record.registryNo}
                      </Typography.Text>
                    </>
                  ),
                },
                {
                  title: "Mục đề nghị đính chính",
                  key: "changes",
                  render: (_, record) => {
                    const attCount =
                      record.attachments?.length ||
                      record.changes.reduce(
                        (sum, c) => sum + (c.attachments?.length || 0),
                        0,
                      );
                    return (
                      <Space size={[4, 4]} wrap>
                        {record.changes.map((change) => (
                          <Tag key={change.field} color="blue">
                            {changeFieldLabels[change.field] || change.field}
                          </Tag>
                        ))}
                        {attCount > 0 && (
                          <Tag icon={<PaperClipOutlined />} color="geekblue">
                            {attCount} minh chứng
                          </Tag>
                        )}
                      </Space>
                    );
                  },
                },
                {
                  title: "Trạng thái",
                  dataIndex: "status",
                  render: (value) => (
                    <Tag color={colors[value]}>
                      {requestStatusLabels[value]}
                    </Tag>
                  ),
                },
                { title: "Cập nhật", dataIndex: "updatedAt", render: date },
                {
                  title: "Thao tác",
                  key: "action",
                  render: (_, record) => (
                    <Button onClick={() => setSelected(record)}>
                      Chi tiết
                    </Button>
                  ),
                },
              ]}
            />
          </Card>
        </>
      )}

      <Drawer
        title="Chi tiết yêu cầu chỉnh sửa"
        open={!!selected}
        onClose={() => {
          setSelected(null);
          setAction(undefined);
        }}
        width="min(680px, calc(100vw - 24px))"
      >
        {selected && (
          <Space direction="vertical" size="large" style={{ width: "100%" }}>
            <Descriptions
              column={1}
              items={[
                {
                  key: "student",
                  label: "Sinh viên",
                  children:
                    selected.studentName + " · " + selected.studentCode,
                },
                {
                  key: "cert",
                  label: "Số hiệu",
                  children: (
                    <Space size={10} wrap>
                      <span>{`${selected.certificateNo} (${selected.registryNo})`}</span>
                      {!student && (
                        <Link
                          href={
                            "/certificates?search=" +
                            encodeURIComponent(selected.certificateNo)
                          }
                          style={{ fontSize: 12.5, fontWeight: 500 }}
                        >
                          Tra sổ gốc ↗
                        </Link>
                      )}
                    </Space>
                  ),
                },
                {
                  key: "status",
                  label: "Trạng thái",
                  children: (
                    <Tag color={colors[selected.status]}>
                      {requestStatusLabels[selected.status]}
                    </Tag>
                  ),
                },
                {
                  key: "reason",
                  label: "Nội dung & căn cứ",
                  children: (
                    <span
                      style={{
                        whiteSpace: "pre-wrap",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {selected.reason}
                    </span>
                  ),
                },
              ]}
            />
            <Table
              rowKey="field"
              size="small"
              pagination={false}
              dataSource={selected.changes}
              scroll={{ x: 470 }}
              columns={[
                {
                  title: "Trường thông tin",
                  dataIndex: "field",
                  render: (value, row) => (
                    <div>
                      <div style={{ fontWeight: 600 }}>
                        {changeFieldLabels[value] || value}
                      </div>
                      {row.basis && (
                        <div style={{ fontSize: 11.8, color: "#64748b" }}>
                          Căn cứ: {row.basis}
                        </div>
                      )}
                    </div>
                  ),
                },
                {
                  title: "Trên văn bằng đã cấp",
                  dataIndex: "before",
                  render: (value, row) =>
                    formatDiplomaFieldDisplay(row.field, value),
                },
                {
                  title: "Đề nghị đính chính thành",
                  dataIndex: "after",
                  render: (value, row) => (
                    <strong style={{ color: "#0057d9" }}>
                      {formatDiplomaFieldDisplay(row.field, value)}
                    </strong>
                  ),
                },
              ]}
            />
            {(() => {
              const allAttachments: ChangeRequestAttachment[] =
                selected.attachments && selected.attachments.length > 0
                  ? selected.attachments
                  : selected.changes.flatMap((c) => c.attachments || []);
              if (allAttachments.length === 0) return null;
              return (
                <div>
                  <Typography.Title level={5} style={{ marginBottom: 10 }}>
                    Giấy tờ & minh chứng đối chiếu đính kèm ({allAttachments.length})
                  </Typography.Title>
                  <div className={styles.evidenceGallery}>
                    {allAttachments.map((att) => {
                      const viewUrl = `/api/change-requests/${encodeURIComponent(selected.id)}/attachments/${encodeURIComponent(att.id)}`;
                      const downloadUrl = `${viewUrl}?download=1`;
                      const isPdf =
                        att.format === "pdf" ||
                        att.mimeType === "application/pdf";
                      return (
                        <div key={att.id} className={styles.evidenceCard}>
                          <button
                            type="button"
                            className={styles.evidencePreviewArea}
                            onClick={() =>
                              setPreviewTarget({
                                title: `${att.basisLabel ? `${att.basisLabel} — ` : ""}${att.fileName}`,
                                url: viewUrl,
                                isPdf,
                                downloadUrl,
                              })
                            }
                          >
                            {isPdf ? (
                              <div className={styles.evidencePdfPlaceholder}>
                                <FilePdfOutlined style={{ fontSize: 34 }} />
                                <span>Tài liệu PDF · Bấm để xem</span>
                              </div>
                            ) : (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={viewUrl}
                                alt={att.fileName}
                                className={styles.evidencePreviewImg}
                              />
                            )}
                          </button>
                          <div className={styles.evidenceCardBody}>
                            <div
                              className={styles.fileNameText}
                              title={att.fileName}
                            >
                              {att.fileName}
                            </div>
                            <div className={styles.fileSizeSub}>
                              {att.basisLabel ||
                                (att.field
                                  ? changeFieldLabels[att.field]
                                  : "Minh chứng")}{" "}
                              · {formatFileSize(att.byteSize)}
                            </div>
                            <div className={styles.evidenceActionRow}>
                              <Button
                                size="small"
                                type="link"
                                icon={<EyeOutlined />}
                                style={{ padding: 0 }}
                                onClick={() =>
                                  setPreviewTarget({
                                    title: `${att.basisLabel ? `${att.basisLabel} — ` : ""}${att.fileName}`,
                                    url: viewUrl,
                                    isPdf,
                                    downloadUrl,
                                  })
                                }
                              >
                                Xem lớn
                              </Button>
                              <a
                                href={downloadUrl}
                                style={{ fontSize: 12.5, fontWeight: 500 }}
                              >
                                <DownloadOutlined /> Tải về
                              </a>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
            {!student ? (
              selected.status === "RESOLVED" || selected.resolvedDiplomaId ? (
                <Alert
                  type="success"
                  showIcon
                  title="Đã hoàn tất cấp văn bằng thay thế"
                  description={
                    selected.replacement?.certificateNo
                      ? `Văn bằng đính chính mới số hiệu ${selected.replacement.certificateNo} đã được ký số và phát hành chính thức trên sổ cái.`
                      : "Văn bằng thay thế đã được xác nhận hoàn tất."
                  }
                />
              ) : selected.status === "REJECTED" ||
                selected.status === "CANCELLED" ? (
                <Alert
                  type={selected.status === "REJECTED" ? "error" : "info"}
                  showIcon
                  title={
                    selected.status === "REJECTED"
                      ? "Yêu cầu đã bị từ chối"
                      : "Sinh viên đã chủ động rút yêu cầu"
                  }
                />
              ) : selected.replacement ? (
                <div className={styles.officerDecisionBox}>
                  <div className={styles.officerDecisionHeader}>
                    <h4 className={styles.officerDecisionTitle}>
                      Tiến độ cấp văn bằng thay thế
                    </h4>
                    <Tag
                      color={
                        selected.replacement.status === "ACTIVE" &&
                        selected.replacement.workflowStatus === "APPROVED"
                          ? "green"
                          : "processing"
                      }
                      style={{ margin: 0 }}
                    >
                      {selected.replacement.status === "ACTIVE" &&
                      selected.replacement.workflowStatus === "APPROVED"
                        ? `Đã ký phát hành (${selected.replacement.certificateNo})`
                        : selected.replacement.workflowStatus === "DRAFT"
                          ? `Bản nháp (${selected.replacement.certificateNo})`
                          : `Chờ ký số phát hành (${selected.replacement.certificateNo})`}
                    </Tag>
                  </div>
                  <p className={styles.officerDecisionDesc}>
                    {selected.replacement.status === "ACTIVE" &&
                    selected.replacement.workflowStatus === "APPROVED"
                      ? `Văn bằng thay thế số hiệu ${selected.replacement.certificateNo} đã được ký số và xác nhận trên sổ cái. Bạn có thể bấm xác nhận để hoàn tất hồ sơ đề nghị.`
                      : `Đã khởi tạo hồ sơ văn bằng thay thế số hiệu ${selected.replacement.certificateNo}. Vui lòng chuyển tới danh sách chờ ký để ký số phát hành (yêu cầu của sinh viên sẽ tự động hoàn tất ngay sau khi ký lên sổ cái).`}
                  </p>
                  <Space wrap>
                    {selected.replacement.status === "ACTIVE" &&
                    selected.replacement.workflowStatus === "APPROVED" ? (
                      <Button
                        type="primary"
                        onClick={() => {
                          actionForm.resetFields();
                          actionForm.setFieldValue(
                            "note",
                            `Đã phát hành văn bằng thay thế số hiệu ${selected.replacement?.certificateNo || ""}.`,
                          );
                          setAction("RESOLVED");
                        }}
                      >
                        Xác nhận hoàn tất yêu cầu
                      </Button>
                    ) : (
                      <Link
                        href={
                          "/pending?view=replacements&stage=" +
                          encodeURIComponent(
                            selected.replacement.workflowStatus || "REQUESTED",
                          )
                        }
                      >
                        <Button type="primary">
                          Đi tới ký phát hành văn bằng mới
                        </Button>
                      </Link>
                    )}
                    {selected.status !== "NEEDS_INFORMATION" && (
                      <Button
                        onClick={() => {
                          actionForm.resetFields();
                          setAction("NEEDS_INFORMATION");
                        }}
                      >
                        Yêu cầu bổ sung
                      </Button>
                    )}
                  </Space>
                </div>
              ) : (
                <div className={styles.officerDecisionBox}>
                  <div className={styles.officerDecisionHeader}>
                    <h4 className={styles.officerDecisionTitle}>
                      Quyết định thẩm định của Phòng Đào tạo
                    </h4>
                  </div>
                  <p className={styles.officerDecisionDesc}>
                    {selected.status === "NEEDS_INFORMATION"
                      ? "Đang chờ sinh viên gửi bổ sung minh chứng. Nếu sinh viên đã đối chiếu bản gốc trực tiếp tại Phòng Đào tạo, cán bộ vẫn có thể chấp thuận lập văn bằng thay thế ngay."
                      : "Đối chiếu thông tin sinh viên đề nghị với sổ gốc và minh chứng đính kèm để chọn hướng xử lý (biểu mẫu văn bằng thay thế sẽ được tự động điền sẵn):"}
                  </p>
                  <Space wrap>
                    <Link
                      href={
                        "/certificates/" +
                        encodeURIComponent(selected.diplomaId) +
                        "/replace?requestId=" +
                        encodeURIComponent(selected.id)
                      }
                    >
                      <Button type="primary">
                        Chấp thuận & Lập văn bằng thay thế
                      </Button>
                    </Link>
                    {selected.status !== "NEEDS_INFORMATION" && (
                      <Button
                        onClick={() => {
                          actionForm.resetFields();
                          setAction("NEEDS_INFORMATION");
                        }}
                      >
                        Yêu cầu bổ sung
                      </Button>
                    )}
                    <Button
                      danger
                      onClick={() => {
                        actionForm.resetFields();
                        setAction("REJECTED");
                      }}
                    >
                      Từ chối yêu cầu
                    </Button>
                  </Space>
                </div>
              )
            ) : (
              <>
                {selected.resolvedDiplomaId && (
                  <Alert
                    type="success"
                    showIcon
                    title="Đã phát hành văn bằng thay thế"
                    description={
                      selected.replacement?.certificateNo ||
                      "Văn bằng thay thế đã được xác nhận."
                    }
                  />
                )}
                {studentActions.length > 0 && (
                  <Space wrap>
                    {studentActions.map((next) => (
                      <Button
                        key={next}
                        type={next === "PENDING" ? "primary" : "default"}
                        danger={next === "CANCELLED"}
                        onClick={() => {
                          actionForm.resetFields();
                          setSupplementFiles([]);
                          setAction(next);
                        }}
                      >
                        {actionLabels[next]}
                      </Button>
                    ))}
                  </Space>
                )}
              </>
            )}
            <Typography.Title level={5}>Lịch sử xử lý</Typography.Title>
            <Timeline
              items={selected.events.map((event) => ({
                color: colors[event.status] || "gray",
                children: (
                  <div>
                    <strong>
                      {requestStatusLabels[event.status]} · {event.actorLabel}
                    </strong>
                    <div>{date(event.createdAt)}</div>
                    <Typography.Paragraph
                      style={{
                        whiteSpace: "pre-wrap",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {event.note}
                    </Typography.Paragraph>
                  </div>
                ),
              }))}
            />
          </Space>
        )}
      </Drawer>

      {/* Modal Phiếu đề nghị đính chính văn bằng chuẩn Cổng Đại học */}
      <Modal
        title="Phiếu đề nghị đính chính thông tin văn bằng"
        open={creating}
        onCancel={() => {
          if (!saving) setCreating(false);
        }}
        onOk={() => void createRequest()}
        confirmLoading={saving}
        okText="Gửi yêu cầu"
        okButtonProps={{
          disabled: !canSubmitCreate,
        }}
        cancelText="Hủy"
        width="min(860px, calc(100vw - 16px))"
      >
        {eligible.length === 0 ? (
          <Empty description="Hiện chưa có văn bằng điện tử đã cấp để gửi đề nghị đính chính" />
        ) : (
          <div>
            {/* Nếu sinh viên có từ 2 văn bằng trở lên mới hiển thị bộ chuyển chọn bằng */}
            {eligible.length > 1 && (
              <div
                className={styles.diplomaSwitcher}
                role="radiogroup"
                aria-label="Chọn văn bằng cần đính chính"
              >
                {eligible.map((item) => {
                  const active = item.id === selectedDiplomaId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!!item.activeRequestId}
                      className={[
                        styles.diplomaSwitchBtn,
                        active ? styles.diplomaSwitchBtnActive : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={() => initDiplomaSelection(item)}
                    >
                      <span className={styles.diplomaSwitchTitle}>
                        {formatDiplomaFieldDisplay(
                          "degreeType",
                          item.current.degreeType,
                        )}{" "}
                        — {String(item.current.major || item.certificateNo)}
                      </span>
                      <span className={styles.diplomaSwitchSub}>
                        Số hiệu: {item.certificateNo} · {item.registryNo}
                        {item.activeRequestId ? " (Đang xử lý yêu cầu)" : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {diploma?.activeRequestId && (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 14 }}
                title="Văn bằng này đang có một phiếu đề nghị đính chính đang được Phòng Đào tạo xử lý"
                description="Bạn có thể bấm vào nút Chi tiết ở danh sách bên ngoài để theo dõi tiến độ hoặc gửi bổ sung thông tin."
              />
            )}

            {diploma && (
              <>
                {/* Bước 1: Thẻ trích lục văn bằng tương tác — bấm trực tiếp vào trường bị sai */}
                <div className={styles.diplomaSheet}>
                  <div className={styles.diplomaSheetHeader}>
                    <div className={styles.diplomaBrand}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/logo-tlu.png"
                        alt=""
                        className={styles.diplomaCrest}
                      />
                      <div>
                        <div className={styles.diplomaSchoolName}>
                          Trường Đại học Thủy Lợi · Bản trích lục văn bằng đã cấp
                        </div>
                        <div className={styles.diplomaCertMeta}>
                          Số hiệu: {diploma.certificateNo} · Số vào sổ:{" "}
                          {diploma.registryNo}
                        </div>
                      </div>
                    </div>

                    <a
                      href={`/api/cert/${encodeURIComponent(diploma.id)}/pdf?inline=1`}
                      target="_blank"
                      rel="noreferrer"
                      className={styles.pdfLinkBtn}
                    >
                      <FilePdfOutlined />
                      <span>Đối chiếu bản PDF</span>
                    </a>
                  </div>

                  <div className={styles.stepInstruction}>
                    <span className={styles.stepBadgeTitle}>
                      <span className={styles.stepNum}>1</span>
                      <span>
                        Chạm trực tiếp vào mục thông tin bị sai trên văn bằng
                        bên dưới
                      </span>
                    </span>
                    <span className={styles.selectedCountHint}>
                      {selectedFields.length > 0
                        ? `Đã chọn ${selectedFields.length} mục cần đính chính`
                        : "Chưa chọn mục nào"}
                    </span>
                  </div>

                  <div className={styles.fieldGrid}>
                    {ORDERED_FIELDS.map((field) => {
                      const isPicked = selectedFields.includes(field);
                      const displayVal = formatDiplomaFieldDisplay(
                        field,
                        diploma.current[field],
                      );
                      return (
                        <button
                          key={field}
                          type="button"
                          disabled={!!diploma.activeRequestId}
                          aria-pressed={isPicked}
                          className={[
                            styles.fieldTile,
                            isPicked ? styles.fieldTileSelected : "",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          onClick={() => toggleWrongField(field)}
                        >
                          <div className={styles.fieldTileTop}>
                            <span className={styles.fieldTileLabel}>
                              {changeFieldLabels[field]}
                            </span>
                            {isPicked ? (
                              <span className={styles.fieldCheckPill}>
                                <CheckOutlined /> Cần sửa
                              </span>
                            ) : (
                              <span className={styles.fieldPickHint}>
                                <EditOutlined /> Chọn
                              </span>
                            )}
                          </div>
                          <div className={styles.fieldTileValue}>
                            {displayVal}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Bước 2: Khung điều chỉnh chuyên biệt cho từng mục đã chọn */}
                {selectedFields.length > 0 && (
                  <div className={styles.editorsSection}>
                    <div className={styles.stepBadgeTitle}>
                      <span className={styles.stepNum}>2</span>
                      <span>
                        Cung cấp thông tin đúng và chọn giấy tờ đối chiếu tương
                        ứng
                      </span>
                    </div>

                    {fieldValidations.map((check) => {
                      const field = check.field;
                      const preset = FIELD_BASIS_PRESETS[field];
                      const activeBasis =
                        fieldBasis[field] || preset.options[0];
                      const val = draftValues[field] ?? "";
                      const dobParts =
                        field === "dob" ? parseDobParts(val || "2003-01-01") : null;
                      const maxDays = dobParts
                        ? daysInMonth(Number(dobParts.y), Number(dobParts.m))
                        : 31;

                      return (
                        <div key={field} className={styles.editorCard}>
                          <div className={styles.editorCardHeader}>
                            <span className={styles.editorFieldTitle}>
                              <EditOutlined />
                              <span>
                                Đính chính {changeFieldLabels[field]}
                              </span>
                            </span>
                            <button
                              type="button"
                              className={styles.removeFieldBtn}
                              onClick={() => toggleWrongField(field)}
                            >
                              Bỏ mục này ✕
                            </button>
                          </div>

                          <div className={styles.compareRow}>
                            <div className={styles.oldValueBox}>
                              <span className={styles.subBoxCaption}>
                                Đang ghi trên văn bằng (bị sai)
                              </span>
                              <div className={styles.oldValueText}>
                                {formatDiplomaFieldDisplay(
                                  field,
                                  diploma.current[field],
                                )}
                              </div>
                            </div>

                            <div className={styles.newValueBox}>
                              <div className={styles.inlineHelperRow}>
                                <span className={styles.subBoxCaption}>
                                  {changeFieldLabels[field]} đúng đề nghị sửa
                                </span>
                                {field === "fullName" && val.trim() && (
                                  <button
                                    type="button"
                                    className={styles.miniActionBtn}
                                    onClick={() =>
                                      setFieldValue(
                                        "fullName",
                                        toTitleCaseVietnamese(val),
                                      )
                                    }
                                  >
                                    Chuẩn hóa chữ hoa
                                  </button>
                                )}
                              </div>

                              {/* Ô nhập/chọn tối ưu riêng theo đúng từng trường */}
                              {field === "mssv" && (
                                <Input
                                  aria-label="Mã số sinh viên đề nghị"
                                  value={val}
                                  maxLength={32}
                                  style={{
                                    fontFamily:
                                      "ui-monospace, SFMono-Regular, Consolas, monospace",
                                    fontWeight: 600,
                                  }}
                                  placeholder="Nhập đúng Mã số sinh viên trên Thẻ sinh viên..."
                                  onChange={(e) =>
                                    setFieldValue(
                                      "mssv",
                                      e.target.value.replace(/\s+/g, ""),
                                    )
                                  }
                                />
                              )}

                              {field === "fullName" && (
                                <Input
                                  aria-label="Họ và tên đề nghị"
                                  value={val}
                                  maxLength={255}
                                  placeholder="Sửa lại đúng họ và tên theo CCCD / Giấy khai sinh..."
                                  onChange={(e) =>
                                    setFieldValue("fullName", e.target.value)
                                  }
                                />
                              )}

                              {field === "dob" && dobParts && (
                                <div className={styles.dobSelectGrid}>
                                  <Select
                                    aria-label="Ngày sinh đề nghị - Ngày"
                                    value={dobParts.d}
                                    options={Array.from(
                                      { length: maxDays },
                                      (_, idx) => {
                                        const d = String(idx + 1).padStart(
                                          2,
                                          "0",
                                        );
                                        return {
                                          value: d,
                                          label: `Ngày ${d}`,
                                        };
                                      },
                                    )}
                                    onChange={(d) => updateDobPart("d", d)}
                                  />
                                  <Select
                                    aria-label="Ngày sinh đề nghị - Tháng"
                                    value={dobParts.m}
                                    options={Array.from(
                                      { length: 12 },
                                      (_, idx) => {
                                        const m = String(idx + 1).padStart(
                                          2,
                                          "0",
                                        );
                                        return {
                                          value: m,
                                          label: `Tháng ${m}`,
                                        };
                                      },
                                    )}
                                    onChange={(m) => updateDobPart("m", m)}
                                  />
                                  <Select
                                    showSearch
                                    aria-label="Ngày sinh đề nghị - Năm"
                                    value={dobParts.y}
                                    options={birthYearOptions}
                                    onChange={(y) => updateDobPart("y", y)}
                                  />
                                </div>
                              )}

                              {field === "degreeType" && (
                                <div className={styles.choicePillRow}>
                                  {degreeChoices.map((deg) => (
                                    <button
                                      key={deg}
                                      type="button"
                                      className={[
                                        styles.choicePill,
                                        val === deg
                                          ? styles.choicePillActive
                                          : "",
                                      ]
                                        .filter(Boolean)
                                        .join(" ")}
                                      onClick={() =>
                                        setFieldValue("degreeType", deg)
                                      }
                                    >
                                      {deg}
                                    </button>
                                  ))}
                                </div>
                              )}

                              {field === "major" &&
                                (programs.length > 0 ? (
                                  <Select
                                    showSearch
                                    aria-label="Ngành đào tạo đề nghị"
                                    value={val || undefined}
                                    placeholder="Chọn ngành đào tạo đúng trong danh mục Nhà trường"
                                    optionFilterProp="label"
                                    options={programs.map((p) => ({
                                      value: p.name,
                                      label: p.code
                                        ? `${p.name} (${p.code})`
                                        : p.name,
                                    }))}
                                    onChange={(nextMajor) =>
                                      setFieldValue("major", nextMajor)
                                    }
                                  />
                                ) : (
                                  <Input
                                    aria-label="Ngành đào tạo đề nghị"
                                    value={val}
                                    maxLength={255}
                                    placeholder="Nhập tên ngành đào tạo đúng..."
                                    onChange={(e) =>
                                      setFieldValue("major", e.target.value)
                                    }
                                  />
                                ))}

                              {field === "grade" && (
                                <div className={styles.choicePillRow}>
                                  {GRADE_OPTIONS.map((gr) => (
                                    <button
                                      key={gr}
                                      type="button"
                                      className={[
                                        styles.choicePill,
                                        val === gr
                                          ? styles.choicePillActive
                                          : "",
                                      ]
                                        .filter(Boolean)
                                        .join(" ")}
                                      onClick={() => setFieldValue("grade", gr)}
                                    >
                                      {gr}
                                    </button>
                                  ))}
                                </div>
                              )}

                              {field === "gpa" && (
                                <InputNumber
                                  aria-label="Điểm TB tích lũy đề nghị"
                                  min={0.01}
                                  max={10}
                                  step={0.01}
                                  precision={2}
                                  style={{ width: "100%" }}
                                  value={val ? Number(val) : null}
                                  onChange={(num) =>
                                    setFieldValue(
                                      "gpa",
                                      num === null ? "" : Number(num).toFixed(2),
                                    )
                                  }
                                />
                              )}

                              {field === "className" && (
                                <Input
                                  aria-label="Lớp khóa học đề nghị"
                                  value={val}
                                  maxLength={64}
                                  placeholder="Ví dụ: 63CNTT1"
                                  onChange={(e) =>
                                    setFieldValue(
                                      "className",
                                      e.target.value.toUpperCase().trimStart(),
                                    )
                                  }
                                />
                              )}

                              {field === "namTotNghiep" && (
                                <Space wrap size={6}>
                                  {[
                                    currentYear - 2,
                                    currentYear - 1,
                                    currentYear,
                                    currentYear + 1,
                                  ].map((yr) => {
                                    const ys = String(yr);
                                    return (
                                      <button
                                        key={ys}
                                        type="button"
                                        className={[
                                          styles.choicePill,
                                          val === ys
                                            ? styles.choicePillActive
                                            : "",
                                        ]
                                          .filter(Boolean)
                                          .join(" ")}
                                        onClick={() =>
                                          setFieldValue("namTotNghiep", ys)
                                        }
                                      >
                                        {ys}
                                      </button>
                                    );
                                  })}
                                  <Select
                                    showSearch
                                    aria-label="Năm tốt nghiệp đề nghị"
                                    style={{ width: 130 }}
                                    value={val || undefined}
                                    placeholder="Năm khác"
                                    options={yearOptions}
                                    onChange={(ys) =>
                                      setFieldValue("namTotNghiep", ys)
                                    }
                                  />
                                </Space>
                              )}

                              {check.formatHint ? (
                                <span className={styles.sameValWarn}>
                                  {check.formatHint}
                                </span>
                              ) : !check.isChanged ? (
                                <span className={styles.sameValWarn}>
                                  Hãy chọn hoặc chỉnh sang thông tin đúng (khác
                                  thông tin đang ghi trên bằng).
                                </span>
                              ) : null}
                            </div>
                          </div>

                          {/* Chọn nhanh Giấy tờ / Căn cứ đối chiếu + Tải tệp minh chứng lên */}
                          <div className={styles.basisBar}>
                            <span className={styles.basisLabel}>
                              Căn cứ đối chiếu:
                            </span>
                            {preset.options.map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                className={[
                                  styles.basisChip,
                                  activeBasis === opt
                                    ? styles.basisChipActive
                                    : "",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                                onClick={() =>
                                  setFieldBasis((prev) => ({
                                    ...prev,
                                    [field]: opt,
                                  }))
                                }
                              >
                                {opt}
                              </button>
                            ))}
                            {preset.refPlaceholder && (
                              <Input
                                size="small"
                                maxLength={120}
                                value={fieldRefs[field] || ""}
                                placeholder={preset.refPlaceholder}
                                style={{ flex: "1 1 220px", minWidth: 180 }}
                                onChange={(e) =>
                                  setFieldRefs((prev) => ({
                                    ...prev,
                                    [field]: e.target.value,
                                  }))
                                }
                              />
                            )}
                          </div>

                          {/* Ô tải lên ảnh chụp hoặc PDF của chính giấy tờ căn cứ vừa chọn */}
                          <div className={styles.uploadSection}>
                            <label
                              className={[
                                styles.uploadDropzone,
                                dragField === field
                                  ? styles.uploadDropzoneActive
                                  : "",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                              onDragOver={(e) => {
                                e.preventDefault();
                                setDragField(field);
                              }}
                              onDragLeave={() => setDragField(null)}
                              onDrop={(e) => {
                                e.preventDefault();
                                setDragField(null);
                                void addEvidenceFiles(
                                  e.dataTransfer.files,
                                  "create",
                                  field,
                                  activeBasis,
                                );
                              }}
                            >
                              <input
                                type="file"
                                multiple
                                accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
                                aria-label={`Tải minh chứng ${changeFieldLabels[field]}`}
                                style={{ display: "none" }}
                                onChange={(e) => {
                                  void addEvidenceFiles(
                                    e.target.files,
                                    "create",
                                    field,
                                    activeBasis,
                                  );
                                  e.target.value = "";
                                }}
                              />
                              <div className={styles.uploadDropLeft}>
                                <span className={styles.uploadIconBadge}>
                                  <UploadOutlined />
                                </span>
                                <div>
                                  <div className={styles.uploadPromptTitle}>
                                    Tải lên ảnh chụp hoặc bản PDF: {activeBasis}
                                  </div>
                                  <div className={styles.uploadPromptSub}>
                                    Kéo thả tệp vào đây hoặc bấm để chọn (JPG,
                                    PNG, WEBP, PDF · tối đa 4 MB)
                                  </div>
                                </div>
                              </div>
                              <span className={styles.uploadPickPill}>
                                <PaperClipOutlined /> Chọn tệp đính kèm
                              </span>
                            </label>

                            {draftFiles.some((f) => f.field === field) && (
                              <div className={styles.draftFileList}>
                                {draftFiles
                                  .filter((f) => f.field === field)
                                  .map((file) => {
                                    const isPdf =
                                      file.mimeType === "application/pdf";
                                    return (
                                      <div
                                        key={file.uid}
                                        className={styles.draftFileCard}
                                      >
                                        <button
                                          type="button"
                                          className={styles.fileThumbBtn}
                                          title="Bấm để xem trước"
                                          onClick={() =>
                                            setPreviewTarget({
                                              title: `${activeBasis} — ${file.fileName}`,
                                              url: file.previewUrl,
                                              isPdf,
                                            })
                                          }
                                        >
                                          {isPdf ? (
                                            <FilePdfOutlined
                                              className={styles.filePdfBadge}
                                            />
                                          ) : (
                                            /* eslint-disable-next-line @next/next/no-img-element */
                                            <img
                                              src={file.previewUrl}
                                              alt={file.fileName}
                                              className={styles.fileThumbImg}
                                            />
                                          )}
                                        </button>
                                        <div className={styles.fileMetaCol}>
                                          <div
                                            className={styles.fileNameText}
                                            title={file.fileName}
                                          >
                                            {file.fileName}
                                          </div>
                                          <div className={styles.fileSizeSub}>
                                            {formatFileSize(file.byteSize)} ·
                                            Bấm ảnh để phóng to
                                          </div>
                                        </div>
                                        <button
                                          type="button"
                                          aria-label={`Gỡ tệp ${file.fileName}`}
                                          className={styles.fileRemoveBtn}
                                          onClick={() =>
                                            removeDraftFile(file.uid, "create")
                                          }
                                        >
                                          <DeleteOutlined />
                                        </button>
                                      </div>
                                    );
                                  })}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Bước 3: Nội dung đơn tự động tổng hợp chuẩn hành chính (không bắt tự gõ văn mẫu) */}
                {selectedFields.length > 0 && (
                  <div className={styles.petitionCard}>
                    <div className={styles.stepBadgeTitle}>
                      <span className={styles.stepNum}>3</span>
                      <span>
                        Nội dung phiếu đề nghị gửi Phòng Đào tạo (tự động tổng
                        hợp)
                      </span>
                    </div>
                    <div className={styles.petitionPreview}>
                      {composedReason}
                    </div>
                    <Input
                      aria-label="Ghi chú bổ sung thêm"
                      value={extraNote}
                      maxLength={350}
                      placeholder="Ghi chú bổ sung thêm cho Phòng Đào tạo (không bắt buộc)..."
                      onChange={(e) => setExtraNote(e.target.value)}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </Modal>

      <Modal
        title={action ? actionLabels[action] : ""}
        open={!!action}
        onCancel={() => {
          if (!saving) setAction(undefined);
        }}
        onOk={() => void applyAction().catch(() => undefined)}
        confirmLoading={saving}
        okText="Xác nhận"
        cancelText="Hủy"
      >
        {action === "RESOLVED" && (
          <Alert
            type="info"
            title={
              "Liên kết văn bằng thay thế: " +
              (selected?.replacement?.certificateNo || "")
            }
            description="Chỉ hoàn tất khi văn bằng thay thế đã được blockchain xác nhận."
            style={{ marginBottom: 16 }}
          />
        )}
        <Form form={actionForm} layout="vertical">
          {!student && action && officerPresetNotes[action]?.length ? (
            <div>
              <div
                style={{
                  fontSize: 12.2,
                  fontWeight: 600,
                  color: "#475569",
                  marginBottom: 6,
                }}
              >
                Chọn nhanh mẫu phản hồi chuẩn:
              </div>
              <div className={styles.presetChipList}>
                {officerPresetNotes[action].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={styles.presetChipBtn}
                    onClick={() => actionForm.setFieldValue("note", preset)}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <Form.Item
            name="note"
            label={
              student ? "Nội dung gửi nhà trường" : "Ý kiến xử lý và căn cứ"
            }
            rules={[
              {
                required: true,
                min: 5,
                max: 2000,
                whitespace: true,
                message: "Nhập từ 5 đến 2.000 ký tự",
              },
            ]}
          >
            <Input.TextArea rows={4} maxLength={2000} showCount />
          </Form.Item>

          {student && action === "PENDING" && (
            <div className={styles.uploadSection}>
              <label
                className={[
                  styles.uploadDropzone,
                  dragField === "__supp__" ? styles.uploadDropzoneActive : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragField("__supp__");
                }}
                onDragLeave={() => setDragField(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragField(null);
                  void addEvidenceFiles(
                    e.dataTransfer.files,
                    "supplement",
                    undefined,
                    "Minh chứng bổ sung",
                  );
                }}
              >
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
                  aria-label="Tải lên tệp minh chứng bổ sung"
                  style={{ display: "none" }}
                  onChange={(e) => {
                    void addEvidenceFiles(
                      e.target.files,
                      "supplement",
                      undefined,
                      "Minh chứng bổ sung",
                    );
                    e.target.value = "";
                  }}
                />
                <div className={styles.uploadDropLeft}>
                  <span className={styles.uploadIconBadge}>
                    <UploadOutlined />
                  </span>
                  <div>
                    <div className={styles.uploadPromptTitle}>
                      Đính kèm ảnh chụp hoặc bản PDF giấy tờ bổ sung
                    </div>
                    <div className={styles.uploadPromptSub}>
                      JPG, PNG, WEBP hoặc PDF · tối đa 4 MB/tệp
                    </div>
                  </div>
                </div>
                <span className={styles.uploadPickPill}>
                  <PaperClipOutlined /> Chọn tệp
                </span>
              </label>

              {supplementFiles.length > 0 && (
                <div className={styles.draftFileList}>
                  {supplementFiles.map((file) => {
                    const isPdf = file.mimeType === "application/pdf";
                    return (
                      <div key={file.uid} className={styles.draftFileCard}>
                        <button
                          type="button"
                          className={styles.fileThumbBtn}
                          onClick={() =>
                            setPreviewTarget({
                              title: file.fileName,
                              url: file.previewUrl,
                              isPdf,
                            })
                          }
                        >
                          {isPdf ? (
                            <FilePdfOutlined className={styles.filePdfBadge} />
                          ) : (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={file.previewUrl}
                              alt={file.fileName}
                              className={styles.fileThumbImg}
                            />
                          )}
                        </button>
                        <div className={styles.fileMetaCol}>
                          <div className={styles.fileNameText}>
                            {file.fileName}
                          </div>
                          <div className={styles.fileSizeSub}>
                            {formatFileSize(file.byteSize)}
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Gỡ tệp ${file.fileName}`}
                          className={styles.fileRemoveBtn}
                          onClick={() =>
                            removeDraftFile(file.uid, "supplement")
                          }
                        >
                          <DeleteOutlined />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </Form>
      </Modal>

      {/* Lightbox xem trực tiếp ảnh chụp hoặc PDF minh chứng */}
      <Modal
        title={previewTarget?.title || "Xem minh chứng đối chiếu"}
        open={!!previewTarget}
        onCancel={() => setPreviewTarget(null)}
        footer={[
          ...(previewTarget?.downloadUrl
            ? [
                <a
                  key="download"
                  href={previewTarget.downloadUrl}
                  style={{ marginRight: 8 }}
                >
                  <Button icon={<DownloadOutlined />}>Tải tệp gốc</Button>
                </a>,
              ]
            : []),
          <Button
            key="close"
            type="primary"
            onClick={() => setPreviewTarget(null)}
          >
            Đóng
          </Button>,
        ]}
        width="min(880px, calc(100vw - 16px))"
      >
        {previewTarget &&
          (previewTarget.isPdf ? (
            <iframe
              title={previewTarget.title}
              src={previewTarget.url}
              style={{
                width: "100%",
                height: "min(72vh, 640px)",
                border: "1px solid #e2e8f0",
                borderRadius: 8,
              }}
            />
          ) : (
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                background: "#f8fafc",
                padding: 12,
                borderRadius: 8,
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewTarget.url}
                alt={previewTarget.title}
                style={{
                  maxWidth: "100%",
                  maxHeight: "72vh",
                  objectFit: "contain",
                  borderRadius: 6,
                }}
              />
            </div>
          ))}
      </Modal>
    </div>
  );
}
