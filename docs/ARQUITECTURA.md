# Armario — Documento de arquitectura (v1, borrador para aprobar)

**Fecha:** 28-11-2026 · **Estado:** pendiente de tu aprobación · **Sin código hasta aprobar**

Leyenda de viabilidad: ✅ viable gratis · ⚠️ viable con limitaciones · ❌ no viable gratis (con alternativa)

Las cifras de cuotas y límites marcadas con **[verificado]** se han comprobado hoy en la documentación oficial (fuentes al final). Las marcadas con **[estimado]** son aproximaciones que se medirán al implementar.

---

## 0. Resumen en 10 líneas

1. **PWA instalable** desde Safari, alojada gratis en **GitHub Pages**. Sin cuenta de pago de Apple.
2. **Local-first:** todos los datos y fotos en el iPhone (IndexedDB con Dexie). Sin servidor ni base de datos en la nube.
3. **IA en el dispositivo:** recorte de fondo, pose, etiquetado y similitud se ejecutan en el iPhone (WASM/WebGPU). Las fotos no salen del teléfono.
4. **Clima:** Open-Meteo, gratis y sin clave para uso personal no comercial.
5. **Probador:** informe de ajuste por medidas + superposición 2D calibrada sobre tu foto. Es fiel en tallas y largos, pero **no es fotorrealista**.
6. **Try-on generativo fotorrealista: ❌ gratis y fiable no existe hoy.** Hugging Face Spaces depende de una cuota de 2–5 min de GPU/día y es inestable. Opción extra, no por defecto: generarlo **en tu Mac** sin internet.
7. **Recomendaciones:** reglas explicables, sin LLM de pago.
8. **Backups manuales:** ZIP (JSON + CSV + Excel + fotos) a Archivos/iCloud Drive, con recordatorio.
9. **Notificaciones push fiables requieren un servidor emisor.** Alternativa gratuita: automatización diaria de la app Atajos de iOS.
10. Valor real desde la Fase 1: armario digital con recorte, ficha, registro diario de uso y exportación.

---

## 1. Decisión: PWA vs app nativa

**Decisión: PWA.** Es el único camino que cumple 0 €, funciona en el iPhone de forma permanente y no depende de un Mac encendido.

| Aspecto | PWA (elegida) | Nativa con Xcode gratis |
|---|---|---|
| Coste | 0 € | 0 €, pero necesita un Mac |
| Instalación | Safari → Compartir → "Añadir a pantalla de inicio" | Cable o red con Xcode |
| Caducidad | No caduca | **La app caduca a los 7 días**; hay que reinstalarla desde Xcode. Máximo 3 apps por dispositivo con cuenta gratuita [verificado] |
| Actualizaciones | Automáticas al publicar | Recompilar e instalar a mano |
| Cámara y carrete | ✅ (`<input type=file capture>` y getUserMedia) | ✅ completo |
| Notificaciones | ⚠️ Web Push solo con la app instalada (iOS 16.4+) y **siempre necesita un servidor que envíe el push**. No hay notificaciones locales programadas [verificado] | ✅ notificaciones locales programadas, sin servidor |
| Almacenamiento | ⚠️ Cuota amplia (una app de pantalla de inicio tiene la misma cuota que el navegador: hasta ~60 % del disco por origen [verificado]), pero **Safari puede borrar datos** si el sistema va justo de espacio o si no usas la app durante un tiempo, salvo que `persist()` se conceda | ✅ almacenamiento propio, sin desalojo |
| IA en el dispositivo | ⚠️ WASM, y WebGPU desde iOS 26 [verificado]. Más lenta que nativa y con límite de memoria por pestaña | ✅ Core ML / Vision, rápido |
| Compartir desde otras apps (Share Sheet) | ❌ iOS no permite que una PWA reciba contenido compartido | ✅ |
| Detección de cuerpo con LiDAR | ❌ | ✅ |

**Cuándo sería mejor la nativa:** notificaciones locales, recibir enlaces desde la hoja de compartir de Safari y procesamiento de imagen más rápido. No compensa: caduca cada 7 días y depende del Mac.

**Mitigaciones del riesgo de perder datos:**
- Pedir `navigator.storage.persist()` al instalar. WebKit lo concede "según heurísticas como si se abre como app de pantalla de inicio" [verificado]. Mostrar en Ajustes si está concedido.
- Avisar si la app se usa desde una pestaña de Safari en lugar de instalada: la protección es peor.
- Backup ZIP con recordatorio semanal (configurable) y aviso si el último backup tiene más de X días.
- Importación completa desde el ZIP, que permite restaurar o migrar en cualquier momento.
- Mostrar el espacio usado frente a la cuota (`navigator.storage.estimate()`).

**El prototipo en Python** que hicimos antes sirve solo como referencia: su motor de ajuste (`fit.py`) se portará a TypeScript. El servidor se descarta porque contradice "sin backend".

---

## 2. Stack propuesto

