"use strict";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const img = (name) => `/uploads/${encodeURIComponent(name)}`;

let state = { profile: {}, photos: [], garments: [], tryons: [], categories: {}, has_api_key: false };
const sel = { photo: null, garment: null, size: null };
let lastReport = null;

const MEASURES = [
  ["altura", "Altura", "Descalzo, de pie"],
  ["peso", "Peso (kg)", "Opcional"],
  ["pecho", "Pecho", "Contorno en la parte más ancha"],
  ["cintura", "Cintura", "Donde llevas el pantalón"],
  ["cadera", "Cadera", "Contorno en la parte más ancha"],
  ["entrepierna", "Entrepierna", "De la entrepierna al suelo, descalzo"],
  ["hombros", "Ancho de hombros", "De hueso a hueso por la espalda"],
  ["brazo", "Largo de brazo", "Del hombro a la muñeca, brazo relajado"],
  ["torso", "Torso", "Opcional: base del cuello → cintura"],
];

const SIZE_COLS = {
  superior: ["pecho", "cintura", "hombros", "largo", "manga"],
  abrigo: ["pecho", "cintura", "hombros", "largo", "manga"],
  inferior: ["cintura", "cadera", "entrepierna"],
  entero: ["pecho", "cintura", "cadera", "hombros", "largo", "manga"],
};
const BODY_COLS = {
  superior: ["pecho", "cintura"], abrigo: ["pecho", "cintura"],
  inferior: ["cintura", "cadera", "entrepierna"], entero: ["pecho", "cintura", "cadera"],
};
const COL_LABEL = { pecho: "Pecho", cintura: "Cintura", cadera: "Cadera", hombros: "Hombros", largo: "Largo", manga: "Manga", entrepierna: "Entrepierna" };

async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

async function load() {
  state = await api("/api/state");
  renderAll();
}

/* ---------- imágenes: reducir antes de subir ---------- */
function readImage(file, maxSide = 1600) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const im = new Image();
      im.onerror = () => reject(new Error("No se pudo leer la imagen"));
      im.onload = () => {
        const k = Math.min(1, maxSide / Math.max(im.width, im.height));
        const c = document.createElement("canvas");
        c.width = Math.round(im.width * k);
        c.height = Math.round(im.height * k);
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(im, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.9));
      };
      im.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* ---------- pestañas ---------- */
$$("nav button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
function showTab(name) {
  $$("nav button").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  $$(".tab").forEach((t) => (t.hidden = t.id !== `tab-${name}`));
}

function renderAll() {
  renderBanner();
  renderProfile();
  renderPhotos();
  renderGarments();
  renderPickers();
  renderHistory();
}

function renderBanner() {
  const msgs = [];
  if (!state.profile.altura) msgs.push("Empieza por <b>Mi perfil</b>: tus medidas y una foto de cuerpo entero.");
  if (!state.has_api_key) msgs.push("El informe de ajuste ya funciona. Para generar la imagen del probador, crea un archivo <code>.env</code> con <code>FASHN_API_KEY=tu_clave</code> y reinicia el servidor.");
  const b = $("#banner");
  b.hidden = !msgs.length;
  b.innerHTML = msgs.join("<br>");
}

/* ---------- perfil ---------- */
function renderProfile() {
  const box = $("#measure-fields");
  box.innerHTML = MEASURES.map(([k, label, help]) =>
    `<label>${label}<input name="${k}" type="number" step="0.5" min="0" value="${esc(state.profile[k] ?? "")}"><small>${help}</small></label>`).join("");
  $("#profile-form [name=preferencia]").value = state.profile.preferencia || "regular";
}

$("#profile-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const p = {};
  for (const [k, v] of fd.entries()) if (v !== "") p[k] = k === "preferencia" ? v : Number(v);
  if (!p.altura) return alert("La altura es obligatoria");
  state.profile = await api("/api/profile", { method: "POST", body: p });
  renderBanner();
  refreshFit();
  toast(e.target.querySelector("button[type=submit]"), "Guardado ✓");
});

function toast(btn, text) {
  const old = btn.textContent;
  btn.textContent = text;
  setTimeout(() => (btn.textContent = old), 1400);
}

