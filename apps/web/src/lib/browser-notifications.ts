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
}

const ENABLED_STORAGE_KEY = "diplomachain.desktop_notifications.enabled";
const SEEN_STORAGE_KEY = "diplomachain.desktop_notifications.seen";
const MAX_SEEN_ENTRIES = 60;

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

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermission> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  try {
    const permission = await window.Notification.requestPermission();
    if (permission === "granted") {
      setDesktopNotificationsEnabled(true);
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
  try {
    const notification = new window.Notification(payload.title, {
      body: payload.body,
      icon: "/logo-tlu.png",
      badge: "/logo-tlu.png",
      tag: `diplomachain-${payload.key}`,
      requireInteraction: payload.severity === "error",
    });
    notification.onclick = () => {
      window.focus();
      notification.close();
      if (onNavigate && payload.href) {
        onNavigate(payload.href);
      }
    };
    return true;
  } catch {
    return false;
  }
}
