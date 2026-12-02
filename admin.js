import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config.js';

const $ = (id) => document.getElementById(id);
const DEMO = !SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY;
const DAY = 86400000;
let sb = null;
let profiles = [];
let promos = [];

const GOAL_LABELS = { early: 'Erta turish', focus: 'Unumdorlik', study: 'O‘qish', sport: 'Sport', sleep: 'Sifatli uyqu', habits: 'Odatlar' };
const MISSION_LABELS = { none: 'Missiyasiz', math: 'Misollar', squats: 'O‘tirib-turish' };
const PLATFORM_LABELS = { ios: 'iPhone', android: 'Android', web: 'Web' };
const APP_LABELS = { instagram: 'Instagram', tiktok: 'TikTok', telegram: 'Telegram', youtube: 'YouTube', facebook: 'Facebook', x: 'X (Twitter)', games: 'O‘yinlar', movies: 'Kino va seriallar' };

/* ---------- yordamchilar ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('uz-UZ', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—');
function ago(d) {
  if (!d) return '—';
  const m = Math.round((Date.now() - new Date(d)) / 60000);
  if (m < 60) return `${Math.max(1, m)} daqiqa oldin`;
  if (m < 1440) return `${Math.round(m / 60)} soat oldin`;
  return `${Math.round(m / 1440)} kun oldin`;
}
const since = (days) => Date.now() - days * DAY;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2400);
}

/* ---------- ma'lumot qatlami ---------- */
async function loadAll() {
  if (DEMO) {
    ({ profiles, promos } = demoData());
    return;
  }
  const [p, c] = await Promise.all([
    loadProfiles(),
    sb.from('promo_codes').select('*').order('created_at', { ascending: false }),
  ]);
  if (c.error) throw c.error;
  profiles = p;
  promos = c.data;
}

// Supabase bitta so'rovda ko'pi bilan 1000 qator beradi — sahifalab yuklaymiz
async function loadProfiles() {
  const all = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('profiles').select('*')
      .order('created_at', { ascending: false }).order('id').range(from, from + 999);
    if (error) throw error;
    all.push(...data);
    if (data.length < 1000) return all;
  }
}

async function addPromo(row) {
  if (DEMO) { promos.unshift({ ...row, active: true, created_at: new Date().toISOString() }); return; }
  const { error } = await sb.from('promo_codes').insert(row);
  if (error) throw error;
}

async function updatePromo(code, patch) {
  if (DEMO) { Object.assign(promos.find((p) => p.code === code), patch); return; }
  const { error } = await sb.from('promo_codes').update(patch).eq('code', code);
  if (error) throw error;
}

async function deletePromo(code) {
  if (DEMO) { promos = promos.filter((p) => p.code !== code); profiles.forEach((u) => u.promo_code === code && (u.promo_code = null)); return; }
  const { error } = await sb.from('promo_codes').delete().eq('code', code);
  if (error) throw error;
}

async function setPro(id, until) {
  if (DEMO) { profiles.find((u) => u.id === id).pro_until = until; return; }
  const { error } = await sb.from('profiles').update({ pro_until: until }).eq('id', id);
  if (error) throw error;
}

/* ---------- chizish ---------- */
function render() {
  renderOverview();
  renderUsers();
  renderPromos();
}

function barsList(el, entries, total) {
  if (!entries.length) { el.innerHTML = '<div class="faint small">Hali ma’lumot yo‘q</div>'; return; }
  const max = Math.max(...entries.map(([, v]) => v), 1);
  el.innerHTML = entries.map(([label, v]) => `
    <div class="bl-row">
      <span title="${esc(label)}" style="overflow:hidden;text-overflow:ellipsis">${esc(label)}</span>
      <div class="bl-track"><div class="bl-fill" style="width:${(v / max) * 100}%"></div></div>
      <span class="muted" style="text-align:right">${total ? Math.round((v / total) * 100) + '%' : v}</span>
    </div>`).join('');
}

