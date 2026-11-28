// Cloudflare Worker: intermediario gratuito para leer fichas de producto desde la PWA.
// Plan gratuito: 100.000 peticiones/día. Despliegue: ver worker/README.md
import { handleProxy } from './proxy';

export default {
  async fetch(request: Request): Promise<Response> {
    const r = await handleProxy(request.url, request.method, request.headers.get('Origin'));
    return new Response(r.body, { status: r.status, headers: r.headers });
  },
};
