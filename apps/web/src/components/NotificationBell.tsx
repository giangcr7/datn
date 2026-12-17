"use client";

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { Badge, Spin, message } from "antd";
import {
  AlertOutlined,
  BellOutlined,
  CheckCircleFilled,
  CheckOutlined,
  ClockCircleFilled,
  EditFilled,
  EllipsisOutlined,
  ExclamationCircleFilled,
  EyeFilled,
  FileSearchOutlined,
  FormOutlined,
  LockFilled,
  SafetyCertificateFilled,
  SyncOutlined,
  TeamOutlined,
  UserOutlined,
  WarningFilled,
} from "@ant-design/icons";
import { workdeskFetch } from "@/lib/change-requests";
import styles from "./NotificationBell.module.css";

type RoleKind = "admin" | "university" | "student";

interface WorkNotification {
  key: string;
  title: string;
  count: number;
  fingerprint: string;
  href: string;
  read: boolean;
  readAt?: string | null;
  latestAt?: string | null;
  severity: "info" | "warning" | "error";
}

interface WorkInbox {
  role?: string;
  items: WorkNotification[];
  unread: number;
  totalTasks: number;
  generatedAt: string;
}

const ROLE_EMPTY_TEXT: Record<RoleKind, string> = {
  admin: "Hạ tầng sổ cái và bảo mật đang vận hành ổn định.",
  university: "Hiện chưa có hồ sơ hoặc đề nghị nào mới cần xử lý.",
  student: "Bạn chưa có thông báo mới nào từ Nhà trường.",
};

function resolveRole(
  propRole?: string,
  inboxRole?: string,
  inverse?: boolean,
): RoleKind {
  const raw = (propRole || inboxRole || "").toLowerCase();
  if (raw === "admin") return "admin";
  if (raw === "student") return "student";
  if (raw === "university") return "university";
  return inverse ? "student" : "university";
}

