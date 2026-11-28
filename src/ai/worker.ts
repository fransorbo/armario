/// <reference lib="webworker" />
// Todo el trabajo pesado de IA ocurre aquí, fuera del hilo de la interfaz.
// Las fotos nunca salen del dispositivo: solo se descargan los modelos (una vez).
import { removeBackground } from '@imgly/background-removal';
import { AutoProcessor, SiglipVisionModel, RawImage, env, type PreTrainedModel, type Processor } from '@huggingface/transformers';
import { dominantColors } from '../lib/colors';

declare const self: DedicatedWorkerGlobalScope;

const MODEL = 'Marqo/marqo-fashionSigLIP';
env.allowLocalModels = false;
env.useBrowserCache = true;

export interface ProcessRequest {
  id: number;
  type: 'process';
  image: Blob;
  removeBg: boolean;
  embed: boolean;
}
export interface ProcessResult {
  cutout: Blob; cutoutW: number; cutoutH: number;
  thumb: Blob; thumbW: number; thumbH: number;
  colors: ReturnType<typeof dominantColors>;
  embedding?: Float32Array;
  device?: string;
  bgRemoved: boolean;
}
export type WorkerMsg =
  | { id: number; type: 'result'; result: ProcessResult }
  | { id: number; type: 'error'; error: string }
  | { id: number; type: 'progress'; stage: string; pct?: number };

type Vision = { processor: Processor; model: PreTrainedModel; device: string };
let vision: Vision | null = null;
let visionLoading: Promise<Vision> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | undefined;

function post(msg: WorkerMsg, transfer: Transferable[] = []) {
  self.postMessage(msg, transfer);
}

async function loadVision(reqId: number): Promise<Vision> {
  if (vision) return vision;
  if (!visionLoading) {
    visionLoading = (async () => {
      const progress_callback = (p: { status: string; progress?: number; file?: string }) => {
        if (p.status === 'progress' && p.file?.endsWith('.onnx')) {
          post({ id: reqId, type: 'progress', stage: 'Descargando modelo de etiquetado', pct: p.progress });
        }
      };
      const processor = await AutoProcessor.from_pretrained(MODEL);
      const devices: ('webgpu' | 'wasm')[] = 'gpu' in navigator ? ['webgpu', 'wasm'] : ['wasm'];
      let lastErr: unknown;
      for (const device of devices) {
        try {
          const model = await SiglipVisionModel.from_pretrained(MODEL, { dtype: 'q4', device, progress_callback });
          const v: Vision = { processor, model, device };
          vision = v;
          return v;
        } catch (e) {
          lastErr = e;
        }
      }
      throw lastErr;
    })().finally(() => { visionLoading = null; });
  }
  return visionLoading;
}

/** Libera el modelo tras un rato sin uso (Safari cierra pestañas que gastan mucha memoria). */
function scheduleRelease() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(async () => {
    const v = vision;
    vision = null;
    await v?.model.dispose().catch(() => {});
  }, 90_000);
}

async function canvasToBlob(c: OffscreenCanvas, alpha: boolean): Promise<Blob> {
  if (alpha) {
    // WebP con transparencia si el navegador lo codifica; si no, PNG
    const webp = await c.convertToBlob({ type: 'image/webp', quality: 0.9 });
    return webp.type === 'image/webp' ? webp : c.convertToBlob({ type: 'image/png' });
  }
  return c.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
}

function fit(w: number, h: number, max: number) {
  const k = Math.min(1, max / Math.max(w, h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

/** Recorta los márgenes transparentes y deja un pequeño margen alrededor de la prenda. */
function alphaBounds(data: Uint8ClampedArray, w: number, h: number) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 24) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return { x: 0, y: 0, w, h };
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.04);
  const x = Math.max(0, x0 - pad), y = Math.max(0, y0 - pad);
  return { x, y, w: Math.min(w, x1 + pad + 1) - x, h: Math.min(h, y1 + pad + 1) - y };
}

