# Intermediario de enlaces (Cloudflare Worker)

El iPhone no puede leer directamente páginas de tiendas (lo impide el navegador, por CORS).
Este Worker descarga la página pública del producto y se la devuelve a la app. No guarda nada.

- Plan gratuito de Cloudflare: 100.000 peticiones al día, sin tarjeta.
- Solo acepta peticiones desde `https://fransorbo.github.io` y `localhost`.
- Solo devuelve HTML, JSON e imágenes, hasta 8 MB.

## Desplegar (una vez)
```bash
export PATH="$HOME/.local/node/bin:$PATH"
cd worker
npx wrangler login      # abre el navegador para entrar en tu cuenta de Cloudflare
npx wrangler deploy     # muestra la URL: https://armario-enlaces.<tu-subdominio>.workers.dev
```
Desplegado en `https://armario-enlaces.armario-enlaces.workers.dev` (es la dirección por defecto de la app, en `src/lib/links.ts`). Si cambia, actualízala ahí o en **Ajustes → Leer enlaces de tiendas**.
