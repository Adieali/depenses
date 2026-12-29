import * as L from './logic.js';

const $ = id => document.getElementById(id);
const KEY = 'depenses';
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const nf = new Intl.NumberFormat('fr-FR'), short = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 });
const ar = n => `${nf.format(n)}\u00a0Ar`;
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const today = () => L.isoDay(new Date());
const thisMonth = () => today().slice(0, 7);
const dateFmt = (iso, o) => new Date(`${iso}T12:00`).toLocaleDateString('fr-FR', o);
const monthName = (m, o = { month: 'long', year: 'numeric' }) => dateFmt(`${m}-01`, o);
const cap = s => s[0].toUpperCase() + s.slice(1);
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const icon = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const slug = c => c ? c.split(' ')[0] : 'Revenu';
const color = c => `var(--c-${slug(c)})`;
const tile = c => `<span class="tile${slug(c) === 'Factures' ? ' dark' : ''}" style="--t:${color(c)}">${icon(slug(c))}</span>`;
const badge = (n, kind = 'info') => `<span class="tile ${kind}">${icon(n)}</span>`;
// Ordre fixe des couleurs dans l'anneau : c'est lui qui garde les voisins distinguables.
const RING = ['Logement', 'Alimentation', 'Transport', 'Factures et abonnements', 'Famille', 'Santé', 'Loisirs'];

let state = L.emptyState(), locked = false;
let tab = 'home', month = thisMonth(), selected = null, filter = null, range = 6;

