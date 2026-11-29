"use strict";

/* ===============================================================
   NEXO Library 2.0 (versión web para Vercel)
   - Busca libros en Open Library (a través de /api/openlibrary)
   - Favoritos, biblioteca personal, estados de lectura y ranking
     se guardan en el navegador con localStorage.
   =============================================================== */

const OL = "https://openlibrary.org";
const COVERS = "https://covers.openlibrary.org/b/id";
const FIELDS = "key,title,author_name,first_publish_year,cover_i,edition_count,isbn,publisher,language";
const STATUSES = ["Pendiente", "Leyendo", "Terminado"];
const KEYS = { fav: "nexo_favoritos", lib: "nexo_biblioteca", pop: "nexo_consultas" };

/* ---------- Utilidades ---------- */
function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* si el navegador bloquea el almacenamiento, la app sigue funcionando */
  }
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

function truncate(text, max) {
  return text.length > max ? text.slice(0, max) + "…" : text;
}

/* ---------- Estado ---------- */
const state = {
  page: "home",
  results: null,   // { numFound, books }
  loading: false,
  error: "",
  fav: load(KEYS.fav, {}),
  lib: load(KEYS.lib, {}),
  pop: load(KEYS.pop, {}),
  seen: {},        // id -> libro (para los botones de cada tarjeta)
  works: {},       // caché de descripciones
  active: null,    // libro abierto en la ficha
};

const view = document.getElementById("view");
const dlg = document.getElementById("detail");
const form = document.getElementById("searchForm");
const fieldSel = document.getElementById("field");
const termInput = document.getElementById("term");
const limitInput = document.getElementById("limit");

