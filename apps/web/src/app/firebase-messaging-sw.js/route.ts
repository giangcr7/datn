const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "",
};

export function GET() {
  const body = `
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

const firebaseConfig = ${JSON.stringify(config)};
if (firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.messagingSenderId && firebaseConfig.appId) {
  try {
    importScripts("https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js");
    importScripts("https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js");
    firebase.initializeApp(firebaseConfig);
    const messaging = firebase.messaging();
    messaging.onBackgroundMessage((payload) => {
      const data = payload.data || {};
      const notification = payload.notification || {};
      const title = notification.title || data.title || "Trường ĐH Thủy Lợi · Cổng Văn bằng";
      const body = notification.body || data.body || "Bạn có thông báo công việc mới cần theo dõi.";
      self.registration.showNotification(title, {
        body,
        icon: "/logo-tlu.png",
        badge: "/logo-tlu.png",
        tag: "tlu-vanbang-" + (data.key || "notification"),
        renotify: true,
        requireInteraction: data.severity === "error",
        actions: [{ action: "open", title: "Mở xem ngay" }],
        data: { href: data.href || "/dashboard" }
      });
    });
  } catch (err) {
    // Offline or restricted network environment; local Service Worker notifications remain active.
  }
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const href = (event.notification.data && event.notification.data.href) || "/";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ("focus" in client) {
          client.postMessage({ type: "TLU_NOTIFICATION_NAVIGATE", href });
          if ("navigate" in client && client.url.indexOf(self.location.origin) === 0) {
            return client.focus();
          }
          return client.focus();
        }
      }
      return clients.openWindow(href);
    })
  );
});
`;
  return new Response(body, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-store",
      "Service-Worker-Allowed": "/",
    },
  });
}
