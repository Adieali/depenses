// Calculs purs, sans DOM ni stockage. Montants en ariary entiers. Mois au format "AAAA-MM".
export const CATS = ['Alimentation', 'Logement', 'Transport', 'Factures et abonnements', 'Santé', 'Loisirs', 'Famille', 'Autre'];

const WORDS = {
  'Alimentation': 'course marche bazar riz vary laoka viande hena poulet poisson legume fruit pain mofo lait oeuf huile sucre cafe the eau epicerie supermarche shoprite jumbo leader super repas dejeuner diner gouter resto restaurant snack pizza gargote',
  'Logement': 'loyer maison appartement charbon gaz meuble reparation plombier electricien menage lessive savon',
  'Transport': 'taxi taxibe bus bajaj tuktuk essence gasoil carburant moto voiture parking garage vidange pneu billet avion trajet transport',
  'Factures et abonnements': 'facture jirama electricite internet wifi fibre telma yas orange airtel credit forfait data telephone recharge abonnement netflix spotify canal canalsat assurance impot',
  'Santé': 'medecin docteur pharmacie medicament hopital clinique dentiste lunette analyse consultation vaccin sante',
  'Loisirs': 'cinema film sortie bar biere jeu sport foot salle voyage vacance hotel livre concert fete loisir',
  'Famille': 'famille ecole ecolage enfant bebe couche parent maman papa cadeau mariage don fournitures nounou',
};
const KEYWORDS = Object.fromEntries(Object.entries(WORDS).flatMap(([c, w]) => w.split(' ').map(k => [k, c])));

export const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/taxi[\s-]?be\b/g, 'taxibe').replace(/[^a-z0-9]+/g, ' ').trim();

export function guessCat(label, learned = {}) {
  const n = ` ${norm(label)} `;
  const hit = Object.keys(learned).filter(k => n.includes(` ${k} `)).sort((a, b) => b.length - a.length)[0];
  if (hit) return learned[hit];
  for (const w of n.trim().split(' ')) {
    const c = KEYWORDS[w] ?? KEYWORDS[w.replace(/[sx]$/, '')];
    if (c) return c;
  }
  return 'Autre';
}

// Accepte 12500, 12 500, 12.500, 12k, 1,5M, avec "Ar" facultatif. Renvoie null si illisible.
const NUM = String.raw`(?:(\d+(?:[.,]\d+)?)([km])|(\d{1,3}(?:[ .,]\d{3})+|\d+))(?:\s*ar(?:iary)?)?`;
function toAmount(m) {
  const v = m[1] ? Math.round(parseFloat(m[1].replace(',', '.')) * (m[2].toLowerCase() === 'k' ? 1e3 : 1e6))
                 : Number(m[3].replace(/[ .,]/g, ''));
  return validAmount(v) ? v : null;
}
const validAmount = v => Number.isInteger(v) && v > 0 && v <= 1e12;
const clean = s => String(s).replace(/\s+/g, ' ').trim();
export function parseAmount(s) {
  const m = clean(s).match(new RegExp(`^${NUM}$`, 'i'));
  return m && toAmount(m);
}

// "12500 courses", "courses 12500" ou "+350000 salaire"
export function parseLine(line, learned) {
  let s = clean(line);
  const sign = s.match(/^[+-]/)?.[0];
  if (sign) s = s.slice(1).trim();
  let m = s.match(new RegExp(`^${NUM}(?= |$)`, 'i')), label;
  if (m) label = s.slice(m[0].length);
  else if ((m = s.match(new RegExp(` ([+-]?)${NUM}$`, 'i')))) {
    label = s.slice(0, m.index);
    const end = m.splice(1, 1)[0];
    if (end) return finish(m, label, end, learned);
  } else return null;
  return finish(m, label, sign, learned);
}
function finish(m, label, sign, learned) {
  const amount = toAmount(m);
  if (!amount) return null;
  label = label.trim();
  const income = sign === '+' || (sign !== '-' && norm(label) === 'salaire');
  return { kind: income ? 'in' : 'out', amount, label: label || (income ? 'Revenu' : 'Dépense'), cat: income ? null : guessCat(label, learned) };
}

export const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  return isoDay(new Date(y, m - 1 + n, 1)).slice(0, 7);
}
export const lastDay = month => { const [y, m] = month.split('-').map(Number); return new Date(y, m, 0).getDate(); };

export function monthTotals(entries, month) {
  const t = { in: 0, out: 0, rest: 0, cats: {} };
  for (const e of entries) {
    if (e.date.slice(0, 7) !== month) continue;
    t[e.kind] += e.amount;
    if (e.kind === 'out') t.cats[e.cat] = (t.cats[e.cat] ?? 0) + e.amount;
  }
  t.rest = t.in - t.out;
  return t;
}

// Épargne de départ + reste des mois terminés, jusqu'au mois consulté inclus.
export function savings(state, month, currentMonth) {
  return state.entries.reduce((sum, e) => {
    const m = e.date.slice(0, 7);
    return m <= month && m < currentMonth ? sum + (e.kind === 'in' ? e.amount : -e.amount) : sum;
  }, state.start);
}