| Capa | Elección | Por qué | Límite gratuito o licencia |
|---|---|---|---|
| Lenguaje | TypeScript | Tipos para un modelo de datos grande | Gratis |
| Framework | **React 19 + Vite** | Ecosistema más amplio y buen soporte de PWA | MIT |
| PWA | **vite-plugin-pwa** (Workbox) | Manifest, service worker, modo offline, aviso de actualización | MIT |
| UI | Tailwind CSS + componentes propios, con navegación inferior tipo iOS y `safe-area-inset` | Ligero y con aspecto de app nativa | MIT |
| Rutas | React Router (modo hash, por compatibilidad con GitHub Pages) | Sin configuración de servidor | MIT |
| Datos | **Dexie 4** + `dexie-react-hooks` (`useLiveQuery`) | IndexedDB con índices, migraciones y reactividad | Apache-2.0 |
| Estado de UI | Zustand (solo estado efímero) | Los datos viven en Dexie, no se duplican | MIT |
| Imágenes | Canvas / OffscreenCanvas en Web Workers; guardar como WebP o JPEG | Comprimir antes de guardar | — |
| Recorte de fondo | **@imgly/background-removal** (modelo ISNet cuantizado) | Funciona en el navegador, buena calidad en ropa | **AGPL-3.0** [verificado]: válido para uso personal con el código público; obliga a publicar el código si se distribuye |
| Pose | **MediaPipe Tasks Vision**: Pose Landmarker | 33 puntos del cuerpo, WASM | Apache-2.0 |
| Segmentación de persona | MediaPipe Image Segmenter (selfie multiclass: pelo, cuerpo, ropa) | Silueta para la superposición | Apache-2.0 |
| Etiquetado y similitud | **Transformers.js** + **Marqo-FashionSigLIP** (ONNX, con soporte oficial en Transformers.js) [verificado] | Modelo especializado en moda: clasificación sin entrenar y vectores para buscar prendas parecidas | Apache-2.0. Pesos del modelo: comprobar licencia antes de la Fase 1 |
| Colores | k-means propio sobre los píxeles no transparentes, en espacio Lab, con nombres de color en español | Sin dependencias | — |
| OCR de etiqueta | tesseract.js (`spa`), opcional y bajo demanda | Leer la composición ("80 % lana") | Apache-2.0 |
| Gráficos | Chart.js 4 | Ligero y suficiente | MIT |
| Exportación | **SheetJS CE** (xlsx, descargado de cdn.sheetjs.com) + JSZip + CSV propio | Excel real, ZIP con fotos | Apache-2.0 / MIT |
| Guardar backup | Web Share API con archivos → "Guardar en Archivos" | Funciona en iOS | — |
| Lienzo de outfits | Pointer Events + transformaciones CSS (sin librería de canvas) | Arrastrar, escalar y rotar prendas recortadas | — |
| Optimizador de maleta | Heurística voraz + búsqueda local en un Web Worker | Determinista, explicable y rápido | — |
| Clima | **Open-Meteo**: geocodificación, previsión e histórico | Sin clave ni registro | **< 10.000 llamadas/día, 5.000/h, 600/min, solo uso no comercial, atribución CC BY 4.0 obligatoria** [verificado] |
| Despliegue | **GitHub Pages** + GitHub Actions | HTTPS (imprescindible para cámara y service worker) | Gratis **solo con repo público** en cuenta Free; sitio ≤ 1 GB; ~100 GB/mes de tráfico (límite flexible) [verificado] |
| Alternativa de despliegue | Cloudflare Pages | Si quieres el código privado | 500 builds/mes, 20.000 archivos, 25 MiB por archivo [verificado]. Repos privados: probablemente sí, sin confirmar en la documentación |
| Proxy de enlaces (opcional) | Cloudflare Worker | Leer título, imagen y precio (Open Graph) de una tienda | 100.000 peticiones/día, 10 ms de CPU por petición, sin tarjeta [verificado] |
| Tests | Vitest (lógica) + Playwright (flujos) | Probar el motor de reglas y la exportación | MIT/Apache |

**Dónde están los modelos de IA:** se descargan bajo demanda desde el CDN público de Hugging Face (gratis, sin clave) y se guardan en caché local. Si el CDN falla o desaparece, la app sigue funcionando sin la IA: todos los campos se pueden rellenar a mano. Como respaldo, los modelos de ≤ 25 MiB pueden alojarse en el propio sitio.

**El repo es público, pero tus datos no:** el código estaría en GitHub, pero tus fotos y prendas solo viven en tu iPhone. El repo no contiene datos personales.

---

## 3. Viabilidad por módulo

