import express from 'express';
import cors from 'cors';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import dns from 'node:dns/promises';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const PUBLIC_DIR = path.join(__dirname, 'public');
const CLAIMS_FILE = path.join(DATA_DIR, 'claims.json');
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';

const UA_MOBILE =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const UPSTREAM_REPO = 'is-a-dev/register';
const GH_API = 'https://api.github.com';
const MAX_CLAIMS = 500;

const SUB_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4_RE = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const HOST_RE = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const app = express();
app.use(cors());
app.use(express.json({ limit: '32kb' }));
app.use(express.static(PUBLIC_DIR));

// ---------- util ----------
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (res, status, error) => res.status(status).json({ ok: false, error });
const escHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function handleErr(res, e, ctx = 'server') {
  if (e instanceof HttpError) return fail(res, e.status, e.message);
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') {
    return fail(res, 504, `Timeout saat menghubungi layanan ${ctx}.`);
  }
  console.error(`[${ctx}]`, e);
  return fail(res, 500, 'Terjadi kesalahan di server.');
}

// ---------- file storage ----------
async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return fallback;
    throw e;
  }
}

async function loadCatalog(name) {
  const items = await readJson(path.join(DATA_DIR, `${name}.json`), null);
  if (!Array.isArray(items)) throw new Error(`data/${name}.json tidak valid`);
  return items;
}

async function ensureData() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  if (!existsSync(CLAIMS_FILE)) await fs.writeFile(CLAIMS_FILE, '[]');
}

// Antrean tulis agar read-modify-write claims.json tidak saling tabrakan
let writeQueue = Promise.resolve();

function logClaim(entry) {
  const job = writeQueue.then(async () => {
    const claims = await readJson(CLAIMS_FILE, []);
    claims.push({ id: randomUUID(), at: new Date().toISOString(), ...entry });
    if (claims.length > MAX_CLAIMS) claims.splice(0, claims.length - MAX_CLAIMS);
    await fs.writeFile(CLAIMS_FILE, JSON.stringify(claims, null, 2));
  });
  writeQueue = job.catch(() => {});
  return job;
}

async function safeLog(entry) {
  try {
    await logClaim(entry);
  } catch (e) {
    console.error('[log]', e.message);
  }
}

// ---------- catalog API ----------
app.get('/api/vps', async (_req, res) => {
  try {
    res.json({ ok: true, items: await loadCatalog('vps') });
  } catch (e) {
    handleErr(res, e, 'vps');
  }
});

app.get('/api/domains', async (_req, res) => {
  try {
    res.json({ ok: true, items: await loadCatalog('domains') });
  } catch (e) {
    handleErr(res, e, 'domains');
  }
});

app.get('/api/claims', async (_req, res) => {
  try {
    const claims = await readJson(CLAIMS_FILE, []);
    res.json({ ok: true, items: claims.slice(-50).reverse() });
  } catch (e) {
    handleErr(res, e, 'claims');
  }
});

// Catat saat user membuka item embed (bukan klaim otomatis, tapi tetap masuk riwayat)
app.post('/api/claim/open', async (req, res) => {
  try {
    const id = String(req.body?.id ?? '');
    const kind = req.body?.kind === 'domain' ? 'domains' : 'vps';
    const item = (await loadCatalog(kind)).find((i) => i.id === id);
    if (!item) return fail(res, 404, 'Item tidak ditemukan.');
    await safeLog({ type: 'open', provider: item.provider, target: item.url, ok: true, detail: `Dibuka dari katalog (${kind})` });
    res.json({ ok: true, message: 'Tercatat.' });
  } catch (e) {
    handleErr(res, e, 'open');
  }
});

// ---------- DuckDNS ----------
app.post('/api/claim/duckdns', async (req, res) => {
  const token = String(req.body?.token ?? '').trim();
  const sub = String(req.body?.subdomain ?? '').trim().toLowerCase();
  const ip = String(req.body?.ip ?? '').trim();
  if (!token) return fail(res, 400, 'Token DuckDNS wajib diisi.');
  if (!SUB_RE.test(sub)) return fail(res, 400, 'Subdomain tidak valid (huruf, angka, dan tanda minus).');
  if (ip && !IPV4_RE.test(ip)) return fail(res, 400, 'IP tidak valid. Kosongkan untuk memakai IP pemanggil.');

  const domain = `${sub}.duckdns.org`;
  try {
    const url = new URL('https://www.duckdns.org/update');
    url.searchParams.set('domains', sub);
    url.searchParams.set('token', token);
    url.searchParams.set('ip', ip);

    const r = await fetch(url, {
      headers: { 'User-Agent': UA_MOBILE },
      signal: AbortSignal.timeout(15000),
    });
    const text = (await r.text()).trim();
    const ok = text === 'OK';

    await safeLog({ type: 'duckdns', domain, ok, detail: text || 'kosong' });
    if (!ok) {
      return res.status(422).json({
        ok: false,
        error: `DuckDNS menolak klaim (respons: ${text || 'kosong'}). Pastikan token benar dan subdomain belum dipakai akun lain.`,
      });
    }
    res.json({ ok: true, domain, message: 'Subdomain DuckDNS berhasil dibuat/diperbarui.' });
  } catch (e) {
    handleErr(res, e, 'duckdns');
  }
});