function formatRelativeTime(iso: string | null | undefined, nowMs: number): string {
  if (!iso) return "Vừa xong";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "Vừa xong";
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return "Vừa xong";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay} ngày`;
  const diffMonth = Math.floor(diffDay / 30);
  return `${diffMonth} tháng`;
}

interface PresentationMeta {
  actor: string;
  body: React.ReactNode;
  contextLabel: string;
  useSchoolLogo?: boolean;
  avatarIcon?: React.ReactNode;
  avatarToneClass?: string;
  subBadgeIcon: React.ReactNode;
  subBadgeClass: string;
}

function presentNotification(item: WorkNotification): PresentationMeta {
  const n = item.count;
  switch (item.key) {
    case "student-diploma-issued":
      return {
        actor: "Trường Đại học Thủy Lợi",
        body: (
          <>
            đã cấp phát chính thức{" "}
            <span className={styles.notifHighlight}>
              văn bằng điện tử ký số
            </span>{" "}
            của bạn. Bấm để xem trực tiếp bản PDF.
          </>
        ),
        contextLabel: "Cổng Văn bằng",
        useSchoolLogo: true,
        subBadgeIcon: <SafetyCertificateFilled />,
        subBadgeClass: styles.badgeGreen,
      };
    case "student-replacement-issued":
      return {
        actor: "Phòng Đào tạo",
        body: (
          <>
            đã ký số phát hành{" "}
            <span className={styles.notifHighlight}>
              văn bằng đính chính mới
            </span>{" "}
            thay thế bản cũ của bạn.
          </>
        ),
        contextLabel: "Cổng Văn bằng",
        useSchoolLogo: true,
        subBadgeIcon: <SafetyCertificateFilled />,
        subBadgeClass: styles.badgeGreen,
      };
    case "student-share-viewed":
      return {
        actor: "Đơn vị tuyển dụng",
        body: (
          <>
            vừa mở đối chiếu{" "}
            <span className={styles.notifHighlight}>
              {n} liên kết xác thực văn bằng
            </span>{" "}
            mà bạn đã chia sẻ.
          </>
        ),
        contextLabel: "Chia sẻ xác thực",
        avatarIcon: <TeamOutlined className={styles.avatarRoleIcon} />,
        avatarToneClass: styles.avatarToneBlue,
        subBadgeIcon: <EyeFilled />,
        subBadgeClass: styles.badgeBlue,
      };
    case "student-supplement":
      return {
        actor: "Phòng Đào tạo",
        body: (
          <>
            yêu cầu bạn{" "}
            <span className={styles.notifHighlight}>bổ sung thông tin</span> cho{" "}
            {n > 1 ? `${n} đề nghị` : "đề nghị"} đính chính văn bằng.
          </>
        ),
        contextLabel: "Yêu cầu chỉnh sửa",
        useSchoolLogo: true,
        subBadgeIcon: <ExclamationCircleFilled />,
        subBadgeClass: styles.badgeAmber,
      };
    case "student-review":
      return {
        actor: "Phòng Đào tạo",
        body: (
          <>
            đang thẩm định{" "}
            <span className={styles.notifHighlight}>
              {n} đề nghị đính chính
            </span>{" "}
            thông tin văn bằng của bạn.
          </>
        ),
        contextLabel: "Yêu cầu chỉnh sửa",
        useSchoolLogo: true,
        subBadgeIcon: <SyncOutlined />,
        subBadgeClass: styles.badgeBlue,
      };
    case "student-results":
      return {
        actor: "Nhà trường",
        body: (
          <>
            đã phản hồi{" "}
            <span className={styles.notifHighlight}>kết quả giải quyết</span>{" "}
            cho {n} đề nghị đính chính văn bằng của bạn.
          </>
        ),
        contextLabel: "Yêu cầu chỉnh sửa",
        useSchoolLogo: true,
        subBadgeIcon: <CheckCircleFilled />,
        subBadgeClass: styles.badgeGreen,
      };
    case "requests":
      return {
        actor: "Sinh viên",
        body: (
          <>
            đã gửi{" "}
            <span className={styles.notifHighlight}>
              {n} yêu cầu chỉnh sửa văn bằng
            </span>{" "}
            đang chờ tiếp nhận và xử lý.
          </>
        ),
        contextLabel: "Hồ sơ cấp văn bằng",
        avatarIcon: <UserOutlined className={styles.avatarRoleIcon} />,
        avatarToneClass: styles.avatarToneBlue,
        subBadgeIcon: <FormOutlined />,
        subBadgeClass: styles.badgeBlue,
      };
    case "approvals":
      return {
        actor: "Hội đồng xét tốt nghiệp",
        body: (
          <>
            có{" "}
            <span className={styles.notifHighlight}>
              {n} hồ sơ chờ duyệt phát hành
            </span>{" "}
            và ký số điện tử PAdES.
          </>
        ),
        contextLabel: "Phê duyệt & Phát hành",
        useSchoolLogo: true,
        subBadgeIcon: <SafetyCertificateFilled />,
        subBadgeClass: styles.badgeBlue,
      };
    case "replacement-approvals":
      return {
        actor: "Hồ sơ đính chính",
        body: (
          <>
            có{" "}
            <span className={styles.notifHighlight}>
              {n} hồ sơ thay thế chờ duyệt
            </span>{" "}
            và ký số phát hành bản mới.
          </>
        ),
        contextLabel: "Đính chính & Thay thế",
        useSchoolLogo: true,
        subBadgeIcon: <SyncOutlined />,
        subBadgeClass: styles.badgeBlue,
      };
    case "replacement-drafts":
      return {
        actor: "Hồ sơ sửa sai",
        body: (
          <>
            đang có{" "}
            <span className={styles.notifHighlight}>
              {n} bản nháp thay thế
            </span>{" "}
            chờ hoàn tất chốt nội dung.
          </>
        ),
        contextLabel: "Đính chính & Thay thế",
        avatarIcon: <EditFilled className={styles.avatarRoleIcon} />,
        avatarToneClass: styles.avatarToneBlue,
        subBadgeIcon: <EditFilled />,
        subBadgeClass: styles.badgeBlue,
      };
    case "import-review":
      return {
        actor: "Kiểm tra dữ liệu sổ gốc",
        body: (
          <>
            có{" "}
            <span className={styles.notifHighlight}>
              {n} đợt nhập tệp Excel
            </span>{" "}
            còn dòng cảnh báo cần đối soát trước khi lưu sổ.
          </>
        ),
        contextLabel: "Vùng đệm nhập liệu",
        avatarIcon: <FileSearchOutlined className={styles.avatarRoleIcon} />,
        avatarToneClass: styles.avatarToneAmber,
        subBadgeIcon: <ExclamationCircleFilled />,
        subBadgeClass: styles.badgeAmber,
      };
    case "rejected":
      return {
        actor: "Hồ sơ cấp văn bằng",
        body: (
          <>
            có{" "}
            <span className={styles.notifHighlight}>
              {n} hồ sơ bị trả về
            </span>{" "}
            cần rà soát điều chỉnh lại thông tin.
          </>
        ),
        contextLabel: "Hồ sơ chờ xử lý",
        avatarIcon: <EditFilled className={styles.avatarRoleIcon} />,
        avatarToneClass: styles.avatarToneAmber,
        subBadgeIcon: <ExclamationCircleFilled />,
        subBadgeClass: styles.badgeAmber,
      };
    case "replacement-rejected":
      return {
        actor: "Hồ sơ đính chính",
        body: (
          <>
            có{" "}
            <span className={styles.notifHighlight}>
              {n} hồ sơ thay thế bị từ chối
            </span>{" "}
            cần kiểm tra lại nội dung điều chỉnh.
          </>
        ),
        contextLabel: "Đính chính & Thay thế",
        avatarIcon: <EditFilled className={styles.avatarRoleIcon} />,
        avatarToneClass: styles.avatarToneAmber,
        subBadgeIcon: <ExclamationCircleFilled />,
        subBadgeClass: styles.badgeAmber,
      };
    case "blockchain-failed":
      return {
        actor: "Giám sát Blockchain",
        body: (
          <>
            phát hiện{" "}
            <span className={styles.notifHighlight}>
              {n} giao dịch lỗi đồng bộ
            </span>{" "}
            lên sổ cái Hyperledger Fabric cần kiểm tra.
          </>
        ),
        contextLabel: "Sổ cái phân tán",
        avatarIcon: <AlertOutlined className={styles.avatarRoleIcon} />,
        avatarToneClass: styles.avatarToneRed,
        subBadgeIcon: <WarningFilled />,
        subBadgeClass: styles.badgeRed,
      };
    case "blockchain-delayed":
      return {
        actor: "Hàng đợi Blockchain",
        body: (
          <>
            ghi nhận{" "}
            <span className={styles.notifHighlight}>
              {n} giao dịch chờ xác nhận
            </span>{" "}
            trên sổ cái quá 15 phút.
          </>
        ),
        contextLabel: "Sổ cái phân tán",
        avatarIcon: <ClockCircleFilled className={styles.avatarRoleIcon} />,
        avatarToneClass: styles.avatarToneAmber,
        subBadgeIcon: <ClockCircleFilled />,
        subBadgeClass: styles.badgeAmber,
      };
    case "anomalies-high":
      return {
        actor: "Trung tâm Hậu kiểm",
        body: (
          <>
            phát hiện{" "}
            <span className={styles.notifHighlight}>
              {n} cảnh báo bất thường mức cao
            </span>{" "}
            cần đối chiếu tính toàn vẹn dữ liệu.
          </>
        ),
        contextLabel: "An toàn & Toàn vẹn",
        avatarIcon: <WarningFilled className={styles.avatarRoleIcon} />,
        avatarToneClass: styles.avatarToneRed,
        subBadgeIcon: <WarningFilled />,
        subBadgeClass: styles.badgeRed,
      };
    case "security-login-failed":
      return {
        actor: "Cảnh báo bảo mật",
        body: (
          <>
            ghi nhận{" "}
            <span className={styles.notifHighlight}>
              {n} lượt đăng nhập thất bại
            </span>{" "}
            hoặc bị chặn tần suất trong 24 giờ qua.
          </>
        ),
        contextLabel: "Nhật ký an ninh",
        avatarIcon: <LockFilled className={styles.avatarRoleIcon} />,
        avatarToneClass: styles.avatarToneAmber,
        subBadgeIcon: <LockFilled />,
        subBadgeClass: styles.badgeAmber,
      };
    default:
      return {
        actor: item.title,
        body: <>có {n} mục mới cần bạn kiểm tra.</>,
        contextLabel: "Hệ thống Văn bằng",
        useSchoolLogo: true,
        subBadgeIcon: <BellOutlined />,
        subBadgeClass: styles.badgeBlue,
      };
  }
}

export default function NotificationBell({
  inverse = false,
  role,
}: {
  inverse?: boolean;
  role?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [filterMode, setFilterMode] = useState<"all" | "unread">("all");
  const [expanded, setExpanded] = useState(false);
  const [inbox, setInbox] = useState<WorkInbox>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [sseConnected, setSseConnected] = useState(false);
  const [panelPos, setPanelPos] = useState<{
    top: number;
    left: number;
    width: number;
  }>({ top: 56, left: 16, width: 368 });

  const bellBtnRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const moreWrapRef = useRef<HTMLDivElement | null>(null);
  const sequence = useRef(0);
  const marking = useRef(false);

  const activeRole = resolveRole(role, inbox?.role, inverse);

  const updatePanelPosition = useCallback(() => {
    if (typeof window === "undefined" || !bellBtnRef.current) return;
    const rect = bellBtnRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;
    const width = Math.max(260, Math.min(368, vw - margin * 2));
    const idealLeft = rect.right - width;
    const left = Math.max(margin, Math.min(idealLeft, vw - width - margin));
    const top = Math.max(
      margin,
      Math.min(rect.bottom + 8, Math.max(margin, vh - 160)),
    );
    setPanelPos({ top, left, width });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePanelPosition();
    const handleViewport = () => updatePanelPosition();
    window.addEventListener("resize", handleViewport);
    window.addEventListener("scroll", handleViewport, true);
    return () => {
      window.removeEventListener("resize", handleViewport);
      window.removeEventListener("scroll", handleViewport, true);
    };
  }, [open, updatePanelPosition]);

  useEffect(() => {
    setMounted(true);
    const clock = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(clock);
  }, []);

  useEffect(() => {
    setOpen(false);
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) {
      setMoreOpen(false);
      setExpanded(false);
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        if (moreOpen) {
          setMoreOpen(false);
          return;
        }
        setOpen(false);
        bellBtnRef.current?.focus();
      }
    };
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (moreOpen && !moreWrapRef.current?.contains(target)) {
        setMoreOpen(false);
      }
      if (panelRef.current?.contains(target)) return;
      if (bellBtnRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
    };
  }, [open, moreOpen]);

  const load = useCallback(async () => {
    if (marking.current) return;
    const current = ++sequence.current;
    setLoading(true);
    try {
      const data = await workdeskFetch<WorkInbox>("/api/inbox");
      if (current === sequence.current && !marking.current) {
        setInbox(data);
        setError("");
        setNowMs(Date.now());
      }
    } catch (failure) {
      if (current === sequence.current) {
        setError((failure as Error).message);
      }
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }, []);

  const invalidate = useCallback(() => {
    sequence.current++;
  }, []);

  // Kết nối luồng Server-Sent Events (/api/inbox/stream) để nhận thông báo realtime tự động
  useEffect(() => {
    void load();

    let source: EventSource | null = null;
    if (typeof window !== "undefined" && typeof EventSource !== "undefined") {
      try {
        source = new EventSource("/api/inbox/stream");
        source.onopen = () => {
          setSseConnected(true);
          setError("");
        };
        source.onmessage = (event) => {
          if (marking.current || !event.data) return;
          try {
            const payload = JSON.parse(event.data) as WorkInbox;
            if (payload && Array.isArray(payload.items)) {
              invalidate();
              setInbox(payload);
              setError("");
              setLoading(false);
              setNowMs(Date.now());
            }
          } catch {
            // Bỏ qua khung dữ liệu không hợp lệ
          }
        };
        source.onerror = () => {
          setSseConnected(false);
        };
      } catch {
        setSseConnected(false);
      }
    }

    const onSyncNow = () => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        return;
      }
      void load();
    };
    window.addEventListener("focus", onSyncNow);
    window.addEventListener("diplomachain:inbox-sync", onSyncNow);
    document.addEventListener("visibilitychange", onSyncNow);

    return () => {
      invalidate();
      source?.close();
      window.removeEventListener("focus", onSyncNow);
      window.removeEventListener("diplomachain:inbox-sync", onSyncNow);
      document.removeEventListener("visibilitychange", onSyncNow);
    };
  }, [load, invalidate]);

  // Dự phòng tự động đồng bộ nền mỗi 6 giây nếu kết nối SSE tạm thời gián đoạn
  useEffect(() => {
    if (sseConnected) return;
    const fallbackTimer = window.setInterval(() => {
      if (
        typeof document === "undefined" ||
        document.visibilityState !== "hidden"
      ) {
        void load();
      }
    }, 6000);
    return () => window.clearInterval(fallbackTimer);
  }, [sseConnected, load]);

  async function markItemRead(item: WorkNotification, navigate = false) {
    if (marking.current) return;
    if (item.read) {
      if (navigate) {
        setOpen(false);
        router.push(item.href);
      }
      return;
    }
    marking.current = true;
    invalidate();
    setBusyKey(item.key);
    try {
      const next = await workdeskFetch<WorkInbox>("/api/inbox/read", {
        key: item.key,
        fingerprint: item.fingerprint,
      });
      setInbox(next);
      setError("");
      if (navigate) {
        setOpen(false);
        router.push(item.href);
      }
    } catch (failure) {
      message.error((failure as Error).message);
      void load();
    } finally {
      marking.current = false;
      setBusyKey("");
    }
  }

  async function markAllRead() {
    if (!inbox || inbox.unread === 0 || marking.current) return;
    marking.current = true;
    invalidate();
    setBusyKey("__all__");
    setMoreOpen(false);
    try {
      const next = await workdeskFetch<WorkInbox>("/api/inbox/read-all", {});
      setInbox(next);
      setError("");
    } catch (failure) {
      message.error((failure as Error).message);
      void load();
    } finally {
      marking.current = false;
      setBusyKey("");
    }
  }

  const allItems = useMemo(() => inbox?.items || [], [inbox?.items]);
  const filteredItems = useMemo(
    () =>
      filterMode === "unread" ? allItems.filter((item) => !item.read) : allItems,
    [allItems, filterMode],
  );
  const visibleItems = useMemo(
    () => (expanded ? filteredItems : filteredItems.slice(0, 6)),
    [expanded, filteredItems],
  );
  const newItems = useMemo(
    () => visibleItems.filter((item) => !item.read),
    [visibleItems],
  );
  const earlierItems = useMemo(
    () => visibleItems.filter((item) => item.read),
    [visibleItems],
  );

  const renderRow = (item: WorkNotification) => {
    const view = presentNotification(item);
    const relative = formatRelativeTime(item.latestAt, nowMs);
    const isBusy = busyKey === item.key || busyKey === "__all__";

    return (
      <div
        key={item.key}
        className={styles.notifRow}
        data-notification-key={item.key}
        data-read={item.read ? "true" : "false"}
      >
        <button
          type="button"
          className={styles.notifMainClick}
          disabled={isBusy}
          aria-label={item.title}
          onClick={() => void markItemRead(item, true)}
        >
          <div className={styles.avatarWrap}>
            <div
              className={[
                styles.avatarCircle,
                view.avatarToneClass || "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {view.useSchoolLogo ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src="/logo-tlu.png"
                  alt=""
                  className={styles.avatarLogo}
                />
              ) : (
                view.avatarIcon
              )}
            </div>
            <span
              aria-hidden="true"
              className={`${styles.avatarSubBadge} ${view.subBadgeClass}`}
            >
              {view.subBadgeIcon}
            </span>
          </div>

          <div className={styles.notifTextCol}>
            <p
              className={[
                styles.notifSentence,
                item.read ? styles.notifSentenceRead : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <span className={styles.notifActor}>{view.actor}</span>{" "}
              {view.body}
            </p>
            <div
              className={[
                styles.notifMeta,
                item.read ? styles.notifMetaRead : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {relative} · {view.contextLabel}
            </div>
          </div>
        </button>

        <div className={styles.unreadDotCol}>
          {!item.read && (
            <button
              type="button"
              className={styles.unreadDotBtn}
              disabled={isBusy}
              title="Đánh dấu đã đọc"
              aria-label={`Đánh dấu đã đọc: ${item.title}`}
              onClick={(event) => {
                event.stopPropagation();
                void markItemRead(item, false);
              }}
            >
              <span className={styles.unreadDot} />
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <Badge
        count={inbox?.unread || 0}
        size="small"
        offset={[-4, 4]}
        color="#e41e3f"
        dot={!!error && !(inbox?.unread || 0)}
      >
        <button
          ref={bellBtnRef}
          type="button"
          aria-label="Thông báo"
          aria-haspopup="dialog"
          aria-expanded={open}
          title={error ? "Đang kết nối lại thông báo..." : "Thông báo"}
          className={[
            styles.bellTrigger,
            inverse ? styles.bellTriggerInverse : "",
            open
              ? inverse
                ? styles.bellTriggerInverseActive
                : styles.bellTriggerActive
              : "",
          ]
            .filter(Boolean)
            .join(" ")}
          onClick={() => {
            setOpen((prev) => {
              const nextOpen = !prev;
              if (nextOpen) void load();
              return nextOpen;
            });
          }}
        >
          <BellOutlined aria-hidden="true" style={{ fontSize: 19 }} />
        </button>
      </Badge>

      {mounted &&
        open &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label="Thông báo"
            className={styles.dropdownPanel}
            style={{
              top: panelPos.top,
              left: panelPos.left,
              width: panelPos.width,
            }}
          >
            {/* Header: Thông báo + nút ••• */}
            <div className={styles.headerBar}>
              <h2 className={styles.headerTitle}>Thông báo</h2>

              <div ref={moreWrapRef} className={styles.moreMenuWrap}>
                <button
                  type="button"
                  aria-label="Tùy chọn thông báo"
                  aria-expanded={moreOpen}
                  className={[
                    styles.moreBtn,
                    moreOpen ? styles.moreBtnOpen : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => setMoreOpen((v) => !v)}
                >
                  <EllipsisOutlined />
                </button>

                {moreOpen && (
                  <div className={styles.moreDropdown} role="menu">
                    <button
                      type="button"
                      role="menuitem"
                      className={styles.moreMenuItem}
                      disabled={!inbox?.unread || !!busyKey}
                      onClick={() => void markAllRead()}
                    >
                      <CheckOutlined />
                      <span>Đánh dấu tất cả là đã đọc</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Hàng nút lọc Tất cả / Chưa đọc */}
            <div className={styles.filterPills} role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={filterMode === "all"}
                className={[
                  styles.filterPill,
                  filterMode === "all" ? styles.filterPillActive : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={() => setFilterMode("all")}
              >
                Tất cả
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filterMode === "unread"}
                className={[
                  styles.filterPill,
                  filterMode === "unread" ? styles.filterPillActive : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={() => setFilterMode("unread")}
              >
                Chưa đọc
              </button>
            </div>

            {/* Danh sách thông báo */}
            <div className={styles.feedScroll}>
              {error && (
                <div className={styles.errorBanner} role="status">
                  Chưa cập nhật được thông báo: {error}
                </div>
              )}

              {!inbox && loading && (
                <div className={styles.emptyBox}>
                  <Spin />
                </div>
              )}

              {inbox && filteredItems.length === 0 && !error && (
                <div className={styles.emptyBox}>
                  <div className={styles.emptyBellCircle}>
                    <BellOutlined />
                  </div>
                  <p className={styles.emptyTitle}>
                    {filterMode === "unread" && allItems.length > 0
                      ? "Bạn không có thông báo chưa đọc"
                      : "Chưa có thông báo mới"}
                  </p>
                  <p className={styles.emptySub}>
                    {filterMode === "unread" && allItems.length > 0
                      ? "Tất cả thông báo gần đây đều đã được bạn xem qua."
                      : ROLE_EMPTY_TEXT[activeRole]}
                  </p>
                </div>
              )}

              {newItems.length > 0 && (
                <div>
                  <div className={styles.sectionHeader}>
                    <h3 className={styles.sectionTitle}>Mới</h3>
                    {inbox && inbox.unread > 1 && (
                      <button
                        type="button"
                        className={styles.sectionActionBtn}
                        disabled={!!busyKey}
                        onClick={() => void markAllRead()}
                      >
                        Đánh dấu đã đọc
                      </button>
                    )}
                  </div>
                  {newItems.map(renderRow)}
                </div>
              )}

              {earlierItems.length > 0 && (
                <div>
                  <div className={styles.sectionHeader}>
                    <h3 className={styles.sectionTitle}>Trước đó</h3>
                  </div>
                  {earlierItems.map(renderRow)}
                </div>
              )}

              {!expanded && filteredItems.length > 6 && (
                <div className={styles.seeMoreWrap}>
                  <button
                    type="button"
                    className={styles.seeMoreBtn}
                    onClick={() => setExpanded(true)}
                  >
                    Xem thông báo trước đó
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