// Crée les opérations mensuelles échues. `next` avance à chaque création : une opération supprimée ne revient pas.
export function applyRecurring(state, today, newId) {
  let n = 0;
  for (const r of state.recurring) {
    for (;;) {
      const date = `${r.next}-${String(Math.min(r.day, lastDay(r.next))).padStart(2, '0')}`;
      if (date > today) break;
      state.entries.push({ id: newId(), kind: r.kind, amount: r.amount, label: r.label, cat: r.cat, date, rid: r.id });
      r.next = addMonths(r.next, 1);
      n++;
    }
  }
  return n;
}

// Dépenses cumulées jour par jour : [jour 1, jour 2, ...]
export function dailyCumul(entries, month) {
  const days = Array(lastDay(month)).fill(0);
  for (const e of entries) if (e.kind === 'out' && e.date.startsWith(month)) days[+e.date.slice(8) - 1] += e.amount;
  let sum = 0;
  return days.map(v => sum += v);
}

// Ce qu'on peut dépenser par jour jusqu'à la fin du mois, charges mensuelles à venir déduites. null sans revenu saisi.
export function dailyBudget(state, today) {
  const month = today.slice(0, 7), t = monthTotals(state.entries, month);
  if (!t.in) return null;
  const upcoming = state.recurring.filter(r => r.kind === 'out' && r.next === month).reduce((s, r) => s + r.amount, 0);
  const days = lastDay(month) - +today.slice(8) + 1;
  return { perDay: Math.floor((t.rest - upcoming) / days), days, upcoming };
}

// Compare avec le mois dernier arrêté à la même date, et signale les seuils atteints à 80 %.
export function insights(state, today) {
  const month = today.slice(0, 7), prev = addMonths(month, -1), out = [];
  const now = monthTotals(state.entries.filter(e => e.date <= today), month);
  const before = monthTotals(state.entries.filter(e => e.date.slice(8) <= today.slice(8)), prev);
  const full = monthTotals(state.entries, month);
  if (full.in && full.rest < 0) out.push({ k: 'negative', amount: -full.rest });
  const ratio = ([c, l]) => (full.cats[c] ?? 0) / l;
  for (const [cat, limit] of Object.entries(state.limits).sort((a, b) => ratio(b) - ratio(a))) {
    const spent = full.cats[cat] ?? 0;
    if (spent >= limit * .8) out.push({ k: spent > limit ? 'over' : 'near', cat, spent, limit });
  }
  const pct = (a, b) => Math.round((a - b) / b * 100);
  if (before.out && now.out) {
    out.push({ k: 'total', pct: pct(now.out, before.out) });
    const rise = Object.keys(now.cats).filter(c => before.cats[c] && pct(now.cats[c], before.cats[c]) >= 20)
      .sort((a, b) => (now.cats[b] - before.cats[b]) - (now.cats[a] - before.cats[a]))[0];
    if (rise) out.push({ k: 'rise', cat: rise, pct: pct(now.cats[rise], before.cats[rise]) });
  }
  const top = Object.entries(now.cats).sort((a, b) => b[1] - a[1])[0];
  if (top) out.push({ k: 'top', cat: top[0], pct: Math.round(top[1] / now.out * 100) });
  return out;
}

// Mois terminés avec des dépenses. Le tout premier mois est ignoré s'il a été commencé après le 5.
export const LEARN_MONTHS = 3;
export function learnedMonths(entries, currentMonth) {
  const outs = entries.filter(e => e.kind === 'out').map(e => e.date).sort();
  const months = [...new Set(outs.map(d => d.slice(0, 7)))];
  if (outs.length && +outs[0].slice(8) > 5) months.shift();
  return months.filter(m => m < currentMonth);
}
// Seuils proposés après 3 mois complets : moyenne des 3 derniers, arrondie aux 5 000 Ar supérieurs. null avant.
export function suggestLimits(entries, currentMonth) {
  const months = learnedMonths(entries, currentMonth).slice(-LEARN_MONTHS);
  if (months.length < LEARN_MONTHS) return null;
  const sum = {};
  for (const m of months) for (const [c, v] of Object.entries(monthTotals(entries, m).cats)) sum[c] = (sum[c] ?? 0) + v;
  return Object.fromEntries(Object.entries(sum).map(([c, v]) => [c, Math.ceil(v / LEARN_MONTHS / 5000) * 5000]));
}

// Avancement de l'objectif. Le rythme est la moyenne épargnée sur les 3 derniers mois complets.
export function goalStatus(state, currentMonth) {
  const { amount, date } = state.goal, saved = savings(state, currentMonth, currentMonth), left = Math.max(0, amount - saved);
  const months = learnedMonths(state.entries, currentMonth).slice(-3);
  const pace = months.length ? Math.round(months.reduce((s, m) => s + monthTotals(state.entries, m).rest, 0) / months.length) : null;
  const n = left && pace > 0 ? Math.ceil(left / pace) : null;
  const index = m => +m.slice(0, 4) * 12 + +m.slice(5, 7);
  const gap = date ? index(date) - index(currentMonth) : null;
  return {
    saved, left, pace, pct: Math.max(0, Math.min(100, Math.floor(saved / amount * 100))),
    eta: n && n <= 600 ? addMonths(currentMonth, n - 1) : null, // l'épargne d'un mois est acquise à la fin de ce mois
    perMonth: left && gap >= 1 ? Math.ceil(left / gap) : null,
    late: !!left && gap !== null && gap < 1,
  };
}

