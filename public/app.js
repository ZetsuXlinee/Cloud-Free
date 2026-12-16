const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const catalog = { vps: [], domains: [] };

async function api(path, options = {}) {
  try {
    const r = await fetch(path, options);
    const data = await r.json().catch(() => ({}));
    return { ...data, ok: r.ok && data.ok !== false };
  } catch {
    return { ok: false, error: 'Tidak dapat terhubung ke server.' };
  }
}

const jsonPost = (path, body) =>
  api(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

/* ---------- Tabs ---------- */
document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b === btn));
    document
      .querySelectorAll('.tab-panel')
      .forEach((p) => p.classList.toggle('active', p.id === `tab-${btn.dataset.tab}`));
  });
});

/* ---------- Render ---------- */
function renderVps() {
  const grid = $('#vps-grid');
  if (!catalog.vps.length) {
    grid.innerHTML = `<p class="meta">Belum ada data VPS.</p>`;
    return;
  }
  grid.innerHTML = catalog.vps
    .map(
      (v) => `
    <article class="card">
      <header class="card-head">
        <h3>${esc(v.provider)}</h3>
        <span class="badge">${esc(v.duration)}</span>
      </header>
      <p class="plan">${esc(v.plan)}</p>
      <dl class="specs">
        <div><dt>CPU</dt><dd>${esc(v.cpu)}</dd></div>
        <div><dt>RAM</dt><dd>${esc(v.ram)}</dd></div>
        <div><dt>Storage</dt><dd>${esc(v.storage)}</dd></div>
        <div><dt>Region</dt><dd>${esc(v.region)}</dd></div>
      </dl>
      <p class="meta"><b>Syarat:</b> ${esc(v.requirements)}</p>
      ${v.notes ? `<p class="meta note">${esc(v.notes)}</p>` : ''}
      <button class="btn" data-kind="vps" data-id="${esc(v.id)}">Ambil</button>
    </article>`
    )
    .join('');
}

function renderDomains() {
  const grid = $('#domain-grid');
  if (!catalog.domains.length) {
    grid.innerHTML = `<p class="meta">Belum ada data domain.</p>`;
    return;
  }
  grid.innerHTML = catalog.domains
    .map(
      (d) => `
    <article class="card">
      <header class="card-head">
        <h3>${esc(d.provider)}</h3>
        <span class="badge ${d.auto ? 'auto' : ''}">${d.auto ? 'Klaim otomatis' : 'Via halaman provider'}</span>
      </header>
      <p class="plan">${esc(d.kind)} · contoh: <code>${esc(d.example)}</code></p>
      <p class="meta">${esc(d.description)}</p>
      <p class="meta"><b>Syarat:</b> ${esc(d.requirements)}</p>
      ${d.notes ? `<p class="meta note">${esc(d.notes)}</p>` : ''}
      <button class="btn" data-kind="domains" data-id="${esc(d.id)}">Ambil</button>
    </article>`
    )
    .join('');
}

/* ---------- Modal ---------- */
function openModal(title, html) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = html;
  $('#modal').classList.remove('hidden');
  document.body.classList.add('modal-open');
}

function closeModal() {
  $('#modal').classList.add('hidden');
  $('#modal-body').innerHTML = '';
  document.body.classList.remove('modal-open');
}

$('#modal-close').addEventListener('click', closeModal);
$('#modal').addEventListener('click', (e) => {
  if (e.target.id === 'modal') closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});

/* ---------- Ambil ---------- */
function openEmbed(item, kind) {
  openModal(
    item.provider,
    `<p class="hint">Halaman provider dimuat lewat proxy Cloud Free. Jika kosong atau diblokir, pakai tombol di bawah.</p>
     <iframe class="embed" src="/embed?url=${encodeURIComponent(item.url)}" title="${esc(item.provider)}"></iframe>
     <a class="btn ghost" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">Buka di tab baru ↗</a>`
  );
  jsonPost('/api/claim/open', { id: item.id, kind: kind === 'domains' ? 'domain' : 'vps' });
}

function openAutoClaim(item) {
  const fields = item.fields
    .map(
      (f) => `
    <label class="field">
      <span>${esc(f.label)}</span>
      <input name="${esc(f.name)}" type="${esc(f.type || 'text')}" placeholder="${esc(f.placeholder || '')}"
        ${f.required ? 'required' : ''} autocomplete="off" spellcheck="false">
    </label>`
    )
    .join('');

  openModal(
    item.provider,
    `<p class="hint">${esc(item.description)}</p>
     <form id="claim-form" class="form">
       ${fields}
       <button class="btn" type="submit">Klaim sekarang</button>
       <div id="claim-result" class="result" aria-live="polite"></div>
     </form>`
  );

  $('#claim-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const btn = form.querySelector('button[type="submit"]');
    const out = $('#claim-result');
    const payload = Object.fromEntries(new FormData(form).entries());

    btn.disabled = true;
    out.className = 'result';
    out.textContent = 'Memproses…';

    const r = await jsonPost(`/api/claim/${item.auto}`, payload);
    btn.disabled = false;

    if (r.ok) {
      out.className = 'result ok';
      out.innerHTML =
        `✅ ${esc(r.message || 'Berhasil')} <b>${esc(r.domain)}</b>` +
        (r.pr ? ` · <a href="${esc(r.pr)}" target="_blank" rel="noopener noreferrer">Lihat PR</a>` : '');
    } else {
      out.className = 'result err';
      out.textContent = `❌ ${r.error || 'Klaim gagal.'}`;
    }
    loadClaims();
  });
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-id][data-kind]');
  if (!btn) return;
  const kind = btn.dataset.kind;
  const item = catalog[kind].find((i) => i.id === btn.dataset.id);
  if (!item) return;

  if (kind === 'domains' && item.auto) openAutoClaim(item);
  else openEmbed(item, kind);
});

/* ---------- Riwayat ---------- */
async function loadClaims() {
  const list = $('#claims-list');
  const r = await api('/api/claims');
  if (!r.ok) {
    list.innerHTML = `<li class="empty">Gagal memuat riwayat.</li>`;
    return;
  }
  list.innerHTML = r.items.length
    ? r.items
        .slice(0, 10)
        .map(
          (c) => `
      <li class="${c.ok ? 'ok' : 'err'}">
        <span class="dot"></span>
        <div>
          <b>${esc(c.domain || c.provider || '-')}</b>
          <small>${esc(c.type)} · ${esc(new Date(c.at).toLocaleString('id-ID'))}</small>
        </div>
      </li>`
        )
        .join('')
    : `<li class="empty">Belum ada klaim.</li>`;
}

/* ---------- Init ---------- */
async function init() {
  const [v, d] = await Promise.all([api('/api/vps'), api('/api/domains')]);

  if (v.ok) {
    catalog.vps = v.items;
    renderVps();
  } else {
    $('#vps-grid').innerHTML = `<p class="meta">${esc(v.error || 'Gagal memuat VPS.')}</p>`;
  }

  if (d.ok) {
    catalog.domains = d.items;
    renderDomains();
  } else {
    $('#domain-grid').innerHTML = `<p class="meta">${esc(d.error || 'Gagal memuat domain.')}</p>`;
  }

  loadClaims();
}

init();