/* ---------- Enregistrement ---------- */
function notice(msg) { $('notice').textContent = msg; $('notice').hidden = !msg; }
let toastTimer;
function toast(msg, action, fn) {
  clearTimeout(toastTimer);
  $('toast').innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action)}</button>` : ''}`;
  $('toast').hidden = false;
  if (action) $('toast').querySelector('button').onclick = () => { $('toast').hidden = true; fn(); };
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 6000);
}
// Applique un changement puis l'enregistre ; si l'écriture échoue, l'état précédent est rétabli.
// Avec un message, propose d'annuler.
function commit(change, message) {
  if (locked) { alert('Les données enregistrées sont illisibles. Importe une sauvegarde depuis les réglages.'); return false; }
  const before = structuredClone(state);
  try { change(); localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { state = before; alert(`Enregistrement impossible : ${e.message}`); return false; }
  $('toast').hidden = true;
  if (message) toast(message, 'Annuler', () => commit(() => { state = before; }));
  render();
  return true;
}
function catchUp() {
  if (locked || !state.recurring.length) return;
  const probe = structuredClone(state);
  if (L.applyRecurring(probe, today(), newId)) commit(() => { state = probe; });
}

/* ---------- Éléments communs ---------- */
const isMonthly = e => state.recurring.some(r => r.id === e.rid);
const opRow = (e, withDate) => `<button class="item op" data-id="${esc(e.id)}">${tile(e.cat)}<span class="body row between"><span class="label">${esc(e.label)}
  <span class="muted">${withDate ? `${dateFmt(e.date, { day: 'numeric', month: 'short' })} · ` : ''}${esc(e.cat ?? 'Revenu')}${isMonthly(e) ? ` ${icon('repeat')}` : ''}</span></span>
  <span class="num ${e.kind === 'in' ? 'plus' : ''}">${e.kind === 'in' ? '+' : ''}${ar(e.amount)}</span></span></button>`;
const newest = list => list.map((e, i) => [e, i]).sort(([a, i], [b, j]) => b.date.localeCompare(a.date) || j - i).map(([e]) => e);
const infoRow = (b, title, text, attr = '') => `<${attr ? 'button' : 'div'} class="item" ${attr}>${b}<span class="body"><span class="label">${title}</span>${text ? `<br><span class="muted">${text}</span>` : ''}</span></${attr ? 'button' : 'div'}>`;

const counts = {};
function countTo(el, to) {
  const from = counts[el.id] ?? 0, t0 = performance.now(), draw = v => { el.innerHTML = `${nf.format(v)} <small>Ar</small>`; };
  counts[el.id] = to;
  if (calm.matches || from === to || document.hidden) return draw(to);
  (function step(t) {
    if (counts[el.id] !== to) return;
    const p = Math.min(1, Math.max(0, (t - t0) / 500));
    draw(Math.round(from + (to - from) * (1 - (1 - p) ** 3)));
    if (p < 1) requestAnimationFrame(step);
  })(t0);
}

/* ---------- Accueil ---------- */
function renderHome(t) {
  const now = month === thisMonth();
  $('restLabel').textContent = now ? 'Il te reste ce mois-ci' : `Reste de ${monthName(month)}`;
  countTo($('rest'), t.rest);
  $('in').textContent = ar(t.in);
  $('out').textContent = ar(t.out);
  const pct = t.in ? Math.round(t.out / t.in * 100) : t.out ? 100 : 0, len = 2 * Math.PI * 41;
  $('arc').setAttribute('stroke-dasharray', `${Math.min(pct, 100) / 100 * len} ${len}`);
  $('arc').style.visibility = pct ? '' : 'hidden';
  $('ringPct').textContent = t.in ? `${pct} %` : '–';

  const b = now ? L.dailyBudget(state, today()) : null;
  const avg = Math.round(t.out / L.lastDay(month));
  $('perDay').innerHTML = !now ? `<span class="muted">Dépense moyenne</span><b>${ar(avg)}</b><span class="muted">par jour</span>`
    : !b ? '<span class="muted">Budget par jour</span><b>À venir</b><span class="muted">Ajoute un revenu pour le calculer</span>'
    : `<span class="muted">Tu peux dépenser</span><b>${ar(Math.max(0, b.perDay))}</b><span class="muted">par jour, encore ${b.days} jour${b.days > 1 ? 's' : ''}${b.upcoming ? `, ${ar(b.upcoming)} de charges à venir déduits` : ''}</span>`;
  $('saved').innerHTML = `<span class="muted">Épargne totale</span><b>${ar(L.savings(state, month, thisMonth()))}</b><span class="muted">${now ? 'à la fin du mois dernier' : 'à la fin de ce mois'}</span>`;

  const hasIn = state.entries.some(e => e.kind === 'in'), hasOut = state.entries.some(e => e.kind === 'out');
  $('startBox').hidden = hasIn && hasOut;
  const step = (done, title, text, act) => infoRow(badge(done ? 'check' : 'right'), title, done ? 'Fait' : text, `data-do="${act}"`);
  $('startList').innerHTML = step(state.start > 0, 'Indique ton épargne actuelle', 'Facultatif, pour partir du bon total', 'settings')
    + step(hasIn, 'Ajoute ton revenu du mois', 'Active « Répéter » pour le retrouver chaque mois', 'in')
    + step(hasOut, 'Note ta première dépense', 'Un montant, une catégorie, et c\'est tout', 'out');

  const tips = now ? tipRows() : [];
  $('tipsBox').hidden = !tips.length;
  $('tips').innerHTML = tips.join('');

  renderFollow();

  const last = newest(state.entries.filter(e => e.date.startsWith(month))).slice(0, 5);
  $('recentBox').hidden = !last.length;
  $('recent').innerHTML = last.map(e => opRow(e, true)).join('');
}

/* Suivi : objectif, dettes, bilan */
const lastReport = () => month < thisMonth() ? month : L.addMonths(thisMonth(), -1);
function goalText(g) {
  if (!g.left) return 'Objectif atteint, bravo !';
  if (g.late) return `La date visée est arrivée, il manque ${ar(g.left)}`;
  const need = g.perMonth ? `${ar(g.perMonth)} à épargner par mois` : '';
  const eta = g.eta ? `À ton rythme : ${monthName(g.eta)}` : g.pace === null ? 'Date estimée après ton premier mois complet' : g.pace <= 0 ? 'Tu n\'épargnes pas assez pour estimer une date' : 'À ce rythme, le but est encore très loin';
  return need ? `${need}. ${eta}` : eta;
}
const goalTrack = g => `<span class="track"><i style="width:${g.pct}%"></i></span>`;
function renderFollow() {
  const rows = [];
  if (state.goal) {
    const g = L.goalStatus(state, thisMonth());
    rows.push(`<button class="item" data-do="goal">${badge('flag')}<span class="body"><span class="row between"><span class="label">${esc(state.goal.name)}</span><span class="num">${g.pct} %</span></span>
      <span class="muted">${ar(Math.max(0, g.saved))} sur ${ar(state.goal.amount)}</span>${goalTrack(g)}<span class="muted" style="display:block;margin-top:6px">${goalText(g)}</span></span></button>`);
  } else rows.push(infoRow(badge('flag'), 'Objectif d\'épargne', 'Fixe un but et suis ta progression', 'data-do="goal"'));
  const d = L.debtTotals(state.debts);
  rows.push(infoRow(badge('swap'), 'Dettes et prêts', [d.owed && `On te doit ${ar(d.owed)}`, d.owe && `Tu dois ${ar(d.owe)}`].filter(Boolean).join('<br>') || 'Rien en cours', 'data-do="debts"'));
  const m = lastReport(), r = L.monthReport(state, m);
  if (r) rows.push(infoRow(badge('report'), `Bilan de ${monthName(m)}`, r.rest < 0 ? `${ar(-r.rest)} dépensés en trop` : `${ar(r.rest)} épargnés`, 'data-do="report"'));
  $('follow').innerHTML = rows.join('');
}

function tipRows() {
  let alerts = 0; // deux alertes de seuil au plus, le détail est dans Analyse
  const rows = L.insights(state, today()).filter(x => !x.limit || ++alerts <= 2).map(x => {
    const c = x.cat && esc(x.cat);
    switch (x.k) {
      case 'negative': return infoRow(badge('warn', 'bad'), `Tu as dépensé ${ar(x.amount)} de plus que gagné`, 'La différence sera retirée de ton épargne');
      case 'over': return infoRow(badge('warn', 'bad'), `${c} : seuil dépassé`, `${ar(x.spent)} sur ${ar(x.limit)}`);
      case 'near': return infoRow(badge('warn', 'warn'), x.spent === x.limit ? `${c} : seuil atteint` : `${c} : ${Math.round(x.spent / x.limit * 100)} % du seuil`, x.spent === x.limit ? `${ar(x.limit)} dépensés` : `Il reste ${ar(x.limit - x.spent)} avant la limite`);
      case 'total': return x.pct === 0 ? infoRow(badge('chart'), 'Autant dépensé que le mois dernier', 'à la même date')
        : infoRow(badge(x.pct > 0 ? 'rise' : 'fall', x.pct > 0 ? 'warn' : 'info'), `${Math.abs(x.pct)} % de dépenses en ${x.pct > 0 ? 'plus' : 'moins'}`, 'par rapport au mois dernier à la même date');
      case 'rise': return infoRow(badge('rise', 'warn'), `${c} : ${x.pct} % de plus`, 'que le mois dernier à la même date');
      case 'top': return infoRow(tile(x.cat), `${c} : ${x.pct} % de tes dépenses`, 'C\'est ta première catégorie ce mois-ci');
    }
  });
  if (!Object.keys(state.limits).length && L.suggestLimits(state.entries, thisMonth()))
    rows.unshift(infoRow(badge('target'), 'Tes seuils sont prêts', 'Touche ici pour les vérifier et les activer', 'data-do="limits"'));
  const m = L.addMonths(thisMonth(), -1);
  if (state.reportSeen !== m && L.monthReport(state, m))
    rows.unshift(infoRow(badge('report'), `Ton bilan de ${monthName(m, { month: 'long' })} est prêt`, 'Touche ici pour le lire', 'data-do="report"'));
  return rows.slice(0, 4);
}

/* ---------- Analyse ---------- */
function renderAnalysis(t) {
  const cats = Object.entries(t.cats).sort((a, b) => b[1] - a[1]);
  $('catBox').hidden = !cats.length;
  $('catEmpty').hidden = !!cats.length;
  if (selected && !t.cats[selected]) selected = null;
  renderDonut(t, cats);
  $('cats').innerHTML = cats.map(([c, v]) => {
    const lim = state.limits[c];
    return `<button class="item" data-cat="${esc(c)}" aria-pressed="${c === selected}">${tile(c)}<span class="body">
      <span class="row between"><span class="label">${esc(c)}</span><span class="num">${ar(v)}</span></span>
      <span class="row between muted"><span>${lim ? `${v > lim ? 'Dépassé, seuil' : 'Seuil'} ${ar(lim)}` : `${L.monthTotals(state.entries, L.addMonths(month, -1)).cats[c] ? `Mois dernier : ${ar(L.monthTotals(state.entries, L.addMonths(month, -1)).cats[c])}` : 'Rien le mois dernier'}`}</span><span>${Math.round(v / t.out * 100)} %</span></span>
      ${lim ? `<span class="track" style="--t:${v > lim ? 'var(--bad)' : v >= lim * .8 ? 'var(--out)' : 'var(--tint)'}"><i style="width:${Math.min(100, v / lim * 100)}%"></i></span>` : ''}</span></button>`;
  }).join('');
  $('seeOps').hidden = !selected;
  $('seeOps').textContent = selected ? 'Voir les opérations' : '';
  renderDaily();
  renderMonths();
  renderLimits();
}

function renderDonut(t, cats) {
  const top = cats.filter(([c]) => c !== 'Autre').slice(0, 5).map(([c]) => c);
  const segs = RING.filter(c => top.includes(c)).map(c => ({ c, cats: [c], v: t.cats[c] }));
  const rest = cats.filter(([c]) => !top.includes(c));
  if (rest.length) segs.push({ c: 'Autre', cats: rest.map(([c]) => c), v: rest.reduce((s, [, v]) => s + v, 0) });
  const R = 80, C = 2 * Math.PI * R, gap = segs.length > 1 ? 3 : 0;
  let at = 0;
  $('donut').innerHTML = segs.map(s => {
    const len = s.v / t.out * C, on = s.cats.includes(selected);
    const el = `<circle cx="110" cy="110" r="${R}" stroke="${color(s.c)}" stroke-width="${on ? 32 : 26}" opacity="${selected && !on ? .35 : 1}" stroke-dasharray="${Math.max(1, len - gap)} ${C}" stroke-dashoffset="${-at}" transform="rotate(-90 110 110)" data-cat="${esc(s.cats[0])}"/>`;
    at += len;
    return el;
  }).join('') + `<text x="110" y="100">${selected ? esc(slug(selected)) : 'Dépensé'}</text><text class="v" x="110" y="124">${nf.format(selected ? t.cats[selected] : t.out)}</text><text x="110" y="142">${selected ? `${Math.round(t.cats[selected] / t.out * 100)} %` : 'Ar'}</text>`;
}

const X0 = 46, W = 360 - X0;
function axis(min, max, H, top = 8) {
  max = Math.max(max, min + 1000);
  const raw = (max - min) / 4, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].find(k => k * p >= raw) * p;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step, y = v => top + (hi - v) / (hi - lo) * H;
  let svg = '';
  for (let v = lo; v <= hi + step / 2; v += step)
    svg += `<line x1="${X0}" x2="360" y1="${y(v)}" y2="${y(v)}" stroke="var(${Math.abs(v) < step / 2 ? '--prev' : '--grid'})"/><text x="${X0 - 6}" y="${y(v) + 4}" text-anchor="end">${short.format(v)}</text>`;
  return { y, svg, lo };
}
const line = (pts, c) => `<polyline fill="none" stroke="var(${c})" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${pts.join(' ')}"/>`;
const dot = (x, y, c) => `<circle cx="${x}" cy="${y}" r="5" fill="var(${c})" stroke="var(--card)" stroke-width="2"/>`;