/* ---------- API ---------- */
async function getJSON(url, ms = 25000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// Primero usa la función de Vercel (/api/openlibrary). Si no existe
// (por ejemplo, al abrir el proyecto en local), consulta Open Library directo.
async function ol(endpoint, params) {
  const qs = new URLSearchParams(params);
  try {
    return await getJSON(`/api/openlibrary?endpoint=${endpoint}&${qs}`);
  } catch (proxyError) {
    const direct = endpoint === "search"
      ? `${OL}/search.json?${new URLSearchParams({ ...params, fields: FIELDS })}`
      : `${OL}/works/${params.id}.json`;
    return await getJSON(direct);
  }
}

function searchBooks(term, field, limit) {
  const param = { "Título": "title", "Autor": "author", "Tema": "subject" }[field] || "q";
  return ol("search", { [param]: term, limit });
}

function toRecord(d) {
  return {
    key: d.key || "",
    title: d.title || "Título sin nombre",
    authors: (d.author_name || []).slice(0, 5),
    year: d.first_publish_year ?? null,
    cover_i: d.cover_i ?? null,
    edition_count: d.edition_count ?? null,
    isbn: (d.isbn || []).slice(0, 5),
    publisher: (d.publisher || []).slice(0, 5),
    language: (d.language || []).slice(0, 8),
  };
}

const bookId = (b) => b.key || b.title;

/* ---------- Piezas de interfaz ---------- */
function metric(label, value) {
  return `<div class="metric"><span>${esc(label)}</span><b>${esc(value)}</b></div>`;
}

function cardHTML(b) {
  const id = bookId(b);
  state.seen[id] = b;
  const isFav = id in state.fav;
  const inLib = id in state.lib;
  const cover = b.cover_i
    ? `<img src="${COVERS}/${encodeURIComponent(b.cover_i)}-M.jpg" alt="Portada de ${esc(b.title)}" loading="lazy">`
    : `<div class="coverempty">📖</div>`;
  const authors = b.authors.slice(0, 2).join(", ") || "Autor no registrado";

  return `<article class="tile" data-id="${esc(id)}">
    ${cover}
    <div class="bookname">${esc(truncate(b.title, 62))}</div>
    <div class="bookmeta">${esc(authors)}</div>
    ${b.year ? `<span class="pill">${esc(b.year)}</span>` : ""}
    <div class="actions">
      <button class="btn" data-action="view">Ver ficha</button>
      <button class="btn ${isFav ? "on" : ""}" data-action="fav">${isFav ? "♥ Guardado" : "♡ Favorito"}</button>
      <button class="btn wide ${inLib ? "on" : ""}" data-action="lib">${inLib ? "✓ En biblioteca" : "＋ Mi biblioteca"}</button>
    </div>
  </article>`;
}

function gridHTML(books) {
  if (!books.length) {
    return `<div class="notice">Todavía no hay libros en esta sección. Busca títulos y agrégalos para comenzar.</div>`;
  }
  return `<div class="grid">${books.map(cardHTML).join("")}</div>`;
}

/* ---------- Vistas ---------- */
function viewHome() {
  if (state.loading) {
    return `<div class="sectionhead">Consultando el catálogo de Open Library…</div><div class="skeleton"></div>`;
  }
  if (state.error) {
    return `<div class="notice error">${esc(state.error)}</div>`;
  }
  if (state.results) {
    const { numFound, books } = state.results;
    if (!books.length) {
      return `<div class="notice">No encontramos libros para esa búsqueda. Prueba con otro título, autor o tema.</div>`;
    }
    return `<div class="sectionhead">Resultados de búsqueda · ${books.length} mostrados</div>
      <div class="metrics">${metric("Coincidencias en el catálogo", numFound.toLocaleString("es-MX"))}</div>
      ${gridHTML(books)}`;
  }
  const ideas = ["Cien años de soledad", "Ciencia ficción", "Isabel Allende", "Historia de México"];
  return `<div class="sectionhead">✦ Empieza a descubrir</div>
    <div class="muted">Busca en el panel lateral y crea tu propia colección de lecturas.</div>
    <div class="metrics">
      ${metric("Favoritos guardados", Object.keys(state.fav).length)}
      ${metric("Libros en tu biblioteca", Object.keys(state.lib).length)}
      ${metric("Títulos consultados", Object.keys(state.pop).length)}
    </div>
    <div class="sectionhead">Ideas para tu próxima búsqueda</div>
    <div class="chips">${ideas.map((i) => `<button class="chip" data-suggest="${esc(i)}">${esc(i)}</button>`).join("")}</div>`;
}

function viewFav() {
  return `<div class="sectionhead">❤️ Tus libros favoritos</div>
    <div class="muted">Esta colección se guarda en tu navegador.</div>
    <div style="height:.9rem"></div>
    ${gridHTML(Object.values(state.fav))}`;
}

function viewLib() {
  const entries = Object.entries(state.lib);
  const head = `<div class="sectionhead">📚 Mi biblioteca personal</div>
    <div class="muted">Organiza tus lecturas y actualiza su progreso.</div>`;
  if (!entries.length) {
    return `${head}<div style="height:.9rem"></div><div class="notice">Tu biblioteca está vacía. Desde los resultados, pulsa «＋ Mi biblioteca».</div>`;
  }

  const rows = entries.map(([id, item]) => {
    state.seen[id] = item.book;
    const options = STATUSES.map((s) => `<option ${s === item.status ? "selected" : ""}>${s}</option>`).join("");
    return `<div class="row" data-id="${esc(id)}">
      <div class="rowmain"><b>${esc(item.book.title)}</b>
        <div class="muted">${esc((item.book.authors || []).join(", ") || "Autor no registrado")}</div></div>
      <select data-status aria-label="Estado de lectura">${options}</select>
      <button class="btn" data-action="view-quiet">Ficha</button>
      <button class="btn" data-action="remove">Quitar</button>
    </div>`;
  }).join("");

  const done = entries.filter(([, i]) => i.status === "Terminado").length;
  const reading = entries.filter(([, i]) => i.status === "Leyendo").length;
  const pending = entries.length - done - reading;

  return `${head}${rows}
    <div class="metrics">${metric("Pendientes", pending)}${metric("Leyendo", reading)}${metric("Terminados", done)}</div>`;
}

function viewPop() {
  const head = `<div class="sectionhead">🔥 Los títulos que más has consultado</div>`;
  const ranked = Object.entries(state.pop)
    .sort(([, a], [, b]) => (b.views || 0) - (a.views || 0))
    .slice(0, 20);
  if (!ranked.length) {
    return `${head}<div class="notice">Aún no hay consultas registradas. Abre la ficha de algunos libros y aparecerán aquí.</div>`;
  }
  const rows = ranked.map(([id, item], i) => {
    state.seen[id] = item.book;
    return `<div class="row rank" data-id="${esc(id)}">
      <div class="rank-num">#${i + 1}</div>
      <div class="rowmain"><b>${esc(item.book.title)}</b>
        <div class="muted">${esc((item.book.authors || []).join(", ") || "Autor no registrado")}</div></div>
      <div class="views"><b>${item.views}</b>consultas</div>
      <button class="btn" data-action="view-quiet">Ficha</button>
    </div>`;
  }).join("");
  return head + rows;
}

function render() {
  document.querySelectorAll("#nav button").forEach((b) => {
    b.classList.toggle("active", b.dataset.page === state.page);
  });
  const views = { home: viewHome, fav: viewFav, lib: viewLib, pop: viewPop };
  view.innerHTML = views[state.page]();
  if (dlg.open && state.active) paintDetail();
}

/* ---------- Ficha completa (ventana modal) ---------- */
function paintDetail() {
  const b = state.active;
  if (!b) return;
  const id = bookId(b);
  state.seen[id] = b;
  const isFav = id in state.fav;
  const inLib = id in state.lib;
  const isWork = b.key.startsWith("/works/");

  let desc = "Descripción no disponible.";
  if (isWork) {
    if (!(b.key in state.works)) desc = "Cargando descripción…";
    else desc = state.works[b.key] ?? "No se pudo cargar la descripción en este momento.";
  }

  const cover = b.cover_i
    ? `<img class="detail-cover" src="${COVERS}/${encodeURIComponent(b.cover_i)}-L.jpg" alt="Portada de ${esc(b.title)}">`
    : `<div class="coverempty">📕</div>`;

  dlg.innerHTML = `<div class="detail" data-id="${esc(id)}">
    <button class="close" data-action="close" aria-label="Cerrar ficha">✕</button>
    <div class="detail-cover-wrap">${cover}</div>
    <div class="detail-body">
      <div class="kicker">Ficha completa del libro</div>
      <h2>${esc(b.title)}</h2>
      <dl>
        <dt>Autor(es)</dt><dd>${esc(b.authors.join(", ") || "No disponible")}</dd>
        <dt>Primera publicación</dt><dd>${esc(b.year ?? "No disponible")}</dd>
        <dt>Editorial(es)</dt><dd>${esc(b.publisher.join(", ") || "No disponible")}</dd>
        <dt>ISBN</dt><dd>${esc(b.isbn.join(", ") || "No disponible")}</dd>
        <dt>Ediciones registradas</dt><dd>${esc(b.edition_count ?? "No disponible")}</dd>
      </dl>
      <h3>Descripción</h3>
      <p class="desc">${esc(desc)}</p>
      <div class="actions">
        <button class="btn ${isFav ? "on" : ""}" data-action="fav">${isFav ? "♥ Guardado" : "♡ Favorito"}</button>
        <button class="btn ${inLib ? "on" : ""}" data-action="lib">${inLib ? "✓ En biblioteca" : "＋ Mi biblioteca"}</button>
        ${b.key ? `<a class="btn primary" href="${OL}${esc(b.key)}" target="_blank" rel="noopener">Abrir ficha en Open Library ↗</a>` : ""}
      </div>
    </div>
  </div>`;
}

async function openDetail(book, countView) {
  if (countView) {
    const id = bookId(book);
    state.pop[id] = { book, views: (state.pop[id]?.views || 0) + 1 };
    save(KEYS.pop, state.pop);
  }
  state.active = book;
  if (!dlg.open) dlg.showModal();
  render();

  if (book.key.startsWith("/works/") && !(book.key in state.works)) {
    try {
      const work = await ol("work", { id: book.key.split("/").pop() });
      let d = work.description;
      if (d && typeof d === "object") d = d.value;
      state.works[book.key] = d || "Descripción no disponible.";
    } catch {
      state.works[book.key] = null;
    }
    if (state.active === book) paintDetail();
  }
}

/* ---------- Acciones ---------- */
function toggleFav(book) {
  const id = bookId(book);
  if (id in state.fav) delete state.fav[id];
  else state.fav[id] = book;
  save(KEYS.fav, state.fav);
}

function toggleLib(book) {
  const id = bookId(book);
  if (id in state.lib) delete state.lib[id];
  else state.lib[id] = { book, status: "Pendiente" };
  save(KEYS.lib, state.lib);
}

document.addEventListener("click", (e) => {
  const chip = e.target.closest("[data-suggest]");
  if (chip) {
    fieldSel.value = "Todos los campos";
    termInput.value = chip.dataset.suggest;
    form.requestSubmit();
    return;
  }

  const topic = e.target.closest("[data-topic]");
  if (topic) {
    fieldSel.value = "Tema";
    termInput.value = topic.dataset.topic;
    form.requestSubmit();
    return;
  }

  const nav = e.target.closest("#nav button");
  if (nav) {
    state.page = nav.dataset.page;
    render();
    return;
  }

  if (e.target === dlg) { dlg.close(); return; }   // clic en el fondo oscuro

  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const action = btn.dataset.action;
  if (action === "close") { dlg.close(); return; }

  const holder = btn.closest("[data-id]");
  const book = holder ? state.seen[holder.dataset.id] : null;
  if (!book) return;

  if (action === "view") openDetail(book, true);
  else if (action === "view-quiet") openDetail(book, false);
  else if (action === "fav") { toggleFav(book); render(); }
  else if (action === "lib") { toggleLib(book); render(); }
  else if (action === "remove") { delete state.lib[holder.dataset.id]; save(KEYS.lib, state.lib); render(); }
});

document.addEventListener("change", (e) => {
  const sel = e.target.closest("[data-status]");
  if (!sel) return;
  const id = sel.closest("[data-id]").dataset.id;
  if (state.lib[id]) {
    state.lib[id].status = sel.value;
    save(KEYS.lib, state.lib);
    render();
  }
});

limitInput.addEventListener("input", () => {
  document.getElementById("limitOut").textContent = limitInput.value;
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const term = termInput.value.trim();
  state.page = "home";

  if (!term) {
    state.results = null;
    state.error = "Escribe un título, autor o tema para buscar.";
    render();
    return;
  }

  state.loading = true;
  state.error = "";
  render();
  view.scrollIntoView({ behavior: "smooth", block: "start" });

  try {
    const data = await searchBooks(term, fieldSel.value, Number(limitInput.value));
    const docs = data.docs || [];
    state.results = { numFound: data.numFound ?? docs.length, books: docs.map(toRecord) };
  } catch (err) {
    state.results = null;
    state.error = `No fue posible consultar Open Library: ${err.message}. Intenta de nuevo en unos segundos.`;
  } finally {
    state.loading = false;
    render();
  }
});

render();
