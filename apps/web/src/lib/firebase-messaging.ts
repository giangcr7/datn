import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  deleteToken,
  getMessaging,
  getToken,
  isSupported,
  onMessage,
  type MessagePayload,
  type Messaging,
} from "firebase/messaging";

const TOKEN_STORAGE_KEY = "diplomachain.fcm.token";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export function isFcmConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.messagingSenderId &&
    firebaseConfig.appId &&
    process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
  );
}

async function supported() {
  if (typeof window === "undefined" || !isFcmConfigured()) return false;
  try {
    return await isSupported();
  } catch {
    return false;
  }
}

async function getClient(): Promise<Messaging | null> {
  if (!(await supported())) return null;
  const registration = await navigator.serviceWorker.register(
    "/firebase-messaging-sw.js",
    { scope: "/" },
  );
  const app: FirebaseApp = getApps().length
    ? getApp()
    : initializeApp(firebaseConfig);
  const messaging = getMessaging(app);
  await navigator.serviceWorker.ready;
  // Keep the registration alive for browsers that resolve ready to an older worker.
  if (!registration.active) await navigator.serviceWorker.ready;
  return messaging;
}

export async function registerFcmPush(): Promise<string | null> {
  const messaging = await getClient();
  if (!messaging) return null;
  const token = await getToken(messaging, {
    vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
    serviceWorkerRegistration: await navigator.serviceWorker.ready,
  });
  if (!token) return null;
  window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  return token;
}

export async function unregisterFcmPush(): Promise<string | null> {
  const oldToken = window.localStorage.getItem(TOKEN_STORAGE_KEY);
  const messaging = await getClient();
  if (messaging) await deleteToken(messaging).catch(() => undefined);
  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  return oldToken;
}

export async function listenToFcmMessages(
  callback: (payload: MessagePayload) => void,
): Promise<() => void> {
  const messaging = await getClient();
  return messaging ? onMessage(messaging, callback) : () => undefined;
}
