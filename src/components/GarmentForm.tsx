import { useMemo, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Category, type Garment, type GarmentStatus, type Season } from '../db/db';
import {
  CATEGORIES, CATEGORY_ORDER, FORMALITY, LENGTHS, MATERIALS, OCCASIONS, PATTERNS, SEASONS, SILHOUETTES, STATUSES,
  SUBCATEGORIES, subById,
} from '../lib/taxonomy';
import { NAMED_COLORS } from '../lib/colors';
import { AiBadge, Chips, Img } from './ui';

interface Props {
  value: Garment;
  onChange: (g: Garment) => void;
  photo?: ReactNode;
}

const num = (s: string) => (s.trim() === '' ? undefined : Number(s.replace(',', '.')));

export function GarmentForm({ value: g, onChange, photo }: Props) {
  const set = <K extends keyof Garment>(k: K, v: Garment[K]) => onChange({ ...g, [k]: v });
  const ai = g.ai ?? {};
  const isAi = (k: keyof Garment) => ai[k as string] && ai[k as string].value === g[k];
  const [more, setMore] = useState(false);

  const brands = useLiveQuery(async () => {
    const all = await db.garments.orderBy('brand').uniqueKeys();
    return all.filter(Boolean) as string[];
  }, []) ?? [];
  const subs = useMemo(() => SUBCATEGORIES.filter((s) => s.category === g.category), [g.category]);
  const detected = (g.colors ?? []).map((c) => c.name);
  const colorOptions = [...new Set([...detected, ...NAMED_COLORS.map((c) => c.name)])];

  function pickSub(id: string) {
    const s = subById(id);
    if (!s) return set('subcategory', undefined);
    // Al cambiar el tipo, se proponen sus valores por defecto si no los habías tocado
    onChange({
      ...g, subcategory: s.id, category: s.category,
      name: !g.name || g.name === subById(g.subcategory)?.es ? s.es : g.name,
      seasons: g.seasons.length ? g.seasons : [...s.seasons],
      tempMin: g.tempMin ?? s.tempMin, tempMax: g.tempMax ?? s.tempMax,
      formality: g.formality ?? s.formality, volumeL: g.volumeL ?? s.volumeL,
    });
  }

  return (
    <div className="form">
      {photo}

      <label className="field">
        <span>Nombre</span>
        <input value={g.name} onChange={(e) => set('name', e.target.value)} placeholder="Camisa Oxford azul" />
      </label>

      <div className="row2">
        <label className="field">
          <span>Categoría</span>
          <select value={g.category} onChange={(e) => onChange({ ...g, category: e.target.value as Category, subcategory: undefined })}>
            {CATEGORY_ORDER.map((c) => <option key={c} value={c}>{CATEGORIES[c]}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Tipo {isAi('subcategory') && <AiBadge confidence={ai.subcategory.confidence} />}</span>
          <select value={g.subcategory ?? ''} onChange={(e) => pickSub(e.target.value)}>
            <option value="">—</option>
            {subs.map((s) => <option key={s.id} value={s.id}>{s.es}</option>)}
          </select>
        </label>
      </div>

      <label className="field">
        <span>Estado</span>
        <select value={g.status} onChange={(e) => set('status', e.target.value as GarmentStatus)}>
          {Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>

      <div className="row2">
        <label className="field">
          <span>Color principal {isAi('colorPrimary') && <AiBadge />}</span>
          <select value={g.colorPrimary ?? ''} onChange={(e) => set('colorPrimary', e.target.value || undefined)}>
            <option value="">—</option>
            {colorOptions.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Color secundario</span>
          <select value={g.colorSecondary ?? ''} onChange={(e) => set('colorSecondary', e.target.value || undefined)}>
            <option value="">—</option>
            {colorOptions.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      </div>
      {!!g.colors?.length && (
        <div className="swatches" aria-label="Colores detectados">
          {g.colors.map((c) => (
            <span key={c.name} className="swatch"><i style={{ background: c.hex }} />{c.name} {Math.round(c.share * 100)}%</span>
          ))}
        </div>
      )}

      <div className="row2">
        <label className="field">
          <span>Estampado {isAi('pattern') && <AiBadge confidence={ai.pattern.confidence} />}</span>
          <select value={g.pattern ?? ''} onChange={(e) => set('pattern', e.target.value || undefined)}>
            <option value="">—</option>
            {PATTERNS.map((p) => <option key={p.id} value={p.id}>{p.es}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Corte / silueta</span>
          <select value={g.silhouette ?? ''} onChange={(e) => set('silhouette', e.target.value || undefined)}>
            <option value="">—</option>
            {SILHOUETTES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
      </div>

      <div className="field">
        <span>Composición</span>
        <MaterialsEditor value={g.materials} onChange={(m) => set('materials', m)} />
      </div>

      <div className="field">
        <span>Temporadas</span>
        <Chips options={Object.keys(SEASONS) as Season[]} value={g.seasons} onChange={(v) => set('seasons', v)} labels={SEASONS} />
      </div>

      <div className="row2">
        <label className="field">
          <span>Temperatura mín. (°C)</span>
          <input inputMode="numeric" value={g.tempMin ?? ''} onChange={(e) => set('tempMin', num(e.target.value))} />
        </label>
        <label className="field">
          <span>Temperatura máx. (°C)</span>
          <input inputMode="numeric" value={g.tempMax ?? ''} onChange={(e) => set('tempMax', num(e.target.value))} />
        </label>
      </div>

      <div className="field">
        <span>Ocasiones</span>
        <Chips options={OCCASIONS} value={g.occasions} onChange={(v) => set('occasions', v)} />
      </div>

      <div className="field">
        <span>Formalidad</span>
        <div className="seg">
          {[1, 2, 3, 4, 5].map((n) => (
            <button type="button" key={n} className={g.formality === n ? 'on' : ''} onClick={() => set('formality', g.formality === n ? undefined : n)} title={FORMALITY[n]}>{n}</button>
          ))}
        </div>
        {g.formality && <small>{FORMALITY[g.formality]}</small>}
      </div>

      <div className="row2">
        <label className="field">
          <span>Marca</span>
          <input list="brands" value={g.brand ?? ''} onChange={(e) => set('brand', e.target.value || undefined)} />
          <datalist id="brands">{brands.map((b) => <option key={b} value={b} />)}</datalist>
        </label>
        <label className="field">
          <span>Talla</span>
          <input value={g.size ?? ''} onChange={(e) => set('size', e.target.value || undefined)} />
        </label>
      </div>

      <div className="row2">
        <label className="field">
          <span>Precio ({g.currency ?? 'EUR'})</span>
          <input inputMode="decimal" value={g.price ?? ''} onChange={(e) => set('price', num(e.target.value))} />
        </label>
        <label className="field">
          <span>Fecha de compra</span>
          <input type="date" value={g.purchaseDate ?? ''} onChange={(e) => set('purchaseDate', e.target.value || undefined)} />
        </label>
      </div>

      <button type="button" className="link-btn" onClick={() => setMore(!more)}>{more ? 'Menos campos' : 'Más campos (tienda, enlace, largo, volumen…)'}</button>
      {more && (
        <>
          <div className="row2">
            <label className="field">
              <span>Tienda</span>
              <input value={g.store ?? ''} onChange={(e) => set('store', e.target.value || undefined)} />
            </label>
            <label className="field">
              <span>Largo</span>
              <select value={g.length ?? ''} onChange={(e) => set('length', e.target.value || undefined)}>
                <option value="">—</option>
                {LENGTHS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          </div>
          <label className="field">
            <span>Enlace</span>
            <input type="url" value={g.url ?? ''} onChange={(e) => set('url', e.target.value || undefined)} placeholder="https://" />
          </label>
          <div className="row2">
            <label className="field">
              <span>Volumen en maleta (L)</span>
              <input inputMode="decimal" value={g.volumeL ?? ''} onChange={(e) => set('volumeL', num(e.target.value))} />
            </label>
            <label className="field">
              <span>Peso (g)</span>
              <input inputMode="numeric" value={g.weightG ?? ''} onChange={(e) => set('weightG', num(e.target.value))} />
            </label>
          </div>
          <label className="check">
            <input type="checkbox" checked={!!g.waterproof} onChange={(e) => set('waterproof', e.target.checked)} /> Impermeable
          </label>
        </>
      )}

      <label className="field">
        <span>Notas</span>
        <textarea rows={2} value={g.notes ?? ''} onChange={(e) => set('notes', e.target.value || undefined)} />
      </label>
    </div>
  );
}

function MaterialsEditor({ value, onChange }: { value: Garment['materials']; onChange: (v: Garment['materials']) => void }) {
  const rows = value.length ? value : [];
  const total = rows.reduce((s, m) => s + (m.pct ?? 0), 0);
  return (
    <div className="materials">
      {rows.map((m, i) => (
        <div className="mat-row" key={i}>
          <input list="materials" value={m.name} placeholder="algodón"
            onChange={(e) => onChange(rows.map((r, j) => (j === i ? { ...r, name: e.target.value } : r)))} />
          <input inputMode="numeric" className="pct" value={m.pct ?? ''} placeholder="%"
            onChange={(e) => onChange(rows.map((r, j) => (j === i ? { ...r, pct: e.target.value ? Number(e.target.value) : undefined } : r)))} />
          <button type="button" className="icon-btn" aria-label="Quitar" onClick={() => onChange(rows.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <datalist id="materials">{MATERIALS.map((m) => <option key={m} value={m} />)}</datalist>
      <div className="mat-foot">
        <button type="button" className="link-btn" onClick={() => onChange([...rows, { name: '' }])}>+ Añadir material</button>
        {total > 0 && total !== 100 && <small className="warn">Suma {total}%</small>}
      </div>
    </div>
  );
}

export function PhotoBlock({ g, onReplace, busy }: { g: Garment; onReplace?: (f: File) => void; busy?: string }) {
  const [showOriginal, setShowOriginal] = useState(false);
  return (
    <div className="photo-block">
      <div className="photo-frame checker">
        <Img id={showOriginal ? g.imageIds.original : g.imageIds.cutout ?? g.imageIds.original} alt={g.name} />
        {busy && <div className="photo-busy"><span className="spinner" />{busy}</div>}
      </div>
      <div className="photo-actions">
        {g.imageIds.cutout && g.imageIds.original && (
          <button type="button" className="link-btn" onClick={() => setShowOriginal(!showOriginal)}>
            {showOriginal ? 'Ver recorte' : 'Ver original'}
          </button>
        )}
        {onReplace && (
          <label className="link-btn">
            Cambiar foto
            <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onReplace(f); e.target.value = ''; }} />
          </label>
        )}
      </div>
    </div>
  );
}
