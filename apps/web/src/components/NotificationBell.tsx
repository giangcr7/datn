"use client";

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { Alert, Badge, Button, Empty, Spin, Switch, message } from "antd";
import {
  AlertOutlined,
  BellOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseOutlined,
  DesktopOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  EyeOutlined,
  FileProtectOutlined,
  FileSearchOutlined,
  FormOutlined,
  LockOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SendOutlined,
  SyncOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import { workdeskFetch } from "@/lib/change-requests";
import {
  dismissNotificationPrompt,
  ensureNotificationServiceWorker,
  getBrowserNotificationPermission,
  hasNotificationBeenNotified,
  isDesktopNotificationsEnabled,
  isNotificationPromptDismissed,
  listenToServiceWorkerNavigation,
  markNotificationNotified,
  requestBrowserNotificationPermission,
  setDesktopNotificationsEnabled,
  showBrowserNotification,
  type BrowserNotificationPermission,
} from "@/lib/browser-notifications";
import {
  isFcmConfigured,
  listenToFcmMessages,
  registerFcmPush,
  unregisterFcmPush,
} from "@/lib/firebase-messaging";
import styles from "./NotificationBell.module.css";

type RoleKind = "admin" | "university" | "student";

interface WorkNotification {
  key: string;
  title: string;
  count: number;
  fingerprint: string;
  href: string;
  read: boolean;
  severity: "info" | "warning" | "error";
}

interface WorkInbox {
  role?: string;
  items: WorkNotification[];
  unread: number;
  totalTasks: number;
  generatedAt: string;
}

const ROLE_META: Record<
  RoleKind,
  {
    badge: string;
    pillClass: string;
    chromeSource: string;
    promptTitle: string;
    promptDesc: string;
    emptyText: string;
    defaultHref: string;
    welcomeBody: string;
  }
> = {
  admin: {
    badge: "Quản trị hệ thống",
    pillClass: styles.rolePillAdmin,
    chromeSource: "Cổng Quản trị · ĐH Thủy Lợi",
    promptTitle: "Bật thông báo nổi cho Quản trị viên",
    promptDesc:
      "Hiển thị cảnh báo nổi ngay trên Chrome khi phát hiện bất thường hậu kiểm, lỗi đồng bộ sổ cái hoặc đăng nhập thất bại liên tiếp.",
    emptyText: "Hạ tầng sổ cái và bảo mật đang vận hành ổn định",
    defaultHref: "/anomalies",
    welcomeBody:
      "Trình duyệt sẽ hiển thị cảnh báo nổi tức thời khi có sự cố đồng bộ sổ cái hoặc cảnh báo an ninh hệ thống.",
  },
  university: {
    badge: "Cán bộ Nhà trường",
    pillClass: styles.rolePillUniversity,
    chromeSource: "Phòng Đào tạo · ĐH Thủy Lợi",
    promptTitle: "Bật thông báo công việc trên trình duyệt",
    promptDesc:
      "Hiển thị thông báo nổi trên Chrome khi có đề nghị đính chính từ sinh viên, hồ sơ chờ ký phát hành hoặc tệp nhập cần rà soát.",
    emptyText: "Hiện chưa có hồ sơ hoặc yêu cầu nào chờ xử lý",
    defaultHref: "/pending",
    welcomeBody:
      "Trình duyệt sẽ tự động báo nổi khi sinh viên gửi đề nghị đính chính hoặc có đợt hồ sơ chờ ký số phát hành.",
  },
  student: {
    badge: "Cổng Sinh viên",
    pillClass: styles.rolePillStudent,
    chromeSource: "Cổng Văn bằng · ĐH Thủy Lợi",
    promptTitle: "Bật thông báo học vụ trên trình duyệt",
    promptDesc:
      "Nhận thông báo nổi trên Chrome ngay khi văn bằng được cấp phát, nhà tuyển dụng mở xem liên kết chia sẻ hoặc Nhà trường phản hồi hồ sơ.",
    emptyText: "Chưa có công việc cần thông báo",
    defaultHref: "/student/dashboard",
    welcomeBody:
      "Trình duyệt sẽ báo nổi ngay khi văn bằng điện tử được cấp, nhà tuyển dụng mở đối chiếu hoặc hồ sơ đính chính có phản hồi.",
  },
};

function resolveRole(propRole?: string, inboxRole?: string, inverse?: boolean): RoleKind {
  const raw = (propRole || inboxRole || "").toLowerCase();
  if (raw === "admin") return "admin";
  if (raw === "student") return "student";
  if (raw === "university") return "university";
  return inverse ? "student" : "university";
}

function formatUnit(key: string): string {
  if (key.startsWith("blockchain-")) return "giao dịch";
  if (key === "anomalies-high") return "cảnh báo rủi ro";
  if (key === "security-login-failed") return "lượt đăng nhập lỗi";
  if (key === "import-review") return "đợt nhập";
  if (key === "student-share-viewed") return "liên kết đã xem";
  if (key === "student-diploma-issued" || key === "student-replacement-issued")
    return "văn bằng";
  if (key.startsWith("student-") || key === "requests") return "yêu cầu";
  return "hồ sơ";
}

function notificationMessage(item: WorkNotification): string {
  switch (item.key) {
    case "blockchain-failed":
      return `Phát hiện ${item.count} giao dịch phát hành/thu hồi chưa đồng bộ lên sổ cái cần kiểm tra kỹ thuật.`;
    case "blockchain-delayed":
      return `Có ${item.count} giao dịch đang xếp hàng chờ xác nhận trên sổ cái quá 15 phút.`;
    case "anomalies-high":
      return `Hệ thống hậu kiểm ghi nhận ${item.count} cảnh báo sai lệch hoặc rủi ro mức cao cần rà soát ngay.`;
    case "security-login-failed":
      return `Ghi nhận ${item.count} lượt đăng nhập sai mật khẩu trong 24 giờ qua. Bấm để kiểm tra nhật ký an ninh.`;
    case "requests":
      return `Có ${item.count} đề nghị đính chính thông tin văn bằng từ sinh viên đang chờ tiếp nhận và thẩm định.`;
    case "approvals":
      return `Có ${item.count} hồ sơ văn bằng đã kiểm tra hợp lệ, đang chờ duyệt và ký số phát hành.`;
    case "replacement-approvals":
      return `Có ${item.count} hồ sơ thay thế văn bằng đã chốt nội dung, đang chờ ký số phát hành bản mới.`;
    case "replacement-drafts":
      return `Có ${item.count} hồ sơ sửa sai & thay thế đang lập dở dang cần hoàn tất chốt hồ sơ.`;
    case "import-review":
      return `Có ${item.count} đợt nhập tệp dữ liệu sổ gốc còn dòng cảnh báo cần kiểm tra trước khi lưu sổ.`;
    case "rejected":
      return `Có ${item.count} hồ sơ bị trả về cần điều chỉnh lại thông tin trước khi trình ký.`;
    case "replacement-rejected":
      return `Có ${item.count} hồ sơ thay thế bị từ chối cần rà soát lại nội dung đính chính.`;
    case "student-supplement":
      return `Phòng Đào tạo phản hồi cần bạn bổ sung minh chứng cho ${item.count} đề nghị đính chính văn bằng.`;
    case "student-review":
      return `Đề nghị đính chính văn bằng của bạn (${item.count} yêu cầu) đang được cán bộ đào tạo thẩm định.`;
    case "student-results":
      return `Nhà trường đã cập nhật kết quả giải quyết chính thức cho ${item.count} đề nghị của bạn.`;
    case "student-diploma-issued":
      return `Văn bằng điện tử ký số của bạn đã được cấp phát chính thức. Bấm để xem trực tiếp bản PDF.`;
    case "student-replacement-issued":
      return `Bản văn bằng mới sau đính chính đã được ký số phát hành thay thế bản cũ. Bấm để kiểm tra.`;
    case "student-share-viewed":
      return `Đơn vị tuyển dụng vừa mở xem ${item.count} liên kết xác thực văn bằng mà bạn đã chia sẻ.`;
    default:
      return `Hiện có ${item.count} ${formatUnit(item.key)} mới cần theo dõi. Bấm để mở ngay.`;
  }
}

function notificationIcon(key: string): React.ReactNode {
  switch (key) {
    case "blockchain-failed":
      return <AlertOutlined />;
    case "blockchain-delayed":
      return <ClockCircleOutlined />;
    case "anomalies-high":
      return <WarningOutlined />;
    case "security-login-failed":
      return <LockOutlined />;
    case "requests":
      return <FormOutlined />;
    case "approvals":
      return <FileProtectOutlined />;
    case "replacement-approvals":
      return <SyncOutlined />;
    case "replacement-drafts":
      return <EditOutlined />;
    case "import-review":
      return <FileSearchOutlined />;
    case "student-supplement":
      return <ExclamationCircleOutlined />;
    case "student-review":
      return <SyncOutlined />;
    case "student-results":
      return <CheckCircleOutlined />;
    case "student-diploma-issued":
    case "student-replacement-issued":
      return <SafetyCertificateOutlined />;
    case "student-share-viewed":
      return <EyeOutlined />;
    default:
      return <BellOutlined />;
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
  const [filterMode, setFilterMode] = useState<"all" | "unread">("all");
  const [inbox, setInbox] = useState<WorkInbox>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState("");
  const [permission, setPermission] =
    useState<BrowserNotificationPermission>("default");
  const [desktopEnabled, setDesktopEnabled] = useState(false);
  const [fcmEnabled, setFcmEnabled] = useState(false);
  const [toasts, setToasts] = useState<WorkNotification[]>([]);
  const [promptOpen, setPromptOpen] = useState(false);
  const [panelPos, setPanelPos] = useState<{
    top: number;
    left: number;
    width: number;
    caretRight: number;
  }>({ top: 56, left: 16, width: 400, caretRight: 18 });

  const bellBtnRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const sequence = useRef(0);
  const marking = useRef(false);
  const loadRef = useRef<(() => Promise<void>) | null>(null);
  const toastSeen = useRef(new Set<string>());
  const toastTimers = useRef(new Map<string, number>());

  const activeRole = resolveRole(role, inbox?.role, inverse);
  const roleMeta = ROLE_META[activeRole];

  const updatePanelPosition = useCallback(() => {
    if (typeof window === "undefined" || !bellBtnRef.current) return;
    const rect = bellBtnRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;
    const width = Math.max(260, Math.min(416, vw - margin * 2));
    const idealLeft = rect.right - width;
    const left = Math.max(
      margin,
      Math.min(idealLeft, vw - width - margin),
    );
    const top = Math.max(
      margin,
      Math.min(rect.bottom + 10, Math.max(margin, vh - 160)),
    );
    const bellCenter = rect.left + rect.width / 2;
    const caretRight = Math.max(
      14,
      Math.min(width - 24, left + width - bellCenter - 6),
    );
    setPanelPos({ top, left, width, caretRight });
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
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
        bellBtnRef.current?.focus();
      }
    };
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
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
  }, [open]);

  const enqueueToast = useCallback((item: WorkNotification, force = false) => {
    const id = `${item.key}:${item.fingerprint}`;
    if (!force && toastSeen.current.has(id)) return;
    toastSeen.current.add(id);
    const previousTimer = toastTimers.current.get(item.key);
    if (previousTimer) window.clearTimeout(previousTimer);
    setToasts((current) =>
      [item, ...current.filter((entry) => entry.key !== item.key)].slice(0, 3),
    );
    const timer = window.setTimeout(() => {
      setToasts((current) =>
        current.filter((entry) => entry.key !== item.key),
      );
      toastTimers.current.delete(item.key);
    }, 8500);
    toastTimers.current.set(item.key, timer);
  }, []);

  const dismissToast = useCallback((item: WorkNotification) => {
    const timer = toastTimers.current.get(item.key);
    if (timer) {
      window.clearTimeout(timer);
      toastTimers.current.delete(item.key);
    }
    setToasts((current) => current.filter((entry) => entry.key !== item.key));
  }, []);

  useEffect(() => {
    setMounted(true);
    const currentPermission = getBrowserNotificationPermission();
    setPermission(currentPermission);
    const enabled = isDesktopNotificationsEnabled();
    setDesktopEnabled(enabled);
    if (currentPermission === "granted" && enabled) {
      void ensureNotificationServiceWorker();
    } else if (
      currentPermission === "default" &&
      !isNotificationPromptDismissed()
    ) {
      setPromptOpen(true);
    }
  }, []);

  useEffect(() => {
    return listenToServiceWorkerNavigation((nextHref) => {
      setOpen(false);
      router.push(nextHref);
    });
  }, [router]);

  const syncFcmToken = useCallback(async (enabled: boolean) => {
    if (!enabled || !isFcmConfigured()) return false;
    try {
      const token = await registerFcmPush();
      if (!token) return false;
      const response = await fetch("/api/notifications/push-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          platform: "WEB",
          userAgent: navigator.userAgent,
        }),
      });
      if (!response.ok) return false;
      setFcmEnabled(true);
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    if (permission !== "granted" || !desktopEnabled || !isFcmConfigured())
      return;
    let cancelled = false;
    let unsubscribe: () => void = () => undefined;
    void syncFcmToken(true).then(() => {
      if (cancelled) return;
      void listenToFcmMessages((payload) => {
        const data = payload.data || {};
        const key = data.key || "notification";
        const fingerprint = data.fingerprint || `${key}:${Date.now()}`;
        const target = new URL(
          data.href || roleMeta.defaultHref,
          window.location.origin,
        );
        const href = `${target.pathname}${target.search}${target.hash}`;
        const severity: "info" | "warning" | "error" =
          data.severity === "error" || data.severity === "warning"
            ? data.severity
            : "info";
        const title =
          data.title ||
          payload.notification?.title ||
          `${roleMeta.chromeSource}`;
        enqueueToast({
          key,
          title,
          count: 1,
          fingerprint,
          href,
          read: false,
          severity,
        });
        showBrowserNotification(
          {
            key,
            title,
            body:
              data.body ||
              payload.notification?.body ||
              "Bạn có thông báo công việc mới cần xem.",
            href,
            severity,
            fingerprint,
          },
          (nextHref) => router.push(nextHref),
        );
        markNotificationNotified(key, fingerprint);
        void loadRef.current?.();
      }).then((stop) => {
        if (cancelled) stop();
        else unsubscribe = stop;
      });
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [
    desktopEnabled,
    enqueueToast,
    permission,
    roleMeta.chromeSource,
    roleMeta.defaultHref,
    router,
    syncFcmToken,
  ]);

  const dispatchDesktopAlerts = useCallback(
    (items: WorkNotification[], inboxRole?: string) => {
      const currentMeta = ROLE_META[resolveRole(role, inboxRole, inverse)];
      const unreadForToast = items.filter(
        (item) =>
          !item.read &&
          !toastSeen.current.has(`${item.key}:${item.fingerprint}`),
      );
      unreadForToast.forEach((item) => enqueueToast(item));

      const unreadNew = items.filter(
        (item) =>
          !item.read &&
          !hasNotificationBeenNotified(item.key, item.fingerprint),
      );
      if (
        getBrowserNotificationPermission() !== "granted" ||
        !isDesktopNotificationsEnabled()
      ) {
        return;
      }
      if (unreadNew.length === 0) return;

      if (unreadNew.length > 2) {
        const hasCritical = unreadNew.some((i) => i.severity === "error");
        const top = unreadNew[0];
        const summaryBody = unreadNew
          .slice(0, 3)
          .map((i) => `• ${i.title} (${i.count} ${formatUnit(i.key)})`)
          .join("\n");
        const sent = showBrowserNotification(
          {
            key: "summary",
            title: `${currentMeta.chromeSource} · ${unreadNew.length} thông báo mới`,
            body: summaryBody,
            href: top.href,
            severity: hasCritical ? "error" : "info",
            fingerprint: top.fingerprint,
          },
          (href) => router.push(href),
        );
        if (sent) {
          unreadNew.forEach((item) =>
            markNotificationNotified(item.key, item.fingerprint),
          );
        }
        return;
      }

      for (const item of unreadNew) {
        const sent = showBrowserNotification(
          {
            key: item.key,
            title:
              item.severity === "error"
                ? `[Khẩn] ${item.title}`
                : `${currentMeta.chromeSource} · ${item.title}`,
            body: notificationMessage(item),
            href: item.href,
            severity: item.severity,
            fingerprint: item.fingerprint,
          },
          (href) => router.push(href),
        );
        if (sent) {
          markNotificationNotified(item.key, item.fingerprint);
        }
      }
    },
    [enqueueToast, inverse, role, router],
  );

  const load = useCallback(async () => {
    if (marking.current) return;
    const current = ++sequence.current;
    setLoading(true);
    try {
      const data = await workdeskFetch<WorkInbox>("/api/inbox");
      if (current === sequence.current) {
        setInbox(data);
        setError("");
        dispatchDesktopAlerts(data.items, data.role);
      }
    } catch (failure) {
      if (current === sequence.current) setError((failure as Error).message);
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }, [dispatchDesktopAlerts]);
  loadRef.current = load;

  const invalidate = useCallback(() => {
    sequence.current++;
  }, []);

  useEffect(() => {
    const timers = toastTimers.current;
    void load();
    // Đồng bộ định kỳ 20 giây kể cả khi chuyển tab khác để thông báo nổi Chrome hiển thị kịp thời
    const timer = window.setInterval(() => {
      void load();
    }, 20000);
    const onFocusOrVisible = () => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        return;
      }
      setPermission(getBrowserNotificationPermission());
      void load();
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    return () => {
      invalidate();
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, [load, invalidate]);

  async function handleEnableDesktop() {
    const nextPermission = await requestBrowserNotificationPermission();
    setPermission(nextPermission);
    setPromptOpen(false);
    dismissNotificationPrompt();
    if (nextPermission === "granted") {
      setDesktopEnabled(true);
      setDesktopNotificationsEnabled(true);
      await ensureNotificationServiceWorker();
      const pushReady = await syncFcmToken(true);
      if (isFcmConfigured() && !pushReady) {
        message.warning(
          "Đã bật thông báo trình duyệt (chưa kết nối FCM tùy chọn).",
        );
      }
      message.success("Đã bật thông báo nổi trên trình duyệt");
      showBrowserNotification(
        {
          key: "welcome-" + activeRole,
          title: `${roleMeta.chromeSource} · Đã bật thông báo nổi`,
          body: roleMeta.welcomeBody,
          href: roleMeta.defaultHref,
          severity: "info",
          fingerprint: "welcome",
        },
        (href) => router.push(href),
      );
    } else if (nextPermission === "denied") {
      message.warning(
        "Trình duyệt đang chặn quyền thông báo. Hãy bật lại ở biểu tượng ổ khóa trên thanh địa chỉ Chrome.",
      );
    }
  }

  async function handleToggleDesktop(checked: boolean) {
    setDesktopEnabled(checked);
    setDesktopNotificationsEnabled(checked);
    if (checked) {
      await ensureNotificationServiceWorker();
      await syncFcmToken(true);
    } else {
      const token = await unregisterFcmPush();
      if (token)
        await fetch("/api/notifications/push-token", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        }).catch(() => undefined);
      setFcmEnabled(false);
    }
    message.info(
      checked
        ? "Đã bật nhận thông báo nổi trên trình duyệt"
        : "Đã tạm tắt thông báo nổi trên trình duyệt",
    );
  }

  function handleTestDesktop() {
    const firstUnread = inbox?.items.find((i) => !i.read);
    const targetHref = firstUnread?.href || roleMeta.defaultHref;
    const testBody = inbox?.unread
      ? `Vai trò ${roleMeta.badge}: hiện có ${inbox.unread} nhóm thông báo chưa đọc (${inbox.totalTasks} mục). Bấm để xử lý ngay.`
      : `Thông báo nổi trên trình duyệt cho vai trò ${roleMeta.badge} đang hoạt động ổn định.`;

    const ok = showBrowserNotification(
      {
        key: "test-" + Date.now(),
        title: `${roleMeta.chromeSource} · Thông báo thử nghiệm`,
        body: testBody,
        href: targetHref,
        severity: "info",
        fingerprint: "test-" + Date.now(),
      },
      (href) => {
        setOpen(false);
        router.push(href);
      },
    );

    if (firstUnread) {
      enqueueToast(firstUnread, true);
    } else {
      enqueueToast(
        {
          key: "preview-" + activeRole,
          title: `Thông báo nổi (${roleMeta.badge}) đang hoạt động`,
          count: 1,
          fingerprint: String(Date.now()),
          href: targetHref,
          read: false,
          severity: "info",
        },
        true,
      );
    }

    if (!ok) {
      message.warning(
        "Chưa thể gửi thông báo hệ thống của trình duyệt. Hãy kiểm tra quyền thông báo trên Chrome.",
      );
    }
  }

  async function read(item: WorkNotification, navigate = false) {
    if (marking.current) return;
    if (item.key.startsWith("preview-")) {
      dismissToast(item);
      if (navigate) {
        setOpen(false);
        router.push(item.href);
      }
      return;
    }
    if (item.read && navigate) {
      setOpen(false);
      router.push(item.href);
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
      markNotificationNotified(item.key, item.fingerprint);
      if (navigate) {
        setOpen(false);
        router.push(item.href);
      }
    } catch (failure) {
      message.error((failure as Error).message);
    } finally {
      marking.current = false;
      setBusyKey("");
      setLoading(false);
      void load();
    }
  }

  async function markAllUnread() {
    if (!inbox || marking.current) return;
    const unreadItems = inbox.items.filter((i) => !i.read);
    if (unreadItems.length === 0) return;
    marking.current = true;
    invalidate();
    setBusyKey("__all__");
    try {
      let latest = inbox;
      for (const item of unreadItems) {
        latest = await workdeskFetch<WorkInbox>("/api/inbox/read", {
          key: item.key,
          fingerprint: item.fingerprint,
        });
        markNotificationNotified(item.key, item.fingerprint);
      }
      setInbox(latest);
      setError("");
    } catch (failure) {
      message.error((failure as Error).message);
    } finally {
      marking.current = false;
      setBusyKey("");
      setLoading(false);
      void load();
    }
  }

  const allItems = inbox?.items || [];
  const displayedItems =
    filterMode === "unread" ? allItems.filter((i) => !i.read) : allItems;

  return (
    <>
      {/* Nút chuông trên thanh Header */}
      <Badge
        count={inbox?.unread || 0}
        size="small"
        offset={[-5, 5]}
        dot={!!error}
      >
        <button
          ref={bellBtnRef}
          type="button"
          aria-label="Thông báo công việc"
          aria-haspopup="dialog"
          aria-expanded={open}
          title={error ? "Không tải được thông báo" : "Thông báo công việc"}
          className={[
            styles.bellTrigger,
            inverse ? styles.bellTriggerInverse : styles.bellTriggerLight,
            open
              ? inverse
                ? styles.bellTriggerInverseActive
                : styles.bellTriggerLightActive
              : "",
          ]
            .filter(Boolean)
            .join(" ")}
          onClick={() => {
            setOpen((prev) => {
              const nextOpen = !prev;
              if (nextOpen) {
                setPermission(getBrowserNotificationPermission());
                void load();
              }
              return nextOpen;
            });
          }}
        >
          <BellOutlined aria-hidden="true" style={{ fontSize: 20 }} />
        </button>
      </Badge>

      {/* Khay thông báo nổi kiểu Chrome ở góc trên bên phải (không đè lên nút Trợ lý góc dưới) */}
      {mounted &&
        (toasts.length > 0 || (promptOpen && !open)) &&
        createPortal(
          <div aria-live="polite" className={styles.floatingStack}>
            {promptOpen && !open && permission === "default" && (
              <div className={styles.chromeToast}>
                <div className={styles.chromeToastTopBar}>
                  <span className={styles.chromeOrigin}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/logo-tlu.png"
                      alt=""
                      className={styles.chromeLogo}
                    />
                    <span>{roleMeta.chromeSource}</span>
                  </span>
                  <button
                    type="button"
                    aria-label="Để sau"
                    className={styles.chromeCloseBtn}
                    onClick={() => {
                      setPromptOpen(false);
                      dismissNotificationPrompt();
                    }}
                  >
                    <CloseOutlined style={{ fontSize: 11 }} />
                  </button>
                </div>
                <div className={styles.chromeToastBody}>
                  <div
                    className={`${styles.feedIconWrap} ${styles.feedIconInfo}`}
                  >
                    <BellOutlined />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <span className={styles.chromeToastTitle}>
                      {roleMeta.promptTitle}
                    </span>
                    <span className={styles.chromeToastDesc}>
                      {roleMeta.promptDesc}
                    </span>
                    <div
                      style={{
                        display: "flex",
                        gap: 8,
                        flexWrap: "wrap",
                        marginTop: 9,
                      }}
                    >
                      <Button
                        type="primary"
                        size="small"
                        icon={<BellOutlined />}
                        onClick={() => void handleEnableDesktop()}
                      >
                        Cho phép trên trình duyệt
                      </Button>
                      <Button
                        size="small"
                        onClick={() => {
                          setPromptOpen(false);
                          dismissNotificationPrompt();
                        }}
                      >
                        Để sau
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {toasts.map((item) => {
              const iconTone =
                item.severity === "error"
                  ? styles.feedIconError
                  : item.severity === "warning"
                    ? styles.feedIconWarning
                    : styles.feedIconInfo;
              return (
                <div
                  key={`${item.key}:${item.fingerprint}`}
                  className={styles.chromeToast}
                >
                  <div className={styles.chromeToastTopBar}>
                    <span className={styles.chromeOrigin}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/logo-tlu.png"
                        alt=""
                        className={styles.chromeLogo}
                      />
                      <span>{roleMeta.chromeSource} · Vừa xong</span>
                    </span>
                    <button
                      type="button"
                      aria-label="Đóng thông báo"
                      className={styles.chromeCloseBtn}
                      onClick={() => dismissToast(item)}
                    >
                      <CloseOutlined style={{ fontSize: 11 }} />
                    </button>
                  </div>
                  <div className={styles.chromeToastBody}>
                    <div className={`${styles.feedIconWrap} ${iconTone}`}>
                      {notificationIcon(item.key)}
                    </div>
                    <button
                      type="button"
                      className={styles.chromeToastMainBtn}
                      onClick={() => {
                        dismissToast(item);
                        void read(item, true);
                      }}
                    >
                      <span className={styles.chromeToastTitle}>
                        {item.title}
                      </span>
                      <span className={styles.chromeToastDesc}>
                        {item.key.startsWith("preview-")
                          ? `Thông báo nổi trên trình duyệt dành cho ${roleMeta.badge} đã sẵn sàng.`
                          : notificationMessage(item)}
                      </span>
                      <span className={styles.chromeToastActionHint}>
                        Mở xử lý ngay →
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>,
          document.body,
        )}

      {/* Bảng thông báo sổ xuống dưới biểu tượng chuông (Dropdown Popover) */}
      {mounted &&
        open &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label="Thông báo công việc"
            className={styles.dropdownPanel}
            style={{
              top: panelPos.top,
              left: panelPos.left,
              width: panelPos.width,
            }}
          >
            <span
              aria-hidden="true"
              className={styles.dropdownCaret}
              style={{ right: panelPos.caretRight }}
            />

            {/* Header sổ xuống theo đúng vai trò đang đăng nhập */}
            <div className={styles.dropdownHeader}>
              <div className={styles.headerTopRow}>
                <div className={styles.headerTitleGroup}>
                  <h2 className={styles.dropdownTitle}>Thông báo công việc</h2>
                  <span className={`${styles.rolePill} ${roleMeta.pillClass}`}>
                    {roleMeta.badge}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  {inbox && inbox.unread > 1 && (
                    <button
                      type="button"
                      className={styles.inlineTextBtn}
                      disabled={!!busyKey}
                      onClick={() => void markAllUnread()}
                    >
                      Đọc tất cả
                    </button>
                  )}
                  <Button
                    size="small"
                    icon={<ReloadOutlined aria-hidden="true" />}
                    loading={loading}
                    disabled={!!busyKey}
                    onClick={() => void load()}
                  >
                    Cập nhật
                  </Button>
                </div>
              </div>

              <div className={styles.headerSubRow}>
                <span className={styles.unreadSummary}>
                  {inbox
                    ? `${inbox.unread} nhóm chưa đọc`
                    : "Thông báo của bạn"}
                </span>

                {allItems.length > 0 && (
                  <div className={styles.filterTabs} role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={filterMode === "all"}
                      className={
                        styles.filterTab +
                        (filterMode === "all" ? " " + styles.filterTabActive : "")
                      }
                      onClick={() => setFilterMode("all")}
                    >
                      Tất cả ({allItems.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={filterMode === "unread"}
                      className={
                        styles.filterTab +
                        (filterMode === "unread"
                          ? " " + styles.filterTabActive
                          : "")
                      }
                      onClick={() => setFilterMode("unread")}
                    >
                      Chưa đọc ({inbox?.unread || 0})
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Thanh điều khiển Thông báo nổi trên trình duyệt Chrome gọn 1 dòng */}
            <div className={styles.browserPushBar}>
              <div className={styles.browserPushLeft}>
                <span
                  className={[
                    styles.liveDot,
                    permission === "granted" && desktopEnabled
                      ? styles.liveDotOn
                      : permission === "denied"
                        ? styles.liveDotBlocked
                        : styles.liveDotOff,
                  ].join(" ")}
                />
                <DesktopOutlined style={{ color: "#0b3d91" }} />
                <span>
                  {permission === "granted"
                    ? desktopEnabled
                      ? fcmEnabled
                        ? "Thông báo nổi Chrome (FCM)"
                        : "Thông báo nổi trên trình duyệt"
                      : "Thông báo nổi đang tạm tắt"
                    : permission === "denied"
                      ? "Trình duyệt đang chặn thông báo"
                      : permission === "unsupported"
                        ? "Trình duyệt không hỗ trợ thông báo nổi"
                        : "Nhận thông báo nổi trên Chrome"}
                </span>
              </div>

              <div className={styles.browserPushRight}>
                {permission === "default" && (
                  <Button
                    size="small"
                    type="primary"
                    icon={<BellOutlined />}
                    onClick={() => void handleEnableDesktop()}
                  >
                    Bật ngay
                  </Button>
                )}
                {permission === "granted" && (
                  <>
                    {desktopEnabled && (
                      <button
                        type="button"
                        className={styles.inlineTextBtn}
                        onClick={handleTestDesktop}
                        title="Hiển thị thử thông báo nổi trên trình duyệt"
                      >
                        <SendOutlined style={{ marginRight: 3 }} />
                        Gửi thử
                      </button>
                    )}
                    <Switch
                      size="small"
                      checked={desktopEnabled}
                      onChange={handleToggleDesktop}
                    />
                  </>
                )}
              </div>
            </div>

            {/* Danh sách thông báo sổ xuống */}
            <div className={styles.feedScroll}>
              {error && (
                <Alert
                  type="warning"
                  showIcon
                  title="Chưa cập nhật được thông báo"
                  description={error}
                  style={{ marginBottom: 4 }}
                />
              )}

              {!inbox && loading && (
                <Spin tip="Đang tải thông báo">
                  <div style={{ minHeight: 96 }} />
                </Spin>
              )}

              {inbox && displayedItems.length === 0 && !error && (
                <div className={styles.emptyBox}>
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                      filterMode === "unread" && allItems.length > 0
                        ? "Bạn đã xem hết tất cả thông báo"
                        : roleMeta.emptyText
                    }
                  />
                </div>
              )}

              {displayedItems.map((item) => {
                const iconTone = item.read
                  ? styles.feedIconRead
                  : item.severity === "error"
                    ? styles.feedIconError
                    : item.severity === "warning"
                      ? styles.feedIconWarning
                      : styles.feedIconInfo;

                const badgeTone = item.read
                  ? styles.statusBadgeRead
                  : item.severity === "error"
                    ? styles.statusBadgeUnreadErr
                    : item.severity === "warning"
                      ? styles.statusBadgeUnreadWarn
                      : styles.statusBadgeUnreadInfo;

                const rowClass = [
                  styles.feedItem,
                  !item.read ? styles.feedItemUnread : "",
                  item.severity === "error" ? styles.feedItemError : "",
                  item.severity === "warning" ? styles.feedItemWarning : "",
                ]
                  .filter(Boolean)
                  .join(" ");

                return (
                  <div key={item.key} className={rowClass}>
                    <div className={`${styles.feedIconWrap} ${iconTone}`}>
                      {notificationIcon(item.key)}
                    </div>

                    <div className={styles.feedContent}>
                      <div className={styles.feedTopMeta}>
                        <span className={`${styles.statusBadge} ${badgeTone}`}>
                          {item.read ? "Đã đọc" : "Chưa đọc"}
                        </span>
                        <span className={styles.countChip}>
                          {item.count} {formatUnit(item.key)}
                        </span>
                      </div>

                      <p
                        className={
                          styles.feedTitle +
                          (item.read ? " " + styles.feedTitleRead : "")
                        }
                      >
                        {item.title}
                      </p>

                      <p className={styles.feedDesc}>
                        {notificationMessage(item)}
                      </p>

                      <div className={styles.feedActions}>
                        <Button
                          size="small"
                          type={item.read ? "default" : "primary"}
                          loading={busyKey === item.key}
                          disabled={!!busyKey && busyKey !== item.key}
                          onClick={() => void read(item, true)}
                        >
                          Xem công việc
                        </Button>
                        {!item.read && (
                          <Button
                            size="small"
                            type="text"
                            disabled={!!busyKey}
                            onClick={() => void read(item)}
                          >
                            Đánh dấu đã đọc
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {allItems.length > 0 && (
              <div className={styles.dropdownFooter}>
                <span>Tự động đồng bộ theo trạng thái xử lý thực tế</span>
                {inbox?.totalTasks ? (
                  <span>Tổng {inbox.totalTasks} mục đang mở</span>
                ) : null}
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