// Lecture au doigt, à la souris ou aux flèches du clavier. show(i) renvoie les repères à dessiner.
function scrub(svg, n, x, H, start, show) {
  let cur = -1;
  const go = i => {
    i = Math.max(0, Math.min(n - 1, i));
    if (i === cur) return;
    cur = i;
    svg.querySelector('.marks').innerHTML = `<line class="cross" x1="${x(i)}" x2="${x(i)}" y1="4" y2="${H + 8}"/>` + (show(i) ?? '');
  };
  const at = e => {
    const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * 360;
    let best = 0;
    for (let i = 1; i < n; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    go(best);
  };
  svg.onpointerdown = svg.onpointermove = at;
  svg.onkeydown = e => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (d) { e.preventDefault(); go(cur + d); }
  };
  go(start);
}

function renderDaily() {
  const prev = L.addMonths(month, -1), a = L.dailyCumul(state.entries, month), b = L.dailyCumul(state.entries, prev);
  const upto = month === thisMonth() ? +today().slice(8) : month > thisMonth() ? 0 : a.length;
  const cur = a.slice(0, Math.max(upto, 1)), n = Math.max(a.length, b.length), H = 150;
  const x = i => X0 + 8 + i * (W - 16) / (n - 1), ax = axis(0, Math.max(...cur, ...b), H);
  const pts = v => v.map((d, i) => `${x(i)},${ax.y(d)}`);
  $('daily').innerHTML = ax.svg + [0, 9, 19, n - 1].map(i => `<text x="${x(i)}" y="${H + 26}" text-anchor="middle">${i + 1}</text>`).join('')
    + `<polygon fill="var(--out)" fill-opacity=".1" points="${x(0)},${ax.y(0)} ${pts(cur).join(' ')} ${x(cur.length - 1)},${ax.y(0)}"/>`
    + line(pts(b), '--prev') + line(pts(cur), '--out') + '<g class="marks"></g>';
  $('dailyNow').textContent = cap(monthName(month, { month: 'long' }));
  $('dailyPrev').textContent = cap(monthName(prev, { month: 'long' }));
  scrub($('daily'), n, x, H, cur.length - 1, i => {
    const v = cur[i], w = b[Math.min(i, b.length - 1)], diff = v === undefined ? null : v - w;
    $('dailyRead').innerHTML = `<b>${v === undefined ? 'À venir' : ar(v)}</b><span class="muted">au ${i + 1}, contre ${ar(w)} en ${monthName(prev, { month: 'long' })}${diff ? ` (${diff > 0 ? '+' : '-'}${ar(Math.abs(diff))})` : ''}</span>`;
    return (i < b.length ? dot(x(i), ax.y(w), '--prev') : '') + (v === undefined ? '' : dot(x(i), ax.y(v), '--out'));
  });
}

