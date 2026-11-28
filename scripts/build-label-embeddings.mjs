// Precalcula los vectores de texto de las etiquetas (subcategorías y estampados)
// con el modelo de texto de Marqo-FashionSigLIP. Se ejecuta en el Mac, no en el iPhone:
// así la app solo descarga el modelo de imagen.
//
// Uso: npm run labels            -> genera src/ai/labels.json
//      npm run labels -- <url>   -> además prueba la clasificación de una imagen
import { readFile, writeFile } from 'node:fs/promises';
import { AutoTokenizer, SiglipTextModel, AutoProcessor, SiglipVisionModel, RawImage } from '@huggingface/transformers';

const MODEL = 'Marqo/marqo-fashionSigLIP';
const root = new URL('../', import.meta.url);
const tax = JSON.parse(await readFile(new URL('src/ai/taxonomy.json', root), 'utf8'));

const tokenizer = await AutoTokenizer.from_pretrained(MODEL);
const textModel = await SiglipTextModel.from_pretrained(MODEL, { dtype: 'fp32' });

function normalize(v) {
  const n = Math.hypot(...v);
  return v.map((x) => x / n);
}

async function embedLabel(en, templates) {
  const texts = templates.map((t) => t.replace('{}', en));
  const inputs = tokenizer(texts, { padding: 'max_length', truncation: true });
  const { text_embeds } = await textModel(inputs);
  const rows = text_embeds.normalize().tolist();
  const mean = rows[0].map((_, i) => rows.reduce((s, r) => s + r[i], 0) / rows.length);
  return normalize(mean);
}

const toB64 = (v) => Buffer.from(new Float32Array(v).buffer).toString('base64');

const out = { model: MODEL, dim: 0, subcategory: {}, pattern: {} };
for (const s of tax.subcategories) {
  const v = await embedLabel(s.en, tax.templates.subcategory);
  out.dim = v.length;
  out.subcategory[s.id] = toB64(v);
}
for (const p of tax.patterns) {
  out.pattern[p.id] = toB64(await embedLabel(p.en, tax.templates.pattern));
}
await writeFile(new URL('src/ai/labels.json', root), JSON.stringify(out));
console.log(`labels.json: ${Object.keys(out.subcategory).length} subcategorías, ${Object.keys(out.pattern).length} estampados, dim ${out.dim}`);

// Prueba opcional con una imagen, usando el MISMO modelo de imagen que el iPhone (q4)
const url = process.argv[2];
if (url) {
  const processor = await AutoProcessor.from_pretrained(MODEL);
  const vision = await SiglipVisionModel.from_pretrained(MODEL, { dtype: 'q4' });
  const { image_embeds } = await vision(await processor(await RawImage.read(url)));
  const img = image_embeds.normalize().tolist()[0];
  const fromB64 = (b) => { const buf = Buffer.from(b, 'base64'); return Array.from(new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4)); };
  for (const kind of ['subcategory', 'pattern']) {
    const scores = Object.entries(out[kind])
      .map(([id, b]) => [id, fromB64(b).reduce((s, x, i) => s + x * img[i], 0)])
      .sort((a, b) => b[1] - a[1]).slice(0, 3);
    console.log(kind, scores.map(([id, s]) => `${id} ${s.toFixed(3)}`).join(' | '));
  }
}