function countBy(list, fn) {
  const m = new Map();
  for (const x of list) for (const k of [].concat(fn(x) ?? [])) if (k) m.set(k, (m.get(k) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

function renderOverview() {
  const total = profiles.length;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const newToday = profiles.filter((u) => new Date(u.created_at) >= today).length;
  const new7 = profiles.filter((u) => new Date(u.created_at) >= since(7)).length;
  const active7 = profiles.filter((u) => new Date(u.last_seen) >= since(7)).length;
  const activeToday = profiles.filter((u) => new Date(u.last_seen) >= today).length;
  const viaPromo = profiles.filter((u) => u.promo_code).length;

  $('kTotal').textContent = total;
  $('kTotalSub').textContent = `${new7} ta so‘nggi 7 kunda`;
  $('kToday').textContent = newToday;
  $('kWeek').textContent = `${profiles.filter((u) => new Date(u.created_at) >= since(30)).length} ta so‘nggi 30 kunda`;
  $('kActive').textContent = active7;
  $('kActiveSub').textContent = `${total ? Math.round((active7 / total) * 100) : 0}% foydalanuvchi`;
  $('kActiveToday').textContent = activeToday;
  $('kActiveTodaySub').textContent = `${Math.max(0, activeToday - newToday)} tasi avval qo‘shilganlardan`;
  const old = profiles.filter((u) => new Date(u.created_at) < since(1));
  const returned = old.filter((u) => new Date(u.last_seen) - new Date(u.created_at) >= DAY).length;
  $('kReturn').textContent = `${old.length ? Math.round((returned / old.length) * 100) : 0}%`;
  $('kReturnSub').textContent = `${old.length} kishidan ${returned} tasi`;
  $('todayList').innerHTML = profiles.filter((u) => new Date(u.created_at) >= today).slice(0, 8).map((u) =>
    `<div><div class="name">${esc(u.name || u.email || 'Ismsiz')}</div><div class="faint small">${ago(u.created_at)} · ${esc(PLATFORM_LABELS[u.platform] || 'noma’lum')}</div></div>`).join('')
    || '<div class="faint small">Bugun hali hech kim qo‘shilmadi</div>';
  barsList($('platforms'), countBy(profiles, (u) => PLATFORM_LABELS[u.platform] || u.platform), total);
  barsList($('versions'), countBy(profiles, (u) => u.app_version).slice(0, 6), total);
  $('kPromo').textContent = viaPromo;
  $('kPromoSub').textContent = `${total ? Math.round((viaPromo / total) * 100) : 0}% foydalanuvchi`;

  // 30 kunlik ustunli diagramma
  const days = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(today.getTime() - (29 - i) * DAY);
    return { d, n: 0 };
  });
  for (const u of profiles) {
    const c = new Date(u.created_at); c.setHours(0, 0, 0, 0);
    const idx = Math.round((c - days[0].d) / DAY);
    if (idx >= 0 && idx < 30) days[idx].n++;
  }
  drawChart(days);

  const promoCounts = countBy(profiles, (u) => u.promo_code);
  barsList($('topBloggers'), promoCounts.slice(0, 6).map(([code, n]) => [`${promos.find((p) => p.code === code)?.blogger || code} · ${code}`, n]), 0);
  barsList($('goals'), countBy(profiles, (u) => u.goals).map(([k, v]) => [GOAL_LABELS[k] || k, v]), total);
  barsList($('missions'), countBy(profiles, (u) => u.mission).map(([k, v]) => [MISSION_LABELS[k] || k, v]), total);
  barsList($('distractions'), countBy(profiles, (u) => u.distractions).map(([k, v]) => [APP_LABELS[k] || k, v]), total);
  barsList($('providers'), countBy(profiles, (u) => u.provider).map(([k, v]) => [k === 'apple' ? 'Apple' : k === 'google' ? 'Google' : k, v]), total);

  const wakes = profiles.map((u) => u.wake).filter(Boolean).map((w) => { const [h, m] = w.split(':').map(Number); return h * 60 + m; });
  if (wakes.length) {
    const avg = Math.round(wakes.reduce((a, b) => a + b, 0) / wakes.length);
    $('avgWake').textContent = `O‘rtacha uyg‘onish vaqti: ${String(Math.floor(avg / 60)).padStart(2, '0')}:${String(avg % 60).padStart(2, '0')}`;
  }
}

function drawChart(days) {
  const svg = $('chart');
  const W = svg.clientWidth || 700, H = 200, padL = 28, padB = 22, padT = 8;
  const w = W - padL, h = H - padB - padT;
  const max = Math.max(4, ...days.map((d) => d.n));
  const step = w / days.length, bw = Math.max(4, step * 0.62);
  const y = (v) => padT + h - (v / max) * h;
  let out = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#A78BFA"/><stop offset="1" stop-color="#7C83FF"/></linearGradient></defs>`;
  for (const t of [0, Math.round(max / 2), max]) {
    out += `<line x1="${padL}" x2="${W}" y1="${y(t)}" y2="${y(t)}" stroke="#252B3D" stroke-dasharray="3 4"/>`;
    out += `<text x="${padL - 6}" y="${y(t) + 4}" fill="#5A6278" font-size="10" text-anchor="end">${t}</text>`;
  }
  days.forEach((d, i) => {
    const x = padL + i * step + (step - bw) / 2;
    out += `<rect x="${x}" y="${y(d.n)}" width="${bw}" height="${Math.max(0, padT + h - y(d.n))}" rx="3" fill="url(#g)"><title>${d.d.toLocaleDateString('uz-UZ')}: ${d.n} ta</title></rect>`;
    if (i % 5 === 4 || i === 29) out += `<text x="${x + bw / 2}" y="${H - 6}" fill="#5A6278" font-size="10" text-anchor="middle">${String(d.d.getDate()).padStart(2, '0')}.${String(d.d.getMonth() + 1).padStart(2, '0')}</text>`;
  });
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = out;
}

function renderUsers() {
  const q = $('search').value.trim().toLowerCase();
  const pf = $('filterPromo').value;
  const list = profiles.filter((u) =>
    (!pf || u.promo_code === pf) &&
    (!q || [u.name, u.email, u.promo_code].some((v) => String(v || '').toLowerCase().includes(q))));
  $('usersCount').textContent = `${list.length} ta`;
  const now = Date.now();
  $('usersBody').innerHTML = list.slice(0, 500).map((u) => {
    const pro = u.pro_until && new Date(u.pro_until) > now;
    return `<tr>
      <td><div class="name">${esc(u.name || 'Ismsiz')}</div><div class="email">${esc(u.email || '—')}</div></td>
      <td><span class="pill ${esc(u.provider)}">${u.provider === 'apple' ? ' Apple' : u.provider === 'google' ? 'Google' : esc(u.provider || '—')}</span></td>
      <td>${esc(PLATFORM_LABELS[u.platform] || '—')} <span class="faint">${esc(u.app_version || '')}</span></td>
      <td>${u.promo_code ? `<span class="pill code">${esc(u.promo_code)}</span>` : '<span class="faint">—</span>'}</td>
      <td>${fmtDate(u.created_at)}</td>
      <td class="muted">${ago(u.last_seen)}</td>
      <td>${esc(u.wake || '—')}</td>
      <td>${pro ? `<span class="pill ok">${fmtDate(u.pro_until)} gacha</span>` : '<span class="pill off">Bepul</span>'}</td>
      <td>${pro
        ? `<button class="btn sm danger" data-pro="${esc(u.id)}" data-days="0">Pro'ni olish</button>`
        : `<button class="btn sm" data-pro="${esc(u.id)}" data-days="30">+1 oy</button> <button class="btn sm" data-pro="${esc(u.id)}" data-days="365">+1 yil</button>`}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="9" class="empty">Foydalanuvchi topilmadi</td></tr>';

  const sel = $('filterPromo');
  const cur = sel.value;
  sel.innerHTML = '<option value="">Barcha promo kodlar</option>' + promos.map((p) => `<option value="${esc(p.code)}">${esc(p.code)} · ${esc(p.blogger)}</option>`).join('');
  sel.value = cur;
}

function renderPromos() {
  $('promoBody').innerHTML = promos.map((p) => {
    const users = profiles.filter((u) => u.promo_code === p.code);
    const n7 = users.filter((u) => new Date(u.created_at) >= since(7)).length;
    const n30 = users.filter((u) => new Date(u.created_at) >= since(30)).length;
    const act = users.filter((u) => new Date(u.last_seen) >= since(7)).length;
    return `<tr>
      <td><span class="pill code">${esc(p.code)}</span></td>
      <td><div class="name">${esc(p.blogger)}</div>${p.note ? `<div class="email">${esc(p.note)}</div>` : ''}</td>
      <td>${p.telegram ? `<a href="https://t.me/${esc(p.telegram.replace('@', ''))}" target="_blank" rel="noopener" style="color:var(--accent2)">${esc(p.telegram)}</a>` : '<span class="faint">—</span>'}</td>
      <td>${Number(p.commission)}%</td>
      <td><b>${users.length}</b></td>
      <td>${n7}</td>
      <td>${n30}</td>
      <td>${users.length ? Math.round((act / users.length) * 100) : 0}%</td>
      <td>${p.active ? '<span class="pill ok">Faol</span>' : '<span class="pill off">O‘chiq</span>'}</td>
      <td><button class="btn sm" data-toggle="${esc(p.code)}">${p.active ? 'O‘chirish' : 'Yoqish'}</button> <button class="btn sm danger" data-del="${esc(p.code)}">✕</button></td>
    </tr>`;
  }).join('') || '<tr><td colspan="10" class="empty">Hali promo kod yo‘q. Yuqoridagi formadan birinchi blogeringiz kodini qo‘shing.</td></tr>';
}

/* ---------- hodisalar ---------- */
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('nav button').forEach((x) => x.classList.toggle('on', x === b));
  for (const t of ['overview', 'users', 'promo']) $(`tab-${t}`).hidden = t !== b.dataset.tab;
  if (b.dataset.tab === 'overview') renderOverview();
}));
$('search').addEventListener('input', renderUsers);
$('filterPromo').addEventListener('change', renderUsers);

