import { decryptSecret } from '@/lib/pin-cipher';
import { formatWorkshopCityStateZip } from '@/lib/ups';
import { formatMaintenanceDate } from '@/lib/maintenance';
import type { ServerLocale } from '@/lib/i18n-server';
import type {
  MarketingEmailConfig,
  RepairOrder,
  WorkshopAddress,
} from '@/types/snapfix';

export interface MaintenanceEmailSendResult {
  ok: boolean;
  mode: 'SMTP' | 'PORTAL_QUEUED';
  fromEmail: string;
  mailtoUrl: string;
  error?: string;
}

function inferSmtpServer(email: string): {
  host: string;
  port: number;
  secure: boolean;
} | null {
  const domain = email.split('@')[1]?.toLowerCase().trim() || '';
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    return { host: 'smtp.gmail.com', port: 465, secure: true };
  }
  if (domain === 'outlook.com' || domain === 'hotmail.com' || domain === 'live.com') {
    return { host: 'smtp-mail.outlook.com', port: 587, secure: false };
  }
  if (domain === 'yahoo.com') {
    return { host: 'smtp.mail.yahoo.com', port: 465, secure: true };
  }
  if (domain === 'icloud.com' || domain === 'me.com') {
    return { host: 'smtp.mail.me.com', port: 587, secure: false };
  }
  return null;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function sendMaintenanceNotificationEmail(params: {
  order: RepairOrder;
  marketingConfig: MarketingEmailConfig;
  workshopAddress: WorkshopAddress;
  portalBaseUrl: string;
  locale: ServerLocale;
}): Promise<MaintenanceEmailSendResult> {
  const { order, marketingConfig, workshopAddress, portalBaseUrl, locale } = params;
  const fromEmail = marketingConfig.marketingEmail?.trim().toLowerCase() || '';
  const senderName =
    marketingConfig.senderName?.trim() || workshopAddress.facilityName || 'UniversSolder';

  const deviceName = `${order.device.brand} ${order.device.model}`.trim();
  const dueDateEs = formatMaintenanceDate(order.maintenanceAlert?.scheduledFor, 'es');
  const dueDateEn = formatMaintenanceDate(order.maintenanceAlert?.scheduledFor, 'en');
  const techNote = order.maintenanceAlert?.notes?.trim() || '';
  const portalUrl = `${portalBaseUrl.replace(/\/$/, '')}/client-access?maintenanceOrder=${encodeURIComponent(order.orderNumber)}`;

  const subject =
    locale === 'en'
      ? `General Maintenance Reminder · ${deviceName} (${order.orderNumber})`
      : `Aviso de Mantenimiento General · ${deviceName} (${order.orderNumber})`;

  const textBody =
    locale === 'en'
      ? [
          `Hello ${order.customerName},`,
          '',
          `Your device ${deviceName} (Order ${order.orderNumber}) is due for its recommended general maintenance (${dueDateEn}).`,
          techNote ? `Technician recommendation: ${techNote}` : '',
          '',
          `Open your Client Portal to sign in and book your maintenance appointment (or continue directly inside the UniversSolder app if installed):`,
          portalUrl,
          '',
          `${workshopAddress.facilityName}`,
          `${workshopAddress.streetAddress}, ${formatWorkshopCityStateZip(workshopAddress)}`,
          workshopAddress.phone ? `Phone: ${workshopAddress.phone}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      : [
          `Hola ${order.customerName},`,
          '',
          `Tu equipo ${deviceName} (Orden ${order.orderNumber}) requiere su mantenimiento general recomendado (${dueDateEs}).`,
          techNote ? `Recomendación técnica: ${techNote}` : '',
          '',
          `Abre el siguiente enlace para iniciar sesión en tu Portal de Clientes y agendar tu cita de mantenimiento (o continuar directamente en la app UniversSolder si ya la tienes instalada):`,
          portalUrl,
          '',
          `${workshopAddress.facilityName}`,
          `${workshopAddress.streetAddress}, ${formatWorkshopCityStateZip(workshopAddress)}`,
          workshopAddress.phone ? `Teléfono: ${workshopAddress.phone}` : '',
        ]
          .filter(Boolean)
          .join('\n');

  const mailtoUrl = `mailto:${encodeURIComponent(order.customerEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(textBody)}`;

  if (!fromEmail) {
    return {
      ok: false,
      mode: 'PORTAL_QUEUED',
      fromEmail: '',
      mailtoUrl,
      error:
        locale === 'en'
          ? 'Configure the Company Publicity Email in Master Admin before sending maintenance emails.'
          : 'Configura primero el Correo de Publicidad de la compañía en Admin Máster antes de enviar avisos.',
    };
  }

  const htmlBody = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:Inter,system-ui,-apple-system,sans-serif;color:#0f172a;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:20px;overflow:hidden;">
      <div style="background:#0f172a;padding:22px 24px;color:#ffffff;">
        <p style="margin:0;font-size:11px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#00d64f;">
          ${escapeHtml(senderName)}
        </p>
        <h1 style="margin:8px 0 0;font-size:20px;font-weight:900;line-height:1.25;">
          ${
            locale === 'en'
              ? 'Time for General Maintenance'
              : 'Es hora de tu Mantenimiento General'
          }
        </h1>
      </div>
      <div style="padding:24px;">
        <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">
          ${
            locale === 'en'
              ? `Hello <strong>${escapeHtml(order.customerName)}</strong>,`
              : `Hola <strong>${escapeHtml(order.customerName)}</strong>,`
          }
        </p>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">
          ${
            locale === 'en'
              ? `Your workshop technician scheduled a recommended general maintenance check for your <strong>${escapeHtml(deviceName)}</strong> (Order <code>${escapeHtml(order.orderNumber)}</code>), due <strong>${escapeHtml(dueDateEn)}</strong>.`
              : `Tu técnico del taller programó un mantenimiento general recomendado para tu <strong>${escapeHtml(deviceName)}</strong> (Orden <code>${escapeHtml(order.orderNumber)}</code>), con fecha sugerida <strong>${escapeHtml(dueDateEs)}</strong>.`
          }
        </p>
        ${
          techNote
            ? `<div style="margin:0 0 18px;padding:12px 14px;border-left:4px solid #00d64f;background:#f0fdf4;border-radius:10px;font-size:13px;color:#14532d;">
                <strong>${locale === 'en' ? 'Technician note:' : 'Nota del técnico:'}</strong> ${escapeHtml(techNote)}
              </div>`
            : ''
        }
        <p style="margin:0 0 18px;font-size:13px;line-height:1.6;color:#475569;">
          ${
            locale === 'en'
              ? 'If you would like to book your maintenance appointment, open your Client Portal to sign in (or continue directly inside the UniversSolder app if you already have it installed):'
              : 'Si deseas agendar tu cita de mantenimiento, abre tu Portal de Clientes para iniciar sesión (o continúa directamente en tu app UniversSolder si ya la tienes instalada):'
          }
        </p>
        <div style="text-align:center;margin:22px 0;">
          <a href="${escapeHtml(portalUrl)}" style="display:inline-block;background:#00d64f;color:#020617;text-decoration:none;font-weight:800;font-size:14px;padding:13px 24px;border-radius:14px;">
            ${locale === 'en' ? 'Sign In & Schedule Maintenance' : 'Ir al Portal de Clientes y Agendar'}
          </a>
        </div>
        <p style="margin:0 0 16px;text-align:center;font-size:11px;line-height:1.5;color:#64748b;">
          ${
            locale === 'en'
              ? 'If you already have the UniversSolder app installed on your device, this link will automatically continue inside the app.'
              : 'Si ya tienes la app UniversSolder instalada en tu dispositivo, este enlace continuará automáticamente dentro de la app.'
          }
        </p>
        <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />
        <p style="margin:0;font-size:11px;color:#64748b;line-height:1.5;">
          <strong>${escapeHtml(workshopAddress.facilityName)}</strong><br/>
          ${escapeHtml(workshopAddress.streetAddress)} · ${escapeHtml(formatWorkshopCityStateZip(workshopAddress))}${
            workshopAddress.phone ? `<br/>${escapeHtml(workshopAddress.phone)}` : ''
          }
        </p>
      </div>
    </div>
  </body>
</html>`;

  const inferred = inferSmtpServer(fromEmail);
  const customHost = marketingConfig.smtpHost?.trim() || process.env.SMTP_HOST?.trim() || '';
  const usingCustomHost = Boolean(customHost);

  const smtpHost = usingCustomHost ? customHost : inferred?.host || '';
  const smtpPort = usingCustomHost
    ? marketingConfig.smtpPort ||
      (process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : 587)
    : inferred?.port || 587;

  // Regla estricta TLS/STARTTLS:
  // - Puerto 465 -> SSL/TLS directo (secure: true)
  // - Puerto 587 o 25 -> STARTTLS (secure: false, requireTLS: true en 587)
  const smtpSecure =
    smtpPort === 465
      ? true
      : smtpPort === 587 || smtpPort === 25
        ? false
        : usingCustomHost
          ? Boolean(marketingConfig.smtpSecure)
          : Boolean(inferred?.secure);

  const smtpUser =
    marketingConfig.smtpUser?.trim() || process.env.SMTP_USER?.trim() || fromEmail;
  const rawPassword =
    decryptSecret(marketingConfig.smtpPasswordEncrypted) ||
    process.env.SMTP_PASS?.trim() ||
    '';
  // Google muestra las contraseñas de aplicación en grupos de 4 letras con espacios; quitarlos evita errores 535
  const smtpPassword =
    smtpHost === 'smtp.gmail.com' ? rawPassword.replace(/\s+/g, '') : rawPassword;

  if (!smtpHost || !smtpPassword) {
    return {
      ok: true,
      mode: 'PORTAL_QUEUED',
      fromEmail,
      mailtoUrl,
    };
  }

  try {
    const nodemailer = await import('nodemailer');
    const transporter = nodemailer.default.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      requireTLS: !smtpSecure && smtpPort === 587,
      auth: {
        user: smtpUser,
        pass: smtpPassword,
      },
      tls: {
        minVersion: 'TLSv1.2',
      },
    });

    await transporter.sendMail({
      from: `"${senderName.replace(/"/g, '')}" <${fromEmail}>`,
      replyTo: fromEmail,
      to: order.customerEmail,
      subject,
      text: textBody,
      html: htmlBody,
    });

    return {
      ok: true,
      mode: 'SMTP',
      fromEmail,
      mailtoUrl,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    const isAuthError =
      rawMsg.includes('535') ||
      rawMsg.toLowerCase().includes('invalid login') ||
      rawMsg.toLowerCase().includes('username and password not accepted') ||
      rawMsg.toLowerCase().includes('authentication failed');

    const friendlyError = isAuthError
      ? locale === 'en'
        ? `Authentication failed for ${fromEmail}. Make sure you entered a valid App Password (not your regular login password).`
        : `Error de autenticación en ${fromEmail}. Verifica que ingresaste una Contraseña de Aplicación válida (no la contraseña normal de tu correo).`
      : rawMsg ||
        (locale === 'en'
          ? 'SMTP server rejected the email dispatch.'
          : 'El servidor de correo rechazó el envío SMTP.');

    return {
      ok: false,
      mode: 'SMTP',
      fromEmail,
      mailtoUrl,
      error: friendlyError,
    };
  }
}

/**
 * Envía el PIN de verificación de correo electrónico de 6 dígitos (SIN enlaces)
 * para crear y activar cuentas de Clientes, nuevos Técnicos o Admin Máster.
 */
export async function sendVerificationPinEmail(params: {
  toEmail: string;
  recipientName: string;
  pin: string;
  role: 'CLIENT' | 'TECHNICIAN' | 'MASTER_ADMIN';
  marketingConfig: MarketingEmailConfig;
  workshopAddress: WorkshopAddress;
  locale: ServerLocale;
}): Promise<{ sent: boolean; errorMessage?: string }> {
  const {
    toEmail,
    recipientName,
    pin,
    role,
    marketingConfig,
    workshopAddress,
    locale,
  } = params;

  const fromEmail =
    marketingConfig.marketingEmail?.trim().toLowerCase() ||
    process.env.SMTP_USER?.trim().toLowerCase() ||
    '';
  const senderName =
    marketingConfig.senderName?.trim() || workshopAddress.facilityName || 'UniversSolder';

  const inferred = fromEmail ? inferSmtpServer(fromEmail) : null;
  const customHost =
    marketingConfig.smtpHost?.trim() || process.env.SMTP_HOST?.trim() || '';
  const usingCustomHost = Boolean(customHost);

  const smtpHost = usingCustomHost ? customHost : inferred?.host || '';
  const smtpPort = usingCustomHost
    ? marketingConfig.smtpPort ||
      (process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : 587)
    : inferred?.port || 587;

  const smtpSecure =
    smtpPort === 465
      ? true
      : smtpPort === 587 || smtpPort === 25
        ? false
        : usingCustomHost
          ? Boolean(marketingConfig.smtpSecure)
          : Boolean(inferred?.secure);

  const smtpUser =
    marketingConfig.smtpUser?.trim() ||
    process.env.SMTP_USER?.trim() ||
    fromEmail;
  const rawPassword =
    decryptSecret(marketingConfig.smtpPasswordEncrypted) ||
    process.env.SMTP_PASS?.trim() ||
    '';
  const smtpPassword =
    smtpHost === 'smtp.gmail.com' ? rawPassword.replace(/\s+/g, '') : rawPassword;

  if (!fromEmail || !smtpHost || !smtpPassword) {
    return {
      sent: false,
      errorMessage:
        locale === 'en'
          ? 'Email PIN verification is not configured yet. Configure the Company Email and SMTP App Password in Master Admin.'
          : 'El envío de PIN por correo aún no está configurado. Configura el Correo de Publicidad y su Contraseña de Aplicación SMTP en Admin Máster.',
    };
  }

  const portalName =
    role === 'MASTER_ADMIN'
      ? locale === 'en'
        ? 'Master Admin Portal'
        : 'Portal Admin Máster'
      : role === 'TECHNICIAN'
        ? locale === 'en'
          ? 'Technician Portal'
          : 'Portal de Técnicos'
        : locale === 'en'
          ? 'Client Portal'
          : 'Portal de Clientes';

  const subject =
    locale === 'en'
      ? `Your UniversSolder Verification PIN: ${pin}`
      : `Tu PIN de Verificación UniversSolder: ${pin}`;

  const textBody =
    locale === 'en'
      ? [
          `Hello ${recipientName || 'there'},`,
          '',
          `Use the following 6-digit verification PIN to confirm your email address and activate your ${portalName} account:`,
          '',
          `PIN: ${pin}`,
          '',
          `This PIN expires in 15 minutes. Enter it directly in UniversSolder to finish creating your account.`,
          `If you did not request this code, you can safely ignore this email.`,
          '',
          `${workshopAddress.facilityName}`,
        ].join('\n')
      : [
          `Hola ${recipientName || ''},`.trim(),
          '',
          `Usa el siguiente PIN de verificación de 6 dígitos para confirmar tu correo electrónico y activar tu cuenta en el ${portalName}:`,
          '',
          `PIN: ${pin}`,
          '',
          `Este PIN expira en 15 minutos. Ingrésalo directamente en UniversSolder para crear tu cuenta y obtener acceso.`,
          `Si no solicitaste este código, puedes ignorar este correo.`,
          '',
          `${workshopAddress.facilityName}`,
        ].join('\n');

  const spacedDigits = pin.split('').join(' ');

  const htmlBody = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:Inter,system-ui,-apple-system,sans-serif;color:#0f172a;">
    <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:20px;overflow:hidden;">
      <div style="background:#0f172a;padding:22px 24px;color:#ffffff;">
        <p style="margin:0;font-size:11px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#00d64f;">
          ${escapeHtml(senderName)} · ${escapeHtml(portalName)}
        </p>
        <h1 style="margin:8px 0 0;font-size:20px;font-weight:900;line-height:1.25;">
          ${
            locale === 'en'
              ? 'Email Verification PIN'
              : 'PIN de Verificación de Correo'
          }
        </h1>
      </div>
      <div style="padding:24px;">
        <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">
          ${
            locale === 'en'
              ? `Hello <strong>${escapeHtml(recipientName || 'user')}</strong>,`
              : `Hola <strong>${escapeHtml(recipientName || 'usuario')}</strong>,`
          }
        </p>
        <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
          ${
            locale === 'en'
              ? `Enter this 6-digit PIN in UniversSolder to confirm your email address, create your account, and unlock access to the <strong>${escapeHtml(portalName)}</strong>:`
              : `Ingresa este PIN de 6 dígitos en UniversSolder para confirmar tu correo electrónico, crear tu cuenta y obtener acceso al <strong>${escapeHtml(portalName)}</strong>:`
          }
        </p>
        <div style="margin:22px 0;padding:18px 16px;background:#090d16;border:2px solid #00d64f;border-radius:16px;text-align:center;">
          <p style="margin:0 0 6px;font-size:10px;font-weight:800;letter-spacing:0.18em;text-transform:uppercase;color:#94a3b8;">
            ${locale === 'en' ? '6-DIGIT VERIFICATION PIN' : 'PIN DE VERIFICACIÓN DE 6 DÍGITOS'}
          </p>
          <p style="margin:0;font-family:'Courier New',Courier,monospace;font-size:34px;font-weight:900;letter-spacing:0.25em;color:#00d64f;">
            ${escapeHtml(spacedDigits)}
          </p>
        </div>
        <p style="margin:0 0 14px;font-size:12px;line-height:1.6;color:#475569;text-align:center;">
          ${
            locale === 'en'
              ? 'This PIN expires in <strong>15 minutes</strong>. Never share it with anyone.'
              : 'Este PIN expira en <strong>15 minutos</strong>. No lo compartas con nadie.'
          }
        </p>
        <hr style="border:none;border-top:1px solid #e2e8f0;margin:18px 0;" />
        <p style="margin:0;font-size:11px;color:#64748b;line-height:1.5;">
          <strong>${escapeHtml(workshopAddress.facilityName)}</strong><br/>
          ${escapeHtml(workshopAddress.streetAddress)} · ${escapeHtml(formatWorkshopCityStateZip(workshopAddress))}
        </p>
      </div>
    </div>
  </body>
</html>`;

  try {
    const nodemailer = await import('nodemailer');
    const transporter = nodemailer.default.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      requireTLS: !smtpSecure && smtpPort === 587,
      auth: {
        user: smtpUser,
        pass: smtpPassword,
      },
      tls: {
        minVersion: 'TLSv1.2',
      },
    });

    await transporter.sendMail({
      from: `"${senderName.replace(/"/g, '')}" <${fromEmail}>`,
      replyTo: fromEmail,
      to: toEmail.trim().toLowerCase(),
      subject,
      text: textBody,
      html: htmlBody,
    });

    return { sent: true };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    const isAuthError =
      rawMsg.includes('535') ||
      rawMsg.toLowerCase().includes('invalid login') ||
      rawMsg.toLowerCase().includes('username and password not accepted') ||
      rawMsg.toLowerCase().includes('authentication failed');

    return {
      sent: false,
      errorMessage: isAuthError
        ? locale === 'en'
          ? `SMTP authentication error for ${fromEmail}. Check the App Password in Master Admin.`
          : `Error de autenticación SMTP en ${fromEmail}. Verifica la Contraseña de Aplicación en Admin Máster.`
        : rawMsg ||
          (locale === 'en'
            ? 'Could not send the 6-digit verification PIN email.'
            : 'No se pudo enviar el correo con el PIN de verificación de 6 dígitos.'),
    };
  }
}

