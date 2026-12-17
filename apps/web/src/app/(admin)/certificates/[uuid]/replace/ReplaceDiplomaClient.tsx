"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Divider,
  Form,
  Input,
  InputNumber,
  Result,
  Row,
  Select,
  Space,
  Tag,
  Tooltip,
  Typography,
  message,
} from "antd";
import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  EditOutlined,
  FilePdfOutlined,
  FileProtectOutlined,
  FileTextOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SendOutlined,
  SwapRightOutlined,
  SyncOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import PageTitle from "@/components/PageTitle";
import {
  degreeOptions,
  useDiplomaTypeOptions,
} from "@/components/DiplomaPrintDataEditor";
import { openCertPDF } from "@/lib/generateCertPDF";
import type { DiplomaChangeRequest } from "@/lib/change-requests";
import { registerDate } from "@/lib/diploma-register";
import { workflowJson } from "@/lib/diploma-workflow";

const { Text } = Typography;

export type ReplaceProgramOption = {
  id: string;
  name: string;
  nameEn: string | null;
};

export interface ReplaceSourceDiploma {
  uuid: string;
  fullName: string;
  mssv: string;
  dob?: string | null;
  programId?: string;
  major?: string | null;
  degreeType?: string | null;
  gpa?: number | string | null;
  gpaScale?: number | null;
  grade?: string | null;
  namTotNghiep?: number | string | null;
  className?: string | null;
  soHieu: string;
  soVaoSo: string;
  issueDate?: string | null;
  decisionNo?: string | null;
  signerName?: string | null;
  printedDiploma?: {
    fullNameLatin?: string | null;
    majorNameEn?: string | null;
    issuePlace?: string | null;
    diplomaSignerName?: string | null;
    diplomaSignerTitle?: string | null;
  } | null;
  status?: string;
  documentStatus?: string;
  updatedAt: string;
  signedPdfAvailable?: boolean;
  replacement?: {
    soHieu?: string;
    workflowStatus?: string;
  } | null;
}

type ReplaceFormValues = {
  fullName: string;
  dob: string;
  programId: string;
  degreeType: string;
  grade: string;
  gpa: number | null;
  namTotNghiep: number;
  className: string;
  fullNameLatin: string;
  majorNameEn: string;
  issuePlace: string;
  diplomaSignerName: string;
  diplomaSignerTitle: string;
  note: string;
  basis: string;
  soHieu: string;
  soVaoSo: string;
  issueDate: string;
};

type FieldDiffItem = {
  key: string;
  label: string;
  before: string;
  after: string;
  isAddition?: boolean;
};

const GRADE_OPTIONS = [
  "Xuất sắc",
  "Giỏi",
  "Khá",
  "Trung bình khá",
  "Trung bình",
].map((value) => ({ value, label: value }));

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

function stripDiacritics(value: string) {
  return (value || "")
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/Đ/g, "D")
    .replace(/đ/g, "d");
}

function normStr(value: unknown) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

function normNum(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Number(parsed.toFixed(2)) : null;
}

