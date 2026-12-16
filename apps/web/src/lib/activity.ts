export const activityLabels: Record<string, string> = {
  // Tài khoản & An ninh
  LOGIN: "Đăng nhập",
  LOGOUT: "Đăng xuất",
  REGISTER: "Đăng ký tài khoản",
  CHANGE_PASSWORD: "Đổi mật khẩu",
  RATE_LIMITED: "Bị chặn vượt giới hạn tần suất",
  SECURITY_ALERT_STATUS: "Cập nhật cảnh báo an ninh",
  REVOKE_SESSION: "Thu hồi phiên đăng nhập",
  ADMIN_CREATE_USER: "Tạo tài khoản cán bộ",
  ADMIN_UPDATE_USER_STATUS: "Cập nhật trạng thái tài khoản",
  ADMIN_UPDATE_USER_PERMISSION: "Cập nhật phân quyền tài khoản",
  ADMIN_RESET_PASSWORD: "Đặt lại mật khẩu tài khoản",
  ADMIN_FORCE_LOGOUT: "Buộc đăng xuất tài khoản",
  ADMIN_UPDATE_INSTITUTION: "Cập nhật thông tin nhà trường",

  // Văn bằng & Phát hành
  REQUEST_CERT: "Lập hồ sơ cấp văn bằng",
  CREATE_ISSUANCE_BATCH: "Lập đợt cấp văn bằng",
  ADD_ISSUANCE_BATCH_MEMBERS: "Thêm hồ sơ vào đợt cấp",
  REMOVE_ISSUANCE_BATCH_MEMBERS: "Gỡ hồ sơ khỏi đợt cấp",
  SAVE_PENDING_DIPLOMA: "Lưu hồ sơ chờ xử lý",
  REVIEW_DIPLOMA_PRINT_DATA: "Cập nhật dữ liệu in văn bằng",
  APPROVE_CERT: "Duyệt và ký phát hành",
  ISSUE_CERT: "Phát hành văn bằng",
  REJECT_CERT: "Từ chối hồ sơ",
  REOPEN_REJECTED_DIPLOMA: "Mở lại hồ sơ bị từ chối",
  CORRECT_REJECTED_DIPLOMA: "Bổ sung hồ sơ sau từ chối",
  RESUBMIT_REJECTED_DIPLOMA: "Trình duyệt lại hồ sơ",
  REVOKE_CERT: "Thu hồi văn bằng",
  CREATE_REPLACEMENT: "Lập hồ sơ thay thế",
  EDIT_REPLACEMENT: "Sửa thông tin văn bằng thay thế",
  SUBMIT_REPLACEMENT: "Trình duyệt văn bằng thay thế",
  REOPEN_REPLACEMENT: "Mở lại hồ sơ thay thế",
  REJECT_REPLACEMENT: "Từ chối hồ sơ thay thế",
  APPROVE_REPLACEMENT: "Duyệt phát hành thay thế",
  DIPLOMA_CHANGE_REQUEST: "Xử lý yêu cầu chỉnh sửa văn bằng",

  // Nhập liệu & Sinh viên
  CREATE_STUDENT: "Thêm sinh viên",
  UPDATE_STUDENT: "Cập nhật thông tin sinh viên",
  DELETE_STUDENT: "Xóa hồ sơ sinh viên",
  IMPORT_STUDENTS: "Nhập danh sách sinh viên",
  STAGE_REGISTRY: "Nhập lô dữ liệu văn bằng",
  REVIEW_IMPORT_ROW: "Rà soát dữ liệu nguồn",
  REVIEW_IMPORTED_PRINT_DATA: "Sửa dữ liệu in hồ sơ đã nhập",
  RECHECK_REGISTRY_PRINT_DATA: "Kiểm tra lại dữ liệu",
  COMMIT_IMPORT_ROW: "Lưu hồ sơ đã rà soát",

  // Blockchain & Xác thực
  VERIFY_CERT: "Xác thực văn bằng",
  SHARE_DIPLOMA: "Chia sẻ liên kết xác thực",
  CHECK_BLOCKCHAIN: "Đối chiếu blockchain",
  RETRY_BLOCKCHAIN: "Khôi phục giao dịch blockchain",
  COMMIT_BLOCKCHAIN: "Ghi nhận trên blockchain",

  // Danh mục & Báo cáo
  CREATE_PROGRAM: "Thêm ngành đào tạo",
  UPDATE_PROGRAM: "Cập nhật ngành đào tạo",
  CREATE_DIPLOMA_TYPE: "Thêm loại văn bằng",
  UPDATE_DIPLOMA_TYPE: "Cập nhật loại văn bằng",
  APPROVE_PROGRAM_ALIAS: "Bổ sung ánh xạ ngành",
  EXPORT_REPORT: "Xuất báo cáo thống kê",
  EXPORT_SIGNED_PDFS: "Tải gói PDF đã ký số",
  EXPORT_AUDIT_LOGS: "Xuất nhật ký kiểm toán",
  QUEUE_NOTIFICATION: "Gửi thông báo hệ thống",
};

export type ActivityGroupKey =
  | "diploma"
  | "import"
  | "blockchain"
  | "auth"
  | "catalog";

export interface ActivityGroup {
  key: ActivityGroupKey;
  label: string;
  color: string;
  hex: string;
  actions: string[];
}