/**
 * Envía automáticamente un correo de alerta al correo de la compañía (y al Admin Máster si es distinto)
 * cada vez que un cliente crea una nueva cotización online o una nueva orden de reparación.
 */
export async function sendCompanyNewOrderOrQuoteEmail(params: {
  order: RepairOrder;
  isQuote: boolean;
  marketingConfig: MarketingEmailConfig;
  extraCompanyEmails?: string[];
  workshopAddress: WorkshopAddress;
  portalBaseUrl: string;
  locale?: ServerLocale;
}): Promise<{ sent: boolean; recipients: string[]; errorMessage?: string }> {
  const {
    order,
    isQuote,
    marketingConfig,
    extraCompanyEmails = [],
    workshopAddress,
    portalBaseUrl,
    locale = 'es',
  } = params;

  const fromEmail =
    marketingConfig.marketingEmail?.trim().toLowerCase() ||
    process.env.SMTP_USER?.trim().toLowerCase() ||
    '';
  const senderName =
    marketingConfig.senderName?.trim() || workshopAddress.facilityName || 'UniversSolder';

  const recipientSet = new Set<string>();
  const candidates = [
    marketingConfig.marketingEmail,
    ...extraCompanyEmails,
    process.env.COMPANY_NOTIFICATION_EMAIL,
    process.env.SMTP_USER,
  ];
  for (const raw of candidates) {
    const cleaned = raw?.trim().toLowerCase() || '';
    if (cleaned && cleaned.includes('@') && cleaned !== 'admin@snapfix.io') {
      recipientSet.add(cleaned);
    }
  }
  const recipients = Array.from(recipientSet);

  const inferred = fromEmail ? inferSmtpServer(fromEmail) : null;
  const customHost =
    marketingConfig.smtpHost?.trim() || process.env.SMTP_HOST?.trim() || '';
  const usingCustomHost = Boolean(customHost);

  const smtpHost = usingCustomHost ? customHost : inferred?.host || '';
  const smtpPort = usingCustomHost
    ? marketingConfig.smtpPort ||
      (process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : 587)
    : inferred?.port || 587;

  const smtpSecure =
    smtpPort === 465
      ? true
      : smtpPort === 587 || smtpPort === 25
        ? false
        : usingCustomHost
          ? Boolean(marketingConfig.smtpSecure)
          : Boolean(inferred?.secure);

  const smtpUser =
    marketingConfig.smtpUser?.trim() ||
    process.env.SMTP_USER?.trim() ||
    fromEmail;
  const rawPassword =
    decryptSecret(marketingConfig.smtpPasswordEncrypted) ||
    process.env.SMTP_PASS?.trim() ||
    '';
  const smtpPassword =
    smtpHost === 'smtp.gmail.com' ? rawPassword.replace(/\s+/g, '') : rawPassword;

  if (!fromEmail || !smtpHost || !smtpPassword || recipients.length === 0) {
    return {
      sent: false,
      recipients,
      errorMessage: 'SMTP o correo de compañía no configurado.',
    };
  }

  const deviceName = `${order.device.brand} ${order.device.model}`.trim();
  const photoCount = order.device.photoDataUrls?.length || 0;
  const adminOrderUrl = `${portalBaseUrl.replace(/\/$/, '')}/admin?order=${encodeURIComponent(order.orderNumber)}`;

  const badgeText = isQuote
    ? locale === 'en'
      ? 'NEW ONLINE QUOTE'
      : 'NUEVA COTIZACIÓN ONLINE'
    : locale === 'en'
      ? 'NEW REPAIR ORDER'
      : 'NUEVA ORDEN DE REPARACIÓN';

  const subject = isQuote
    ? locale === 'en'
      ? `New Quote Request · ${order.orderNumber} (${deviceName})`
      : `Nueva Cotización · ${order.orderNumber} (${deviceName})`
    : locale === 'en'
      ? `New Repair Order · ${order.orderNumber} (${deviceName})`
      : `Nueva Orden de Reparación · ${order.orderNumber} (${deviceName})`;

  const textBody = [
    `${badgeText} — ${order.orderNumber}`,
    '',
    `Equipo / Device: ${deviceName} (${order.device.category})`,
    order.device.serialNumber ? `Serie / Serial: ${order.device.serialNumber}` : '',
    `Cliente / Client: ${order.customerName}`,
    order.customerPhone ? `Teléfono / Phone: ${order.customerPhone}` : '',
    order.customerEmail ? `Correo / Email: ${order.customerEmail}` : '',
    `Fotos adjuntas / Photos: ${photoCount}`,
    '',
    `Falla reportada / Reported issue:`,
    order.device.issueDescription,
    '',
    `Abrir en el Panel del Taller / Open in Workshop Portal:`,
    adminOrderUrl,
  ]
    .filter(Boolean)
    .join('\n');

  const htmlBody = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:Inter,system-ui,-apple-system,sans-serif;color:#0f172a;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:20px;overflow:hidden;">
      <div style="background:#0f172a;padding:22px 24px;color:#ffffff;">
        <p style="margin:0;font-size:11px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#00d64f;">
          ${escapeHtml(senderName)} · ${escapeHtml(badgeText)}
        </p>
        <h1 style="margin:8px 0 0;font-size:21px;font-weight:900;line-height:1.25;">
          ${escapeHtml(order.orderNumber)} — ${escapeHtml(deviceName)}
        </h1>
      </div>
      <div style="padding:24px;">
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:16px;">
          <tr>
            <td style="padding:7px 0;color:#64748b;font-weight:700;width:130px;">Cliente:</td>
            <td style="padding:7px 0;color:#0f172a;font-weight:800;">${escapeHtml(order.customerName)}</td>
          </tr>
          ${
            order.customerPhone
              ? `<tr>
                  <td style="padding:7px 0;color:#64748b;font-weight:700;">Teléfono:</td>
                  <td style="padding:7px 0;color:#0f172a;font-weight:700;">${escapeHtml(order.customerPhone)}</td>
                </tr>`
              : ''
          }
          ${
            order.customerEmail
              ? `<tr>
                  <td style="padding:7px 0;color:#64748b;font-weight:700;">Correo:</td>
                  <td style="padding:7px 0;color:#0f172a;font-weight:700;">${escapeHtml(order.customerEmail)}</td>
                </tr>`
              : ''
          }
          <tr>
            <td style="padding:7px 0;color:#64748b;font-weight:700;">Dispositivo:</td>
            <td style="padding:7px 0;color:#0f172a;font-weight:700;">${escapeHtml(deviceName)} (${escapeHtml(order.device.category)})</td>
          </tr>
          ${
            order.device.serialNumber
              ? `<tr>
                  <td style="padding:7px 0;color:#64748b;font-weight:700;">N° de Serie:</td>
                  <td style="padding:7px 0;color:#0f172a;font-family:monospace;">${escapeHtml(order.device.serialNumber)}</td>
                </tr>`
              : ''
          }
          <tr>
            <td style="padding:7px 0;color:#64748b;font-weight:700;">Fotos adjuntas:</td>
            <td style="padding:7px 0;color:#0f172a;font-weight:700;">${photoCount}</td>
          </tr>
        </table>

        <div style="margin:0 0 20px;padding:14px 16px;border-left:4px solid #00d64f;background:#f0fdf4;border-radius:12px;">
          <p style="margin:0 0 6px;font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#15803d;">
            Falla reportada por el cliente
          </p>
          <p style="margin:0;font-size:13px;line-height:1.55;color:#14532d;white-space:pre-wrap;">${escapeHtml(order.device.issueDescription)}</p>
        </div>

        <div style="text-align:center;margin:22px 0 8px;">
          <a href="${escapeHtml(adminOrderUrl)}" style="display:inline-block;background:#00d64f;color:#020617;text-decoration:none;font-weight:800;font-size:14px;padding:13px 24px;border-radius:14px;">
            ${isQuote ? 'Revisar Fotos y Cotizar Ahora' : 'Abrir Orden en el Panel del Taller'}
          </a>
        </div>

        <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />
        <p style="margin:0;font-size:11px;color:#64748b;line-height:1.5;">
          <strong>${escapeHtml(workshopAddress.facilityName)}</strong><br/>
          ${escapeHtml(workshopAddress.streetAddress)} · ${escapeHtml(formatWorkshopCityStateZip(workshopAddress))}
        </p>
      </div>
    </div>
  </body>
</html>`;

  try {
    const nodemailer = await import('nodemailer');
    const transporter = nodemailer.default.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      requireTLS: !smtpSecure && smtpPort === 587,
      auth: {
        user: smtpUser,
        pass: smtpPassword,
      },
      tls: {
        minVersion: 'TLSv1.2',
      },
    });

    await transporter.sendMail({
      from: `"${senderName.replace(/"/g, '')}" <${fromEmail}>`,
      replyTo: order.customerEmail?.trim() || fromEmail,
      to: recipients.join(', '),
      subject,
      text: textBody,
      html: htmlBody,
    });

    return { sent: true, recipients };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'SMTP error';
    console.error('[sendCompanyNewOrderOrQuoteEmail]', msg);
    return { sent: false, recipients, errorMessage: msg };
  }
}