function renderMonths() {
  const months = Array.from({ length: range }, (_, i) => L.addMonths(month, i - range + 1));
  const data = months.map(m => ({ m, ...L.monthTotals(state.entries, m),
    total: state.entries.reduce((s, e) => e.date.slice(0, 7) <= m ? s + (e.kind === 'in' ? e.amount : -e.amount) : s, state.start) }));
  const band = W / range, x = i => X0 + band * (i + .5), H = 150, w = Math.min(18, band / 2 - 3);
  const names = range === 12 ? { month: 'narrow' } : { month: 'short' };
  const labels = data.map((d, i) => `<text x="${x(i)}" y="${H + 26}" text-anchor="middle">${monthName(d.m, names)}</text>`).join('');

  const ax = axis(0, Math.max(...data.flatMap(d => [d.in, d.out])), H);
  const bar = (px, v, c) => {
    if (!v) return '';
    const h = ax.y(0) - ax.y(v), r = Math.min(4, h, w / 2);
    return `<path fill="var(${c})" d="M${px} ${ax.y(0)}v${r - h}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z"/>`;
  };
  $('months').innerHTML = `<g class="marks"></g>${ax.svg}${labels}` + data.map((d, i) => bar(x(i) - w - 1, d.in, '--in') + bar(x(i) + 1, d.out, '--out')).join('');
  scrub($('months'), range, x, H, range - 1, i => {
    const d = data[i];
    $('monthsRead').innerHTML = `<b>${d.rest < 0 ? '-' : '+'}${ar(Math.abs(d.rest))}</b><span class="muted">${cap(monthName(d.m))} : ${ar(d.in)} gagnés, ${ar(d.out)} dépensés</span>`;
    return `<rect x="${x(i) - band / 2}" y="2" width="${band}" height="${H + 30}" rx="8" fill="var(--fill)"/>`;
  });

  const vals = data.map(d => d.total), s = axis(Math.min(0, ...vals), Math.max(0, ...vals), 120), pts = vals.map((v, i) => `${x(i)},${s.y(v)}`);
  $('savingsChart').innerHTML = s.svg + labels.replaceAll(`y="${H + 26}"`, 'y="146"')
    + `<polygon fill="var(--in)" fill-opacity=".12" points="${x(0)},${s.y(0)} ${pts.join(' ')} ${x(range - 1)},${s.y(0)}"/>` + line(pts, '--in') + '<g class="marks"></g>';
  scrub($('savingsChart'), range, x, 120, range - 1, i => {
    $('savingsRead').innerHTML = `<b>${ar(vals[i])}</b><span class="muted">${cap(monthName(data[i].m))}${data[i].m === thisMonth() ? ', reste du mois en cours compris' : ''}</span>`;
    return dot(x(i), s.y(vals[i]), '--in');
  });

  $('table').innerHTML = '<tr><th scope="col">Mois</th><th scope="col">Gagné</th><th scope="col">Dépensé</th><th scope="col">Reste</th><th scope="col">Épargne</th></tr>'
    + data.map(d => `<tr><th scope="row">${monthName(d.m, { month: 'short', year: '2-digit' })}</th>${[d.in, d.out, d.rest, d.total].map(v => `<td>${nf.format(v)}</td>`).join('')}</tr>`).join('');
}

function renderLimits() {
  const done = Math.min(L.LEARN_MONTHS, L.learnedMonths(state.entries, thisMonth()).length), n = Object.keys(state.limits).length;
  const ready = done === L.LEARN_MONTHS || n > 0;
  $('limitsText').textContent = n ? `${n} seuil${n > 1 ? 's' : ''} actif${n > 1 ? 's' : ''}. Tu es prévenu à 80 % de chaque limite.`
    : ready ? 'J\'ai calculé une proposition d\'après tes 3 derniers mois. Vérifie-la, puis active-la.'
    : `L'application apprend d'abord tes habitudes pendant 3 mois complets, puis te propose un seuil par catégorie. ${done} mois sur 3.`;
  $('limitsSteps').hidden = ready;
  $('limitsSteps').innerHTML = [0, 1, 2].map(i => `<i class="${i < done ? 'on' : ''}"></i>`).join('');
  $('openLimits').hidden = !ready;
  $('openLimits').textContent = n ? 'Modifier les seuils' : 'Voir la proposition';
}