| # | Función | Estado | Solución gratuita elegida | Qué se pierde |
|---|---|---|---|---|
| 1 | Ficha completa de la prenda (todos los campos) | ✅ | Formulario con autocompletado de marcas y tejidos ya usados | — |
| 1 | Foto desde cámara o carrete | ✅ | `<input type=file accept=image/* capture>` | — |
| 1 | Recorte de fondo en el dispositivo | ✅ | @imgly (ISNet) en un Worker | ~3–10 s por foto la primera vez [estimado]; bordes peores con fondos recargados |
| 1 | Categoría, silueta y estampado por IA | ⚠️ | FashionSigLIP sin entrenar, con lista cerrada de etiquetas en español | Acierto medio-alto en categoría, medio en silueta. Siempre lo confirmas tú |
| 1 | Colores dominantes | ✅ | k-means sobre la prenda recortada | Se confunde con la luz: permite corregir |
| 1 | Tejido | ⚠️ | **No se puede ver en una foto.** Entrada manual con autocompletado y OCR opcional de la etiqueta | El OCR falla con etiquetas pequeñas, arrugadas o en varios idiomas |
| 2 | Perfil corporal por medidas | ✅ | Formulario con guía de cómo medir | — |
| 2 | Informe de ajuste (holgura, hombros, manga, dónde cae el bajo) | ✅ | Motor de reglas portado de `fit.py` | Depende de que la tienda dé medidas de la prenda |
| 2 | Pose y silueta sobre tu foto | ✅ | MediaPipe Pose + Segmenter | Requiere foto de frente y cuerpo entero |
| 2 | **Superposición 2D calibrada** (nivel 1) | ✅/⚠️ | Prenda recortada escalada en cm reales y anclada a hombros, cadera y tobillos, con deformación simple | **No es fotorrealista**: no hay pliegues, caída ni brazos delante de la prenda |
| 2 | Avatar paramétrico (nivel 1b) | ✅ | **Silueta 2D** generada con tus medidas, con las prendas superpuestas | Sin caída de tela. Descarto Three.js 3D genérico: añade mucho peso y casi ninguna fidelidad |
| 2 | Escaneo corporal 3D de calidad | ❌ | Medidas manuales + foto | Sin malla 3D de tu cuerpo |
| 2 | Simulación física de tela | ❌ | Informe de ajuste | Sin caída realista |
| 2 | Try-on generativo vía Hugging Face Spaces | ❌ como función base | Opcional, **experimental, desactivado** por defecto | Ver sección 4 |
| 2 | Try-on generativo en tu Mac (nivel 3) | ⚠️ opcional | Script local con CatVTON; intercambio por archivo, sin servidor | Solo cuando estás con el Mac y se hace a mano |
| 3 | Lienzo de outfits y etiquetas | ✅ | Arrastrar y soltar con Pointer Events | — |
| 3 | Sugeridor diario con clima | ✅ | Open-Meteo + reglas (temperatura, lluvia, ocasión, formalidad, color, rotación) | Sin "gusto" de un LLM; las reglas mejoran con tus valoraciones |
| 3 | Prenda ancla | ✅ | Búsqueda en el grafo de compatibilidad a partir de esa prenda | — |
| 3 | Calendario, registro de uso y anti-repetición | ✅ | Registro de uso + regla configurable de X días | — |
| 3 | Notificación diaria | ⚠️ | **Recomendado:** automatización de Atajos de iOS ("Hora del día" → notificación o abrir la URL), gratis y fiable. **Opcional (fase tardía):** Web Push con un Worker programado de Cloudflare | Web Push exige un servidor emisor y no calcula el outfit en segundo plano; la notificación sería genérica |
| 4 | Guardar inspiración (carrete o URL de imagen) | ✅/⚠️ | Carrete: ✅. URL de imagen: muchas webs bloquean la descarga desde otra web (CORS) → captura de pantalla o proxy opcional | — |
| 4 | Pinterest | ❌ | Capturas | Sin sincronizar tableros |
| 4 | Detectar varias prendas en una foto de look | ⚠️ | Segmenter de MediaPipe (zona de ropa) + **recuadros que marcas tú con un toque** + clasificación con FashionSigLIP | La detección automática de cada prenda por separado no es fiable con modelos ligeros |
| 4 | Emparejar con tus prendas ("tu versión del look") | ✅ | Similitud de vectores + reglas de color y categoría | — |
| 4 | Pieza que falta y sugerencia de compra | ✅ | Texto descriptivo + enlace de búsqueda genérico | Sin productos concretos ni precios en vivo |
| 4 | Feed filtrado por lo que ya tienes | ✅ | Ordenar por % de piezas cubiertas | — |
| 5 | Viajes: itinerario, equipaje y volumen | ✅ | Litros por tipo de prenda (editables) y capacidad por tipo de maleta | Volumen orientativo |
| 5 | Clima ≤ 16 días | ✅ | Previsión de Open-Meteo | — |
| 5 | Clima > 16 días | ⚠️ | Media de los últimos 10 años en esas fechas (API histórica, desde 1940 [verificado]). Se marca como **estimación** | La web de Open-Meteo se contradice: la tabla dice gratis y una pregunta frecuente dice que requiere plan Profesional [verificado]. Si falla, rango de temperatura manual |
| 5 | Cápsula óptima y checklist | ✅ | Heurística en un Worker | No garantiza el óptimo matemático, sí uno muy bueno |
| 6 | Wishlist: enlace, precio, foto, atributos | ✅ | Pegar el enlace + captura o foto + formulario asistido | La hoja de compartir de iOS no puede enviar a una PWA ❌: hay que copiar y pegar |
| 6 | Leer título, imagen y precio desde el enlace | ⚠️ opcional | Cloudflare Worker que lee Open Graph / JSON-LD | Muchas tiendas bloquean bots o cargan el precio con JavaScript; si falla, entrada manual |
| 6 | Combinabilidad, duplicados, coste por uso, alineación de estilo y cuerpo, veredicto | ✅ | Reglas + similitud + historial + informe de ajuste | Explicable, aunque menos "inteligente" que un LLM |
| 7 | Patrones de estilo | ✅ | Estadística descriptiva sobre el registro de uso | Necesita 2–3 meses de datos |
| 7 | Huecos en el armario | ✅ | Prueba de prendas hipotéticas sobre el grafo | — |
| 7 | Radar de descarte | ✅ | Días sin uso **dentro de la temporada** de la prenda + cuestionario | — |
| 7 | Precio de reventa | ⚠️ | Fórmula transparente: precio × factor de marca × depreciación por edad × factor de estado | Orientativo; no hay API gratuita de segunda mano |
| 8 | Analítica (coste por uso, rotación, olvidadas, distribuciones) | ✅ | Consultas sobre Dexie + Chart.js | — |
| 8 | Exportar e importar JSON, CSV, Excel y ZIP | ✅ | SheetJS + JSZip + Web Share | Archivos grandes si hay muchas fotos (se ofrece "sin fotos") |

