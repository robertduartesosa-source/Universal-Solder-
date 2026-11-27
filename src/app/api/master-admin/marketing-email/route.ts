import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSession, isVerifiedMasterSession } from '@/lib/auth';
import { getRepository } from '@/lib/db';
import { getRequestLocale, st } from '@/lib/i18n-server';
import { sanitizeMarketingConfigForClient } from '@/lib/maintenance';

const marketingEmailSchema = z.object({
  marketingEmail: z.string().trim().email(),
  senderName: z.string().trim().min(2).max(100).optional(),
  smtpHost: z.string().trim().max(120).optional(),
  smtpPort: z.number().int().min(1).max(65535).optional(),
  smtpSecure: z.boolean().optional(),
  smtpUser: z.string().trim().max(120).optional(),
  smtpPassword: z.string().trim().max(200).optional(),
  clearSmtpPassword: z.boolean().optional(),
});

export async function GET(request: Request) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    if (!session || !isVerifiedMasterSession(session)) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo el Admin Máster verificado puede consultar el correo de publicidad.',
            'Only the verified Master Admin can view the publicity email settings.'
          ),
        },
        { status: 403 }
      );
    }

    const repo = await getRepository();
    const config = await repo.getMarketingEmailConfig();
    return NextResponse.json({ config: sanitizeMarketingConfigForClient(config) });
  } catch (error) {
    console.error('[GET /api/master-admin/marketing-email]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo cargar la configuración de correo de publicidad.',
          'Could not load company publicity email settings.'
        ),
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const locale = getRequestLocale(request);
  try {
    const session = await getCurrentSession();
    if (!session || !isVerifiedMasterSession(session)) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Solo el Admin Máster verificado puede configurar el correo de publicidad.',
            'Only the verified Master Admin can configure the publicity email.'
          ),
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = marketingEmailSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: st(
            locale,
            'Ingresa un correo de publicidad válido de la compañía.',
            'Enter a valid company publicity email address.'
          ),
        },
        { status: 400 }
      );
    }

    const repo = await getRepository();
    const saved = await repo.setMarketingEmailConfig(parsed.data);

    return NextResponse.json({
      config: sanitizeMarketingConfigForClient(saved),
      message: st(
        locale,
        `Correo de publicidad guardado (${saved.marketingEmail}). Se usará para enviar los avisos de mantenimiento a los clientes.`,
        `Company publicity email saved (${saved.marketingEmail}). It will be used to send client maintenance notices.`
      ),
    });
  } catch (error) {
    console.error('[PATCH /api/master-admin/marketing-email]', error);
    return NextResponse.json(
      {
        error: st(
          locale,
          'No se pudo guardar el correo de publicidad.',
          'Could not save company publicity email.'
        ),
      },
      { status: 500 }
    );
  }
}