export const activityGroups: ActivityGroup[] = [
  {
    key: "diploma",
    label: "Văn bằng & Phát hành",
    color: "blue",
    hex: "#0057d9",
    actions: [
      "REQUEST_CERT",
      "CREATE_ISSUANCE_BATCH",
      "ADD_ISSUANCE_BATCH_MEMBERS",
      "REMOVE_ISSUANCE_BATCH_MEMBERS",
      "SAVE_PENDING_DIPLOMA",
      "REVIEW_DIPLOMA_PRINT_DATA",
      "APPROVE_CERT",
      "ISSUE_CERT",
      "REJECT_CERT",
      "REOPEN_REJECTED_DIPLOMA",
      "CORRECT_REJECTED_DIPLOMA",
      "RESUBMIT_REJECTED_DIPLOMA",
      "REVOKE_CERT",
      "CREATE_REPLACEMENT",
      "EDIT_REPLACEMENT",
      "SUBMIT_REPLACEMENT",
      "REOPEN_REPLACEMENT",
      "REJECT_REPLACEMENT",
      "APPROVE_REPLACEMENT",
      "DIPLOMA_CHANGE_REQUEST",
    ],
  },
  {
    key: "import",
    label: "Nhập liệu & Sinh viên",
    color: "green",
    hex: "#10b981",
    actions: [
      "STAGE_REGISTRY",
      "REVIEW_IMPORT_ROW",
      "REVIEW_IMPORTED_PRINT_DATA",
      "RECHECK_REGISTRY_PRINT_DATA",
      "COMMIT_IMPORT_ROW",
      "CREATE_STUDENT",
      "UPDATE_STUDENT",
      "DELETE_STUDENT",
      "IMPORT_STUDENTS",
    ],
  },
  {
    key: "blockchain",
    label: "Blockchain & Xác thực",
    color: "purple",
    hex: "#7c3aed",
    actions: [
      "COMMIT_BLOCKCHAIN",
      "CHECK_BLOCKCHAIN",
      "RETRY_BLOCKCHAIN",
      "VERIFY_CERT",
      "SHARE_DIPLOMA",
    ],
  },
  {
    key: "auth",
    label: "Tài khoản & An ninh",
    color: "orange",
    hex: "#f59e0b",
    actions: [
      "LOGIN",
      "LOGOUT",
      "REGISTER",
      "CHANGE_PASSWORD",
      "RATE_LIMITED",
      "SECURITY_ALERT_STATUS",
      "REVOKE_SESSION",
      "ADMIN_CREATE_USER",
      "ADMIN_UPDATE_USER_STATUS",
      "ADMIN_UPDATE_USER_PERMISSION",
      "ADMIN_RESET_PASSWORD",
      "ADMIN_FORCE_LOGOUT",
      "ADMIN_UPDATE_INSTITUTION",
    ],
  },
  {
    key: "catalog",
    label: "Danh mục & Báo cáo",
    color: "cyan",
    hex: "#0284c7",
    actions: [
      "CREATE_PROGRAM",
      "UPDATE_PROGRAM",
      "CREATE_DIPLOMA_TYPE",
      "UPDATE_DIPLOMA_TYPE",
      "APPROVE_PROGRAM_ALIAS",
      "EXPORT_REPORT",
      "EXPORT_SIGNED_PDFS",
      "EXPORT_AUDIT_LOGS",
      "QUEUE_NOTIFICATION",
    ],
  },
];

const actionToGroup = new Map<string, ActivityGroup>(
  activityGroups.flatMap((group) =>
    group.actions.map((action) => [action, group] as const),
  ),
);

export function getActivityGroup(action: string): ActivityGroup | undefined {
  return actionToGroup.get(action);
}

export interface AuditReference {
  key: string;
  label: string;
  value: string;
  displayValue?: string;
  details?: Record<string, string | number | null>;
  kind: "target" | "request" | "blockchain" | "source" | "record";
}

export interface ActivityEntry {
  id: string;
  institutionId: string | null;
  actorId: string | null;
  actorEmail: string;
  actorName: string | null;
  action: string;
  target: string | null;
  result: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  errorMessage: string | null;
  metadata: Record<string, unknown> | null;
  targetKind: string | null;
  targetLabel: string | null;
  references: AuditReference[];
}

export interface SecurityAlert {
  id: string;
  kind: "EMAIL_FAILURE_BURST" | "IP_FAILURE_BURST" | "RATE_LIMIT_BURST";
  severity: "HIGH" | "MEDIUM";
  subjectType: "EMAIL" | "IP";
  subject: string;
  count: number;
  windowMinutes: number;
  firstAt: string;
  lastAt: string;
  auditIds: string[];
  status: SecurityAlertStatus;
  statusNote: string | null;
  statusChangedAt: string | null;
  statusChangedBy: string | null;
}

export type SecurityAlertStatus =
  | "OPEN"
  | "ACKNOWLEDGED"
  | "RESOLVED"
  | "DISMISSED";

export interface SessionDevice {
  id: string;
  familyId: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
  current: boolean;
}

export interface SecuritySummary {
  generatedAt: string;
  lookbackHours: number;
  failedLogins: number;
  rateLimitedRequests: number;
  alerts: SecurityAlert[];
}

export interface ActivityFilters {
  search: string;
  group?: ActivityGroupKey | "";
  action: string;
  result: string;
  from: string;
  to: string;
}

export function activitySearchParams(
  filters: ActivityFilters,
  page: number,
  limit: number,
) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (filters.search.trim()) params.set("search", filters.search.trim());
  if (filters.action) {
    params.set("action", filters.action);
  } else if (filters.group) {
    const group = activityGroups.find((g) => g.key === filters.group);
    if (group?.actions.length) params.set("actions", group.actions.join(","));
  }
  if (filters.result) params.set("result", filters.result);
  if (filters.from)
    params.set(
      "from",
      new Date(filters.from + "T00:00:00+07:00").toISOString(),
    );
  if (filters.to)
    params.set(
      "to",
      new Date(filters.to + "T23:59:59.999+07:00").toISOString(),
    );
  return params;
}
