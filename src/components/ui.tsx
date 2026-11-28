import { useEffect, useState, type ReactNode } from 'react';
import { imageUrl } from '../lib/images';
import type { Garment } from '../db/db';

export function useImageUrl(id?: string) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let alive = true;
    imageUrl(id).then((u) => alive && setUrl(u));
    return () => { alive = false; };
  }, [id]);
  return url;
}

export function Img({ id, alt = '', className }: { id?: string; alt?: string; className?: string }) {
  const url = useImageUrl(id);
  return url ? <img src={url} alt={alt} className={className} loading="lazy" decoding="async" />
    : <div className={`img-ph ${className ?? ''}`} aria-hidden />;
}

export function GarmentThumb({ g, selected, onClick, badge }: { g: Garment; selected?: boolean; onClick?: () => void; badge?: ReactNode }) {
  return (
    <button type="button" className={`gthumb ${selected ? 'sel' : ''} ${g.status !== 'disponible' ? 'unavail' : ''}`} onClick={onClick}>
      <Img id={g.imageIds.thumb ?? g.imageIds.cutout} alt={g.name} />
      <span className="gname">{g.name}</span>
      {badge}
      {selected && <span className="check" aria-label="seleccionada">✓</span>}
    </button>
  );
}

export function Chips<T extends string>({ options, value, onChange, labels, multi = true }: {
  options: readonly T[]; value: T[]; onChange: (v: T[]) => void; labels?: Partial<Record<T, string>>; multi?: boolean;
}) {
  return (
    <div className="chips">
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button key={o} type="button" className={`chip ${on ? 'on' : ''}`}
            onClick={() => onChange(multi ? (on ? value.filter((x) => x !== o) : [...value, o]) : (on ? [] : [o]))}>
            {labels?.[o] ?? o}
          </button>
        );
      })}
    </div>
  );
}

export function Header({ title, left, right }: { title: ReactNode; left?: ReactNode; right?: ReactNode }) {
  return (
    <header className="hdr">
      <div className="hdr-side">{left}</div>
      <h1>{title}</h1>
      <div className="hdr-side right">{right}</div>
    </header>
  );
}

export function AiBadge({ confidence }: { confidence?: number }) {
  return <span className="ai-badge" title="Sugerido por la IA en tu iPhone">IA{confidence != null ? ` ${Math.round(confidence * 100)}%` : ''}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
