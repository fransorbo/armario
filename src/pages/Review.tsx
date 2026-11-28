import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Garment } from '../db/db';
import { confirmQueueItem, discardQueueItem, emptyGarment, onQueueProgress, retryQueueItem, runQueue } from '../lib/garments';
import { GarmentForm } from '../components/GarmentForm';
import { Empty, Header, Img } from '../components/ui';

/** Lista de fotos subidas: procesándose, listas para revisar o con error. */
export function ReviewList() {
  const nav = useNavigate();
  const items = useLiveQuery(() => db.queue.orderBy('createdAt').toArray(), []) ?? [];
  const [progress, setProgress] = useState<Record<string, string>>({});
  // Al añadir desde un enlace, abrir la revisión en cuanto esté lista
  const [params] = useSearchParams();
  const nuevo = params.get('nuevo');
  const nuevoListo = items.some((i) => i.id === nuevo && i.state === 'listo');
  useEffect(() => { if (nuevo && nuevoListo) nav(`/revisar/${nuevo}`, { replace: true }); }, [nuevo, nuevoListo, nav]);

  useEffect(() => {
    void runQueue();
    return onQueueProgress((id, stage, pct) =>
      setProgress((p) => ({ ...p, [id]: pct != null ? `${stage} ${Math.round(pct)}%` : stage })));
  }, []);

  const ready = items.filter((i) => i.state === 'listo');
  const waiting = items.filter((i) => i.state === 'pendiente' || i.state === 'procesando').length;

  return (
    <div className="page">
      <Header title="Revisar fotos" left={<Link to="/armario" className="back">‹ Armario</Link>} />
      {waiting > 0 && (
        <p className="banner info"><span className="spinner" /> Procesando {waiting} {waiting === 1 ? 'foto' : 'fotos'} en tu iPhone. Mantén la app abierta. La primera vez descarga los modelos (~100 MB, solo una vez).</p>
      )}
      {items.length === 0 && <Empty><p>No hay fotos pendientes.</p></Empty>}
      {ready.length > 0 && <p className="muted small">Toca cada prenda para revisar lo que sugirió la IA y guardarla.</p>}
      <div className="grid">
        {items.map((it) => (
          <button key={it.id} className={`gthumb q-${it.state}`} disabled={it.state !== 'listo' && it.state !== 'error'}
            onClick={() => (it.state === 'listo' ? nav(`/revisar/${it.id}`) : undefined)}>
            <Img id={it.thumbId ?? it.originalId} />
            <span className="gname">
              {it.state === 'listo' && (it.draft?.name ?? 'Lista')}
              {it.state === 'pendiente' && 'En cola'}
              {it.state === 'procesando' && (progress[it.id] ?? 'Procesando…')}
              {it.state === 'error' && 'Error'}
            </span>
            {it.state === 'error' && (
              <span className="q-actions">
                <span className="small">{it.error}</span>
                <span className="link-btn" onClick={(e) => { e.stopPropagation(); void retryQueueItem(it.id); }}>Reintentar</span>
                <span className="link-btn danger" onClick={(e) => { e.stopPropagation(); void discardQueueItem(it.id); }}>Descartar</span>
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Revisión de una foto procesada → se convierte en prenda. */
export function ReviewItem() {
  const { id = '' } = useParams();
  // key: al pasar a la siguiente foto, el formulario empieza de cero
  return <ReviewItemInner key={id} id={id} />;
}

function ReviewItemInner({ id }: { id: string }) {
  const nav = useNavigate();
  const item = useLiveQuery(() => db.queue.get(id), [id]);
  const [g, setG] = useState<Garment | null>(null);

  useEffect(() => {
    if (item && item.id === id && !g) setG({ ...emptyGarment(), ...item.draft, imageIds: { original: item.originalId, cutout: item.cutoutId, thumb: item.thumbId } });
  }, [item, g, id]);

  async function nextOrBack() {
    const next = await db.queue.where('state').equals('listo').sortBy('createdAt').then((r) => r.find((x) => x.id !== id));
    nav(next ? `/revisar/${next.id}` : '/revisar', { replace: true });
  }

  if (item === undefined) return null;
  if (!item) return <div className="page"><Header title="Revisar" left={<Link to="/revisar" className="back">‹ Volver</Link>} /><Empty>Esta foto ya se revisó.</Empty></div>;
  if (!g) return null;

  return (
    <div className="page">
      <Header title="Nueva prenda" left={<Link to="/revisar" className="back">‹ Fotos</Link>} />
      <GarmentForm
        value={g}
        onChange={setG}
        photo={<div className="photo-block"><div className="photo-frame checker"><Img id={g.imageIds.cutout ?? g.imageIds.original} /></div></div>}
      />
      <div className="sticky-actions">
        <button className="secondary" onClick={async () => { if (confirm('¿Descartar esta foto?')) { await discardQueueItem(id); await nextOrBack(); } }}>Descartar</button>
        <button className="primary" onClick={async () => { await confirmQueueItem(id, g); await nextOrBack(); }}>Guardar prenda</button>
      </div>
    </div>
  );
}