$('usersBody').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-pro]');
  if (!b) return;
  const days = Number(b.dataset.days);
  const u = profiles.find((x) => x.id === b.dataset.pro);
  const base = u.pro_until && new Date(u.pro_until) > Date.now() ? new Date(u.pro_until).getTime() : Date.now();
  try {
    await setPro(u.id, days ? new Date(base + days * DAY).toISOString() : null);
    toast(days ? 'Pro berildi' : 'Pro olib tashlandi');
    renderUsers();
  } catch (err) { toast('Xatolik: ' + err.message); }
});

$('promoForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const code = String(f.get('code')).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (code.length < 3) return toast('Kod kamida 3 ta belgi bo‘lsin');
  if (promos.some((p) => p.code === code)) return toast('Bu kod allaqachon bor');
  try {
    await addPromo({
      code,
      blogger: String(f.get('blogger')).trim(),
      telegram: String(f.get('telegram') || '').trim() || null,
      commission: Number(f.get('commission') || 0),
    });
    e.target.reset();
    toast(`${code} qo‘shildi`);
    render();
  } catch (err) { toast('Xatolik: ' + err.message); }
});

$('promoBody').addEventListener('click', async (e) => {
  const t = e.target.closest('[data-toggle]');
  const d = e.target.closest('[data-del]');
  try {
    if (t) {
      const p = promos.find((x) => x.code === t.dataset.toggle);
      await updatePromo(p.code, { active: !p.active });
      toast(p.active ? 'Kod o‘chirildi' : 'Kod yoqildi');
      if (DEMO) render(); else { await loadAll(); render(); }
    }
    if (d && confirm(`${d.dataset.del} kodini o‘chirasizmi? Foydalanuvchilar o‘chmaydi, faqat kod bog‘lanishi olib tashlanadi.`)) {
      await deletePromo(d.dataset.del);
      toast('O‘chirildi');
      if (!DEMO) await loadAll();
      render();
    }
  } catch (err) { toast('Xatolik: ' + err.message); }
});