function renderPhotos() {
  const box = $("#photo-list");
  box.innerHTML = state.photos.length ? state.photos.map((p) => `
    <div class="card"><img src="${img(p.file)}" alt="">
      <div class="row between"><span class="tag">${esc(p.pose)}</span>
      <button class="link" data-del-photo="${p.id}">Borrar</button></div></div>`).join("")
    : `<p class="empty">Aún no hay fotos.</p>`;
}

$("#photo-input").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const image = await readImage(f);
    await api("/api/photos", { method: "POST", body: { image, pose: $("#photo-pose").value } });
    await load();
  } catch (err) { alert(err.message); }
  e.target.value = "";
});

document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-del-photo],[data-del-garment],[data-edit-garment],[data-del-tryon]");
  if (!t) return;
  if (t.dataset.editGarment) return openGarmentForm(state.garments.find((g) => g.id === t.dataset.editGarment));
  const [kind, id] = t.dataset.delPhoto ? ["photos", t.dataset.delPhoto]
    : t.dataset.delGarment ? ["garments", t.dataset.delGarment] : ["tryons", t.dataset.delTryon];
  if (!confirm("¿Borrar? No se puede deshacer.")) return;
  await api(`/api/${kind}/${id}`, { method: "DELETE" });
  if (sel.photo === id) sel.photo = null;
  if (sel.garment === id) { sel.garment = null; $("#fit-area").hidden = $("#tryon-area").hidden = true; }
  await load();
});

/* ---------- prendas ---------- */
const gForm = $("#garment-form");
gForm.category.innerHTML = Object.entries({ superior: "", abrigo: "", inferior: "", entero: "" })
  .map(([k]) => `<option value="${k}">${k}</option>`).join("");

function renderGarments() {
  gForm.category.innerHTML = Object.entries(state.categories).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("");
  const box = $("#garment-list");
  box.innerHTML = state.garments.length ? state.garments.map((g) => `
    <div class="card"><img src="${img(g.image)}" alt="">
      <div class="t">${esc(g.name)}</div>
      <div><span class="tag">${g.source === "wishlist" ? "wishlist" : "armario"}</span>
        <span class="tag">${(g.sizes || []).length} tallas</span></div>
      <div class="row between"><button class="link" data-edit-garment="${g.id}">Editar</button>
      <button class="link" data-del-garment="${g.id}">Borrar</button></div></div>`).join("")
    : `<p class="empty">Añade una prenda de tu armario o de la wishlist con su foto y su tabla de tallas.</p>`;
}

$("#new-garment").addEventListener("click", () => openGarmentForm(null));
$("#cancel-garment").addEventListener("click", () => (gForm.hidden = true));

function openGarmentForm(g) {
  gForm.reset();
  gForm.hidden = false;
  $("#garment-form-title").textContent = g ? "Editar prenda" : "Nueva prenda";
  $("#garment-preview").innerHTML = g ? `<img src="${img(g.image)}" alt="">` : "";
  if (g) {
    for (const k of ["id", "name", "brand", "category", "source", "url", "price", "photo_type", "tryon_prompt", "chart_type", "fit_preference", "owned_size"]) {
      if (gForm[k] && g[k] != null) gForm[k].value = g[k];
    }
    gForm.flat.checked = !!g.flat;
    gForm.stretch.checked = !!g.stretch;
  } else {
    gForm.id.value = "";
  }
  renderSizeTable(g ? g.sizes : [{ label: "S", measures: {} }, { label: "M", measures: {} }, { label: "L", measures: {} }]);
  gForm.scrollIntoView({ behavior: "smooth" });
}

function currentCols() {
  return (gForm.chart_type.value === "cuerpo" ? BODY_COLS : SIZE_COLS)[gForm.category.value];
}

function readSizeTable() {
  return $$("#size-table tbody tr").map((tr) => {
    const measures = {};
    $$("input[data-col]", tr).forEach((i) => { if (i.value.trim()) measures[i.dataset.col] = i.value.trim(); });
    return { label: $("input[data-label]", tr).value.trim(), measures };
  });
}