export function debtTotals(debts) {
  const sum = dir => debts.reduce((s, d) => d.dir === dir ? s + d.amount - d.paid : s, 0);
  return { owed: sum('owed'), owe: sum('owe') };
}

// Bilan d'un mois, comparé au précédent. null si le mois est vide.
export function monthReport(state, month) {
  const list = state.entries.filter(e => e.date.startsWith(month));
  if (!list.length) return null;
  const t = monthTotals(list, month), prev = addMonths(month, -1);
  const before = state.entries.some(e => e.date.startsWith(prev)) ? monthTotals(state.entries, prev) : null;
  const changes = before ? CATS.map(cat => ({ cat, diff: (t.cats[cat] ?? 0) - (before.cats[cat] ?? 0) })).filter(c => c.diff) : [];
  return {
    ...t, before,
    ups: changes.filter(c => c.diff > 0).sort((a, b) => b.diff - a.diff).slice(0, 2),
    downs: changes.filter(c => c.diff < 0).sort((a, b) => a.diff - b.diff).slice(0, 2),
    biggest: list.filter(e => e.kind === 'out').sort((a, b) => b.amount - a.amount)[0] ?? null,
    over: Object.keys(state.limits).filter(c => (t.cats[c] ?? 0) > state.limits[c]),
  };
}

// Dépenses ponctuelles les plus fréquentes des 90 derniers jours, avec leur dernier montant.
export function favorites(entries, today, n = 6) {
  const since = isoDay(new Date(new Date(`${today}T12:00`) - 90 * 864e5)), map = new Map();
  for (const e of entries) {
    if (e.kind !== 'out' || e.rid || e.date < since) continue;
    const k = norm(e.label), f = map.get(k) ?? { count: 0, date: '' };
    f.count++;
    if (e.date >= f.date) Object.assign(f, { label: e.label, cat: e.cat, amount: e.amount, date: e.date });
    map.set(k, f);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.date.localeCompare(a.date)).slice(0, n);
}

export const emptyState = () => ({ v: 1, start: 0, entries: [], recurring: [], learned: {}, limits: {}, goal: null, debts: [], reportSeen: null, lastBackup: null });

// Vérifie des données lues (stockage ou fichier importé). Lève une erreur si une ligne est invalide.
export function validate(d) {
  const check = (ok, what) => { if (!ok) throw new Error(`Données invalides : ${what}`); };
  check(d && d.v === 1 && Number.isSafeInteger(d.start) && Array.isArray(d.entries) && Array.isArray(d.recurring), 'format');
  const isDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && +s.slice(5, 7) >= 1 && +s.slice(5, 7) <= 12
    && +s.slice(8) >= 1 && +s.slice(8) <= lastDay(s.slice(0, 7));
  const common = e => e && typeof e.id === 'string' && typeof e.label === 'string' && validAmount(e.amount)
    && (e.kind === 'in' ? e.cat === null : e.kind === 'out' && CATS.includes(e.cat));
  d.entries.forEach((e, i) => check(common(e) && isDate(e.date), `opération ${i + 1}`));
  d.recurring.forEach((r, i) => check(common(r) && Number.isInteger(r.day) && r.day >= 1 && r.day <= 31 && isDate(`${r.next}-01`) && r.next >= '2000-01', `récurrente ${i + 1}`));
  const learned = Object.fromEntries(Object.entries(d.learned ?? {}).filter(([, c]) => CATS.includes(c)));
  const limits = Object.fromEntries(Object.entries(d.limits ?? {}).filter(([c, v]) => CATS.includes(c) && validAmount(v)));
  const text = s => typeof s === 'string' && s.trim() !== '';
  const goal = d.goal ?? null, debts = d.debts ?? [];
  check(!goal || (text(goal.name) && validAmount(goal.amount) && (goal.date === null || isDate(goal.date))), 'objectif');
  check(Array.isArray(debts), 'dettes');
  debts.forEach((x, i) => check(x && text(x.id) && text(x.who) && ['owed', 'owe'].includes(x.dir) && validAmount(x.amount)
    && Number.isInteger(x.paid) && x.paid >= 0 && x.paid <= x.amount && isDate(x.date), `dette ${i + 1}`));
  const reportSeen = isDate(`${d.reportSeen}-01`) ? d.reportSeen : null;
  return { v: 1, start: d.start, entries: d.entries, recurring: d.recurring, learned, limits, goal, debts, reportSeen, lastBackup: isDate(d.lastBackup) ? d.lastBackup : null };
}
