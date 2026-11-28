import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cleanUrl, findUrl, mapColorName, parseComposition, parseProductHtml, storeFromUrl } from './product';

describe('enlaces', () => {
  it('quita parámetros de seguimiento y conserva los del producto', () => {
    const u = cleanUrl('https://www.uniqlo.com/es/es/products/E487514-000/00?colorDisplayCode=03&sizeDisplayCode=004&utm_medium=social&utm_source=appshare#x');
    expect(u).toBe('https://www.uniqlo.com/es/es/products/E487514-000/00?colorDisplayCode=03&sizeDisplayCode=004');
  });
  it('encuentra el enlace dentro de un texto compartido', () => {
    expect(findUrl('Mira esto en UNIQLO https://www.uniqlo.com/es/es/products/E1 ¡qué bonito!')).toBe('https://www.uniqlo.com/es/es/products/E1');
  });
  it('nombre de tienda', () => {
    expect(storeFromUrl('https://www.uniqlo.com/es/es/x')).toBe('Uniqlo');
    expect(storeFromUrl('https://www2.hm.com/es_es/productpage.1.html')).toBe('H&M');
    expect(storeFromUrl('https://shop.mango.com/es/x')).toBe('Mango');
  });
});

describe('composición', () => {
  it('Uniqlo', () => {
    expect(parseComposition('85% Lana, 15% Cachemira')).toEqual([{ name: 'lana', pct: 85 }, { name: 'cachemir', pct: 15 }]);
  });
  it('en inglés y con forro', () => {
    expect(parseComposition('Shell: 98% cotton 2% elastane. Lining: 100% polyester')).toEqual([
      { name: 'algodón', pct: 98 }, { name: 'elastano', pct: 2 },
    ]);
  });
  it('merino y decimales', () => {
    expect(parseComposition('100% Lana merino')).toEqual([{ name: 'lana merino', pct: 100 }]);
    expect(parseComposition('50,5 % algodón / 49,5 % poliéster')).toEqual([{ name: 'algodón', pct: 51 }, { name: 'poliéster', pct: 50 }]);
  });
  it('vacía', () => {
    expect(parseComposition('')).toEqual([]);
  });
});

describe('colores de tienda', () => {
  it('traduce a la paleta', () => {
    expect(mapColorName('GRIS')).toBe('gris');
    expect(mapColorName('69 AZUL MARINO')).toBe('azul marino');
    expect(mapColorName('Navy')).toBe('azul marino');
    expect(mapColorName('Verde oliva')).toBe('verde oliva');
    expect(mapColorName('Arcoíris')).toBeUndefined();
  });
});

describe('ficha de producto', () => {
  it('JSON-LD schema.org/Product', () => {
    const html = `<html><head>
      <meta property="og:title" content="Camisa Oxford | Tienda">
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Camisa Oxford slim",
        "brand":{"@type":"Brand","name":"MiMarca"},"color":"Azul claro","material":"100% algodón",
        "image":["/img/camisa.jpg"],"offers":{"@type":"Offer","price":"39.95","priceCurrency":"EUR"}}</script>
      </head></html>`;
    const p = parseProductHtml(html, 'https://shop.example.com/es/camisa?utm_source=x');
    expect(p.name).toBe('Camisa Oxford slim');
    expect(p.brand).toBe('MiMarca');
    expect(p.price).toBe(39.95);
    expect(p.currency).toBe('EUR');
    expect(p.imageUrls[0]).toBe('https://shop.example.com/img/camisa.jpg');
    expect(p.materials).toEqual([{ name: 'algodón', pct: 100 }]);
    expect(p.colorPrimary).toBe('celeste');
    expect(p.url).toBe('https://shop.example.com/es/camisa');
  });

  it('solo Open Graph', () => {
    const html = `<meta property="og:title" content="Vaquero recto &amp; lavado | ACME">
      <meta property="og:image" content="https://cdn.acme.com/v.jpg">
      <meta property="product:price:amount" content="49,99"><meta property="product:price:currency" content="EUR">`;
    const p = parseProductHtml(html, 'https://acme.com/p/1');
    expect(p.name).toBe('Vaquero recto & lavado');
    expect(p.price).toBe(49.99);
    expect(p.imageUrls).toEqual(['https://cdn.acme.com/v.jpg']);
  });

  it('Uniqlo (estado embebido): color y talla del enlace', () => {
    const state = {
      entity: { pdpEntity: { 'E487514-000-00': { product: {
        name: 'Jersey corto cashmere lana mezcla cuello pico', composition: '85% Lana, 15% Cachemira',
        colors: [{ displayCode: '57', name: 'VERDE OLIVA' }, { displayCode: '03', name: 'GRIS' }],
        sizes: [{ displayCode: '003', name: 'S' }, { displayCode: '004', name: 'M' }],
        prices: { base: { value: 59.9, currency: { code: 'EUR' } }, promo: null },
        images: { main: { '57': { image: 'https://image.uniqlo.com/a_57.jpg' }, '03': { image: 'https://image.uniqlo.com/a_03.jpg' } } },
      } } } },
    };
    const html = `<meta property="og:image" content="https://image.uniqlo.com/a_57.jpg">
      <script>window.__PRELOADED_STATE__ = ${JSON.stringify(state)};</script>`;
    const p = parseProductHtml(html, 'https://www.uniqlo.com/es/es/products/E487514-000/00?colorDisplayCode=03&sizeDisplayCode=004&utm_source=appshare');
    expect(p.name).toBe('Jersey corto cashmere lana mezcla cuello pico');
    expect(p.brand).toBe('Uniqlo');
    expect(p.price).toBe(59.9);
    expect(p.colorName).toBe('GRIS');
    expect(p.colorPrimary).toBe('gris');
    expect(p.size).toBe('M');
    expect(p.imageUrls[0]).toBe('https://image.uniqlo.com/a_03.jpg');
    expect(p.materials).toEqual([{ name: 'lana', pct: 85 }, { name: 'cachemir', pct: 15 }]);
  });

  // Prueba con la página real descargada (no se guarda en el repo): UNIQLO_HTML=/ruta/uq.html npm test
  const real = process.env.UNIQLO_HTML;
  it.runIf(real && existsSync(real))('Uniqlo real', () => {
    const p = parseProductHtml(readFileSync(real!, 'utf8'), 'https://www.uniqlo.com/es/es/products/E487514-000/00?colorDisplayCode=03&sizeDisplayCode=004&utm_source=appshare');
    console.log(p);
    expect(p.price).toBe(59.9);
    expect(p.size).toBe('M');
    expect(p.colorPrimary).toBe('gris');
  });
});
