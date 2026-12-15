"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Alert,
  Badge,
  Button,
  Card,
  Drawer,
  Empty,
  Space,
  Spin,
  Switch,
  Tag,
  Typography,
  message,
} from "antd";
import {
  BellOutlined,
  CloseOutlined,
  DesktopOutlined,
  ReloadOutlined,
  SendOutlined,
} from "@ant-design/icons";
import { workdeskFetch } from "@/lib/change-requests";
import {
  getBrowserNotificationPermission,
  hasNotificationBeenNotified,
  isDesktopNotificationsEnabled,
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
  items: WorkNotification[];
  unread: number;
  totalTasks: number;
  generatedAt: string;
}

function formatUnit(key: string): string {
  if (key.startsWith("blockchain-")) return "giao dịch";
  if (key === "anomalies-high") return "cảnh báo rủi ro";
  if (key === "student-share-viewed") return "lượt xem";
  if (key.startsWith("student-") || key === "requests") return "yêu cầu";
  return "hồ sơ";
}

function notificationMessage(item: WorkNotification): string {
  return `Hiện có ${item.count} ${formatUnit(item.key)} cần xử lý. Bấm để mở ngay.`;
}

export default function NotificationBell({
  inverse = false,
}: {
  inverse?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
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
  const sequence = useRef(0);
  const marking = useRef(false);
  const loadRef = useRef<(() => Promise<void>) | null>(null);
  const toastSeen = useRef(new Set<string>());
  const toastTimers = useRef(new Map<string, number>());

  const enqueueToast = useCallback((item: WorkNotification) => {
    const id = `${item.key}:${item.fingerprint}`;
    if (toastSeen.current.has(id)) return;
    toastSeen.current.add(id);
    const previousTimer = toastTimers.current.get(item.key);
    if (previousTimer) window.clearTimeout(previousTimer);
    setToasts((current) => [item, ...current.filter((entry) => entry.key !== item.key)].slice(0, 3));
    const timer = window.setTimeout(() => {
      setToasts((current) => current.filter((entry) => entry.key !== item.key));
      toastTimers.current.delete(item.key);
    }, 8000);
    toastTimers.current.set(item.key, timer);
  }, []);

  const dismissToast = useCallback((item: WorkNotification) => {
    setToasts((current) => current.filter((entry) => entry.key !== item.key));
  }, []);

  useEffect(() => {
    const currentPermission = getBrowserNotificationPermission();
    setPermission(currentPermission);
    setDesktopEnabled(isDesktopNotificationsEnabled());
    setPromptOpen(currentPermission === "default");
  }, []);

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
          data.href || "/dashboard",
          window.location.origin,
        );
        const href = `${target.pathname}${target.search}${target.hash}`;
        enqueueToast({
          key,
          title: data.title || payload.notification?.title || "DiplomaChain",
          count: 1,
          fingerprint,
          href,
          read: false,
          severity:
            data.severity === "error" || data.severity === "warning"
              ? data.severity
              : "info",
        });
        showBrowserNotification(
          {
            key,
            title: data.title || payload.notification?.title || "DiplomaChain",
            body:
              data.body || payload.notification?.body || "Bạn có thông báo mới",
            href,
            severity:
              data.severity === "error" || data.severity === "warning"
                ? data.severity
                : "info",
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
  }, [desktopEnabled, enqueueToast, permission, router, syncFcmToken]);

  const dispatchDesktopAlerts = useCallback(
    (items: WorkNotification[]) => {
      const unreadForToast = items.filter(
        (item) => !item.read && !toastSeen.current.has(`${item.key}:${item.fingerprint}`),
      );
      unreadForToast.forEach(enqueueToast);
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
      unreadNew.forEach(enqueueToast);

      // Avoid flooding the OS notification center if many groups change at once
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
            title: `DiplomaChain · ${unreadNew.length} nhóm thông báo mới`,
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
                : `DiplomaChain · ${item.title}`,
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
    [enqueueToast, router],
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
        dispatchDesktopAlerts(data.items);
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
    void load();
    // Poll every 30s even when tab is in background so Chrome desktop notifications fire promptly
    const timer = window.setInterval(() => {
      void load();
    }, 30000);
    const onFocus = () => {
      setPermission(getBrowserNotificationPermission());
      void load();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      invalidate();
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      const timers = toastTimers.current;
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, [load, invalidate]);

  async function handleEnableDesktop() {
    const nextPermission = await requestBrowserNotificationPermission();
    setPermission(nextPermission);
    setPromptOpen(false);
    if (nextPermission === "granted") {
      setDesktopEnabled(true);
      setDesktopNotificationsEnabled(true);
      const pushReady = await syncFcmToken(true);
      if (isFcmConfigured() && !pushReady) {
        message.warning(
          "Đã bật thông báo trình duyệt nhưng chưa đăng ký được FCM. Kiểm tra cấu hình Firebase Web.",
        );
      }
      message.success("Đã bật thông báo nổi trên trình duyệt Chrome");
      showBrowserNotification(
        {
          key: "welcome",
          title: "DiplomaChain · Đã bật thông báo trình duyệt",
          body: "Hệ thống sẽ tự động hiển thị thông báo nổi khi có cảnh báo bất thường, lỗi blockchain hoặc hồ sơ cần xử lý.",
          href: "/dashboard",
          severity: "info",
          fingerprint: "welcome",
        },
        (href) => router.push(href),
      );
    } else if (nextPermission === "denied") {
      message.warning(
        "Trình duyệt đã chặn thông báo. Hãy cấp lại quyền trong cài đặt trang web của Chrome.",
      );
    }
  }

  async function handleToggleDesktop(checked: boolean) {
    setDesktopEnabled(checked);
    setDesktopNotificationsEnabled(checked);
    if (checked) await syncFcmToken(true);
    else {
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
    const ok = showBrowserNotification(
      {
        key: "test-" + Date.now(),
        title: "DiplomaChain · Kiểm tra thông báo trình duyệt",
        body: inbox?.unread
          ? `Bạn hiện có ${inbox.unread} nhóm thông báo chưa đọc (${inbox.totalTasks} mục). Bấm để xem chi tiết.`
          : "Thông báo nổi trên Chrome đang hoạt động bình thường.",
        href: inbox?.items.find((i) => !i.read)?.href || "/anomalies",
        severity: "info",
        fingerprint: "test",
      },
      (href) => {
        setOpen(false);
        router.push(href);
      },
    );
    if (!ok) {
      message.warning(
        "Chưa thể hiển thị thông báo. Hãy kiểm tra quyền thông báo của trình duyệt.",
      );
    }
  }

  async function read(item: WorkNotification, navigate = false) {
    if (marking.current) return;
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

  return (
    <>
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-5 right-5 z-[1100] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-3"
      >
        {toasts.map((item) => (
          <Card
            key={`${item.key}:${item.fingerprint}`}
            size="small"
            className="pointer-events-auto border-0 shadow-2xl"
            styles={{ body: { padding: 0 } }}
          >
            <div className="flex items-start gap-3 p-4">
              <span
                className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
                  item.severity === "error"
                    ? "bg-red-500"
                    : item.severity === "warning"
                      ? "bg-amber-500"
                      : "bg-blue-500"
                }`}
              />
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => {
                  dismissToast(item);
                  void read(item, true);
                }}
              >
                <Typography.Text strong className="block">
                  {item.title}
                </Typography.Text>
                <Typography.Text type="secondary" className="block text-sm">
                  {notificationMessage(item)}
                </Typography.Text>
              </button>
              <Button
                type="text"
                size="small"
                aria-label="Đóng thông báo"
                icon={<CloseOutlined />}
                onClick={() => dismissToast(item)}
              />
            </div>
          </Card>
        ))}
      </div>
      {promptOpen && (
        <div className="fixed right-5 bottom-5 z-[1200] w-[min(420px,calc(100vw-2rem))]">
          <Card size="small" className="shadow-2xl">
            <Space direction="vertical" size={12} style={{ width: "100%" }}>
              <Space style={{ width: "100%", justifyContent: "space-between" }} align="start">
                <Typography.Text strong>
                  Bật thông báo Chrome
                </Typography.Text>
                <Button
                  type="text"
                  size="small"
                  aria-label="Để sau"
                  icon={<CloseOutlined />}
                  onClick={() => setPromptOpen(false)}
                />
              </Space>
              <Typography.Text>
                DiplomaChain sẽ gửi thông báo khi có hồ sơ cần duyệt, yêu cầu cần xử lý, cảnh báo bất thường hoặc lỗi blockchain. Bấm Cho phép trong hộp thoại của Chrome để nhận thông báo.
              </Typography.Text>
              <Space wrap>
                <Button type="primary" icon={<BellOutlined />} onClick={() => void handleEnableDesktop()}>
                  Bật thông báo
                </Button>
                <Button onClick={() => setPromptOpen(false)}>Để sau</Button>
              </Space>
            </Space>
          </Card>
        </div>
      )}
      <Badge
        count={inbox?.unread || 0}
        size="small"
        offset={[-4, 4]}
        dot={!!error}
      >
        <Button
          type="text"
          aria-label="Thông báo công việc"
          title={error ? "Không tải được thông báo" : "Thông báo công việc"}
          icon={<BellOutlined aria-hidden="true" style={{ fontSize: 21 }} />}
          style={{
            color: inverse ? "#ffffff" : "var(--school-primary)",
            minWidth: 40,
          }}
          onClick={() => {
            setOpen(true);
            setPermission(getBrowserNotificationPermission());
            void load();
          }}
        />
      </Badge>
      <Drawer
        title="Thông báo công việc"
        open={open}
        onClose={() => setOpen(false)}
        size="min(480px, 100vw)"
      >
        <Card size="small" style={{ marginBottom: 16, background: "#f8fafc" }}>
          <Space direction="vertical" size={8} style={{ width: "100%" }}>
            <Space
              style={{ width: "100%", justifyContent: "space-between" }}
              wrap
            >
              <Space size={6}>
                <DesktopOutlined style={{ color: "var(--school-primary)" }} />
                <Typography.Text strong style={{ fontSize: 13 }}>
                  Thông báo nổi trên trình duyệt (Chrome)
                </Typography.Text>
              </Space>
              {permission === "granted" && (
                <Switch
                  size="small"
                  checked={desktopEnabled}
                  onChange={handleToggleDesktop}
                  checkedChildren="Bật"
                  unCheckedChildren="Tắt"
                />
              )}
            </Space>
            {permission === "default" && (
              <Space direction="vertical" size={6} style={{ width: "100%" }}>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  Bật để nhận thông báo nổi ngay trên góc màn hình Chrome khi có
                  cảnh báo bất thường, lỗi blockchain hoặc hồ sơ mới (kể cả khi
                  đang mở tab khác).
                </Typography.Text>
                <Button
                  size="small"
                  type="primary"
                  icon={<BellOutlined />}
                  onClick={() => void handleEnableDesktop()}
                >
                  Bật thông báo trình duyệt
                </Button>
              </Space>
            )}
            {permission === "granted" && (
              <Space wrap size={8}>
                <Tag color={desktopEnabled ? "green" : "default"}>
                  {desktopEnabled
                    ? fcmEnabled
                      ? "FCM đang hoạt động"
                      : "Đang hoạt động"
                    : "Đang tạm tắt"}
                </Tag>
                <Button
                  size="small"
                  icon={<SendOutlined />}
                  disabled={!desktopEnabled}
                  onClick={handleTestDesktop}
                >
                  Gửi thông báo thử
                </Button>
              </Space>
            )}
            {permission === "denied" && (
              <Typography.Text type="danger" style={{ fontSize: 12 }}>
                Trình duyệt đang chặn thông báo. Hãy bấm biểu tượng cài đặt bên
                trái thanh địa chỉ Chrome → cho phép mục &ldquo;Thông báo&rdquo;
                rồi tải lại trang.
              </Typography.Text>
            )}
            {permission === "unsupported" && (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Trình duyệt hiện tại không hỗ trợ Web Notifications API.
              </Typography.Text>
            )}
          </Space>
        </Card>

        <Space
          style={{
            width: "100%",
            justifyContent: "space-between",
            marginBottom: 16,
          }}
        >
          <Typography.Text>
            {inbox ? inbox.unread + " nhóm chưa đọc" : "Thông báo của bạn"}
          </Typography.Text>
          <Button
            icon={<ReloadOutlined aria-hidden="true" />}
            loading={loading}
            disabled={!!busyKey}
            onClick={() => void load()}
          >
            Cập nhật
          </Button>
        </Space>
        {error && (
          <Alert
            type="warning"
            showIcon
            title="Chưa cập nhật được thông báo"
            description={error}
            style={{ marginBottom: 16 }}
          />
        )}
        {!inbox && loading && (
          <Spin tip="Đang tải thông báo">
            <div style={{ minHeight: 100 }} />
          </Spin>
        )}
        {inbox && inbox.items.length === 0 && !error && (
          <Empty description="Chưa có công việc cần thông báo" />
        )}
        {inbox?.items.map((item) => (
          <Card
            key={item.key}
            size="small"
            style={{
              marginBottom: 12,
              borderInlineStart:
                "3px solid " +
                (item.read
                  ? "#cbd5e1"
                  : item.severity === "error"
                    ? "#b42318"
                    : "var(--school-gold)"),
            }}
          >
            <Space direction="vertical" size={10} style={{ width: "100%" }}>
              <Space wrap>
                <Tag
                  color={
                    item.read
                      ? "default"
                      : item.severity === "error"
                        ? "red"
                        : "blue"
                  }
                >
                  {item.read ? "Đã đọc" : "Chưa đọc"}
                </Tag>
                <Typography.Text strong>{item.title}</Typography.Text>
              </Space>
              <Typography.Text type="secondary">
                {item.count} {formatUnit(item.key)}
              </Typography.Text>
              <Typography.Text>{notificationMessage(item)}</Typography.Text>
              <Space wrap>
                <Button
                  size="small"
                  type="primary"
                  loading={busyKey === item.key}
                  disabled={!!busyKey && busyKey !== item.key}
                  onClick={() => void read(item, true)}
                >
                  Xem công việc
                </Button>
                {!item.read && (
                  <Button
                    size="small"
                    disabled={!!busyKey}
                    onClick={() => void read(item)}
                  >
                    Đánh dấu đã đọc
                  </Button>
                )}
              </Space>
            </Space>
          </Card>
        ))}
        {inbox && inbox.items.length > 0 && (
          <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
            Đánh dấu đã đọc không làm thay đổi trạng thái hồ sơ. Danh sách tự
            cập nhật theo tình trạng xử lý.
          </Typography.Paragraph>
        )}
      </Drawer>
    </>
  );
}