function renderSizeTable(sizes) {
  const cols = currentCols();
  const body = gForm.chart_type.value === "cuerpo";
  $("#chart-help").textContent = body
    ? "Escribe los rangos de la marca, p. ej. 96-100."
    : (gForm.category.value === "inferior"
      ? "Cintura y cadera: contorno (o marca «en plano»). Entrepierna: largo interior de la pernera."
      : "Largo: desde la base del cuello hasta el bajo. Manga: desde la costura del hombro hasta el puño.");
  const fmt = (v) => Array.isArray(v) ? v.join("-") : (v ?? "");
  $("#size-table").innerHTML = `<thead><tr><th>Talla</th>${cols.map((c) => `<th>${COL_LABEL[c]}</th>`).join("")}<th></th></tr></thead>
    <tbody>${(sizes || []).map((s) => `<tr><td><input data-label value="${esc(s.label)}" size="4"></td>
      ${cols.map((c) => `<td><input data-col="${c}" inputmode="decimal" value="${esc(fmt(s.measures?.[c]))}"></td>`).join("")}
      <td><button type="button" class="link" data-rm-row>✕</button></td></tr>`).join("")}</tbody>`;
}

$("#size-table").addEventListener("click", (e) => { if (e.target.dataset.rmRow !== undefined) e.target.closest("tr").remove(); });
$("#add-size").addEventListener("click", () => renderSizeTable([...readSizeTable(), { label: "", measures: {} }]));
gForm.category.addEventListener("change", () => renderSizeTable(readSizeTable()));
gForm.chart_type.addEventListener("change", () => renderSizeTable(readSizeTable()));
gForm.image.addEventListener("change", async () => {
  const f = gForm.image.files[0];
  $("#garment-preview").innerHTML = f ? `<img src="${await readImage(f, 600)}" alt="">` : "";
});

function parseMeasure(v, body) {
  if (body) {
    const m = String(v).replace(",", ".").match(/^\s*(\d+(?:\.\d+)?)\s*[-–a]\s*(\d+(?:\.\d+)?)\s*$/);
    if (m) return [Number(m[1]), Number(m[2])];
    const n = Number(String(v).replace(",", "."));
    return Number.isFinite(n) ? [n - 2, n + 2] : null;
  }
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

gForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = gForm.chart_type.value === "cuerpo";
  const sizes = readSizeTable().filter((s) => s.label).map((s) => {
    const measures = {};
    for (const [k, v] of Object.entries(s.measures)) { const p = parseMeasure(v, body); if (p !== null) measures[k] = p; }
    return { label: s.label, measures };
  });
  const data = {
    id: gForm.id.value || undefined, name: gForm.name.value.trim(), brand: gForm.brand.value.trim(),
    category: gForm.category.value, source: gForm.source.value, url: gForm.url.value.trim(),
    price: gForm.price.value ? Number(gForm.price.value) : null, photo_type: gForm.photo_type.value,
    tryon_prompt: gForm.tryon_prompt.value.trim(), chart_type: gForm.chart_type.value,
    fit_preference: gForm.fit_preference.value || null, flat: gForm.flat.checked, stretch: gForm.stretch.checked,
    owned_size: gForm.owned_size.value.trim(), sizes,
  };
  const btn = gForm.querySelector("button[type=submit]");
  btn.disabled = true;
  try {
    if (gForm.image.files[0]) data.image = await readImage(gForm.image.files[0], 1400);
    const saved = await api("/api/garments", { method: "POST", body: data });
    gForm.hidden = true;
    await load();
    if (sel.garment === saved.id) refreshFit();
  } catch (err) { alert(err.message); }
  btn.disabled = false;
});