---

## 4. Análisis del probador virtual

### 4.1 Qué es más fiel hoy

| Enfoque | Fidelidad visual | Fidelidad de talla y largo | Gratis en iPhone |
|---|---|---|---|
| Try-on generativo (difusión: CatVTON, IDM-VTON, OOTDiffusion) | **La más alta**: tu foto con la prenda puesta, creíble | **Baja**: la IA inventa la caída y no conoce la talla | ❌ En el iPhone no: modelos de varios GB y Safari tiene límite de memoria. En la nube gratis: cuota mínima |
| Avatar 3D + simulación de tela | Media | **La más alta**, pero solo con el patrón o modelo 3D de cada prenda (no lo tienes) | ❌ |
| Avatar 3D genérico ajustado a medidas (Three.js) | Baja (maniquí) | Media en proporciones, nula en caída | ⚠️ Posible, pero poco valor |
| **Superposición 2D calibrada sobre tu foto** | Baja-media (recortable) | **Alta en largos y proporciones**; no muestra holgura | ✅ |
| **Informe de ajuste por medidas** | Ninguna | **Alta** si hay medidas de la prenda | ✅ |

**Conclusión:** gratis y en el iPhone, la combinación más fiel es **informe de ajuste + superposición 2D calibrada**. Responde bien a "¿me queda bien?" y "¿dónde me llega?", pero **no** a "¿cómo cae la tela?" ni da un aspecto fotográfico. No lo simularemos: la app indicará "vista aproximada, no fotorrealista".

### 4.2 Hugging Face Spaces gratis: por qué lo descarto como función base

- **Cuota:** la GPU gratuita (ZeroGPU) da **2 min/día sin cuenta y 5 min/día con cuenta gratuita** según la documentación actual. Versiones anteriores y foros citan 3,5 min [verificado: hay discrepancia]. Una prueba de try-on gasta ~30–60 s de GPU [estimado], así que serían **~2–8 pruebas al día** como mucho. Hay informes de que los intentos fallidos también consumen cuota.
- **Fiabilidad:** los Spaces son demos de terceros. Se paran, cambian su API o se saturan con colas largas, sin aviso.
- **Privacidad:** tu foto de cuerpo entero se sube a un servidor público de un tercero.
- **Encaje con tus reglas:** depende de una cuota que se agota y de un truco frágil (llamar a demos ajenas). Incumple la restricción 5.

→ **Decisión:** no está en el plan base. Si lo quieres, sería un botón **experimental**, desactivado por defecto, con aviso explícito antes de enviar la foto.

### 4.3 Alternativa honesta para el fotorrealismo: tu Mac (nivel 3, opcional)

Tu Mac (M4 Pro, 24 GB) puede ejecutar CatVTON en local, gratis, sin cuota y sin que las fotos salgan de tus dispositivos:
1. En la PWA: "Preparar prueba fotorrealista" exporta un pequeño ZIP (tu foto + la prenda) a iCloud Drive.
2. En el Mac: un script (`probador-mac`) procesa las peticiones pendientes de esa carpeta (~30–90 s por imagen [estimado]).
3. En la PWA: "Importar resultados" guarda la imagen junto al outfit.

No hay servidor ni coste, pero no es instantáneo ni funciona solo con el iPhone. Licencia de CatVTON: no comercial, válida para uso personal.

### 4.4 Niveles de integración

| Nivel | Contenido | Fase |
|---|---|---|
| 0 | Informe de ajuste por medidas | **Fase 3** (lo necesita la wishlist) |
| 1 | Superposición 2D calibrada con pose de MediaPipe | Fase 5 |
| 1b | Silueta 2D paramétrica con tus medidas | Fase 5 |
| 2 | Try-on generativo vía Hugging Face (experimental, desactivado) | Solo si lo pides |
| 3 | Try-on generativo en el Mac por archivos | Fase 5+ opcional |

### 4.5 Cómo funciona la superposición calibrada (nivel 1)
1. MediaPipe detecta en tu foto los hombros, caderas, rodillas y tobillos.
2. La escala (píxeles por cm) sale de tu altura real y de la distancia entre cabeza y tobillo en la foto.
3. La prenda recortada se escala con sus medidas reales (largo, ancho de hombros, entrepierna), se ancla a los puntos del cuerpo y se deforma en 3–4 tramos (hombros → cintura → bajo).
4. La silueta segmentada recorta lo que sobresale y dibuja los brazos por delante cuando es posible.
5. Junto a la imagen aparecen la línea del bajo y el informe de ajuste.

