import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Category, type GarmentStatus, type Season } from '../db/db';
import { CATEGORIES, CATEGORY_ORDER, SEASONS, STATUSES, subById } from '../lib/taxonomy';
import { enqueuePhotos } from '../lib/garments';
import { wearStats } from '../lib/wear';
import { Chips, Empty, GarmentThumb, Header } from '../components/ui';

type Sort = 'recientes' | 'nombre' | 'masusadas' | 'menosusadas';

export default function Closet() {
  const nav = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [cats, setCats] = useState<Category[]>([]);
  const [statuses, setStatuses] = useState<GarmentStatus[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [sort, setSort] = useState<Sort>('recientes');
  const [showFilters, setShowFilters] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState(false);

  const garments = useLiveQuery(() => db.garments.toArray(), []) ?? [];
  const logs = useLiveQuery(() => db.wearLogs.toArray(), []) ?? [];
  const queueCount = useLiveQuery(() => db.queue.count(), []) ?? 0;
  const stats = useMemo(() => wearStats(logs), [logs]);

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    const r = garments.filter((g) =>
      (showArchived ? g.archived === 1 : g.archived === 0) &&
      (!cats.length || cats.includes(g.category)) &&
      (!statuses.length || statuses.includes(g.status)) &&
      (!seasons.length || seasons.some((s) => g.seasons.includes(s))) &&
      (!term || [g.name, g.brand, g.colorPrimary, g.colorSecondary, subById(g.subcategory)?.es, ...g.materials.map((m) => m.name)]
        .some((x) => x?.toLowerCase().includes(term))));
    const n = (id: string) => stats.get(id)?.count ?? 0;
    r.sort((a, b) =>
      sort === 'nombre' ? a.name.localeCompare(b.name, 'es')
        : sort === 'masusadas' ? n(b.id) - n(a.id)
          : sort === 'menosusadas' ? n(a.id) - n(b.id)
            : b.createdAt - a.createdAt);
    return r;
  }, [garments, q, cats, statuses, seasons, sort, stats, showArchived]);

  const activeFilters = cats.length + statuses.length + seasons.length;

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setAdding(true);
    try {
      await enqueuePhotos([...files]);
      nav('/revisar');
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="page">
      <Header
        title="Armario"
        right={<button className="primary-sm" disabled={adding} onClick={() => setMenu(true)}>{adding ? 'Leyendo…' : '+ Añadir'}</button>}
      />
      {menu && (
        <div className="sheet-backdrop" onClick={() => setMenu(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <button className="sheet-btn" onClick={() => { setMenu(false); fileRef.current?.click(); }}>
              <b>Fotos</b><span>Haz una foto o elige una o varias del carrete</span>
            </button>
            <button className="sheet-btn" onClick={() => { setMenu(false); nav('/anadir-enlace'); }}>
              <b>Enlace de una tienda</b><span>Pega el enlace y se rellenan nombre, precio, composición y foto</span>
            </button>
            <button className="sheet-btn cancel" onClick={() => setMenu(false)}>Cancelar</button>
          </div>
        </div>
      )}
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />

      {queueCount > 0 && (
        <Link to="/revisar" className="banner info">{queueCount} {queueCount === 1 ? 'foto' : 'fotos'} por revisar →</Link>
      )}

      <div className="searchbar">
        <input type="search" placeholder="Buscar por nombre, marca, color, tejido…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className={`chip ${activeFilters ? 'on' : ''}`} onClick={() => setShowFilters(!showFilters)}>
          Filtros{activeFilters ? ` (${activeFilters})` : ''}
        </button>
      </div>

      {showFilters && (
        <div className="filters">
          <Chips options={CATEGORY_ORDER} value={cats} onChange={setCats} labels={CATEGORIES} />
          <Chips options={Object.keys(STATUSES) as GarmentStatus[]} value={statuses} onChange={setStatuses} labels={STATUSES} />
          <Chips options={Object.keys(SEASONS) as Season[]} value={seasons} onChange={setSeasons} labels={SEASONS} />
          <div className="row-between">
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="recientes">Añadidas recientemente</option>
              <option value="nombre">Nombre</option>
              <option value="masusadas">Más usadas</option>
              <option value="menosusadas">Menos usadas</option>
            </select>
            <label className="check"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Archivadas</label>
          </div>
          {activeFilters > 0 && <button className="link-btn" onClick={() => { setCats([]); setStatuses([]); setSeasons([]); }}>Quitar filtros</button>}
        </div>
      )}

      <p className="muted small">{list.length} {list.length === 1 ? 'prenda' : 'prendas'}</p>

      {garments.length === 0 ? (
        <Empty>
          <p><b>Tu armario está vacío.</b></p>
          <p>Pulsa <b>+ Añadir</b> y elige una o varias fotos del carrete (o haz una foto). La app quita el fondo y sugiere tipo y colores, todo en tu iPhone.</p>
          <p className="small muted">Consejo: fotografía cada prenda extendida o colgada, sobre un fondo liso y con buena luz.</p>
        </Empty>
      ) : (
        <div className="grid">
          {list.map((g) => (
            <GarmentThumb key={g.id} g={g} onClick={() => nav(`/prenda/${g.id}`)}
              badge={g.status !== 'disponible' ? <span className="status-badge">{STATUSES[g.status]}</span> : undefined} />
          ))}
        </div>
      )}
    </div>
  );
}
