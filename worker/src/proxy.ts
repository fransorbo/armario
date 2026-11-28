// Lógica común del intermediario de enlaces: la usan el Cloudflare Worker (producción)
// y el servidor de desarrollo de Vite (local). Solo lee páginas públicas de producto
// y sus imágenes; no guarda nada.

export const ALLOWED_ORIGINS = [
  'https://fransorbo.github.io',
  'http://localhost:5173',
  'http://localhost:4173',
];

const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED_TYPES = /^(text\/html|application\/xhtml\+xml|image\/|application\/json|application\/ld\+json)/i;

// Cabeceras de un Safari de iPhone: algunas tiendas devuelven otra cosa a los robots
const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
};

function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) return true; // sin IPs directas
  if (h.includes(':')) return true;                 // sin IPv6 directas
  return false;
}

export function corsHeaders(origin: string | null): Record<string, string> {
  const allow = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Expose-Headers': 'X-Final-Url',
    'Vary': 'Origin',
  };
}

export interface ProxyResult { status: number; headers: Record<string, string>; body: ArrayBuffer | string }

export async function handleProxy(requestUrl: string, method: string, origin: string | null): Promise<ProxyResult> {
  const cors = corsHeaders(origin);
  if (method === 'OPTIONS') return { status: 204, headers: cors, body: '' };
  const err = (status: number, msg: string): ProxyResult => ({ status, headers: { ...cors, 'Content-Type': 'text/plain; charset=utf-8' }, body: msg });

  if (method !== 'GET') return err(405, 'Solo GET');
  if (!origin || !ALLOWED_ORIGINS.includes(origin)) return err(403, 'Origen no permitido');

  const target = new URL(requestUrl).searchParams.get('url');
  if (!target) return err(400, 'Falta ?url=');
  let url: URL;
  try { url = new URL(target); } catch { return err(400, 'Enlace no válido'); }
  if (!/^https?:$/.test(url.protocol) || isPrivateHost(url.hostname)) return err(400, 'Enlace no permitido');

  let res: Response;
  try {
    res = await fetch(url.toString(), { headers: BROWSER_HEADERS, redirect: 'follow' });
  } catch (e) {
    return err(502, `No se pudo abrir la página: ${(e as Error).message}`);
  }
  if (!res.ok) return err(502, `La tienda respondió ${res.status}`);
  const type = res.headers.get('Content-Type') ?? '';
  if (!ALLOWED_TYPES.test(type)) return err(415, `Tipo de contenido no admitido: ${type}`);
  const len = Number(res.headers.get('Content-Length') ?? 0);
  if (len > MAX_BYTES) return err(413, 'Demasiado grande');
  const body = await res.arrayBuffer();
  if (body.byteLength > MAX_BYTES) return err(413, 'Demasiado grande');
  return {
    status: 200,
    headers: { ...cors, 'Content-Type': type, 'X-Final-Url': res.url, 'Cache-Control': 'private, max-age=600' },
    body,
  };
}
