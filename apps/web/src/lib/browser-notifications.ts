export type BrowserNotificationPermission =
  | "granted"
  | "denied"
  | "default"
  | "unsupported";

export interface DesktopNotificationPayload {
  key: string;
  title: string;
  body: string;
  href: string;
  severity: "info" | "warning" | "error";
  fingerprint: string;
  actionLabel?: string;
}

const ENABLED_STORAGE_KEY = "diplomachain.desktop_notifications.enabled";
const SEEN_STORAGE_KEY = "diplomachain.desktop_notifications.seen";
const PROMPT_DISMISSED_KEY = "diplomachain.desktop_notifications.prompt_dismissed";
const MAX_SEEN_ENTRIES = 80;

const activeWindowNotifications = new Map<string, Notification>();
let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null =
  null;

export function getBrowserNotificationPermission(): BrowserNotificationPermission {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return window.Notification.permission;
}

export function isDesktopNotificationsEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(ENABLED_STORAGE_KEY);
    if (raw === null) {
      return getBrowserNotificationPermission() === "granted";
    }
    return raw === "true";
  } catch {
    return false;
  }
}

export function setDesktopNotificationsEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ENABLED_STORAGE_KEY, String(enabled));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function isNotificationPromptDismissed(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.sessionStorage.getItem(PROMPT_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissNotificationPrompt(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(PROMPT_DISMISSED_KEY, "1");
  } catch {
    // Ignore storage errors
  }
}

export async function ensureNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (
    typeof window === "undefined" ||
    !("serviceWorker" in navigator) ||
    getBrowserNotificationPermission() !== "granted"
  ) {
    return null;
  }
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register("/firebase-messaging-sw.js", { scope: "/" })
      .then(async (reg) => {
        try {
          return (await navigator.serviceWorker.ready) || reg;
        } catch {
          return reg;
        }
      })
      .catch(() => null);
  }
  return swRegistrationPromise;
}

export function listenToServiceWorkerNavigation(
  onNavigate: (href: string) => void,
): () => void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return () => undefined;
  }
  const handler = (event: MessageEvent) => {
    const data = event.data;
    if (
      data &&
      typeof data === "object" &&
      data.type === "TLU_NOTIFICATION_NAVIGATE" &&
      typeof data.href === "string"
    ) {
      onNavigate(data.href);
    }
  };
  navigator.serviceWorker.addEventListener("message", handler);
  return () => {
    navigator.serviceWorker.removeEventListener("message", handler);
  };
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermission> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  try {
    const permission = await window.Notification.requestPermission();
    if (permission === "granted") {
      setDesktopNotificationsEnabled(true);
      void ensureNotificationServiceWorker();
    }
    return permission;
  } catch {
    return getBrowserNotificationPermission();
  }
}

function readSeenFingerprints(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(SEEN_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeSeenFingerprints(map: Record<string, string>): void {
  if (typeof window === "undefined") return;
  try {
    const entries = Object.entries(map).slice(-MAX_SEEN_ENTRIES);
    window.localStorage.setItem(
      SEEN_STORAGE_KEY,
      JSON.stringify(Object.fromEntries(entries)),
    );
  } catch {
    // Ignore storage errors
  }
}

export function markNotificationNotified(
  key: string,
  fingerprint: string,
): void {
  const seen = readSeenFingerprints();
  seen[key] = fingerprint;
  writeSeenFingerprints(seen);
}

export function hasNotificationBeenNotified(
  key: string,
  fingerprint: string,
): boolean {
  const seen = readSeenFingerprints();
  return seen[key] === fingerprint;
}

function showWindowFallbackNotification(
  payload: DesktopNotificationPayload,
  onNavigate?: (href: string) => void,
): boolean {
  try {
    const tag = `tlu-vanbang-${payload.key}`;
    const options: NotificationOptions & { renotify?: boolean } = {
      body: payload.body,
      icon: "/logo-tlu.png",
      badge: "/logo-tlu.png",
      tag,
      renotify: true,
      requireInteraction: payload.severity === "error",
    };
    const notification = new window.Notification(payload.title, options);
    activeWindowNotifications.set(tag, notification);
    notification.onclick = () => {
      window.focus();
      notification.close();
      activeWindowNotifications.delete(tag);
      if (onNavigate && payload.href) {
        onNavigate(payload.href);
      }
    };
    notification.onclose = () => {
      activeWindowNotifications.delete(tag);
    };
    return true;
  } catch {
    return false;
  }
}

export function showBrowserNotification(
  payload: DesktopNotificationPayload,
  onNavigate?: (href: string) => void,
): boolean {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return false;
  }
  if (window.Notification.permission !== "granted") {
    return false;
  }

  const tag = `tlu-vanbang-${payload.key}`;
  if ("serviceWorker" in navigator) {
    void ensureNotificationServiceWorker().then((registration) => {
      if (registration && typeof registration.showNotification === "function") {
        const swOptions: NotificationOptions & {
          renotify?: boolean;
          actions?: Array<{ action: string; title: string }>;
        } = {
          body: payload.body,
          icon: "/logo-tlu.png",
          badge: "/logo-tlu.png",
          tag,
          renotify: true,
          requireInteraction: payload.severity === "error",
          actions: [
            {
              action: "open",
              title: payload.actionLabel || "Mở xem ngay",
            },
          ],
          data: { href: payload.href },
        };
        registration.showNotification(payload.title, swOptions).catch(() => {
          showWindowFallbackNotification(payload, onNavigate);
        });
      } else {
        showWindowFallbackNotification(payload, onNavigate);
      }
    });
    return true;
  }

  return showWindowFallbackNotification(payload, onNavigate);
}