/* ---------- probador ---------- */
function renderPickers() {
  const pp = $("#pick-photo");
  pp.innerHTML = state.photos.length ? state.photos.map((p) => `
    <div class="pick ${sel.photo === p.id ? "selected" : ""}" data-photo="${p.id}"><img src="${img(p.file)}" alt="">${esc(p.pose)}</div>`).join("")
    : `<p class="empty">Sube una foto tuya en <a href="#" data-goto="perfil">Mi perfil</a>.</p>`;
  const pg = $("#pick-garment");
  pg.innerHTML = state.garments.length ? state.garments.map((g) => `
    <div class="pick ${sel.garment === g.id ? "selected" : ""}" data-garment="${g.id}"><img src="${img(g.image)}" alt="">${esc(g.name)}</div>`).join("")
    : `<p class="empty">Añade una prenda en <a href="#" data-goto="prendas">Prendas</a>.</p>`;
  if (!sel.photo && state.photos.length === 1) selectPhoto(state.photos[0].id);
}

document.addEventListener("click", (e) => {
  const go = e.target.closest("[data-goto]");
  if (go) { e.preventDefault(); showTab(go.dataset.goto); }
  const p = e.target.closest("[data-photo]");
  if (p) selectPhoto(p.dataset.photo);
  const g = e.target.closest("[data-garment]");
  if (g) selectGarment(g.dataset.garment);
});

function selectPhoto(id) {
  sel.photo = id;
  $$("[data-photo]").forEach((el) => el.classList.toggle("selected", el.dataset.photo === id));
  updateTryonArea();
}

function selectGarment(id) {
  sel.garment = id;
  sel.size = null;
  $$("[data-garment]").forEach((el) => el.classList.toggle("selected", el.dataset.garment === id));
  refreshFit();
  updateTryonArea();
}

function updateTryonArea() {
  $("#tryon-area").hidden = !(sel.photo && sel.garment);
  $("#tryon-go").disabled = !state.has_api_key;
  $("#tryon-status").textContent = state.has_api_key ? "" : "Configura FASHN_API_KEY para generar imágenes.";
  $("#tryon-result").innerHTML = "";
}

async function refreshFit() {
  if (!sel.garment) return;
  $("#fit-area").hidden = false;
  const box = $("#fit-report");
  try {
    lastReport = await api("/api/fit", { method: "POST", body: { garment_id: sel.garment } });
  } catch (err) {
    box.innerHTML = `<p class="empty">${esc(err.message)}</p>`;
    return;
  }
  const g = state.garments.find((x) => x.id === sel.garment);
  if (!sel.size) sel.size = (g.owned_size && lastReport.sizes.some((s) => s.size === g.owned_size)) ? g.owned_size : lastReport.recommended;
  renderFit();
}

const cls = (s) => s.bad ? "bad" : s.warn ? "warn" : "ok";
const DOT = { ok: "var(--ok)", warn: "var(--warn)", bad: "var(--bad)" };

function renderFit() {
  const r = lastReport;
  const box = $("#fit-report");
  const cur = r.sizes.find((s) => s.size === sel.size) || r.sizes[0];
  box.innerHTML = `
    <div class="fit-head">
      <div>Talla recomendada: <span class="rec">${esc(r.recommended || "—")}</span></div>
      <div class="muted">Ajuste buscado: ${esc(r.preference)}</div>
    </div>
    <div class="size-tabs">${r.sizes.map((s) => `<button data-size="${esc(s.size)}" class="${s.size === cur.size ? "on" : ""}">
      <span class="dot" style="background:${s.zones.length ? DOT[cls(s)] : "var(--line)"}"></span>${esc(s.size)}</button>`).join("")}</div>
    <div class="fit-body">
      <div>
        <div class="verdict ${cls(cur)}">${esc(cur.size)}: ${esc(cur.verdict)}</div>
        ${cur.zones.map((z) => `<div class="zone ${z.status}"><b>${esc(z.label)}</b>
          <div>${esc(z.text)}<div class="nums">${z.body != null ? `tú ${esc(z.body)} cm · ` : ""}prenda ${esc(z.garment)} cm</div></div></div>`).join("")
          || `<p class="empty">Esta talla no tiene medidas que se puedan comparar con tu perfil.</p>`}
      </div>
      ${ruler(r.landmarks, cur)}
    </div>
    <p class="muted"><small>${esc(r.note)}</small></p>`;
  $$("[data-size]", box).forEach((b) => b.addEventListener("click", () => { sel.size = b.dataset.size; renderFit(); }));
}