---

## 5. Esquema de base de datos (Dexie / IndexedDB)

Convenciones:
- Identificadores `id` en formato UUID (texto).
- Fechas en formato ISO `YYYY-MM-DD`, y marcas de tiempo `createdAt` / `updatedAt` en milisegundos.
- **Las imágenes se guardan como Blob en una tabla aparte** para que los listados sean rápidos.
- En la definición de índices, `&` marca índice único, `*` índice de varios valores y `[a+b]` índice compuesto.

```ts
db.version(1).stores({
  // Prendas y fotos
  garments:     'id, category, subcategory, status, *seasons, *occasions, colorPrimary, brand, fitStyle, purchaseDate, archived, updatedAt',
  images:       'id, ownerId, [ownerType+ownerId], kind',          // kind: original | cutout | thumb | tryon | inspiration | body
  embeddings:   'id, ownerId, ownerType, model',                     // Float32Array (FashionSigLIP 768 d)
  // Cuerpo
  bodyProfiles: 'id, active, updatedAt',
  bodyPhotos:   'id, profileId, pose',
  // Conjuntos y uso
  outfits:      'id, *tags, occasion, source, *garmentIds, rating, updatedAt',
  wearLogs:     'id, &date, outfitId, *garmentIds',                  // un registro por día
  plannedLooks: 'id, date, outfitId, status',
  // Compras
  wishlist:     'id, status, category, store, priceCurrent, updatedAt',
  wishAnalyses: 'wishId, computedAt, verdict',
  // Inspiración
  inspirations: 'id, *tags, coverage, createdAt',
  inspMatches:  'id, inspirationId, garmentId, isMissing',
  // Viajes
  trips:        'id, startDate, endDate',
  tripDays:     'id, tripId, date',
  tripItems:    'id, tripId, garmentId, packed',
  // Descarte
  discards:     'garmentId, detectedAt, decision',
  // Sistema
  settings:     'key',
  weatherCache: 'key, fetchedAt',                                    // key = lat,lon,fecha|tipo
  statsCache:   'key, computedAt',
});
```

### Campos principales (los que no son índices se guardan igualmente)

**garments**
- Identificación: `id`, `name`, `category` (top | bottom | outerwear | dress | shoes | accessory), `subcategory`, `brand`.
- Material: `materials: {name, pct}[]`.
- Clima: `seasons[]`, `tempMin`, `tempMax`, `waterproof`.
- Color y forma: `colorPrimary`, `colorSecondary`, `colorsLab: number[][]`, `pattern`, `silhouette`, `length`.
- Uso: `formality` (1–5), `occasions[]`.
- Compra: `price`, `currency`, `purchaseDate`, `store`, `url`, `size`.
- Medidas: `measures: {pecho, cintura, cadera, hombros, largo, manga, entrepierna}` (medidas de la prenda, opcionales).
- Equipaje: `volumeL`, `weightG`.
- Estado: `status` (disponible | lavado | tintoreria | arreglo | guardada | vendida | donada), `statusSince`.
- Fotos: `imageIds: {original, cutout, thumb}`.
- IA: `aiSuggested: {campo: {value, confidence, accepted}}`. Guarda lo que sugirió la IA frente a lo que confirmaste.
- Otros: `notes`, `archived`, `createdAt`, `updatedAt`.

**bodyProfiles:** `altura`, `peso`, `pecho`, `cintura`, `cadera`, `entrepierna`, `hombros`, `brazo`, `torso`, `preferenciaAjuste`, `active`.

**bodyPhotos:** `imageId`, `pose`, `landmarks` (33 puntos normalizados), `maskImageId`, `pxPerCm`.

**outfits:**
- Contenido: `name`, `garmentIds[]`, `layout: {garmentId, x, y, scale, rot, z}[]`, `previewImageId`.
- Etiquetas: `tags[]` (oficina, diario, evento, viaje, …), `occasion`, `tempMin`, `tempMax`.
- Origen y valoración: `source` (manual | sugerido | inspiracion | viaje), `rating`.

**wearLogs:** `date`, `garmentIds[]`, `outfitId?`, `weather: {tMin, tMax, precip, code}`, `occasion`, `rating` (1–5), `comment`. **Es la fuente de verdad de toda la analítica.**

**plannedLooks:** `date`, `outfitId`, `event`, `status` (planificado | usado | cambiado).

**wishlist:** `url`, `store`, `name`, `price`, `priceHistory: {date, price}[]`, `imageIds`, los mismos atributos que `garments`, `sizeChart: {label, measures}[]`, `chartType` (prenda | cuerpo), `status` (pendiente | comprada | descartada).

**wishAnalyses:** `combinables`, `newOutfits`, `duplicates: {garmentId, similarity, reason}[]`, `cpwEstimate`, `styleScore`, `fitReport`, `verdict` (inteligente | dudosa | evitar), `reasons[]`.

**inspirations:** `imageId`, `sourceUrl`, `regions: {box, category, embeddingId}[]`, `coverage` (0–1, cuánto del look puedes recrear).