/* ---------- Opérations ---------- */
function renderOps() {
  const q = L.norm($('search').value);
  const inScope = state.entries.filter(e => q ? L.norm(`${e.label} ${e.cat ?? 'revenu'}`).includes(q) : e.date.startsWith(month));
  const cats = L.CATS.filter(c => inScope.some(e => e.cat === c));
  if (filter && filter !== 'in' && !cats.includes(filter)) filter = null;
  const chip = (v, txt) => `<button data-filter="${esc(v ?? '')}" aria-pressed="${filter === v}">${esc(txt)}</button>`;
  $('filters').innerHTML = chip(null, 'Tout') + chip('in', 'Revenus') + cats.map(c => chip(c, c)).join('');
  const all = newest(inScope.filter(e => !filter || (filter === 'in' ? e.kind === 'in' : e.cat === filter)));
  const list = all.slice(0, 300); // ponytail: 300 lignes affichées, paginer si une recherche en renvoie plus
  $('scope').hidden = !q;
  $('scope').textContent = `${all.length} résultat${all.length > 1 ? 's' : ''} sur tous les mois${all.length > 300 ? ', les 300 plus récents affichés' : ''}`;
  const days = Map.groupBy ? Map.groupBy(list, e => e.date) : list.reduce((m, e) => m.set(e.date, [...(m.get(e.date) ?? []), e]), new Map());
  const yesterday = L.isoDay(new Date(Date.now() - 864e5));
  $('ops').innerHTML = [...days].map(([d, es]) => {
    const out = es.reduce((s, e) => e.kind === 'out' ? s + e.amount : s, 0);
    const name = d === today() ? 'Aujourd\'hui' : d === yesterday ? 'Hier' : cap(dateFmt(d, { weekday: 'long', day: 'numeric', month: 'long', ...(q && { year: 'numeric' }) }));
    return `<div class="day"><span>${name}</span><span class="num">${out ? `-${ar(out)}` : ''}</span></div><div class="card list">${es.map(e => opRow(e)).join('')}</div>`;
  }).join('') || `<div class="card empty" style="margin-top:14px">${badge(q ? 'search' : 'list')}<h3>${q || filter ? 'Aucun résultat' : 'Rien pour ce mois'}</h3>
    <p class="muted">${q || filter ? 'Essaie un autre mot ou retire le filtre.' : 'Tes opérations apparaîtront ici, classées par jour.'}</p>${q || filter ? '' : '<button class="wide" data-do="out">Ajouter une opération</button>'}</div>`;
}

/* ---------- Navigation ---------- */
function render() {
  const t = L.monthTotals(state.entries, month);
  $('month').textContent = cap(monthName(month));
  for (const v of ['home', 'analysis', 'list']) {
    $(v).hidden = v !== tab;
    const b = document.querySelector(`[data-tab=${v}]`);
    if (v === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  $('title').textContent = { home: 'Accueil', analysis: 'Analyse', list: 'Opérations' }[tab];
  if ($('debts').open) renderDebts();
  ({ home: renderHome, analysis: renderAnalysis, list: renderOps })[tab](t);
}
function show(name) { tab = name; render(); scrollTo(0, 0); }
const go = m => { month = m; selected = null; render(); };
$('prev').onclick = () => go(L.addMonths(month, -1));
$('next').onclick = () => go(L.addMonths(month, 1));
$('month').onclick = () => go(thisMonth());
document.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => { filter = null; $('search').value = ''; show(b.dataset.tab); }; });
$('plus').onclick = () => openEntry();
$('seeAll').onclick = () => show('list');
$('seeOps').onclick = () => { filter = selected; show('list'); };
$('search').oninput = renderOps;
$('filters').onclick = e => { const b = e.target.closest('button'); if (b) { filter = b.dataset.filter || null; renderOps(); } };
const pickCat = e => { const b = e.target.closest('[data-cat]'); if (b) { selected = selected === b.dataset.cat ? null : b.dataset.cat; render(); } };
$('cats').onclick = pickCat;
$('donut').onclick = pickCat;
$('range').onchange = e => { range = +e.target.value; renderMonths(); };
document.addEventListener('click', e => {
  const op = e.target.closest('.op'), act = e.target.closest('[data-do]')?.dataset.do;
  if (op) openEntry(state.entries.find(x => x.id === op.dataset.id));
  else if (act === 'settings') openSettings();
  else if (act === 'limits') openLimits();
  else if (act === 'goal') openGoal();
  else if (act === 'debts') { renderDebts(); $('debts').showModal(); }
  else if (act === 'report') openReport(lastReport());
  else if (act) openEntry(null, act);
});
document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });

/* ---------- Saisie en une ligne ---------- */
$('line').oninput = () => {
  const r = L.parseLine($('line').value, state.learned);
  $('preview').textContent = r ? `${r.kind === 'in' ? 'Revenu' : 'Dépense'} · ${ar(r.amount)}${r.cat ? ` · ${r.cat}` : ''}` : '';
};
$('add').onsubmit = e => {
  e.preventDefault();
  const r = L.parseLine($('line').value, state.learned);
  if (!r) { $('preview').textContent = 'Écris un montant et une description, par exemple « 12500 courses » ou « +350000 salaire ».'; return; }
  if (!commit(() => { state.entries.push({ id: newId(), ...r, date: today() }); month = thisMonth(); }, `${r.label} : ${ar(r.amount)}${r.cat ? `, ${r.cat}` : ''}`)) return;
  $('line').value = $('preview').textContent = '';
};

