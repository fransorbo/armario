import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSettings, setSetting } from '../db/db';
import { buildBackupZip, readBackupZip, restoreBackup, shareOrDownload } from '../lib/backup';
import { requestPersistence, storageInfo, type StorageInfo } from '../lib/storage';
import { formatBytes, isStandalone } from '../lib/util';
import { Header } from '../components/ui';
import { DEFAULT_LINK_PROXY } from '../lib/links';

export default function Settings() {
  const settings = useLiveQuery(() => getSettings(), []);
  const counts = useLiveQuery(async () => ({
    garments: await db.garments.count(), logs: await db.wearLogs.count(), images: await db.images.count(),
  }), []);
  const [info, setInfo] = useState<StorageInfo>();
  const [busy, setBusy] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = () => storageInfo().then(setInfo);
  useEffect(() => { void refresh(); }, [counts]);

  async function doExport(photos: boolean) {
    setBusy('Preparando…');
    try {
      const { blob, filename } = await buildBackupZip({ photos, onProgress: setBusy });
      setBusy(`Listo (${formatBytes(blob.size)}). Elige "Guardar en Archivos".`);
      await shareOrDownload(blob, filename);
    } catch (e) {
      alert('No se pudo exportar: ' + (e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  async function doImport(file?: File) {
    if (!file) return;
    try {
      const { summary } = await readBackupZip(file);
      const ok = confirm(`Esta copia tiene ${summary.garments} prendas, ${summary.wearLogs} días registrados y ${summary.images} fotos.\n\nSe SUSTITUIRÁN todos los datos actuales de la app. ¿Continuar?`);
      if (!ok) return;
      setBusy('Restaurando…');
      await restoreBackup(file, setBusy);
      alert('Copia restaurada.');
    } catch (e) {
      alert('No se pudo importar: ' + (e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  if (!settings) return null;
  const last = settings.lastBackupAt ? new Date(settings.lastBackupAt).toLocaleString('es-ES') : 'nunca';

  return (
    <div className="page">
      <Header title="Ajustes" />

      <section className="card">
        <h2>Copia de seguridad</h2>
        <p className="small muted">Tus datos viven solo en este iPhone. Guarda una copia en Archivos o iCloud Drive con regularidad. Última copia: <b>{last}</b>.</p>
        <div className="actions-col">
          <button className="primary" disabled={!!busy} onClick={() => doExport(true)}>Exportar todo (con fotos)</button>
          <button className="secondary" disabled={!!busy} onClick={() => doExport(false)}>Exportar solo datos (sin fotos)</button>
          <button className="secondary" disabled={!!busy} onClick={() => fileRef.current?.click()}>Importar copia…</button>
          <input ref={fileRef} type="file" accept=".zip,application/zip" hidden onChange={(e) => { void doImport(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
        {busy && <p className="small"><span className="spinner" /> {busy}</p>}
        <p className="small muted">El ZIP incluye <code>datos.json</code> (copia completa), <code>armario.xlsx</code>, CSV y la carpeta de fotos.</p>
        <label className="field inline">
          <span>Recordarme cada</span>
          <select value={settings.backupReminderDays} onChange={(e) => setSetting('backupReminderDays', Number(e.target.value))}>
            {[3, 7, 14, 30].map((d) => <option key={d} value={d}>{d} días</option>)}
          </select>
        </label>
      </section>

      <section className="card">
        <h2>Almacenamiento</h2>
        <ul className="kv">
          <li><span>Prendas</span><b>{counts?.garments ?? '…'}</b></li>
          <li><span>Días registrados</span><b>{counts?.logs ?? '…'}</b></li>
          <li><span>Imágenes</span><b>{counts?.images ?? '…'}</b></li>
          <li><span>Espacio usado</span><b>{info?.usage != null ? formatBytes(info.usage) : '—'}{info?.quota ? ` de ${formatBytes(info.quota)}` : ''}</b></li>
          <li><span>Protección contra borrado</span><b>{info?.persisted == null ? 'no disponible' : info.persisted ? 'activada ✓' : 'no concedida'}</b></li>
          <li><span>Modo</span><b>{isStandalone() ? 'app instalada ✓' : 'pestaña de Safari'}</b></li>
        </ul>
        {info?.persisted === false && (
          <>
            <button className="secondary" onClick={async () => { await requestPersistence(); void refresh(); }}>Pedir protección contra borrado</button>
            <p className="small muted">Safari decide si la concede (sobre todo a apps instaladas en la pantalla de inicio). Si no, haz copias a menudo.</p>
          </>
        )}
      </section>

      <LinkProxySettings current={settings.linkProxyUrl} />

      <section className="card">
        <h2>IA en el dispositivo</h2>
        <label className="check"><input type="checkbox" checked={settings.aiBgRemoval} onChange={(e) => setSetting('aiBgRemoval', e.target.checked)} /> Quitar el fondo de las fotos</label>
        <label className="check"><input type="checkbox" checked={settings.aiTagging} onChange={(e) => setSetting('aiTagging', e.target.checked)} /> Sugerir tipo y estampado</label>
        <p className="small muted">
          Las fotos se procesan <b>en tu iPhone</b> y nunca se envían a ningún sitio. La primera vez se descargan los modelos
          (recorte ~45 MB desde IMG.LY, etiquetado ~61 MB desde Hugging Face) y quedan guardados para usarse sin conexión.
          Las sugerencias pueden fallar: siempre puedes corregirlas.
        </p>
      </section>

      <section className="card">
        <h2>Acerca de</h2>
        <p className="small muted">
          Armario v{__APP_VERSION__} · Fase 1. Sin cuentas, sin servidores, sin coste. Recorte: @imgly/background-removal (AGPL).
          Etiquetado: Marqo-FashionSigLIP (Apache-2.0).
        </p>
      </section>
    </div>
  );
}

function LinkProxySettings({ current }: { current?: string }) {
  const [value, setValue] = useState(current ?? '');
  const [status, setStatus] = useState<string>();
  useEffect(() => setValue(current ?? ''), [current]);

  async function saveAndTest() {
    const custom = value.trim().replace(/\/+$/, '');
    if (custom && !/^https:\/\/[^/]+$/.test(custom)) return setStatus('Debe ser una dirección https://…workers.dev');
    await setSetting('linkProxyUrl', custom || undefined);
    const url = custom || DEFAULT_LINK_PROXY;
    setStatus('Probando…');
    try {
      const res = await fetch(`${url}?url=${encodeURIComponent('https://example.com/')}`);
      setStatus(res.ok ? 'Funciona ✓' : `Respondió ${res.status}: ${await res.text()}`);
    } catch {
      setStatus('No responde. Revisa la dirección.');
    }
  }

  return (
    <section className="card">
      <h2>Leer enlaces de tiendas</h2>
      <p className="small muted">
        Para rellenar una prenda desde su enlace se usa un pequeño servicio gratuito en tu cuenta de Cloudflare
        (el navegador no deja leer páginas de otras webs). Solo recibe el enlace del producto; nunca tus fotos ni tus datos.
      </p>
      <label className="field">
        <span>Dirección del servicio (vacío = la tuya por defecto)</span>
        <input type="url" placeholder={DEFAULT_LINK_PROXY} value={value} onChange={(e) => setValue(e.target.value)} />
      </label>
      <button className="secondary wide" onClick={saveAndTest}>Probar</button>
      {status && <p className="small">{status}</p>}
    </section>
  );
}
