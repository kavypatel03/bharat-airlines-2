const LOCAL_API_BASE = 'http://localhost:4000/api/v1';

export function apiUrl(path: string): string {
  const configuredBase = (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/+$/, '');
  const base = configuredBase || (import.meta.env.DEV ? LOCAL_API_BASE : '');

  if (!base) {
    throw new Error('API is not configured. Set VITE_API_URL to your deployed backend URL ending in /api/v1.');
  }

  let url: URL;
  try {
    url = new URL(base);
  } catch {
    throw new Error('VITE_API_URL must be an absolute backend URL ending in /api/v1.');
  }

  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !url.pathname.replace(/\/+$/, '').endsWith('/api/v1')
  ) {
    throw new Error('VITE_API_URL must be an absolute backend URL ending in /api/v1.');
  }
  if (
    import.meta.env.PROD &&
    (url.protocol !== 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  ) {
    throw new Error('VITE_API_URL must point to the deployed HTTPS backend, not localhost.');
  }

  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}