export default function ReplaceDiplomaClient({
  source,
  initialPrograms = [],
  linkedRequest = null,
  loadError,
}: {
  source: ReplaceSourceDiploma | null;
  initialPrograms?: ReplaceProgramOption[];
  linkedRequest?: DiplomaChangeRequest | null;
  loadError: string;
}) {
  const [form] = Form.useForm<ReplaceFormValues>();
  const watched = Form.useWatch([], form);
  const diplomaTypeOptions = useDiplomaTypeOptions();
  const [programs, setPrograms] =
    useState<ReplaceProgramOption[]>(initialPrograms);
  const [autoReason, setAutoReason] = useState(true);
  const [selectedPreset, setSelectedPreset] = useState<string>("auto");
  const [busyMode, setBusyMode] = useState<"draft" | "submit" | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (initialPrograms.length > 0) return;
    let active = true;
    workflowJson<ReplaceProgramOption[]>("/api/imports/programs")
      .then((res) => {
        if (active && Array.isArray(res)) setPrograms(res);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [initialPrograms]);

  const degreeLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of degreeOptions) map.set(item.value, item.label);
    for (const item of diplomaTypeOptions) map.set(item.value, item.label);
    return map;
  }, [diplomaTypeOptions]);

  const initialFormValues = useMemo<ReplaceFormValues | null>(() => {
    if (!source) return null;
    let nextFullName = source.fullName || "";
    let nextDob = source.dob || "";
    let nextProgramId =
      source.programId ||
      programs.find((p) => p.id === source.programId)?.id ||
      "";
    let nextDegreeType = source.degreeType || "ENGINEER";
    let nextGrade = source.grade || "Khá";
    let nextGpa = normNum(source.gpa);
    const parsedYear = Number(source.namTotNghiep);
    let nextYear =
      Number.isFinite(parsedYear) && parsedYear > 0
        ? parsedYear
        : new Date().getFullYear();
    let nextClassName = source.className || "";

    const degreeReverseMap: Record<string, string> = {
      "cử nhân": "BACHELOR",
      "kỹ sư": "ENGINEER",
      "thạc sĩ": "MASTER",
      "tiến sĩ": "DOCTOR",
      bachelor: "BACHELOR",
      engineer: "ENGINEER",
      master: "MASTER",
      doctor: "DOCTOR",
    };

    const collectedBases: string[] = [];
    if (linkedRequest?.changes?.length) {
      for (const change of linkedRequest.changes) {
        const val = (change.after || "").trim();
        if (change.basis?.trim()) {
          collectedBases.push(change.basis.trim());
        }
        if (!val) continue;
        if (change.field === "fullName") nextFullName = val;
        else if (change.field === "dob") nextDob = val;
        else if (change.field === "grade") nextGrade = val;
        else if (change.field === "gpa") {
          const g = normNum(val.replace(",", "."));
          if (g !== null) nextGpa = g;
        } else if (change.field === "className") nextClassName = val;
        else if (change.field === "namTotNghiep") {
          const y = Number(val);
          if (Number.isFinite(y) && y >= 1950) nextYear = y;
        } else if (change.field === "degreeType") {
          const mapped =
            degreeReverseMap[val.toLowerCase()] ||
            diplomaTypeOptions.find(
              (opt) => opt.label.toLowerCase() === val.toLowerCase(),
            )?.value;
          if (mapped) nextDegreeType = mapped;
        } else if (change.field === "major") {
          const foundProg = programs.find(
            (p) => p.name.trim().toLowerCase() === val.toLowerCase(),
          );
          if (foundProg) nextProgramId = foundProg.id;
        }
      }
    }

    const activeProgram = programs.find((p) => p.id === nextProgramId);
    const fullNameChanged = normStr(nextFullName) !== normStr(source.fullName);
    const programChanged = normStr(nextProgramId) !== normStr(source.programId);
    const uniqueBases = Array.from(new Set(collectedBases));
    const prefilledBasis = linkedRequest
      ? `Căn cứ Phiếu đề nghị đính chính văn bằng của sinh viên ${linkedRequest.studentName} (${linkedRequest.studentCode})${
          uniqueBases.length ? ` kèm minh chứng đối chiếu (${uniqueBases.join("; ")})` : ""
        }; Quyết định số .../QĐ-ĐHTL ngày ${todayVietnamese()} của Trường Đại học Thủy Lợi`
      : "";

    return {
      fullName: nextFullName,
      dob: nextDob,
      programId: nextProgramId,
      degreeType: nextDegreeType,
      grade: nextGrade,
      gpa: nextGpa,
      namTotNghiep: nextYear,
      className: nextClassName,
      fullNameLatin: fullNameChanged
        ? stripDiacritics(nextFullName)
        : source.printedDiploma?.fullNameLatin ||
          stripDiacritics(nextFullName),
      majorNameEn: programChanged
        ? activeProgram?.nameEn || ""
        : source.printedDiploma?.majorNameEn || activeProgram?.nameEn || "",
      issuePlace: source.printedDiploma?.issuePlace || "TP. Hồ Chí Minh",
      diplomaSignerName:
        source.printedDiploma?.diplomaSignerName || source.signerName || "",
      diplomaSignerTitle:
        source.printedDiploma?.diplomaSignerTitle || "HIỆU TRƯỞNG",
      note: "",
      basis: prefilledBasis,
      soHieu: suggestNextCode(source.soHieu),
      soVaoSo: suggestNextCode(source.soVaoSo),
      issueDate: todayLocalIso(),
    };
  }, [source, programs, linkedRequest, diplomaTypeOptions]);

  // If programs arrived asynchronously and majorNameEn was blank, fill default majorNameEn
  useEffect(() => {
    if (!source || !programs.length) return;
    const currentMajorEn = form.getFieldValue("majorNameEn");
    const currentProgramId = form.getFieldValue("programId") || source.programId;
    if (!currentMajorEn && currentProgramId) {
      const found = programs.find((p) => p.id === currentProgramId);
      if (found?.nameEn) {
        form.setFieldValue("majorNameEn", found.nameEn);
      }
    }
  }, [programs, source, form]);

  const diffItems = useMemo<FieldDiffItem[]>(() => {
    if (!source || !initialFormValues) return [];
    const cur = { ...initialFormValues, ...(watched || {}) };
    const diffs: FieldDiffItem[] = [];

    const origFullName = normStr(source.fullName);
    const nextFullName = normStr(cur.fullName);
    if (nextFullName && nextFullName !== origFullName) {
      diffs.push({
        key: "fullName",
        label: "Họ và tên",
        before: origFullName || "—",
        after: nextFullName,
      });
    }

    const origDob = normStr(source.dob);
    const nextDob = normStr(cur.dob);
    if (nextDob && nextDob !== origDob) {
      diffs.push({
        key: "dob",
        label: "Ngày sinh",
        before: registerDate(origDob) || origDob || "—",
        after: registerDate(nextDob) || nextDob,
      });
    }

    const origProgramId = normStr(source.programId);
    const nextProgramId = normStr(cur.programId);
    if (nextProgramId && origProgramId && nextProgramId !== origProgramId) {
      const nextProgramName =
        programs.find((p) => p.id === nextProgramId)?.name || nextProgramId;
      diffs.push({
        key: "programId",
        label: "Ngành đào tạo",
        before: source.major || "—",
        after: nextProgramName,
      });
    }

    const origDegree = normStr(source.degreeType);
    const nextDegree = normStr(cur.degreeType);
    if (nextDegree && origDegree && nextDegree !== origDegree) {
      diffs.push({
        key: "degreeType",
        label: "Loại bằng",
        before: degreeLabelMap.get(origDegree) || origDegree,
        after: degreeLabelMap.get(nextDegree) || nextDegree,
      });
    }

    const origGrade = normStr(source.grade);
    const nextGrade = normStr(cur.grade);
    if (nextGrade && nextGrade !== origGrade) {
      diffs.push({
        key: "grade",
        label: "Hạng tốt nghiệp",
        before: origGrade || "—",
        after: nextGrade,
      });
    }

    const origGpa = normNum(source.gpa);
    const nextGpa = normNum(cur.gpa);
    if (origGpa !== nextGpa) {
      diffs.push({
        key: "gpa",
        label: "Điểm GPA",
        before: origGpa !== null ? String(origGpa) : "Chưa ghi",
        after: nextGpa !== null ? String(nextGpa) : "Bỏ trống",
      });
    }

    const origYear = Number(source.namTotNghiep) || null;
    const nextYear = Number(cur.namTotNghiep) || null;
    if (nextYear && origYear && nextYear !== origYear) {
      diffs.push({
        key: "namTotNghiep",
        label: "Năm tốt nghiệp",
        before: String(origYear),
        after: String(nextYear),
      });
    }

    const origClass = normStr(source.className);
    const nextClass = normStr(cur.className);
    if (nextClass !== origClass) {
      diffs.push({
        key: "className",
        label: "Lớp",
        before: origClass || "Chưa ghi",
        after: nextClass || "Bỏ trống",
      });
    }

    const origLatin = normStr(
      source.printedDiploma?.fullNameLatin || stripDiacritics(origFullName),
    );
    const effectiveNextLatin =
      normStr(cur.fullNameLatin) || stripDiacritics(nextFullName || origFullName);
    if (
      effectiveNextLatin !== origLatin &&
      // Only list Latin name separately if fullName didn't already explain a pure diacritic strip
      (nextFullName === origFullName ||
        effectiveNextLatin !== stripDiacritics(nextFullName))
    ) {
      diffs.push({
        key: "fullNameLatin",
        label: "Họ tên tiếng Anh",
        before: origLatin || "—",
        after: effectiveNextLatin,
      });
    }

    const origMajorEn = normStr(source.printedDiploma?.majorNameEn);
    const nextMajorEn = normStr(cur.majorNameEn);
    if (origMajorEn && nextMajorEn && nextMajorEn !== origMajorEn) {
      diffs.push({
        key: "majorNameEn",
        label: "Tên ngành tiếng Anh",
        before: origMajorEn,
        after: nextMajorEn,
      });
    }

    const origPlace = normStr(source.printedDiploma?.issuePlace);
    const nextPlace = normStr(cur.issuePlace);
    if (origPlace && nextPlace && nextPlace !== origPlace) {
      diffs.push({
        key: "issuePlace",
        label: "Nơi cấp",
        before: origPlace,
        after: nextPlace,
      });
    }

    const origSigner = normStr(source.printedDiploma?.diplomaSignerName);
    const nextSigner = normStr(cur.diplomaSignerName);
    if (origSigner && nextSigner && nextSigner !== origSigner) {
      diffs.push({
        key: "diplomaSignerName",
        label: "Người ký văn bằng",
        before: origSigner,
        after: nextSigner,
      });
    }

    const origSignerTitle = normStr(source.printedDiploma?.diplomaSignerTitle);
    const nextSignerTitle = normStr(cur.diplomaSignerTitle);
    if (origSignerTitle && nextSignerTitle && nextSignerTitle !== origSignerTitle) {
      diffs.push({
        key: "diplomaSignerTitle",
        label: "Chức danh người ký",
        before: origSignerTitle,
        after: nextSignerTitle,
      });
    }

    return diffs;
  }, [source, initialFormValues, watched, programs, degreeLabelMap]);

  const diffMap = useMemo(() => {
    const map = new Map<string, FieldDiffItem>();
    for (const item of diffItems) map.set(item.key, item);
    return map;
  }, [diffItems]);

  const generatedReason = useMemo(() => {
    if (!source) return "";
    const certRef = `văn bằng gốc số ${source.soHieu || "—"} (SV ${source.fullName} - MSSV ${source.mssv})`;
    if (diffItems.length === 0) {
      return "";
    }
    const summary = diffItems
      .map((d) => `${d.label}: "${d.before}" → "${d.after}"`)
      .join("; ");
    return `Đính chính thông tin trên ${certRef}: ${summary}.`;
  }, [source, diffItems]);

  // Automatically sync `note` when `autoReason` is enabled and user modifies diploma fields
  useEffect(() => {
    if (!autoReason) return;
    if (generatedReason) {
      const current = form.getFieldValue("note") || "";
      if (current !== generatedReason) {
        form.setFieldValue("note", generatedReason);
      }
    }
  }, [autoReason, generatedReason, form]);

  const diplomaPresets = useMemo(() => {
    if (!source) return [];
    const ref = `văn bằng số ${source.soHieu} (${source.fullName} - MSSV ${source.mssv})`;
    const dobDisplay = registerDate(source.dob || null) || source.dob || "chưa ghi";
    const academicSummary = [
      source.grade ? `hạng ${source.grade}` : null,
      source.gpa != null ? `GPA ${source.gpa}/${source.gpaScale || 4}` : null,
    ]
      .filter(Boolean)
      .join(", ");

    return [
      {
        key: "auto",
        label: "Tự ghi theo mục đã sửa",
        focusField: "fullName" as const,
        buildText: () =>
          generatedReason ||
          `Đính chính thông tin sai sót trên ${ref} đối chiếu theo hồ sơ gốc.`,
      },
      {
        key: "personal",
        label: "Sửa Họ tên / Ngày sinh",
        focusField: "fullName" as const,
        buildText: () =>
          generatedReason ||
          `Đính chính thông tin nhân thân trên ${ref} (hiện ghi: ${source.fullName}, sinh ngày ${dobDisplay}) theo giấy khai sinh / CCCD.`,
      },
      {
        key: "grade_gpa",
        label: "Sửa Hạng / Điểm GPA",
        focusField: "grade" as const,
        buildText: () =>
          generatedReason ||
          `Đính chính kết quả học tập trên ${ref} (hiện ghi: ${academicSummary || "chưa khớp"}) theo quyết định công nhận tốt nghiệp.`,
      },
      {
        key: "major_degree",
        label: "Sửa Ngành / Loại bằng",
        focusField: "programId" as const,
        buildText: () =>
          generatedReason ||
          `Đính chính ngành đào tạo / danh hiệu văn bằng trên ${ref} (hiện ghi ngành: ${source.major || "—"}) theo quyết định đào tạo.`,
      },
      {
        key: "print_en",
        label: "Sửa nội dung Tiếng Anh / Người ký",
        focusField: "fullNameLatin" as const,
        buildText: () =>
          generatedReason ||
          `Đính chính nội dung trang tiếng Anh / thông tin người ký trên ${ref}.`,
      },
      {
        key: "reissue_intact",
        label: "Cấp lại giữ nguyên nội dung (lỗi ký / phôi)",
        focusField: "soHieu" as const,
        buildText: () =>
          `Cấp phát hành lại văn bằng thay thế cho ${ref} do lỗi kỹ thuật/hỏng bản đã phát hành; giữ nguyên thông tin học vụ.`,
      },
    ];
  }, [source, generatedReason]);

  if (loadError || !source || !initialFormValues) {
    return (
      <div className="workspace-page">
        <Result
          status="error"
          title="Không tải được thông tin văn bằng gốc"
          subTitle={
            loadError ||
            "Văn bằng không tồn tại hoặc bạn không có quyền thao tác."
          }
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

  const busy = busyMode !== null;
  const eligible =
    source.status === "ON_CHAIN" &&
    source.documentStatus === "ACTIVE" &&
    !source.replacement;
  const gpaScale = source.gpaScale || 4;

  function resetDiplomaFieldsToOriginal() {
    if (!initialFormValues) return;
    form.setFieldsValue({
      fullName: initialFormValues.fullName,
      dob: initialFormValues.dob,
      programId: initialFormValues.programId,
      degreeType: initialFormValues.degreeType,
      grade: initialFormValues.grade,
      gpa: initialFormValues.gpa,
      namTotNghiep: initialFormValues.namTotNghiep,
      className: initialFormValues.className,
      fullNameLatin: initialFormValues.fullNameLatin,
      majorNameEn: initialFormValues.majorNameEn,
      issuePlace: initialFormValues.issuePlace,
      diplomaSignerName: initialFormValues.diplomaSignerName,
      diplomaSignerTitle: initialFormValues.diplomaSignerTitle,
    });
    if (autoReason) {
      form.setFieldValue("note", "");
    }
    message.info("Đã khôi phục nội dung văn bằng về giống bản gốc");
  }

  async function submitReplacement(submitImmediately: boolean) {
    if (!source) return;
    const values = await form.validateFields().catch(() => null);
    if (!values) {
      message.warning("Vui lòng kiểm tra đầy đủ các mục bắt buộc trên biểu mẫu");
      return;
    }
    setBusyMode(submitImmediately ? "submit" : "draft");
    try {
      await workflowJson("/api/cert/replacements/" + source.uuid + "/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          note: values.note,
          basis: values.basis,
          soHieu: values.soHieu,
          soVaoSo: values.soVaoSo,
          issueDate: values.issueDate,
          fullName: values.fullName,
          dob: values.dob,
          programId: values.programId,
          degreeType: values.degreeType,
          grade: values.grade,
          gpa: values.gpa ?? null,
          namTotNghiep: Number(values.namTotNghiep),
          className: values.className?.trim() ? values.className.trim() : null,
          fullNameLatin: values.fullNameLatin?.trim()
            ? values.fullNameLatin.trim()
            : null,
          majorNameEn: values.majorNameEn,
          issuePlace: values.issuePlace,
          diplomaSignerName: values.diplomaSignerName,
          diplomaSignerTitle: values.diplomaSignerTitle,
          submitImmediately,
          expectedUpdatedAt: source.updatedAt,
        }),
      });
      if (submitImmediately) {
        message.success(
          "Đã lập và chốt hồ sơ thay thế sang danh sách Chờ ký phát hành.",
        );
        router.push("/pending?view=replacements&stage=REQUESTED");
      } else {
        message.success(
          "Đã lưu nháp hồ sơ thay thế. Văn bằng gốc vẫn giữ hiệu lực cho tới khi ký phát hành bản mới.",
        );
        router.push("/pending?view=replacements&stage=DRAFT");
      }
    } catch (error) {
      message.error(
        error instanceof Error
          ? error.message
          : "Không lập được hồ sơ thay thế",
      );
    } finally {
      setBusyMode(null);
    }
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
    const certInfo = source?.soHieu ? ` cho văn bằng số ${source.soHieu}` : "";
    form.setFieldValue(
      "basis",
      `Quyết định số .../QĐ-ĐHTL ngày ${todayVietnamese()} của Hiệu trưởng Trường Đại học Thủy Lợi về việc đính chính và cấp thay thế văn bằng${certInfo}`,
    );
  }

  const requiredText = [
    {
      required: true,
      whitespace: true,
      message: "Vui lòng nhập thông tin này",
    },
  ];
  const requiredSelect = [
    {
      required: true,
      message: "Vui lòng chọn thông tin này",
    },
  ];

  function renderFieldLabel(label: string, fieldKey: string) {
    const diff = diffMap.get(fieldKey);
    return (
      <Space size={6} wrap>
        <span>{label}</span>
        {diff && (
          <Tag
            color="blue"
            style={{
              margin: 0,
              fontSize: 11,
              lineHeight: "16px",
              paddingInline: 6,
              borderRadius: 999,
            }}
          >
            Đã sửa
          </Tag>
        )}
      </Space>
    );
  }

  function renderFieldExtra(fieldKey: string, fallback?: string) {
    const diff = diffMap.get(fieldKey);
    if (diff) {
      return (
        <span style={{ color: "#1d4ed8", fontSize: 12 }}>
          Bản gốc: <del style={{ opacity: 0.75 }}>{diff.before}</del>{" "}
          <SwapRightOutlined /> <strong>{diff.after}</strong>
        </span>
      );
    }
    return fallback ? (
      <span style={{ fontSize: 12 }}>{fallback}</span>
    ) : undefined;
  }

  function renderCompareValue(
    originalText: string,
    fieldKey: string,
    strong = false,
  ) {
    const diff = diffMap.get(fieldKey);
    if (!diff) {
      return strong ? <Text strong>{originalText}</Text> : originalText;
    }
    return (
      <div className="flex flex-col gap-0.5">
        <Text delete type="secondary" style={{ fontSize: 12.5 }}>
          {diff.before}
        </Text>
        <Space size={4} wrap>
          <Tag
            color="processing"
            style={{ margin: 0, fontSize: 11, borderRadius: 6 }}
          >
            Mới
          </Tag>
          <Text strong style={{ color: "#0057d9" }}>
            {diff.after}
          </Text>
        </Space>
      </div>
    );
  }

  return (
    <div className="workspace-page">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <Link
            href={linkedRequest ? "/diploma-records/requests" : "/certificates"}
            className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-blue-700 mb-2"
          >
            <ArrowLeftOutlined />
            <span>
              {linkedRequest
                ? "Quay lại Yêu cầu chỉnh sửa văn bằng"
                : "Quay lại Sổ văn bằng"}
            </span>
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

      {linkedRequest && eligible && (
        <Alert
          type="info"
          showIcon
          className="mb-5"
          title={`Đang lập văn bằng thay thế theo Phiếu đề nghị đính chính của sinh viên ${linkedRequest.studentName} (${linkedRequest.studentCode})`}
          description="Hệ thống đã tự động điền sẵn các trường thông tin sinh viên đề nghị sửa và căn cứ đối chiếu vào biểu mẫu bên dưới. Ngay khi lưu hoặc chốt hồ sơ thay thế, trạng thái yêu cầu của sinh viên sẽ tự động chuyển sang Đang xử lý."
        />
      )}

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
        {/* Cột trái: Đối chiếu văn bằng gốc & các mục thay đổi */}
        <Col xs={24} lg={9}>
          <Card
            style={{
              borderRadius: 14,
              borderColor: "#dbe6f5",
              background: "#f8fbff",
            }}
            title={
              <Space size={8}>
                <SafetyCertificateOutlined style={{ color: "#0057d9" }} />
                <span>Đối chiếu văn bằng gốc</span>
              </Space>
            }
            extra={
              <Tag
                color={
                  source.documentStatus === "ACTIVE" ? "green" : "default"
                }
                style={{ margin: 0 }}
              >
                {source.documentStatus === "ACTIVE"
                  ? "Đang hiệu lực"
                  : source.documentStatus || source.status || "—"}
              </Tag>
            }
          >
            <Descriptions bordered size="small" column={1}>
              <Descriptions.Item label="Họ và tên">
                {renderCompareValue(source.fullName, "fullName", true)}
              </Descriptions.Item>
              <Descriptions.Item label="MSSV (Cố định)">
                <Space size={6} wrap>
                  <Text strong>{source.mssv}</Text>
                  <Tag style={{ margin: 0, fontSize: 11 }}>Giữ nguyên</Tag>
                </Space>
              </Descriptions.Item>
              <Descriptions.Item label="Ngày sinh">
                {renderCompareValue(
                  registerDate(source.dob || null) || source.dob || "Chưa ghi",
                  "dob",
                )}
              </Descriptions.Item>
              <Descriptions.Item label="Ngành đào tạo">
                {renderCompareValue(source.major || "—", "programId")}
              </Descriptions.Item>
              <Descriptions.Item label="Loại bằng">
                {renderCompareValue(
                  (source.degreeType &&
                    degreeLabelMap.get(source.degreeType)) ||
                    source.degreeType ||
                    "—",
                  "degreeType",
                )}
              </Descriptions.Item>
              <Descriptions.Item label="Hạng tốt nghiệp">
                {renderCompareValue(source.grade || "—", "grade")}
              </Descriptions.Item>
              <Descriptions.Item label={`Điểm GPA (hệ ${gpaScale})`}>
                {renderCompareValue(
                  source.gpa != null ? `${source.gpa}/${gpaScale}` : "Chưa ghi",
                  "gpa",
                )}
              </Descriptions.Item>
              <Descriptions.Item label="Năm tốt nghiệp">
                {renderCompareValue(
                  source.namTotNghiep ? String(source.namTotNghiep) : "—",
                  "namTotNghiep",
                )}
              </Descriptions.Item>
              <Descriptions.Item label="Lớp">
                {renderCompareValue(source.className || "Chưa ghi", "className")}
              </Descriptions.Item>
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
                  <Space size={6} wrap>
                    <span>{source.decisionNo}</span>
                    <Tag style={{ margin: 0, fontSize: 11 }}>Giữ nguyên</Tag>
                  </Space>
                </Descriptions.Item>
              )}
            </Descriptions>

            {diffItems.length > 0 ? (
              <div
                className="mt-4 p-3 rounded-xl"
                style={{
                  background: "#eef5ff",
                  border: "1px solid #bfd7ff",
                }}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <Space size={6}>
                    <CheckCircleOutlined style={{ color: "#0057d9" }} />
                    <Text strong style={{ color: "#0042a8", fontSize: 13 }}>
                      Đang chỉnh sửa {diffItems.length} mục so với bản gốc
                    </Text>
                  </Space>
                  <Button
                    type="link"
                    size="small"
                    icon={<ReloadOutlined />}
                    style={{ padding: 0, height: "auto", fontSize: 12 }}
                    disabled={busy || !eligible}
                    onClick={resetDiplomaFieldsToOriginal}
                  >
                    Khôi phục
                  </Button>
                </div>
                <ul className="m-0 pl-4 text-xs text-slate-700 space-y-1">
                  {diffItems.map((item) => (
                    <li key={item.key}>
                      <strong>{item.label}:</strong> {item.before} →{" "}
                      <strong style={{ color: "#0057d9" }}>{item.after}</strong>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <Alert
                className="mt-4"
                type="info"
                showIcon
                title="Hãy chỉnh sửa trực tiếp các mục bị sai ở biểu mẫu bên phải; hệ thống sẽ tự đối chiếu và ghi sẵn lý do theo văn bằng này."
              />
            )}

            <Alert
              className="mt-3"
              type="success"
              showIcon
              title="Văn bằng gốc vẫn giữ hiệu lực cho tới khi bản thay thế được ký số phát hành."
            />
          </Card>
        </Col>

        {/* Cột phải: Biểu mẫu sửa nội dung văn bằng + lý do + số hiệu mới */}
        <Col xs={24} lg={15}>
          <Form
            form={form}
            layout="vertical"
            disabled={busy || !eligible}
            initialValues={initialFormValues}
            onValuesChange={(changed: Partial<ReplaceFormValues>) => {
              if (changed.fullName !== undefined) {
                form.setFieldValue(
                  "fullNameLatin",
                  stripDiacritics(changed.fullName),
                );
              }
            }}
          >
            {/* Card 1: Nội dung in trên văn bằng (Sửa trực tiếp chỗ sai) */}
            <Card
              className="mb-5"
              style={{ borderRadius: 14, borderColor: "#e6ecf5" }}
              title={
                <Space size={8} wrap>
                  <EditOutlined style={{ color: "#0057d9" }} />
                  <span>1. Nội dung đính chính trên văn bằng mới</span>
                  {diffItems.length > 0 && (
                    <Tag color="blue" style={{ margin: 0, borderRadius: 999 }}>
                      {diffItems.length} thay đổi
                    </Tag>
                  )}
                </Space>
              }
              extra={
                diffItems.length > 0 ? (
                  <Button
                    size="small"
                    type="link"
                    icon={<ReloadOutlined />}
                    onClick={resetDiplomaFieldsToOriginal}
                  >
                    Khôi phục theo bản gốc
                  </Button>
                ) : null
              }
            >
              <Text
                type="secondary"
                style={{ display: "block", fontSize: 12.5, marginBottom: 14 }}
              >
                Toàn bộ thông tin dưới đây được nạp sẵn từ văn bằng gốc. Mục nào
                trên bằng bị sai (họ tên, ngày sinh, ngành, hạng, điểm, thông tin
                song ngữ...), anh/chị sửa trực tiếp tại ô đó; các mục đúng giữ
                nguyên.
              </Text>

              <Row gutter={[16, 0]}>
                <Col xs={24} sm={12}>
                  <Form.Item
                    name="fullName"
                    label={renderFieldLabel("Họ và tên người học", "fullName")}
                    extra={renderFieldExtra("fullName")}
                    rules={requiredText}
                  >
                    <Input maxLength={255} placeholder="Nhập họ và tên đúng" />
                  </Form.Item>
                </Col>

                <Col xs={24} sm={12}>
                  <Form.Item
                    name="dob"
                    label={renderFieldLabel("Ngày sinh", "dob")}
                    extra={renderFieldExtra("dob")}
                    rules={requiredText}
                  >
                    <Input type="date" />
                  </Form.Item>
                </Col>

                <Col xs={24} sm={12}>
                  <Form.Item
                    name="programId"
                    label={renderFieldLabel("Ngành đào tạo", "programId")}
                    extra={renderFieldExtra("programId")}
                    rules={requiredSelect}
                  >
                    <Select
                      showSearch
                      optionFilterProp="label"
                      placeholder="Chọn ngành đào tạo"
                      options={programs.map((program) => ({
                        value: program.id,
                        label: program.name,
                      }))}
                      onChange={(value: string) => {
                        const matched = programs.find((p) => p.id === value);
                        if (matched?.nameEn) {
                          form.setFieldValue("majorNameEn", matched.nameEn);
                        }
                      }}
                    />
                  </Form.Item>
                </Col>

                <Col xs={24} sm={12}>
                  <Form.Item
                    name="degreeType"
                    label={renderFieldLabel("Loại văn bằng", "degreeType")}
                    extra={renderFieldExtra("degreeType")}
                    rules={requiredSelect}
                  >
                    <Select options={diplomaTypeOptions} />
                  </Form.Item>
                </Col>

                <Col xs={24} sm={8}>
                  <Form.Item
                    name="grade"
                    label={renderFieldLabel("Hạng tốt nghiệp", "grade")}
                    extra={renderFieldExtra("grade")}
                    rules={requiredSelect}
                  >
                    <Select options={GRADE_OPTIONS} />
                  </Form.Item>
                </Col>

                <Col xs={24} sm={8}>
                  <Form.Item
                    name="gpa"
                    label={renderFieldLabel(
                      `Điểm TB (hệ ${gpaScale})`,
                      "gpa",
                    )}
                    extra={renderFieldExtra("gpa")}
                  >
                    <InputNumber
                      style={{ width: "100%" }}
                      min={0}
                      max={gpaScale}
                      step={0.01}
                      placeholder={`0.00 - ${gpaScale}.00`}
                    />
                  </Form.Item>
                </Col>

                <Col xs={24} sm={8}>
                  <Form.Item
                    name="namTotNghiep"
                    label={renderFieldLabel("Năm tốt nghiệp", "namTotNghiep")}
                    extra={renderFieldExtra("namTotNghiep")}
                    rules={requiredSelect}
                  >
                    <InputNumber
                      style={{ width: "100%" }}
                      min={1900}
                      max={new Date().getFullYear()}
                    />
                  </Form.Item>
                </Col>

                <Col xs={24} sm={12}>
                  <Form.Item
                    name="className"
                    label={renderFieldLabel("Lớp khóa học", "className")}
                    extra={renderFieldExtra("className")}
                  >
                    <Input maxLength={100} placeholder="Ví dụ: 62KTPM1" />
                  </Form.Item>
                </Col>

                <Col xs={24} sm={12}>
                  <Form.Item
                    name="issuePlace"
                    label={renderFieldLabel("Nơi cấp trên bằng", "issuePlace")}
                    extra={renderFieldExtra("issuePlace")}
                    rules={requiredText}
                  >
                    <Input maxLength={120} placeholder="Ví dụ: TP. Hồ Chí Minh" />
                  </Form.Item>
                </Col>
              </Row>

              <Divider
                plain
                style={{ margin: "6px 0 16px", fontSize: 12.5, color: "#475569" }}
              >
                Nội dung trang tiếng Anh & người ký trên bằng
              </Divider>

              <Row gutter={[16, 0]}>
                <Col xs={24} sm={12}>
                  <Form.Item
                    name="fullNameLatin"
                    label={renderFieldLabel(
                      "Họ tên trang tiếng Anh",
                      "fullNameLatin",
                    )}
                    extra={renderFieldExtra(
                      "fullNameLatin",
                      "Tự động bỏ dấu theo Họ và tên nếu để trống",
                    )}
                  >
                    <Input
                      maxLength={255}
                      placeholder="Ví dụ: Nguyen Van A"
                    />
                  </Form.Item>
                </Col>

                <Col xs={24} sm={12}>
                  <Form.Item
                    name="majorNameEn"
                    label={renderFieldLabel(
                      "Tên ngành tiếng Anh",
                      "majorNameEn",
                    )}
                    extra={renderFieldExtra("majorNameEn")}
                    rules={requiredText}
                  >
                    <Input
                      maxLength={255}
                      placeholder="Ví dụ: Information Technology"
                    />
                  </Form.Item>
                </Col>

                <Col xs={24} sm={14}>
                  <Form.Item
                    name="diplomaSignerName"
                    label={renderFieldLabel(
                      "Họ tên, học hàm/học vị người ký",
                      "diplomaSignerName",
                    )}
                    extra={renderFieldExtra("diplomaSignerName")}
                    rules={requiredText}
                    style={{ marginBottom: 0 }}
                  >
                    <Input
                      maxLength={255}
                      placeholder="Ví dụ: GS.TS. Trịnh Minh Thụ"
                    />
                  </Form.Item>
                </Col>

                <Col xs={24} sm={10}>
                  <Form.Item
                    name="diplomaSignerTitle"
                    label={renderFieldLabel(
                      "Chức danh người ký",
                      "diplomaSignerTitle",
                    )}
                    extra={renderFieldExtra("diplomaSignerTitle")}
                    rules={requiredText}
                    style={{ marginBottom: 0 }}
                  >
                    <Input maxLength={120} placeholder="Ví dụ: HIỆU TRƯỞNG" />
                  </Form.Item>
                </Col>
              </Row>
            </Card>

            {/* Card 2: Lý do (tự động từ các mục sửa trên bằng) & Căn cứ pháp lý */}
            <Card
              className="mb-5"
              style={{ borderRadius: 14, borderColor: "#e6ecf5" }}
              title={
                <Space size={8}>
                  <FileTextOutlined style={{ color: "#0057d9" }} />
                  <span>2. Lý do đính chính & Căn cứ pháp lý</span>
                </Space>
              }
              extra={
                generatedReason ? (
                  <Tooltip title="Cập nhật lại lý do khớp chính xác với các mục vừa sửa ở mục 1">
                    <Button
                      size="small"
                      type={autoReason ? "text" : "link"}
                      icon={<SyncOutlined />}
                      onClick={() => {
                        setAutoReason(true);
                        setSelectedPreset("auto");
                        form.setFieldValue("note", generatedReason);
                      }}
                    >
                      {autoReason
                        ? "Đang tự ghi theo mục sửa"
                        : "Đồng bộ lại theo mục sửa"}
                    </Button>
                  </Tooltip>
                ) : null
              }
            >
              <div className="mb-3">
                <Text
                  type="secondary"
                  style={{ fontSize: 12.5, display: "block", marginBottom: 8 }}
                >
                  Lý do theo văn bằng số <strong>{source.soHieu}</strong> (tự
                  động cập nhật khi anh/chị sửa mục 1, hoặc chọn nhanh tình
                  huống):
                </Text>
                <Space wrap size={[8, 8]}>
                  {diplomaPresets.map((preset) => {
                    const active = selectedPreset === preset.key;
                    return (
                      <Button
                        key={preset.key}
                        size="small"
                        type={active ? "primary" : "default"}
                        ghost={active}
                        style={{ borderRadius: 999 }}
                        onClick={() => {
                          setSelectedPreset(preset.key);
                          if (preset.key === "auto") {
                            setAutoReason(true);
                            form.setFieldValue("note", preset.buildText());
                          } else if (preset.key === "reissue_intact") {
                            setAutoReason(false);
                            form.setFieldValue("note", preset.buildText());
                          } else {
                            setAutoReason(diffItems.length > 0);
                            form.setFieldValue("note", preset.buildText());
                            form.focusField(preset.focusField);
                          }
                        }}
                      >
                        {preset.label}
                      </Button>
                    );
                  })}
                </Space>
              </div>

              <Form.Item
                name="note"
                label="Lý do sửa sai / thay thế"
                rules={requiredText}
              >
                <Input.TextArea
                  maxLength={2000}
                  rows={3}
                  showCount
                  onChange={() => {
                    if (autoReason) setAutoReason(false);
                  }}
                  placeholder={`Ví dụ: Đính chính thông tin trên văn bằng gốc số ${source.soHieu} (SV ${source.fullName} - MSSV ${source.mssv})...`}
                />
              </Form.Item>

              <Form.Item
                name="basis"
                label={
                  <Space size={8} wrap>
                    <span>Căn cứ pháp lý (số, ngày quyết định / biên bản)</span>
                    <Button
                      type="link"
                      size="small"
                      style={{ padding: 0, height: "auto", fontSize: 12.5 }}
                      onClick={insertBasisTemplate}
                    >
                      Chèn mẫu QĐ theo bằng này
                    </Button>
                  </Space>
                }
                rules={requiredText}
                style={{ marginBottom: 0 }}
              >
                <Input.TextArea
                  maxLength={2000}
                  rows={2}
                  placeholder={`Ví dụ: Quyết định số .../QĐ-ĐHTL ngày ${todayVietnamese()} về việc đính chính văn bằng số ${source.soHieu}`}
                />
              </Form.Item>
            </Card>

            {/* Card 3: Số hiệu mới & Nút hành động */}
            <Card
              style={{ borderRadius: 14, borderColor: "#e6ecf5" }}
              title={
                <Space size={8}>
                  <FileProtectOutlined style={{ color: "#0057d9" }} />
                  <span>3. Số hiệu & Ngày cấp bản thay thế</span>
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
                <Col xs={24} sm={8}>
                  <Form.Item
                    name="soHieu"
                    label="Số hiệu văn bằng mới"
                    extra={
                      source.soHieu ? `Bản gốc: ${source.soHieu}` : undefined
                    }
                    rules={[
                      ...requiredText,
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

                <Col xs={24} sm={8}>
                  <Form.Item
                    name="soVaoSo"
                    label="Số vào sổ mới"
                    extra={
                      source.soVaoSo ? `Bản gốc: ${source.soVaoSo}` : undefined
                    }
                    rules={[
                      ...requiredText,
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

                <Col xs={24} sm={8}>
                  <Form.Item
                    name="issueDate"
                    label="Ngày cấp bản thay thế"
                    extra={
                      source.issueDate
                        ? `Ngày cấp gốc: ${registerDate(source.issueDate) || source.issueDate}`
                        : undefined
                    }
                    rules={requiredText}
                  >
                    <Input
                      type="date"
                      min={source.issueDate || undefined}
                      max={todayLocalIso()}
                    />
                  </Form.Item>
                </Col>
              </Row>

              <div className="flex flex-wrap items-center justify-end gap-3 mt-4 pt-4 border-t border-slate-100">
                <Link href="/certificates">
                  <Button disabled={busy}>Hủy</Button>
                </Link>
                <Button
                  loading={busyMode === "draft"}
                  disabled={!eligible || (busy && busyMode !== "draft")}
                  onClick={() => void submitReplacement(false)}
                >
                  Lưu nháp
                </Button>
                <Button
                  type="primary"
                  size="large"
                  icon={<SendOutlined />}
                  loading={busyMode === "submit"}
                  disabled={!eligible || (busy && busyMode !== "submit")}
                  onClick={() => void submitReplacement(true)}
                >
                  Lập & chốt hồ sơ chờ ký
                </Button>
              </div>
            </Card>
          </Form>
        </Col>
      </Row>
    </div>
  );
}