/* ---------- Panneau d'ajout et de modification ---------- */
const f = $('entryForm').elements;
let editing = null, amount = '', cat = null, catTouched = false;
$('keys').innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9, '000', 0].map(k => `<button type="button" data-k="${k}">${k}</button>`).join('')
  + `<button type="button" data-k="del" aria-label="Effacer un chiffre">${icon('back')}</button>`;
$('grid').innerHTML = L.CATS.map(c => `<button type="button" data-cat="${esc(c)}">${tile(c)}${esc(slug(c))}</button>`).join('');

function drawEntry() {
  $('amount').innerHTML = `${nf.format(+amount)} <small>Ar</small>`;
  $('amount').classList.toggle('zero', !+amount);
  const income = f.kind.value === 'in';
  $('grid').hidden = income;
  $('favs').hidden = income || editing || !$('favs').children.length;
  $('grid').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.cat === cat));
}
function openEntry(e = null, kind = 'out') {
  editing = e?.id ?? null;
  amount = e ? String(e.amount) : '';
  cat = e?.cat ?? null;
  catTouched = !!e?.cat;
  f.kind.value = e?.kind ?? kind;
  f.label.value = e?.label ?? '';
  f.date.value = e?.date ?? today();
  f.repeat.checked = !!e && isMonthly(e);
  $('entryTitle').textContent = e ? 'Modifier' : 'Nouvelle opération';
  $('del').hidden = !e;
  $('save').textContent = e ? 'Enregistrer' : 'Ajouter';
  $('favs').innerHTML = L.favorites(state.entries, today()).map(x => `<button type="button" data-label="${esc(x.label)}" data-cat="${esc(x.cat)}" data-amount="${x.amount}" style="--t:${color(x.cat)}"><i></i>${esc(x.label.slice(0, 24))} <span class="muted">${short.format(x.amount)}</span></button>`).join('');
  drawEntry();
  $('entry').showModal();
  $('entry').querySelector('.scrolling').scrollTop = 0;
}
$('keys').onclick = e => {
  const k = e.target.closest('button')?.dataset.k;
  if (!k) return;
  const next = k === 'del' ? amount.slice(0, -1) : (amount + k).replace(/^0+/, '');
  if (next.length <= 12) amount = next;
  drawEntry();
};
$('grid').onclick = e => { const b = e.target.closest('button'); if (b) { cat = b.dataset.cat; catTouched = true; drawEntry(); } };
$('favs').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  f.label.value = b.dataset.label; cat = b.dataset.cat; catTouched = true; amount = b.dataset.amount;
  drawEntry();
};
f.kind.forEach(k => { k.onchange = drawEntry; });
f.label.oninput = () => { if (!catTouched) { cat = f.label.value.trim() ? L.guessCat(f.label.value, state.learned) : null; drawEntry(); } };
// Le clavier de l'iPhone remplace le pavé pendant l'écriture de la description
f.label.onfocus = () => $('entry').classList.add('typing');
f.label.onblur = () => $('entry').classList.remove('typing');
$('entry').onclose = () => $('entry').classList.remove('typing');
$('entryForm').onsubmit = e => {
  e.preventDefault();
  const n = L.parseAmount(amount);
  if (!n) {
    f.label.blur();
    $('amount').classList.remove('shake'); void $('amount').offsetWidth; $('amount').classList.add('shake');
    $('entryHint').textContent = 'Entre un montant avec le pavé.';
    return;
  }
  $('entryHint').textContent = '';
  const kind = f.kind.value, typed = f.label.value.trim(), date = f.date.value;
  const c = kind === 'in' ? null : cat ?? L.guessCat(typed, state.learned), label = typed || (c ?? 'Revenu');
  const ok = commit(() => {
    if (c && typed && L.norm(typed) && L.guessCat(typed, state.learned) !== c) state.learned[L.norm(typed)] = c;
    let o = state.entries.find(x => x.id === editing);
    if (!o) state.entries.push(o = { id: newId() });
    Object.assign(o, { kind, amount: n, label, cat: c, date });
    const r = state.recurring.find(x => x.id === o.rid), v = { kind, amount: n, label, cat: c, day: +date.slice(8) };
    if (f.repeat.checked && r) Object.assign(r, v);
    else if (f.repeat.checked) { o.rid = newId(); state.recurring.push({ id: o.rid, ...v, next: L.addMonths(date.slice(0, 7), 1) }); }
    else if (r) state.recurring = state.recurring.filter(x => x !== r);
    L.applyRecurring(state, today(), newId);
    if (!editing) month = date.slice(0, 7);
  }, editing ? 'Modification enregistrée' : `${label} : ${ar(n)}`);
  if (ok) $('entry').close();
};
$('del').onclick = () => { if (commit(() => { state.entries = state.entries.filter(x => x.id !== editing); }, 'Opération supprimée')) $('entry').close(); };

/* ---------- Seuils ---------- */
function openLimits() {
  const tips = L.suggestLimits(state.entries, thisMonth()) ?? {}, active = Object.keys(state.limits).length;
  $('limitFields').innerHTML = L.CATS.map(c => `<label>${esc(c)}<input name="${esc(c)}" inputmode="numeric" placeholder="Aucun" value="${(active ? state.limits[c] : tips[c]) ? nf.format(active ? state.limits[c] : tips[c]) : ''}"></label>`).join('');
  $('useTips').hidden = !active || !Object.keys(tips).length;
  $('useTips').onclick = () => { for (const c of L.CATS) $('limitsForm').elements[c].value = tips[c] ? nf.format(tips[c]) : ''; };
  $('limits').showModal();
}
$('openLimits').onclick = openLimits;
$('limitsForm').oninput = e => e.target.setCustomValidity('');
$('limitsForm').onsubmit = e => {
  e.preventDefault();
  const next = {};
  for (const c of L.CATS) {
    const i = e.target.elements[c], v = i.value.trim();
    if (!v || v === '0') continue;
    next[c] = L.parseAmount(v);
    if (!next[c]) { i.setCustomValidity('Montant invalide'); i.reportValidity(); return; }
  }
  if (commit(() => { state.limits = next; }, 'Seuils enregistrés')) $('limits').close();
};