/* ---------- kirish ---------- */
async function showApp(email) {
  $('login').hidden = true;
  $('app').hidden = false;
  $('who').textContent = email;
  $('demoBadge').hidden = !DEMO;
  await refresh();
}

async function refresh() {
  try {
    await loadAll();
    render();
    $('updated').textContent = 'Yangilandi: ' + new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });
  } catch (err) {
    toast('Ma’lumot yuklanmadi: ' + err.message);
  }
}

function showLogin(msg, info) {
  profiles = []; promos = [];
  $('app').hidden = true;
  $('login').hidden = false;
  $('loginForm').hidden = false;
  $('googleBtn').hidden = false;
  $('newPassForm').hidden = true;
  note(msg, info);
}

function note(msg, info) {
  $('loginErr').hidden = !msg;
  $('loginErr').classList.toggle('info', !!info);
  $('loginErr').textContent = msg || '';
}

function showNewPassword() {
  showLogin();
  $('loginForm').hidden = true;
  $('googleBtn').hidden = true;
  $('newPassForm').hidden = false;
  note('Yangi parolni kiriting', true);
}

const AUTH_ERRORS = {
  invalid_credentials: 'Email yoki parol noto‘g‘ri.',
  email_provider_disabled: 'Supabase’da parol bilan kirish o‘chiq. Authentication → Sign In / Providers → Email ni yoqing.',
  over_request_rate_limit: 'Juda ko‘p urinish. Birozdan keyin qayta urining.',
  over_email_send_rate_limit: 'Xat yaqinda yuborilgan. Birozdan keyin qayta urining.',
  weak_password: 'Parol juda oddiy. Uzunroq parol tanlang.',
  same_password: 'Bu eski parol. Boshqasini tanlang.',
};
const authError = (e) => AUTH_ERRORS[e.code] || e.message;

