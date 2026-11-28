import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Garment } from '../db/db';
import { removeGarment, replaceGarmentPhoto, saveGarment } from '../lib/garments';
import { GarmentForm, PhotoBlock } from '../components/GarmentForm';
import { Header } from '../components/ui';
import { daysBetween, formatMoney, isoDate, parseIsoDate } from '../lib/util';

export default function GarmentPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const stored = useLiveQuery(() => db.garments.get(id), [id]);
  const logs = useLiveQuery(() => db.wearLogs.where('garmentIds').equals(id).toArray(), [id]) ?? [];
  const [g, setG] = useState<Garment | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string>();

  useEffect(() => { if (stored && !dirty) setG(stored); }, [stored, dirty]);

  if (stored === undefined) return null;
  if (!stored || !g) return <div className="page"><Header title="Prenda" left={<Link to="/armario" className="back">‹ Armario</Link>} /><p className="empty">No existe esta prenda.</p></div>;

  const wears = logs.length;
  const last = logs.map((l) => l.date).sort().at(-1);
  const cpw = g.price != null && wears ? g.price / wears : undefined;

  async function save() {
    await saveGarment(g!);
    setDirty(false);
  }

  async function replace(f: File) {
    setBusy('Procesando…');
    try {
      const next = await replaceGarmentPhoto(g!, f, (s) => setBusy(s));
      setG(next);
      await saveGarment(next);
      setDirty(false);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  async function remove() {
    const msg = wears
      ? 'Esta prenda tiene usos registrados. Se archivará (sale del armario pero conserva su historial). ¿Continuar?'
      : '¿Borrar esta prenda y sus fotos? No se puede deshacer.';
    if (!confirm(msg)) return;
    await removeGarment(g!.id);
    nav('/armario', { replace: true });
  }

  return (
    <div className="page">
      <Header
        title={stored.name}
        left={<Link to="/armario" className="back">‹ Armario</Link>}
        right={dirty ? <button className="primary-sm" onClick={save}>Guardar</button> : undefined}
      />
      <div className="stats">
        <div><b>{wears}</b><span>puestas</span></div>
        <div><b>{last ? `${daysBetween(last, isoDate())} d` : '—'}</b><span>desde la última</span></div>
        <div><b>{cpw != null ? formatMoney(cpw, g.currency) : '—'}</b><span>coste por uso</span></div>
      </div>
      {last && <p className="muted small center">Última vez: {parseIsoDate(last).toLocaleDateString('es-ES')}</p>}

      <GarmentForm value={g} onChange={(n) => { setG(n); setDirty(true); }}
        photo={<PhotoBlock g={g} onReplace={replace} busy={busy} />} />

      {stored.archived === 1 && (
        <button className="secondary wide" onClick={async () => { await db.garments.update(g.id, { archived: 0 }); }}>Devolver al armario</button>
      )}
      <button className="danger wide" onClick={remove}>{wears ? 'Archivar prenda' : 'Borrar prenda'}</button>

      {dirty && (
        <div className="sticky-actions">
          <button className="secondary" onClick={() => { setG(stored); setDirty(false); }}>Descartar cambios</button>
          <button className="primary" onClick={save}>Guardar</button>
        </div>
      )}
    </div>
  );
}
