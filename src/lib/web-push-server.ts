import type * as WebPushModule from 'web-push';
import { getRepository } from '@/lib/db';
import { decryptSecret, encryptSecret } from '@/lib/pin-cipher';
import type { UserRole, WebPushVapidConfig } from '@/types/snapfix';

async function loadWebPush(): Promise<typeof WebPushModule> {
  const mod = await import('web-push');
  const candidate = (mod as unknown as { default?: typeof WebPushModule }).default;
  if (candidate && typeof candidate.generateVAPIDKeys === 'function') {
    return candidate;
  }
  return mod as unknown as typeof WebPushModule;
}

export interface PushNotificationPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  orderNumber?: string;
  kind?: 'NEW_QUOTE' | 'NEW_ORDER' | 'QUOTE_ACCEPTED' | 'FULFILLMENT_CONFIRMED' | 'TEST';
}

interface ResolvedVapidDetails {
  publicKey: string;
  privateKey: string;
  subject: string;
}

const vapidGlobal = globalThis as unknown as {
  __universsolderVapidPromise?: Promise<ResolvedVapidDetails> | null;
};

function resolveVapidSubject(marketingEmail?: string | null): string {
  const envSubject = process.env.VAPID_SUBJECT?.trim();
  if (envSubject && (envSubject.startsWith('mailto:') || envSubject.startsWith('https://'))) {
    return envSubject;
  }
  const email = marketingEmail?.trim().toLowerCase();
  if (email && email.includes('@')) {
    return `mailto:${email}`;
  }
  return 'mailto:soporte@universsolder.com';
}

/**
 * Obtiene o genera y persiste de forma automática el par de llaves VAPID en Firestore/local
 * para que las notificaciones Web Push en segundo plano funcionen de inmediato en local y Vercel
 * sin requerir configuración manual previa.
 */
async function resolveVapidDetails(): Promise<ResolvedVapidDetails> {
  const envPublic =
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ||
    process.env.VAPID_PUBLIC_KEY?.trim();
  const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim();

  if (envPublic && envPrivate) {
    return {
      publicKey: envPublic,
      privateKey: envPrivate,
      subject: resolveVapidSubject(process.env.SMTP_USER),
    };
  }

  if (!vapidGlobal.__universsolderVapidPromise) {
    vapidGlobal.__universsolderVapidPromise = (async () => {
      const repo = await getRepository();
      const existing = await repo.getWebPushVapidConfig();
      if (existing) {
        const decryptedPrivate = decryptSecret(existing.privateKeyEncrypted);
        if (decryptedPrivate) {
          return {
            publicKey: existing.publicKey,
            privateKey: decryptedPrivate,
            subject: existing.subject || 'mailto:soporte@universsolder.com',
          };
        }
      }

      const [marketingCfg, webpush] = await Promise.all([
        repo.getMarketingEmailConfig().catch(() => null),
        loadWebPush(),
      ]);
      const generated = webpush.generateVAPIDKeys();
      const subject = resolveVapidSubject(marketingCfg?.marketingEmail);
      const toStore: WebPushVapidConfig = {
        publicKey: generated.publicKey,
        privateKeyEncrypted: encryptSecret(generated.privateKey),
        subject,
        createdAt: new Date().toISOString(),
      };
      await repo.saveWebPushVapidConfig(toStore);
      return {
        publicKey: generated.publicKey,
        privateKey: generated.privateKey,
        subject,
      };
    })().catch((err) => {
      vapidGlobal.__universsolderVapidPromise = null;
      throw err;
    });
  }

  return vapidGlobal.__universsolderVapidPromise;
}

export async function getPublicVapidKey(): Promise<string> {
  const details = await resolveVapidDetails();
  return details.publicKey;
}

export async function sendBackgroundPushToStaff(
  payload: PushNotificationPayload,
  options?: { targetUserId?: string; roles?: UserRole[] }
): Promise<{ total: number; sent: number; failed: number; pruned: number }> {
  try {
    const [vapid, repo] = await Promise.all([resolveVapidDetails(), getRepository()]);
    const subscriptions = await repo.listPushSubscriptions({
      roles: options?.roles ?? ['MASTER_ADMIN', 'TECHNICIAN', 'ADMIN'],
      userId: options?.targetUserId,
    });

    if (subscriptions.length === 0) {
      return { total: 0, sent: 0, failed: 0, pruned: 0 };
    }

    const webpush = await loadWebPush();
    webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

    const bodyJson = JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: payload.url || '/admin',
      tag: payload.tag || `universsolder-${payload.orderNumber || Date.now()}`,
      orderNumber: payload.orderNumber,
      kind: payload.kind,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      timestamp: Date.now(),
    });

    let sent = 0;
    let failed = 0;
    let pruned = 0;

    await Promise.allSettled(
      subscriptions.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.keys.p256dh,
                auth: sub.keys.auth,
              },
            },
            bodyJson,
            {
              TTL: 60 * 60 * 12,
              urgency: 'high',
            }
          );
          sent += 1;
        } catch (err: unknown) {
          failed += 1;
          const statusCode = (err as { statusCode?: number })?.statusCode;
          // Elimina suscripciones vencidas o revocadas por el sistema operativo / navegador
          if (statusCode === 404 || statusCode === 410) {
            pruned += 1;
            await repo.deletePushSubscription(sub.endpoint).catch(() => false);
          } else {
            console.warn('[WebPush] Error enviando push a dispositivo:', statusCode, err);
          }
        }
      })
    );

    return { total: subscriptions.length, sent, failed, pruned };
  } catch (error) {
    console.error('[sendBackgroundPushToStaff]', error);
    return { total: 0, sent: 0, failed: 1, pruned: 0 };
  }
}