/* ---------- Objectif, dettes, bilan ---------- */
// Lit un champ montant ; signale l'erreur sur le champ et renvoie null si la valeur est illisible.
function readAmount(input, optional) {
  if (optional && /^[\s0]*$/.test(input.value)) return 0;
  const v = L.parseAmount(input.value);
  if (v === null) invalid(input, 'Montant invalide');
  return v;
}
function invalid(input, msg) { input.setCustomValidity(msg); input.reportValidity(); return null; }
function readText(input) { return input.value.trim() || invalid(input, 'Champ à remplir'); }
for (const id of ['goalForm', 'debtForm']) $(id).oninput = e => { for (const i of e.currentTarget.elements) i.setCustomValidity?.(''); };

const gf = $('goalForm').elements;
function openGoal() {
  const g = state.goal;
  gf.name.value = g?.name ?? ''; gf.amount.value = g ? nf.format(g.amount) : ''; gf.date.value = g?.date ?? '';
  $('goalDelBox').hidden = !g;
  $('goal').showModal();
}
$('goalForm').onsubmit = e => {
  e.preventDefault();
  const name = readText(gf.name), amount = name && readAmount(gf.amount);
  if (amount && commit(() => { state.goal = { name, amount, date: gf.date.value || null }; }, 'Objectif enregistré')) $('goal').close();
};
$('goalDel').onclick = () => { if (commit(() => { state.goal = null; }, 'Objectif supprimé')) $('goal').close(); };

const df = $('debtForm').elements;
let debtId = null;
function renderDebts() {
  const row = d => { const left = d.amount - d.paid;
    return `<button class="item" data-debt="${esc(d.id)}">${badge(left ? 'swap' : 'check')}<span class="body row between"><span class="label">${esc(d.who)}
      <span class="muted" style="display:block">${dateFmt(d.date, { day: 'numeric', month: 'short', year: 'numeric' })}${d.paid && left ? ` · ${ar(d.paid)} remboursés` : ''}</span></span><span class="num">${ar(left || d.amount)}</span></span></button>`; };
  const part = (title, list) => list.length ? `<h3 class="caption">${title}</h3><div class="card list">${list.map(row).join('')}</div>` : '';
  const open = dir => state.debts.filter(d => d.dir === dir && d.paid < d.amount), t = L.debtTotals(state.debts);
  $('debtList').innerHTML = part(`On te doit ${ar(t.owed)}`, open('owed')) + part(`Tu dois ${ar(t.owe)}`, open('owe')) + part('Remboursé', state.debts.filter(d => d.paid === d.amount))
    || `<div class="card empty">${badge('swap')}<h3>Rien en cours</h3><p class="muted">Note ici l'argent que tu prêtes ou que tu empruntes.</p></div>`;
}
function openDebt(d) {
  debtId = d?.id ?? null;
  df.dir.value = d?.dir ?? 'owed'; df.who.value = d?.who ?? ''; df.amount.value = d ? nf.format(d.amount) : '';
  df.paid.value = d?.paid ? nf.format(d.paid) : ''; df.date.value = d?.date ?? today();
  $('debtTitle').textContent = d ? 'Modifier' : 'Nouveau';
  $('debtMore').hidden = !d;
  $('debtPaid').hidden = d?.paid === d?.amount;
  $('debt').showModal();
}
$('debtNew').onclick = () => openDebt();
$('debtList').onclick = e => { const b = e.target.closest('[data-debt]'); if (b) openDebt(state.debts.find(d => d.id === b.dataset.debt)); };
$('debtForm').onsubmit = e => {
  e.preventDefault();
  const who = readText(df.who), amount = who && readAmount(df.amount), paid = amount && readAmount(df.paid, true);
  if (!amount || paid === null) return;
  if (paid > amount) { invalid(df.paid, 'Plus que le montant de départ'); return; }
  const v = { who, dir: df.dir.value, amount, paid, date: df.date.value };
  if (commit(() => {
    const d = state.debts.find(x => x.id === debtId);
    if (d) Object.assign(d, v); else state.debts.push({ id: newId(), ...v });
  })) $('debt').close();
};
$('debtPaid').onclick = () => { if (commit(() => { const d = state.debts.find(x => x.id === debtId); d.paid = d.amount; })) $('debt').close(); };
$('debtDel').onclick = () => {
  if (confirm('Supprimer cette ligne ?') && commit(() => { state.debts = state.debts.filter(x => x.id !== debtId); })) $('debt').close();
};