// ---------- nip.io / sslip.io ----------
function ipClaim(type, suffix) {
  return async (req, res) => {
    const ip = String(req.body?.ip ?? '').trim();
    if (!IPV4_RE.test(ip)) return fail(res, 400, 'IPv4 tidak valid. Contoh: 203.0.113.10');
    const domain = `${ip.replaceAll('.', '-')}.${suffix}`;
    await safeLog({ type, domain, ok: true, detail: 'Dibuat instan (tanpa API)' });
    res.json({ ok: true, domain, message: `Domain ${suffix} berhasil dibuat.` });
  };
}

app.post('/api/claim/nipio', ipClaim('nipio', 'nip.io'));
app.post('/api/claim/sslipio', ipClaim('sslipio', 'sslip.io'));

// ---------- is-a.dev (GitHub API) ----------
function ghClient(token) {
  return async (method, route, body) => {
    const r = await fetch(GH_API + route, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'cloud-free',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20000),
    });
    const text = await r.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return { ok: r.ok, status: r.status, data };
  };
}

app.post('/api/claim/isadev', async (req, res) => {
  const token = String(req.body?.github_token ?? '').trim();
  const sub = String(req.body?.subdomain ?? '').trim().toLowerCase();
  const email = String(req.body?.email ?? '').trim();
  const cname = String(req.body?.cname ?? '').trim().toLowerCase().replace(/\.$/, '');

  if (!token) return fail(res, 400, 'GitHub token wajib diisi.');
  if (!SUB_RE.test(sub)) return fail(res, 400, 'Subdomain tidak valid.');
  if (!EMAIL_RE.test(email)) return fail(res, 400, 'Email tidak valid.');
  if (!HOST_RE.test(cname)) return fail(res, 400, 'CNAME tidak valid. Contoh: username.github.io');

  const domain = `${sub}.is-a.dev`;
  try {
    const gh = ghClient(token);

    const me = await gh('GET', '/user');
    if (!me.ok) return fail(res, 401, 'Token GitHub tidak valid atau tidak punya izin.');
    const username = me.data.login;

    const taken = await gh('GET', `/repos/${UPSTREAM_REPO}/contents/domains/${sub}.json`);
    if (taken.ok) return fail(res, 409, `Subdomain ${sub} sudah terdaftar.`);

    const upstream = await gh('GET', `/repos/${UPSTREAM_REPO}`);
    if (!upstream.ok) throw new HttpError(502, 'Gagal membaca repo is-a-dev.');
    const baseBranch = upstream.data.default_branch;

    // Fork (kalau sudah pernah di-fork, GitHub mengembalikan fork yang sama)
    await gh('POST', `/repos/${UPSTREAM_REPO}/forks`, {});
    let fork = null;
    for (let i = 0; i < 15 && !fork; i++) {
      const f = await gh('GET', `/repos/${username}/register`);
      if (f.ok) fork = f.data;
      else await sleep(2000);
    }
    if (!fork) throw new HttpError(504, 'Fork belum siap. Coba lagi beberapa saat.');

    // Sinkronkan fork (best effort), lalu buat branch baru
    await gh('POST', `/repos/${username}/register/merge-upstream`, { branch: fork.default_branch });

    const headRef = await gh('GET', `/repos/${username}/register/git/ref/heads/${fork.default_branch}`);
    if (!headRef.ok) throw new HttpError(502, 'Gagal membaca branch fork.');

    const branch = `add-${sub}-${Date.now().toString(36)}`;
    const mk = await gh('POST', `/repos/${username}/register/git/refs`, {
      ref: `refs/heads/${branch}`,
      sha: headRef.data.object.sha,
    });
    if (!mk.ok) throw new HttpError(502, 'Gagal membuat branch di fork.');

    // Commit file domains/<sub>.json
    const content = JSON.stringify({ owner: { username, email }, record: { CNAME: cname } }, null, 2) + '\n';
    const put = await gh('PUT', `/repos/${username}/register/contents/domains/${sub}.json`, {
      message: `Add ${domain}`,
      content: Buffer.from(content).toString('base64'),
      branch,
    });
    if (!put.ok) throw new HttpError(502, 'Gagal menyimpan file ke fork.');

    // Buka Pull Request ke upstream
    const pr = await gh('POST', `/repos/${UPSTREAM_REPO}/pulls`, {
      title: `Add ${domain}`,
      head: `${username}:${branch}`,
      base: baseBranch,
      body: `Permintaan subdomain ${domain} (dibuat via Cloud Free).`,
      maintainer_can_modify: true,
    });
    if (!pr.ok) throw new HttpError(502, `Gagal membuka PR: ${pr.data?.message || 'tidak diketahui'}`);

    await safeLog({ type: 'isadev', domain, ok: true, detail: pr.data.html_url });
    res.json({ ok: true, domain, pr: pr.data.html_url, message: 'Permintaan terkirim sebagai Pull Request.' });
  } catch (e) {
    await safeLog({ type: 'isadev', domain, ok: false, detail: e.message });
    handleErr(res, e, 'isadev');
  }
});

