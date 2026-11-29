import { Injectable, Logger } from '@nestjs/common';
import { App, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging, Messaging } from 'firebase-admin/messaging';

export type FcmPushPayload = {
  title: string;
  body: string;
  href: string;
  key: string;
  severity: 'info' | 'warning' | 'error';
  fingerprint: string;
};

@Injectable()
export class FcmService {
  private readonly logger = new Logger(FcmService.name);
  private app?: App;
  private messaging?: Messaging;
  private unavailableLogged = false;

  isConfigured() {
    if (process.env.FCM_ENABLED !== 'true') return false;
    return Boolean(
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() ||
      (process.env.FIREBASE_PROJECT_ID?.trim() &&
        process.env.FIREBASE_CLIENT_EMAIL?.trim() &&
        process.env.FIREBASE_PRIVATE_KEY?.trim()),
    );
  }

  async send(token: string, payload: FcmPushPayload) {
    const messaging = this.getMessaging();
    const webUrl = new URL(
      payload.href || '/',
      (process.env.WEB_URL || 'http://localhost:3000').replace(/\/$/, ''),
    ).toString();
    return messaging.send({
      token,
      data: {
        title: payload.title,
        body: payload.body,
        href: webUrl,
        key: payload.key,
        severity: payload.severity,
        fingerprint: payload.fingerprint,
      },
      webpush: {
        fcmOptions: { link: webUrl },
      },
    });
  }

  isInvalidTokenError(error: unknown) {
    const code = String((error as { code?: unknown })?.code || '');
    return [
      'messaging/registration-token-not-registered',
      'messaging/invalid-registration-token',
    ].includes(code);
  }

  private getMessaging() {
    if (!this.isConfigured()) {
      throw new Error('FCM is not configured');
    }
    if (this.messaging) return this.messaging;
    try {
      this.app =
        getApps()[0] || initializeApp({ credential: cert(this.credentials()) });
      this.messaging = getMessaging(this.app);
      return this.messaging;
    } catch (error) {
      if (!this.unavailableLogged) {
        this.unavailableLogged = true;
        this.logger.error(
          `FCM initialization failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      }
      throw new Error('FCM initialization failed');
    }
  }

  private credentials() {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
    if (raw) {
      const serviceAccount = JSON.parse(raw) as {
        project_id?: string;
        client_email?: string;
        private_key?: string;
      };
      if (
        !serviceAccount.project_id ||
        !serviceAccount.client_email ||
        !serviceAccount.private_key
      )
        throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is incomplete');
      return {
        projectId: serviceAccount.project_id,
        clientEmail: serviceAccount.client_email,
        privateKey: serviceAccount.private_key.replace(/\\n/g, '\n'),
      };
    }
    const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
    const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim();
    if (!projectId || !clientEmail || !privateKey)
      throw new Error('Firebase service account environment is incomplete');
    return {
      projectId,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, '\n'),
    };
  }
}