async function init() {
  if (DEMO) {
    $('googleBtn').addEventListener('click', () => showApp('demo'));
    $('loginForm').hidden = true;
    $('refresh').addEventListener('click', refresh);
    $('logout').addEventListener('click', () => { showLogin(); $('loginForm').hidden = true; });
    $('loginErr').hidden = false;
    $('loginErr').style.color = 'var(--sun)';
    $('loginErr').textContent = 'Supabase ulanmagan: panel DEMO rejimda soxta ma’lumotlar bilan ochiladi.';
    $('login').hidden = false;
    return;
  }
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/+esm');
  sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

  $('googleBtn').addEventListener('click', () => sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.origin + location.pathname },
  }));
  let recovering = false;
  $('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    note('');
    $('loginBtn').disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: $('loginEmail').value.trim(), password: $('loginPass').value });
    $('loginBtn').disabled = false;
    $('loginPass').value = '';
    if (error) note(authError(error));
  });
  // Xat email egasiga boradi: parolni undan boshqa hech kim o'rnata olmaydi
  $('resetBtn').addEventListener('click', async () => {
    const email = $('loginEmail').value.trim();
    if (!email) return note('Avval emailni yozing.');
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    if (error) note(authError(error));
    else note(`${email} ga havola yuborildi. Xatdagi havolani shu brauzerda oching.`, true);
  });
  $('newPassForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { error } = await sb.auth.updateUser({ password: $('newPass').value });
    if (error) return note(authError(error));
    $('newPass').value = '';
    recovering = false;
    toast('Parol saqlandi');
    const { data: s } = await sb.auth.getSession();
    check(s.session);
  });
  $('refresh').addEventListener('click', refresh);
  setInterval(() => { if (!$('app').hidden && !document.hidden) refresh(); }, 60000);
  $('logout').addEventListener('click', async () => { await sb.auth.signOut(); showLogin(); });

  const check = async (session) => {
    const email = session?.user?.email;
    if (recovering) return;
    if (!email) return showLogin();
    // Kim admin ekanini server hal qiladi (001_init.sql: is_admin), email bu yerda yozilmaydi
    const { data: isAdmin, error } = await sb.rpc('is_admin');
    if (error) return showLogin('Ruxsatni tekshirib bo‘lmadi: ' + error.message);
    if (!isAdmin) {
      await sb.auth.signOut();
      return showLogin(`${email} uchun ruxsat yo‘q.`);
    }
    showApp(email);
  };
  // Google/Supabase kirish xatosi bilan qaytgan bo'lsa — sababini ko'rsatamiz
  const params = new URLSearchParams(location.search || location.hash.slice(1));
  const oauthError = params.get('error_description');
  if (oauthError) {
    history.replaceState(null, '', location.pathname);
    return showLogin(`Kirish amalga oshmadi: ${oauthError}`);
  }

  // Callback ichida Supabase so'rovi qilinmaydi (qulf bo'lib qolishi mumkin) — setTimeout bilan ajratamiz.
  // SIGNED_IN oynaga qaytganda ham takrorlanadi, shuning uchun panel ochiq bo'lsa qayta ochmaymiz.
  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') { recovering = true; showNewPassword(); }
    if (event === 'SIGNED_IN' && $('app').hidden) setTimeout(() => check(session), 0);
    if (event === 'SIGNED_OUT' && !$('app').hidden) showLogin();
  });
  const { data } = await sb.auth.getSession();
  if ($('app').hidden) await check(data.session);
}