**inspMatches:** `regionIdx`, `garmentId?`, `similarity`, `isMissing`, `suggestion` (texto).

**trips:** `destination`, `lat`, `lon`, `startDate`, `endDate`, `luggage` (cabina | mochila | facturada | personalizada), `capacityL`, `maxKg`, `weatherSource` (prevision | climatologia | manual).

**tripDays:** `date`, `activities: {type, formality, notes}[]`, `weather`, `outfitIds[]`.

**tripItems:** `garmentId`, `qty`, `packed`, `checkedAt`.

**discards:** `garmentId`, `reasonSystem`, `diagnosis[]` (talla | incomodo | no-combina | sin-ocasion | estilo | estado), `decision` (conservar | arreglar | vender | donar), `resaleEstimate: {value, formula}`, `decidedAt`.

**settings:**
- `home: {lat, lon, nombre}`, `antiRepeatDays`, `units`, `currency`.
- `backupReminderDays`, `lastBackupAt`.
- `aiEnabled: {bgRemoval, tagging, pose, ocr}`, `externalServices: {linkProxy: false, hfTryOn: false}`.

**Relaciones:**
- `outfits.garmentIds` y `wearLogs.garmentIds` apuntan a `garments`. Los índices de varios valores permiten consultar "registros donde aparece la prenda X" directamente.
- `images.ownerId` y `embeddings.ownerId` apuntan a la entidad dueña.
- Al borrar una prenda se **archiva** (`archived = true`) para no romper el historial ni el coste por uso.

### Analítica derivada (se calcula, no se guarda; con caché en `statsCache`)
- **Puestas por prenda:** `count(wearLogs donde garmentIds incluye id)`.
- **Coste por uso real:** `price / max(puestas, 1)`.
- **Rotación:** puestas en los últimos 90 días dentro de su temporada.
- **Prendas olvidadas:** días desde la última puesta, **contando solo los días dentro de su temporada**, mayor que el umbral.
- **Distribuciones** por categoría, color, tejido y ocasión: del armario (lo que tienes) frente a los registros de uso (lo que realmente te pones).
- **Migraciones:** `db.version(n).upgrade(...)` en cada cambio de esquema, con test.

---

## 6. Peso y rendimiento en el iPhone

### Modelos que se descargan (solo cuando se usan por primera vez)

| Modelo | Tamaño aprox. | Cuándo se descarga |
|---|---|---|
| Recorte de fondo (ISNet cuantizado) | ~40–45 MB [estimado; versión int8 de referencia: 43 MB] | Primera foto de prenda |
| FashionSigLIP, solo el modelo de imagen (q4) | **~61 MB** [verificado] | Primer etiquetado |
| Vectores de texto de las etiquetas | < 1 MB | Con la app |
| MediaPipe Pose Landmarker (lite o full) | ~5–15 MB [estimado] | Fase 5 |
| MediaPipe Segmenter multiclass | ~15 MB [estimado] | Fase 5 |
| tesseract.js + idioma `spa` | ~5–15 MB [estimado] | Solo si usas el OCR |
| **Total en el peor caso** | **~130–150 MB** | Escalonado por fases |

**Decisión importante:** los vectores de texto de las etiquetas ("camisa", "jersey de punto", "rayas"…) se **calculan antes, en el ordenador, al compilar la app**, y se incluyen como un JSON. Así el iPhone solo descarga el modelo de imagen y no el de texto, lo que ahorra decenas de MB y memoria.

### Estrategia
- **Todo el trabajo de IA en Web Workers**, con una cola de una tarea a la vez. La interfaz nunca se bloquea.
- **WebGPU si está disponible** (iOS 26+), y si no, WASM. La app detecta cuál usar sola.
- **Procesar una sola vez:** al guardar una prenda se calculan recorte, miniatura, colores y vector, y se guardan. Para buscar parecidos más tarde no hace falta cargar el modelo: se comparan vectores (768 números × 300 prendas: unos milisegundos).
- **Liberar memoria:** descargar el modelo de la memoria tras un rato sin usarlo. Hay que evitar tener tres modelos cargados a la vez: Safari puede cerrar la pestaña si supera su límite de memoria.
- **Imágenes:**
  - Original con un máximo de 2048 px, en JPEG o WebP (~300–500 KB).
  - Recorte en WebP con transparencia (~150–300 KB).
  - Miniatura de 400 px (~30 KB).
  - 300 prendas ≈ **150–250 MB** en total. Cabe sin problema en la cuota.
- **Offline:** el service worker guarda la app; los modelos van a la caché local; el clima se guarda en `weatherCache` (previsión: 3 h; climatología: 30 días).
- **Arranque:** la app se divide por pantallas y las librerías pesadas (SheetJS, JSZip, Chart.js, MediaPipe) se cargan solo cuando se usan. Objetivo: carga inicial < 300 KB comprimidos.

---

## 6b. Entorno de desarrollo (todo gratis)

