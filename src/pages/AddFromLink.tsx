import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { enqueueProduct, NoProxyError, readProduct, subcategoryFromName } from '../lib/links';
import { findUrl, type ProductInfo } from '../lib/product';
import { formatMoney } from '../lib/util';
import { Header } from '../components/ui';

/** Pegar el enlace de una prenda de una tienda online y crearla con sus datos. */
export default function AddFromLink() {
  const nav = useNavigate();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<{ msg: string; noProxy?: boolean }>();
  const [product, setProduct] = useState<ProductInfo>();
  const [imgIdx, setImgIdx] = useState(0);

  async function paste() {
    try { setText(await navigator.clipboard.readText()); } catch { /* el usuario puede pegar a mano */ }
  }

  async function read() {
    const url = findUrl(text);
    if (!url) return setError({ msg: 'No veo ningún enlace. Pega la dirección de la prenda (https://…).' });
    setError(undefined);
    setProduct(undefined);
    setBusy('Leyendo la página de la tienda…');
    try {
      setProduct(await readProduct(url));
      setImgIdx(0);
    } catch (e) {
      setError({ msg: (e as Error).message, noProxy: e instanceof NoProxyError });
    } finally {
      setBusy(undefined);
    }
  }

  async function add() {
    if (!product) return;
    setBusy('Descargando la foto…');
    try {
      const id = await enqueueProduct(product, product.imageUrls[imgIdx]);
      nav(`/revisar?nuevo=${id}`, { replace: true });
    } catch (e) {
      setError({ msg: (e as Error).message });
      setBusy(undefined);
    }
  }

  const sub = subcategoryFromName(product?.name);

  return (
    <div className="page">
      <Header title="Añadir desde enlace" left={<Link to="/armario" className="back">‹ Armario</Link>} />
      <p className="small muted">En la app de la tienda, pulsa <b>Compartir → Copiar enlace</b> y pégalo aquí.</p>

      <div className="link-input">
        <textarea rows={3} placeholder="https://www.tienda.com/producto…" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="row-between">
          <button className="secondary" onClick={paste}>Pegar</button>
          <button className="primary" onClick={read} disabled={!!busy || !text.trim()}>Leer enlace</button>
        </div>
      </div>

      {busy && <p className="small"><span className="spinner" /> {busy}</p>}
      {error && (
        <div className="banner warn">
          {error.msg}
          {error.noProxy && <> <Link to="/ajustes">Ir a Ajustes →</Link></>}
        </div>
      )}

      {product && (
        <section className="card product-card">
          {product.imageUrls.length > 0 && (
            <>
              <ProxiedImg url={product.imageUrls[imgIdx]} />
              {product.imageUrls.length > 1 && (
                <div className="row-between">
                  <button className="link-btn" onClick={() => setImgIdx((imgIdx + product.imageUrls.length - 1) % product.imageUrls.length)}>‹ Otra foto</button>
                  <span className="small muted">{imgIdx + 1}/{product.imageUrls.length}</span>
                  <button className="link-btn" onClick={() => setImgIdx((imgIdx + 1) % product.imageUrls.length)}>Otra foto ›</button>
                </div>
              )}
            </>
          )}
          <h2>{product.name ?? 'Sin nombre'}</h2>
          <ul className="kv">
            <li><span>Tienda</span><b>{product.store ?? '—'}</b></li>
            <li><span>Tipo</span><b>{sub?.es ?? 'lo sugerirá la IA'}</b></li>
            <li><span>Precio</span><b>{product.price != null ? formatMoney(product.price, product.currency ?? 'EUR') : '—'}</b></li>
            <li><span>Composición</span><b>{product.composition ?? '—'}</b></li>
            <li><span>Color</span><b>{product.colorName ?? '—'}{product.colorPrimary && product.colorName?.toLowerCase() !== product.colorPrimary ? ` (${product.colorPrimary})` : ''}</b></li>
            <li><span>Talla</span><b>{product.size ?? '—'}</b></li>
          </ul>
          <p className="small muted">Después podrás revisar y corregir todo antes de guardarla. La foto de la tienda se procesa en tu iPhone (recorte y colores).</p>
          <button className="primary wide" onClick={add} disabled={!!busy}>Añadir al armario</button>
        </section>
      )}

      <p className="small muted">
        El enlace pasa por tu servicio de Cloudflare para poder leer la página (el navegador no permite leerla directamente).
        No se envían tus fotos ni tus datos.
      </p>
    </div>
  );
}

/** Vista previa de la foto de la tienda, descargada a través del intermediario. */
function ProxiedImg({ url }: { url: string }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let alive = true;
    let objectUrl: string | undefined;
    setSrc(undefined);
    import('../lib/links').then(({ fetchImage }) => fetchImage(url))
      .then((b) => { objectUrl = URL.createObjectURL(b); if (alive) setSrc(objectUrl); })
      .catch(() => alive && setSrc(''));
    return () => { alive = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [url]);
  return <div className="product-img">{src ? <img src={src} alt="" /> : src === '' ? <span className="small muted">Sin vista previa</span> : <span className="spinner" />}</div>;
}