function ruler(lm, size) {
  const H = state.profile.altura;
  if (!H) return "";
  const h = 300, top = 10, y = (cm) => top + (1 - cm / H) * (h - 2 * top);
  const marks = [["hombro", "Hombro"], ["cintura", "Cintura"], ["cadera", "Cadera"], ["entrepierna", "Entrepierna"], ["rodilla", "Rodilla"], ["tobillo", "Tobillo"]];
  const hems = size.zones.filter((z) => z.hem_height != null);
  return `<svg class="ruler" viewBox="0 0 150 ${h}" width="150" height="${h}" role="img" aria-label="Dónde cae el bajo">
    <line class="body" x1="40" x2="40" y1="${y(H)}" y2="${y(0)}" stroke-width="10" stroke-linecap="round"/>
    ${marks.map(([k, l]) => `<line x1="32" x2="48" y1="${y(lm[k])}" y2="${y(lm[k])}" stroke="var(--muted)"/>
      <text x="54" y="${y(lm[k]) + 3}">${l}</text>`).join("")}
    ${hems.map((z) => `<line class="hem" x1="22" x2="58" y1="${y(z.hem_height)}" y2="${y(z.hem_height)}"/>
      <text class="hemtxt" x="0" y="${y(z.hem_height) - 5}">bajo</text>`).join("")}
  </svg>`;
}

/* try-on */
$("#tryon-go").addEventListener("click", async () => {
  const btn = $("#tryon-go");
  btn.disabled = true;
  const status = $("#tryon-status");
  status.innerHTML = `<span class="spinner"></span>Enviando…`;
  $("#tryon-result").innerHTML = "";
  try {
    let t = await api("/api/tryon", { method: "POST", body: {
      photo_id: sel.photo, garment_id: sel.garment, size: sel.size,
      model: $("#tryon-model").value, quality: $("#tryon-quality").value } });
    const t0 = Date.now();
    while (!["completed", "failed"].includes(t.status)) {
      status.innerHTML = `<span class="spinner"></span>Generando (${Math.round((Date.now() - t0) / 1000)} s)…`;
      await new Promise((r) => setTimeout(r, 3000));
      t = await api(`/api/tryon/${t.id}`);
      if (Date.now() - t0 > 180000) throw new Error("Tarda demasiado; revisa el historial más tarde.");
    }
    if (t.status === "failed") throw new Error(t.error || "La prueba falló");
    status.textContent = "Listo.";
    showResult(t);
    await load();
  } catch (err) {
    status.textContent = err.message;
  }
  btn.disabled = false;
});

function showResult(t) {
  const p = state.photos.find((x) => x.id === t.photo_id);
  const g = state.garments.find((x) => x.id === t.garment_id);
  $("#tryon-result").innerHTML = `<div class="compare">
    ${p ? `<figure><img src="${img(p.file)}" alt=""><figcaption>Tu foto</figcaption></figure>` : ""}
    ${t.results.map((r) => `<figure><img src="${img(r)}" alt=""><figcaption>${esc(g?.name || "")}${t.size ? ` · talla ${esc(t.size)}` : ""} · ${esc(t.model)}</figcaption></figure>`).join("")}
    ${g ? `<figure><img src="${img(g.image)}" alt=""><figcaption>Prenda</figcaption></figure>` : ""}
  </div>`;
}

function renderHistory() {
  const done = state.tryons.filter((t) => t.status === "completed" && t.results.length);
  $("#history").innerHTML = done.length ? done.map((t) => {
    const g = state.garments.find((x) => x.id === t.garment_id);
    return `<div class="card"><img src="${img(t.results[0])}" alt="">
      <div class="t">${esc(g?.name || "Prenda borrada")}</div>
      <div class="row between"><span class="tag">${t.size ? `talla ${esc(t.size)}` : esc(t.model)}</span>
      <button class="link" data-del-tryon="${t.id}">Borrar</button></div></div>`;
  }).join("") : `<p class="empty">Aquí aparecerán tus pruebas.</p>`;
}

load().catch((e) => { $("#banner").hidden = false; $("#banner").textContent = "No se pudo cargar: " + e.message; });
