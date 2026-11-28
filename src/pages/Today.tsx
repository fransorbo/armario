import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSettings } from '../db/db';
import { addDays, formatLongDate, isIOS, isoDate, isStandalone } from '../lib/util';
import { Header, Img } from '../components/ui';

export default function Today() {
  const today = isoDate();
  const garments = useLiveQuery(() => db.garments.toArray(), []) ?? [];
  const byId = new Map(garments.map((g) => [g.id, g]));
  const week = useLiveQuery(() => db.wearLogs.where('date').between(addDays(today, -6), today, true, true).reverse().sortBy('date'), [today]) ?? [];
  const settings = useLiveQuery(() => getSettings(), []);
  const queueCount = useLiveQuery(() => db.queue.count(), []) ?? 0;
  const todayLog = week.find((l) => l.date === today);
  const yesterday = week.find((l) => l.date === addDays(today, -1));

  const backupDays = settings?.lastBackupAt ? Math.floor((Date.now() - settings.lastBackupAt) / 86_400_000) : null;
  const needsBackup = garments.length > 0 && settings && (backupDays == null || backupDays >= settings.backupReminderDays);

  return (
    <div className="page">
      <Header title="Hoy" />
      <p className="date-line">{formatLongDate(today)}</p>

      {isIOS() && !isStandalone() && (
        <div className="banner warn">
          <b>Instala la app</b> para que funcione sin conexión y Safari no borre tus datos: botón <b>Compartir</b> → <b>Añadir a pantalla de inicio</b>.
        </div>
      )}
      {needsBackup && (
        <Link to="/ajustes" className="banner warn">
          {backupDays == null ? 'Aún no has hecho ninguna copia de seguridad.' : `Tu última copia es de hace ${backupDays} días.`} Hacer copia →
        </Link>
      )}
      {queueCount > 0 && <Link to="/revisar" className="banner info">{queueCount} {queueCount === 1 ? 'foto' : 'fotos'} por revisar →</Link>}

      <section className="card">
        <div className="card-head">
          <h2>¿Qué llevas hoy?</h2>
          {todayLog && <Link to={`/registro/${today}`} className="link-btn">Editar</Link>}
        </div>
        {todayLog ? (
          <div className="outfit-row">
            {todayLog.garmentIds.map((id) => byId.get(id)).filter(Boolean).map((g) => (
              <Link key={g!.id} to={`/prenda/${g!.id}`} className="outfit-item"><Img id={g!.imageIds.thumb} alt={g!.name} /><span>{g!.name}</span></Link>
            ))}
          </div>
        ) : garments.length ? (
          <div className="actions-col">
            <Link to={`/registro/${today}`} className="primary big">Registrar lo de hoy</Link>
            {yesterday && <Link to={`/registro/${today}?desde=${yesterday.date}`} className="secondary">Partir de lo de ayer</Link>}
          </div>
        ) : (
          <p className="muted">Primero añade algunas prendas en <Link to="/armario">Armario</Link>.</p>
        )}
      </section>

      {week.filter((l) => l.date !== today).length > 0 && (
        <section className="card">
          <div className="card-head"><h2>Esta semana</h2><Link to="/calendario" className="link-btn">Calendario</Link></div>
          {week.filter((l) => l.date !== today).map((l) => (
            <Link key={l.id} to={`/registro/${l.date}`} className="week-row">
              <span className="week-date">{formatLongDate(l.date).split(',')[0]}</span>
              <span className="week-thumbs">
                {l.garmentIds.slice(0, 5).map((id) => <Img key={id} id={byId.get(id)?.imageIds.thumb} />)}
              </span>
            </Link>
          ))}
        </section>
      )}

      <section className="card muted-card">
        <h2>Próximamente</h2>
        <p className="small muted">Sugerencia diaria según el clima, conjuntos y analítica (Fase 2).</p>
      </section>
    </div>
  );
}
