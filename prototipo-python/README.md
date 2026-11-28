# Probador (prototipo C + E)

Primer módulo de la app de armario: **informe de ajuste por medidas** (E) y
**probador fotográfico 2D** con la API de FASHN (C). Sin dependencias: solo Python 3.

## Arrancar
1. (Para el probador con imagen) copia `.env.example` como `.env` y pega tu clave de https://app.fashn.ai/api
2. `python3 server.py` y abre http://127.0.0.1:8765

## Uso
1. **Mi perfil**: medidas (mínimo altura, pecho, cintura, cadera) y una foto de cuerpo entero.
2. **Prendas**: foto de la prenda + tabla de tallas (medidas de la prenda o rangos de cuerpo de la marca).
3. **Probador**: eliges foto y prenda → informe por talla (holgura, hombros, manga, dónde cae el bajo) → «Generar prueba».

## Archivos
- `fit.py` — motor de ajuste (puro, reutilizable). Tests: `python3 -m unittest test_fit`
- `server.py` — API local y llamada a FASHN (`tryon-v1.6` o `tryon-max`). Descarga los resultados porque FASHN los borra a los 3 días.
- `static/` — interfaz.
- `data/` — tu base de datos (`db.json`) e imágenes. Haz copia de esta carpeta.
