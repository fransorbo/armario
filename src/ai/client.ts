import type { ProcessRequest, ProcessResult, WorkerMsg } from './worker';

type Progress = (stage: string, pct?: number) => void;

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (r: ProcessResult) => void; reject: (e: Error) => void; onProgress?: Progress }>();
let chain: Promise<unknown> = Promise.resolve();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<WorkerMsg>) => {
      const msg = e.data;
      const p = pending.get(msg.id);
      if (!p) return;
      if (msg.type === 'progress') p.onProgress?.(msg.stage, msg.pct);
      else {
        pending.delete(msg.id);
        if (msg.type === 'result') p.resolve(msg.result);
        else p.reject(new Error(msg.error));
      }
    };
    worker.onerror = (e) => {
      for (const p of pending.values()) p.reject(new Error(e.message || 'Error en el proceso de IA'));
      pending.clear();
      worker?.terminate();
      worker = null; // se recrea en la siguiente petición
    };
  }
  return worker;
}

/** Procesa una foto en el Worker. Las peticiones se atienden de una en una. */
export function processImage(image: Blob, opts: { removeBg: boolean; embed: boolean }, onProgress?: Progress): Promise<ProcessResult> {
  const run = () => new Promise<ProcessResult>((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject, onProgress });
    const req: ProcessRequest = { id, type: 'process', image, removeBg: opts.removeBg, embed: opts.embed };
    getWorker().postMessage(req);
  });
  const p = chain.then(run, run);
  chain = p.catch(() => {});
  return p;
}
