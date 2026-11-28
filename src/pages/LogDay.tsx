import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Category } from '../db/db';
import { CATEGORIES, CATEGORY_ORDER, OCCASIONS } from '../lib/taxonomy';
import { saveWearLog, wearStats } from '../lib/wear';
import { formatLongDate, isoDate } from '../lib/util';
import { Chips, GarmentThumb, Header, Img } from '../components/ui';

/** Registrar lo que llevaste un día: tocar prendas → Guardar. */
export default function LogDay() {
  const { date = isoDate() } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const garments = useLiveQuery(() => db.garments.where('archived').equals(0).toArray(), []);
  const logs = useLiveQuery(() => db.wearLogs.toArray(), []);
  const [selected, setSelected] = useState<string[] | null>(null);
  const [occasion, setOccasion] = useState<string[]>([]);
  const [rating, setRating] = useState<number | undefined>();
  const [comment, setComment] = useState('');
  const [cat, setCat] = useState<Category | 'todas'>('todas');
  const [q, setQ] = useState('');

  const existing = logs?.find((l) => l.date === date);

  useEffect(() => {
    if (selected !== null || !logs) return;
    const from = params.get('desde');
    const base = existing ?? (from ? logs.find((l) => l.date === from) : undefined);
    setSelected(base?.garmentIds ?? []);
    if (existing) {
      setOccasion(existing.occasion ? [existing.occasion] : []);
      setRating(existing.rating);
      setComment(existing.comment ?? '');
    }
  }, [logs, existing, params, selected]);

  const stats = useMemo(() => wearStats(logs ?? []), [logs]);
  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (garments ?? [])
      .filter((g) => (cat === 'todas' || g.category === cat) && (!term || g.name.toLowerCase().includes(term) || g.colorPrimary?.includes(term)))
      // Primero lo que más usas y más reciente; lo no disponible, al final
      .sort((a, b) => {
        const av = a.status === 'disponible' ? 0 : 1, bv = b.status === 'disponible' ? 0 : 1;
        if (av !== bv) return av - bv;
        const sa = stats.get(a.id), sb = stats.get(b.id);
        return (sb?.last ?? '').localeCompare(sa?.last ?? '') || (sb?.count ?? 0) - (sa?.count ?? 0) || a.name.localeCompare(b.name);
      });
  }, [garments, cat, q, stats]);

  if (!garments || selected === null) return null;
  const byId = new Map(garments.map((g) => [g.id, g]));
  const toggle = (id: string) => setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  async function save() {
    await saveWearLog(date, selected!, { occasion: occasion[0], rating, comment: comment.trim() || undefined });
    nav(-1);
  }

  return (
    <div className="page with-sticky">
      <Header title={date === isoDate() ? 'Hoy llevo…' : 'Ese día llevé…'} left={<Link to="/" className="back">‹ Volver</Link>} />
      <p className="date-line">{formatLongDate(date)}</p>

      <div className="selected-strip">
        {selected.length === 0 ? <span className="muted small">Toca las prendas que llevas</span> :
          selected.map((id) => (
            <button key={id} className="sel-item" onClick={() => toggle(id)} aria-label="Quitar">
              <Img id={byId.get(id)?.imageIds.thumb} /><span>✕</span>
            </button>
          ))}
      </div>

      <div className="tabs-scroll">
        {(['todas', ...CATEGORY_ORDER] as const).map((c) => (
          <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c === 'todas' ? 'Todas' : CATEGORIES[c]}</button>
        ))}
      </div>
      {garments.length > 24 && <input type="search" className="search-inline" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />}

      <div className="grid">
        {list.map((g) => <GarmentThumb key={g.id} g={g} selected={selected.includes(g.id)} onClick={() => toggle(g.id)} />)}
      </div>

      <details className="card">
        <summary>Ocasión, valoración y nota (opcional)</summary>
        <Chips options={OCCASIONS} value={occasion} onChange={setOccasion} multi={false} />
        <div className="seg rating">
          {[1, 2, 3, 4, 5].map((n) => <button key={n} className={rating === n ? 'on' : ''} onClick={() => setRating(rating === n ? undefined : n)}>{'★'.repeat(n)}</button>)}
        </div>
        <textarea rows={2} placeholder="¿Cómo te sentiste?" value={comment} onChange={(e) => setComment(e.target.value)} />
      </details>

      <div className="sticky-actions">
        {existing && <button className="secondary" onClick={async () => { if (confirm('¿Borrar el registro de este día?')) { await saveWearLog(date, []); nav(-1); } }}>Borrar día</button>}
        <button className="primary" onClick={save} disabled={!selected.length && !existing}>Guardar ({selected.length})</button>
      </div>
    </div>
  );
}
