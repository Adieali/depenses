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
const lastDay = month => { const [y, m] = month.split('-').map(Number); return new Date(y, m, 0).getDate(); };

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

export const emptyState = () => ({ v: 1, start: 0, entries: [], recurring: [], learned: {}, lastBackup: null });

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
  return { v: 1, start: d.start, entries: d.entries, recurring: d.recurring, learned, lastBackup: isDate(d.lastBackup) ? d.lastBackup : null };
}