/* ---------- demo ma'lumotlar ---------- */
function demoData() {
  let seed = 7;
  const r = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const names = ['Aziz', 'Dilnoza', 'Jasur', 'Madina', 'Sardor', 'Nigora', 'Bekzod', 'Malika', 'Otabek', 'Sevara', 'Shahzod', 'Zarina', 'Javohir', 'Laylo', 'Ulug‘bek', 'Kamola', 'Sherzod', 'Nilufar', 'Akmal', 'Gulnoza'];
  const surnames = ['Karimov', 'Rahimova', 'Tursunov', 'Yusupova', 'Aliyev', 'Ergasheva', 'Nazarov', 'Saidova', 'Qodirov', 'Hamidova'];
  const promoList = [
    { code: 'NODIR20', blogger: 'Nodir Karimov', telegram: '@nodir_blog', commission: 20, active: true, created_at: new Date(since(55)).toISOString() },
    { code: 'MADINA', blogger: 'Madina Life', telegram: '@madina_life', commission: 25, active: true, created_at: new Date(since(40)).toISOString() },
    { code: 'STUDENT', blogger: 'Talaba kanali', telegram: '@talaba_uz', commission: 15, active: true, created_at: new Date(since(25)).toISOString() },
    { code: 'SPORTUZ', blogger: 'Sport UZ', telegram: '@sportuz', commission: 20, active: false, created_at: new Date(since(60)).toISOString() },
  ];
  const goals = Object.keys(GOAL_LABELS);
  const list = [];
  for (let i = 0; i < 260; i++) {
    const daysAgo = Math.floor(Math.pow(r(), 1.6) * 60); // so'nggi kunlarda ko'proq
    const created = since(daysAgo) - r() * DAY;
    const n = pick(names), s = pick(surnames);
    const promo = r() < 0.42 ? pick(promoList.slice(0, daysAgo < 25 ? 3 : 4)).code : null;
    const wakeMin = 300 + Math.floor(r() * 10) * 15;
    list.push({
      id: `demo-${i}`,
      name: `${n} ${s}`,
      email: `${n.toLowerCase().replace('‘', '')}.${s.toLowerCase()}${i}@gmail.com`,
      provider: r() < 0.58 ? 'apple' : 'google',
      platform: r() < 0.7 ? 'ios' : 'android',
      app_version: pick(['1.0.5', '1.0.5', '1.0.4']),
      promo_code: promo,
      created_at: new Date(created).toISOString(),
      last_seen: new Date(Math.min(Date.now(), created + r() * (Date.now() - created) * (r() < 0.6 ? 1 : 0.3))).toISOString(),
      wake: `${String(Math.floor(wakeMin / 60)).padStart(2, '0')}:${String(wakeMin % 60).padStart(2, '0')}`,
      goals: goals.filter(() => r() < 0.35).slice(0, 3),
      distractions: Object.keys(APP_LABELS).filter(() => r() < 0.3).slice(0, 3),
      mission: pick(['math', 'math', 'squats', 'none']),
      pro_until: null,
    });
  }
  list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return { profiles: list, promos: promoList };
}

window.addEventListener('resize', () => { if (!$('app').hidden && !$('tab-overview').hidden) renderOverview(); });
init();
