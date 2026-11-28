# Armario

App personal (PWA para iPhone) de armario, registro de uso, outfits, probador, compras y equipaje.
**Coste 0 €. Tus datos y fotos viven solo en tu iPhone.**

- Arquitectura y plan por fases: [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md)
- App publicada: https://fransorbo.github.io/armario/

## Instalar en el iPhone
1. Abre la URL en **Safari**.
2. Botón **Compartir** → **Añadir a pantalla de inicio**.
3. Abre la app desde el icono (no desde Safari): así funciona sin conexión y Safari protege mejor tus datos.

## Fase 1 (actual)
- Alta de prendas desde cámara o carrete, una o muchas a la vez.
- Recorte de fondo, colores y tipo/estampado sugeridos por IA **en el dispositivo** (editables).
- Ficha completa: categoría, tipo, composición, temporadas, rango térmico, colores, corte, ocasiones, formalidad, precio, compra, estado…
- Registro diario de lo que llevas y calendario mensual.
- Copia de seguridad: ZIP con `datos.json`, Excel, CSV y fotos (exportar/importar).

## Desarrollo
Requiere Node.js (instalado en `~/.local/node`).

```bash
export PATH="$HOME/.local/node/bin:$PATH"
npm install
npm run dev      # http://localhost:5173
npm test         # tests de lógica
npm run build    # compila en dist/
npm run labels   # recalcula las etiquetas de IA (si cambias src/ai/taxonomy.json)
```

Cada push a `main` se publica en GitHub Pages con GitHub Actions.

`prototipo-python/` es el primer prototipo del informe de ajuste; se conserva como referencia para la Fase 3.