async function process(req: ProcessRequest): Promise<ProcessResult> {
  clearTimeout(idleTimer);
  let source: Blob = req.image;
  let bgRemoved = false;
  if (req.removeBg) {
    post({ id: req.id, type: 'progress', stage: 'Quitando el fondo' });
    source = await removeBackground(req.image, {
      model: 'isnet_quint8',
      output: { format: 'image/png' },
      progress: (key: string, current: number, total: number) => {
        if (key.startsWith('fetch')) post({ id: req.id, type: 'progress', stage: 'Descargando modelo de recorte', pct: total ? (current / total) * 100 : undefined });
      },
    });
    bgRemoved = true;
  }

  // Recorte ajustado + tamaño máximo 1024 px
  const bmp = await createImageBitmap(source);
  const [sw, sh] = fit(bmp.width, bmp.height, 1600);
  const full = new OffscreenCanvas(sw, sh);
  const fctx = full.getContext('2d', { willReadFrequently: true })!;
  fctx.drawImage(bmp, 0, 0, sw, sh);
  bmp.close();
  const fullData = fctx.getImageData(0, 0, sw, sh).data;
  const b = bgRemoved ? alphaBounds(fullData, sw, sh) : { x: 0, y: 0, w: sw, h: sh };
  const [cw, ch] = fit(b.w, b.h, 1024);
  const cut = new OffscreenCanvas(cw, ch);
  const cctx = cut.getContext('2d', { willReadFrequently: true })!;
  cctx.drawImage(full, b.x, b.y, b.w, b.h, 0, 0, cw, ch);
  const cutout = await canvasToBlob(cut, bgRemoved);

  const [tw, th] = fit(cw, ch, 400);
  const tc = new OffscreenCanvas(tw, th);
  tc.getContext('2d')!.drawImage(cut, 0, 0, tw, th);
  const thumb = await canvasToBlob(tc, bgRemoved);

  // Colores: con recorte, solo la prenda; sin recorte, el centro de la foto
  post({ id: req.id, type: 'progress', stage: 'Detectando colores' });
  let colorData: Uint8ClampedArray;
  if (bgRemoved) colorData = cctx.getImageData(0, 0, cw, ch).data;
  else colorData = cctx.getImageData(Math.round(cw * 0.25), Math.round(ch * 0.25), Math.max(1, Math.round(cw * 0.5)), Math.max(1, Math.round(ch * 0.5))).data;
  const colors = dominantColors(colorData);

  let embedding: Float32Array | undefined;
  let device: string | undefined;
  if (req.embed) {
    const v = await loadVision(req.id);
    if (v) {
      post({ id: req.id, type: 'progress', stage: 'Reconociendo la prenda' });
      // El modelo espera la prenda sobre fondo blanco
      const white = new OffscreenCanvas(cw, ch);
      const wctx = white.getContext('2d')!;
      wctx.fillStyle = '#fff';
      wctx.fillRect(0, 0, cw, ch);
      wctx.drawImage(cut, 0, 0);
      const img = await RawImage.fromBlob(await white.convertToBlob({ type: 'image/png' }));
      const inputs = await v.processor(img);
      const out = await v.model(inputs);
      const t = out.image_embeds.normalize();
      embedding = new Float32Array(t.data as Float32Array);
      device = v.device;
      scheduleRelease();
    }
  }

  return { cutout, cutoutW: cw, cutoutH: ch, thumb, thumbW: tw, thumbH: th, colors, embedding, device, bgRemoved };
}

self.onmessage = async (e: MessageEvent<ProcessRequest>) => {
  const req = e.data;
  try {
    const result = await process(req);
    post({ id: req.id, type: 'result', result }, result.embedding ? [result.embedding.buffer] : []);
  } catch (err) {
    post({ id: req.id, type: 'error', error: err instanceof Error ? err.message : String(err) });
  }
};