// ---------- embed proxy ----------
const PRIVATE_V4 = [
  /^0\./,
  /^10\./,
  /^127\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
  /^(22[4-9]|2[3-5]\d)\./,
];

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) return PRIVATE_V4.some((re) => re.test(ip));
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    return v === '::' || v === '::1' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v);
  }
  return true;
}

async function assertPublicHost(hostname) {
  const h = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(h)) {
    if (isPrivateIp(h)) throw new HttpError(403, 'Alamat internal diblokir.');
    return;
  }
  const addrs = await dns.lookup(h, { all: true });
  if (addrs.some((a) => isPrivateIp(a.address))) {
    throw new HttpError(403, 'Host mengarah ke alamat internal.');
  }
}

async function embedAllowlist() {
  const [vps, domains] = await Promise.all([loadCatalog('vps'), loadCatalog('domains')]);
  const hosts = new Set();
  for (const item of [...vps, ...domains]) {
    try {
      hosts.add(new URL(item.url).hostname);
    } catch {
      /* URL katalog tidak valid, lewati */
    }
  }
  return hosts;
}

function rewriteHtml(html, pageUrl) {
  const base = `<base href="${pageUrl.replace(/"/g, '%22')}">`;
  let out = html.replace(
    /<meta\b[^>]*http-equiv\s*=\s*["']?\s*(?:content-security-policy|x-frame-options)[^>]*>/gi,
    ''
  );
  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head([^>]*)>/i, (_, attrs) => `<head${attrs}>${base}`);
  } else {
    out = base + out;
  }
  return out;
}

function embedError(msg) {
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<body style="font-family:system-ui,sans-serif;background:#0a0f1a;color:#e2e8f0;padding:24px;margin:0">
<p>${escHtml(msg)}</p><p style="color:#94a3b8">Gunakan tombol "Buka di tab baru" di atas.</p></body>`;
}

app.get('/embed', async (req, res) => {
  const sendErr = (status, msg) => res.status(status).type('html').send(embedError(msg));

  try {
    let target;
    try {
      target = new URL(String(req.query.url ?? ''));
    } catch {
      return sendErr(400, 'URL tidak valid.');
    }
    if (!/^https?:$/.test(target.protocol)) return sendErr(400, 'Protokol tidak didukung.');

    const allowed = await embedAllowlist();
    if (!allowed.has(target.hostname)) {
      return sendErr(403, 'Sumber ini tidak ada di katalog Cloud Free.');
    }

    // Ikuti redirect secara manual agar setiap hop dicek terhadap alamat internal
    let current = target;
    let upstream;
    for (let hop = 0; ; hop++) {
      await assertPublicHost(current.hostname);
      upstream = await fetch(current, {
        redirect: 'manual',
        headers: {
          'User-Agent': UA_MOBILE,
          Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
        },
        signal: AbortSignal.timeout(20000),
      });
      const loc = upstream.headers.get('location');
      if (upstream.status >= 300 && upstream.status < 400 && loc) {
        await upstream.body?.cancel().catch(() => {});
        if (hop >= 5) return sendErr(502, 'Terlalu banyak redirect.');
        current = new URL(loc, current);
        if (!/^https?:$/.test(current.protocol)) return sendErr(400, 'Redirect tidak didukung.');
        continue;
      }
      break;
    }

    const ctype = upstream.headers.get('content-type') || 'application/octet-stream';
    res.status(upstream.status);
    res.setHeader('Content-Type', ctype);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', "frame-ancestors 'self'");

    if (ctype.includes('text/html')) {
      return res.send(rewriteHtml(await upstream.text(), current.href));
    }
    if (!upstream.body) return res.end();
    Readable.fromWeb(upstream.body).pipe(res);
  } catch (e) {
    console.error('[embed]', e.message);
    const status = e instanceof HttpError ? e.status : 502;
    const msg = e instanceof HttpError ? e.message : 'Gagal memuat halaman provider.';
    if (!res.headersSent) sendErr(status, msg);
    else res.end();
  }
});

// ---------- generic claim (nipio/sslipio/duckdns/isadev sudah di atas) ----------
app.use('/api', (_req, res) => fail(res, 404, 'Endpoint tidak ditemukan.'));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed') return fail(res, 400, 'Body JSON tidak valid.');
  if (err.type === 'entity.too.large') return fail(res, 413, 'Body terlalu besar.');
  handleErr(res, err, 'server');
});

// ---------- start ----------
ensureData()
  .then(() => {
    app.listen(PORT, HOST, () => {
      console.log(`Cloud Free berjalan di http://${HOST}:${PORT}`);
    });
  })
  .catch((e) => {
    console.error('Gagal menyiapkan folder data:', e);
    process.exit(1);
  });
