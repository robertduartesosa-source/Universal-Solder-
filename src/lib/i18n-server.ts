export type ServerLocale = 'es' | 'en';

export function getRequestLocale(request: Request): ServerLocale {
  const explicit = (request.headers.get('x-snapfix-locale') || '').trim().toLowerCase();
  if (explicit.startsWith('en')) return 'en';
  if (explicit.startsWith('es')) return 'es';

  const accept = (request.headers.get('accept-language') || '').trim().toLowerCase();
  if (accept.startsWith('en')) return 'en';
  return 'es';
}

export function st(locale: ServerLocale, es: string, en: string): string {
  return locale === 'en' ? en : es;
}