- **Node.js LTS en el Mac.** Ahora mismo no está instalado. Opciones: el instalador oficial de nodejs.org (lo instalas tú, pide contraseña), o un binario oficial descomprimido en tu carpeta personal (sin contraseña, lo puedo hacer yo con tu permiso). Unos 50 MB en ambos casos.
- **Probar en el ordenador:** servidor de desarrollo de Vite en el Mac, con el panel del navegador para revisar.
- **Probar en el iPhone:** la cámara y el service worker exigen HTTPS, así que cada fase se publica en GitHub Pages y se prueba ahí, instalada en la pantalla de inicio. Para iterar rápido: servidor de Vite con certificado local en la red wifi de casa (opcional).
- **CI:** GitHub Actions compila y publica en cada push a `main` (gratis en repos públicos).

## 7. Plan por fases

### Fase 1: Armario + registro de uso + exportación (**valor real desde el primer día**)
**Contenido:**
- PWA instalable: icono, pantalla completa, navegación inferior, offline.
- Prenda con todos los campos y estados.
- Foto desde cámara o carrete, recorte de fondo en el dispositivo, colores automáticos y etiquetado asistido (activable o no).
- Lista y cuadrícula con filtros (categoría, estado, temporada, color, ocasión) y búsqueda.
- **Registro diario "¿qué llevé hoy?"** en ≤ 10 segundos, y calendario mensual con miniaturas.
- Exportación e importación: ZIP con JSON, CSV, Excel y fotos. `persist()` y recordatorio de backup.

**Criterios de aceptación** (probados en tu iPhone):
1. Se instala desde Safari y abre a pantalla completa sin la barra de Safari.
2. Con el modo avión activado, la app abre y muestra las prendas.
3. Al dar de alta una prenda con foto, aparece el recorte sin fondo en ≤ 15 s la primera vez (con el modelo ya descargado) y se sugieren categoría y colores, que se pueden corregir.
4. El registro del día se hace en ≤ 3 toques desde el inicio.
5. Exportar → "Guardar en Archivos" → borrar todos los datos → importar el ZIP → todo vuelve, fotos incluidas.
6. El Excel exportado se abre en Numbers y en Excel con una hoja por tabla.

### Fase 2: Sugeridor con clima + conjuntos + analítica
**Contenido:**
- Lienzo de outfits y etiquetas.
- Grafo de compatibilidad por reglas.
- "¿Qué me pongo hoy?" con clima de Open-Meteo, prenda ancla y regla anti-repetición.
- Planificar looks en el calendario.
- Panel de analítica: coste por uso, rotación, olvidadas y distribuciones.

**Criterios:**
1. Con 20 prendas o más, el sugeridor propone 3 outfits en < 1 s y **explica por qué** ("8–14 °C con lluvia: impermeable; no usado en 9 días").
2. Nunca propone prendas que no estén disponibles.
3. Con una prenda ancla fijada, todas las propuestas la incluyen.
4. Sin conexión, sugiere con el último clima guardado y lo indica.
5. El coste por uso coincide con un cálculo a mano en 3 prendas.

### Fase 3: Wishlist inteligente + radar de descarte + informe de ajuste (probador nivel 0)
**Contenido:**
- Wishlist con enlace, precio, foto, atributos y tabla de tallas.
- Análisis: combinabilidad, outfits nuevos, duplicados, coste por uso estimado, alineación de estilo e informe de ajuste. Veredicto con motivos.
- Radar de descarte por temporada, cuestionario, vender o donar con precio de reventa por fórmula.
- Opcional: Cloudflare Worker para leer el enlace.

**Criterios:**
1. Una prenda casi igual a otra que ya tienes aparece como duplicado con una similitud mostrada.
2. El veredicto lista al menos 3 motivos verificables.
3. El informe de ajuste recomienda la talla correcta en los 8 casos de prueba portados de `fit.py`.
4. El radar no marca un abrigo como olvidado en agosto.

### Fase 4: Viajes y equipaje + inspiración
**Contenido:**
- Viaje con destino (geocodificación), fechas, actividades por día y tipo de maleta.
- Clima: previsión o climatología, siempre etiquetado como tal.
- Cápsula optimizada y checklist por día, actividad y categoría.
- Inspiración: subir una foto de look, marcar las prendas, ver tu versión del look, la pieza que falta y el feed ordenado por cobertura.

**Criterios:**
1. Para un viaje de 5 días con maleta de cabina, la cápsula cabe en el volumen, cubre todas las actividades y el clima, e indica cuántos outfits distintos permite.
2. Las fechas a más de 16 días muestran "estimación histórica".
3. En un look de 3 piezas, se identifica al menos 2 de tus prendas equivalentes cuando existen.

### Fase 5: Probador virtual por niveles
**Contenido:**
- Fotos corporales con pose detectada.
- Superposición 2D calibrada (nivel 1) y silueta paramétrica (nivel 1b) para prendas propias y de la wishlist.
- Prueba de outfits completos sobre la foto.
- Opcional: flujo con el Mac (nivel 3).

**Criterios:**
1. En tu foto, el bajo de una prenda de 74 cm de largo cae en la misma altura que indica el informe (±3 cm).
2. Cambiar de talla en la wishlist actualiza la superposición y el informe.
3. Ninguna foto sale del dispositivo (comprobable con el modo avión).

---

## 8. Riesgos y decisiones que necesito de ti

### Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Safari borra los datos (falta de espacio o mucho tiempo sin uso) | Alto | Pedir `persist()`, usar la app instalada, backups con recordatorio, importación probada |
| El etiquetado por IA acierta menos de lo esperado | Medio | Siempre editable; aprende de tus correcciones (sugiere lo que sueles elegir); se puede desactivar |
| Memoria de Safari con varios modelos cargados | Medio | Un modelo a la vez en un Worker, descargarlo de memoria al terminar, modelos cuantizados |
| Open-Meteo restringe el histórico o cambia sus condiciones | Bajo | Clima opcional: entrada manual de temperatura y caché |
| La licencia AGPL de @imgly | Bajo (uso personal, código público) | Si algún día se distribuye, sustituir por otro modelo de recorte con licencia permisiva |
| Cambia la licencia de los pesos de FashionSigLIP | Bajo | Alternativa: CLIP base (con menor calidad en moda) |
| Esperar fotorrealismo del probador | Alto en expectativas | Se indica claramente "vista aproximada"; nivel 3 opcional en el Mac |

### Decisiones tomadas (28-11-2026)

| # | Decisión | Valor |
|---|---|---|
| 1 | Hosting | **GitHub Pages**, repo público en la cuenta `fransorbo` (nombre propuesto: `armario` → `https://fransorbo.github.io/armario/`) |
| 2 | Dispositivos | iPhone 14 Pro (iOS 27.2.1) principal; iPhone 15 Pro (iOS 26.6) secundario. **Los dos tienen WebGPU** (iOS 26+). El 14 Pro tiene menos RAM (6 GB frente a 8 GB): será la referencia de rendimiento |
| 2b | Datos entre los dos iPhone | **No se sincronizan solos** (cada uno tiene su IndexedDB). Para pasar datos de uno a otro: exportar ZIP → importar. Recomiendo usar uno como principal |
| 3 | Notificaciones | Atajos de iOS (por defecto). Web Push queda aparcado |
| 4 | Proxy de enlaces | Aparcado; entrada manual con captura. Se reevalúa en la Fase 3 |
| 5 | Try-on generativo en el Mac | Aparcado; se reevalúa tras la Fase 5 |
| 6 | Hugging Face experimental | Fuera |
| 7 | Moneda, unidades, idioma | EUR, cm/kg, español (configurables) |
| 8 | Tamaño del armario | ~100 prendas, sin confirmar. **La Fase 1 incluye alta en lote**: elegir varias fotos a la vez → recorte y sugerencias en cola → revisar y confirmar una a una. Estimado: 100 fotos ≈ 10–20 min de procesamiento en segundo plano con la app abierta |

### Decisiones pendientes originales (referencia)

1. **Repo público en GitHub** (para hosting gratis en GitHub Pages) o **Cloudflare Pages** con código privado. Recomiendo GitHub Pages: más sencillo, y tus datos nunca están en el repo. ¿Tienes cuenta de GitHub?
2. **Versión de iOS y modelo de iPhone.** Si tienes iOS 26 o posterior, la IA usa WebGPU (más rápido). Determina si los modelos van con soltura.
3. **Notificaciones:** ¿te basta con la automatización de Atajos (recomendado) o quieres Web Push más adelante con un Worker de Cloudflare (necesita cuenta gratuita de Cloudflare)?
4. **Proxy de enlaces de la wishlist** (Cloudflare Worker, opcional): ¿lo quieres o prefieres solo entrada manual con captura?
5. **Nivel 3 (try-on generativo en el Mac):** ¿te interesa como extra o lo descartamos?
6. **Hugging Face experimental:** confirmo que queda fuera salvo que me digas lo contrario.
7. **Moneda, unidades e idioma:** propongo euros, cm, kg y español.
8. **Volumen aproximado del armario** (50 / 150 / 300+ prendas): define cuánto hay que pulir la carga masiva en la Fase 1.

---

## Fuentes verificadas (28-11-2026)

- Hugging Face ZeroGPU (cuotas): <https://huggingface.co/docs/hub/spaces-zerogpu>, <https://discuss.huggingface.co/t/what-is-the-free-zerogpu-quota-for-1-space/178610>, <https://discuss.huggingface.co/t/zero-gpu-limit-reached-even-through-failed-attempts/177659>
- WebKit, política de almacenamiento: <https://webkit.org/blog/14403/updates-to-storage-policy/>; MDN cuotas: <https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria>
- Web Push en iOS: <https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/>, <https://developer.apple.com/forums/thread/735402>
- WebGPU en Safari 26: <https://web.dev/blog/webgpu-supported-major-browsers>
- Open-Meteo: <https://open-meteo.com/en/terms>, <https://open-meteo.com/en/pricing>, <https://open-meteo.com/en/docs/historical-weather-api>
- GitHub Pages, límites: <https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits>
- Cloudflare Pages, límites: <https://developers.cloudflare.com/pages/platform/limits/>; Workers: <https://developers.cloudflare.com/workers/platform/limits/>
- @imgly/background-removal (licencia y modelos): <https://www.npmjs.com/package/@imgly/background-removal>
- Marqo-FashionSigLIP (ONNX + Transformers.js): <https://huggingface.co/Marqo/marqo-fashionSigLIP>
- MediaPipe Pose Landmarker: <https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker>
- Apple, cuenta gratuita (7 días, 3 apps): <https://developer.apple.com/support/compare-memberships/>
