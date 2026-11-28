import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { isoDate } from '../lib/util';
import { Header, Img } from '../components/ui';

const WEEKDAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

export default function CalendarPage() {
  const nav = useNavigate();
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const first = new Date(ym.y, ym.m, 1);
  const days = new Date(ym.y, ym.m + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7; // lunes primero
  const from = isoDate(first), to = isoDate(new Date(ym.y, ym.m, days));
  const today = isoDate();

  const logs = useLiveQuery(() => db.wearLogs.where('date').between(from, to, true, true).toArray(), [from, to]) ?? [];
  const garments = useLiveQuery(() => db.garments.toArray(), []) ?? [];
  const byId = useMemo(() => new Map(garments.map((g) => [g.id, g])), [garments]);
  const byDate = new Map(logs.map((l) => [l.date, l]));
  const t = first.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  const title = t.charAt(0).toUpperCase() + t.slice(1);

  const move = (d: number) => setYm(({ y, m }) => { const x = new Date(y, m + d, 1); return { y: x.getFullYear(), m: x.getMonth() }; });

  return (
    <div className="page">
      <Header title="Calendario"
        left={<button className="icon-btn" onClick={() => move(-1)} aria-label="Mes anterior">‹</button>}
        right={<button className="icon-btn" onClick={() => move(1)} aria-label="Mes siguiente">›</button>} />
      <p className="date-line">{title} · {logs.length} {logs.length === 1 ? 'día registrado' : 'días registrados'}</p>
      <div className="cal">
        {WEEKDAYS.map((w) => <div key={w} className="cal-wd">{w}</div>)}
        {Array.from({ length: offset }, (_, i) => <div key={`e${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const d = isoDate(new Date(ym.y, ym.m, i + 1));
          const log = byDate.get(d);
          const future = d > today;
          return (
            <button key={d} className={`cal-day ${d === today ? 'today' : ''} ${log ? 'has' : ''}`} disabled={future}
              onClick={() => nav(`/registro/${d}`)}>
              <span className="cal-n">{i + 1}</span>
              {log && (
                <span className="cal-thumbs">
                  {log.garmentIds.slice(0, 4).map((id) => <Img key={id} id={byId.get(id)?.imageIds.thumb} />)}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="muted small">Toca un día para registrar o editar lo que llevaste. Planificar looks por adelantado llega en la Fase 2.</p>
    </div>
  );
}
