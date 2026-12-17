export const changeFieldLabels: Record<string, string> = {
  mssv: "Mã số sinh viên",
  fullName: "Họ và tên",
  dob: "Ngày sinh",
  degreeType: "Danh hiệu văn bằng",
  major: "Ngành đào tạo",
  grade: "Xếp loại tốt nghiệp",
  gpa: "Điểm TB tích lũy (GPA)",
  className: "Lớp khóa học",
  namTotNghiep: "Năm tốt nghiệp",
};

export const degreeTypeLabels: Record<string, string> = {
  BACHELOR: "Cử nhân",
  ENGINEER: "Kỹ sư",
  MASTER: "Thạc sĩ",
  DOCTOR: "Tiến sĩ",
  OTHER: "Khác",
};

export function formatDiplomaFieldDisplay(
  field: string,
  raw: unknown,
): string {
  if (raw === null || raw === undefined || raw === "") return "Chưa ghi nhận";
  const text = String(raw).trim();
  if (!text) return "Chưa ghi nhận";
  if (field === "degreeType") return degreeTypeLabels[text] || text;
  if (field === "dob" && /^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const [y, m, d] = text.split("-");
    return `${d}/${m}/${y}`;
  }
  return text;
}
export const requestStatusLabels: Record<string, string> = {
  PENDING: "Chờ tiếp nhận",
  IN_REVIEW: "Đang xử lý",
  NEEDS_INFORMATION: "Cần bổ sung",
  RESOLVED: "Đã hoàn tất",
  REJECTED: "Không chấp nhận",
  CANCELLED: "Đã rút yêu cầu",
};
export interface ChangeRequestAttachment {
  id: string;
  field?: string;
  basisLabel?: string;
  fileName: string;
  mimeType: string;
  format: "pdf" | "jpg" | "png" | "webp";
  byteSize: number;
  sha256: string;
  uploadedAt: string;
  revision: number;
}

export interface DiplomaChangeRequest {
  id: string;
  diplomaId: string;
  certificateNo: string;
  registryNo: string;
  studentName: string;
  studentCode: string;
  status: string;
  revision: number;
  changes: {
    field: string;
    before: string | null;
    after: string;
    basis?: string;
    attachments?: ChangeRequestAttachment[];
  }[];
  attachments?: ChangeRequestAttachment[];
  reason: string;
  createdAt: string;
  updatedAt: string;
  resolvedDiplomaId: string | null;
  replacement: {
    id: string;
    certificateNo: string;
    status: string;
    workflowStatus: string;
  } | null;
  events: {
    id: string;
    actorLabel: string;
    note: string;
    status: string;
    createdAt: string;
    revision: number;
  }[];
}
export async function workdeskFetch<T>(
  url: string,
  body?: unknown,
  expectedActor?: "student" | "approver",
): Promise<T> {
  const response = await fetch(url, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(expectedActor ? { "X-Workdesk-Actor": expectedActor } : {}),
    },
    cache: "no-store",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) {
      throw new Error(
        "Phiên đăng nhập đã hết hạn hoặc đã chuyển tài khoản khác trên trình duyệt. Vui lòng đăng nhập lại.",
      );
    }
    throw new Error(
      data.error || data.message || "Không thực hiện được thao tác",
    );
  }
  return data as T;
}