function openReport(m) {
  const r = L.monthReport(state, m), prev = monthName(L.addMonths(m, -1), { month: 'long' });
  if (!r) return;
  const diff = r.before && r.rest - r.before.rest, rows = [];
  const move = (c, up) => infoRow(tile(c.cat), `${esc(c.cat)} : ${up ? '+' : '-'}${ar(Math.abs(c.diff))}`, `par rapport au mois de ${prev}`);
  rows.push(...r.over.map(c => infoRow(badge('warn', 'bad'), `${esc(c)} : seuil dépassé`, `${ar(r.cats[c])} sur ${ar(state.limits[c])}`)));
  rows.push(...r.ups.map(c => move(c, true)), ...r.downs.map(c => move(c, false)));
  if (r.biggest) rows.push(infoRow(tile(r.biggest.cat), `Plus grosse dépense : ${esc(r.biggest.label)}`, `${ar(r.biggest.amount)}, le ${dateFmt(r.biggest.date, { day: 'numeric', month: 'long' })}`));
  $('reportTitle').textContent = `Bilan de ${monthName(m)}`;
  $('reportBody').innerHTML = `<section class="card" id="reportHead"><span class="muted">${r.rest < 0 ? 'Dépensé en trop' : 'Épargné'}</span><div class="big">${nf.format(Math.abs(r.rest))} <small>Ar</small></div>
    <span class="muted">${r.before ? diff === 0 ? `autant qu'en ${prev}` : `${ar(Math.abs(diff))} de ${diff > 0 ? 'mieux' : 'moins'} qu'en ${prev}` : 'Ton premier mois suivi'}</span></section>
    <div class="duo"><section class="card"><span class="muted">Gagné</span><b>${ar(r.in)}</b></section><section class="card" style="margin:0"><span class="muted">Dépensé</span><b>${ar(r.out)}</b></section></div>
    ${rows.length ? `<h3 class="caption" style="margin-bottom:7px">À retenir</h3><section class="card list">${rows.join('')}</section>` : ''}`;
  $('report').showModal();
  if (!locked && m === L.addMonths(thisMonth(), -1) && state.reportSeen !== m) commit(() => { state.reportSeen = m; });
}

/* ---------- Réglages ---------- */
function renderSettings() {
  $('startForm').elements.start.value = nf.format(state.start);
  $('recurring').innerHTML = state.recurring.map(r => `<div><span class="label">${esc(r.label)} <span class="muted">${r.kind === 'in' ? '+' : ''}${ar(r.amount)}, le ${r.day}</span></span>
    <button class="danger" data-stop="${esc(r.id)}">Arrêter</button></div>`).join('')
    || '<p class="muted">Aucune. Active « Répéter chaque mois » en ajoutant une opération.</p>';
  $('backupInfo').textContent = 'Tes données sont seulement sur ce téléphone. Exporte-les de temps en temps dans Fichiers ou iCloud. '
    + (state.lastBackup ? `Dernier export : ${dateFmt(state.lastBackup, { day: 'numeric', month: 'long', year: 'numeric' })}.` : 'Aucun export pour le moment.');
}
function openSettings() { renderSettings(); $('advanced').open = false; $('settings').showModal(); }
$('openSettings').onclick = openSettings;
$('startForm').elements.start.oninput = e => e.target.setCustomValidity('');
$('startForm').onsubmit = e => {
  e.preventDefault();
  const i = e.target.elements.start, v = /^\s*0*\s*$/.test(i.value) ? 0 : L.parseAmount(i.value);
  if (v === null) { i.setCustomValidity('Montant invalide'); i.reportValidity(); return; }
  if (v === state.start || commit(() => { state.start = v; })) $('settings').close();
};
$('recurring').onclick = e => {
  const id = e.target.dataset.stop;
  if (id && commit(() => { state.recurring = state.recurring.filter(r => r.id !== id); })) renderSettings();
};
$('export').onclick = async () => {
  const file = new File([JSON.stringify(state, null, 1)], `depenses-${today()}.json`, { type: 'application/json' });
  try {
    // Partage natif sur téléphone (« Enregistrer dans Fichiers »), téléchargement ailleurs.
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
    else {
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
  } catch (e) { if (e.name !== 'AbortError') alert(`Export impossible : ${e.message}`); return; }
  if (commit(() => { state.lastBackup = today(); })) { renderSettings(); remind(); }
};
$('import').onclick = () => $('file').click();
$('file').onchange = async () => {
  const file = $('file').files[0];
  $('file').value = '';
  if (!file) return;
  try {
    const d = L.validate(JSON.parse(await file.text()));
    if (!confirm(`Remplacer les données actuelles (${state.entries.length} opérations) par celles du fichier (${d.entries.length} opérations) ?`)) return;
    const was = locked;
    locked = false;
    if (commit(() => { state = d; })) { catchUp(); remind(); $('settings').close(); }
    else locked = was;
  } catch (e) { alert(`Import impossible : ${e.message}`); }
};
$('reset').onclick = () => {
  const typed = prompt(`Tout effacer, dont ${state.entries.length} opérations ? Pour confirmer, écris EFFACER.`);
  if (typed === null) return;
  if (typed.trim().toUpperCase() !== 'EFFACER') { alert("Rien n'a été effacé : le mot ne correspond pas."); return; }
  if (commit(() => { state = L.emptyState(); }, 'Tout a été effacé')) { remind(); $('settings').close(); }
};
function remind() {
  if (locked) return;
  const old = L.isoDay(new Date(Date.now() - 30 * 864e5)), first = state.entries.reduce((m, e) => e.date < m ? e.date : m, today());
  notice((state.lastBackup ?? first) < old ? 'Pense à exporter une sauvegarde : Réglages, puis Exporter.' : '');
}

/* ---------- Démarrage ---------- */
try {
  const saved = localStorage.getItem(KEY);
  if (saved) state = L.validate(JSON.parse(saved));
} catch (e) {
  locked = true; // on n'écrase jamais des données illisibles
  notice(`Données illisibles (${e.message}). Rien n'a été effacé. Importe une sauvegarde depuis les réglages.`);
}
render(); catchUp(); remind();
let day = today();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || day === today()) return;
  if (month === day.slice(0, 7)) month = thisMonth();
  day = today();
  render(); catchUp(); remind();
});
navigator.storage?.persist?.();
if (navigator.serviceWorker) {
  const updating = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating) toast('Nouvelle version prête', 'Actualiser', () => location.reload()); });
  // Cherche une nouvelle version au lancement et à chaque retour dans l'application
  navigator.serviceWorker.register('sw.js').then(r => {
    const check = () => { if (!document.hidden) r.update().catch(() => {}); };
    check();
    document.addEventListener('visibilitychange', check);
  });
}
