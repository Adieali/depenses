// node test.mjs
import assert from 'node:assert/strict';
import * as L from './logic.js';
const p = (s, l) => { const r = L.parseLine(s, l); return r && [r.kind, r.amount, r.label, r.cat]; };
assert.deepEqual(p('12500 courses marché'), ['out', 12500, 'courses marché', 'Alimentation']);
assert.deepEqual(p('12 500 taxi-be'), ['out', 12500, 'taxi-be', 'Transport']);
assert.deepEqual(p('12.500Ar loyer'), ['out', 12500, 'loyer', 'Logement']);
assert.deepEqual(p('+350000 salaire'), ['in', 350000, 'salaire', null]);
assert.deepEqual(p('salaire 1,5M'), ['in', 1500000, 'salaire', null]);
assert.deepEqual(p('vente +20k'), ['in', 20000, 'vente', null]);
assert.deepEqual(p('salaire nounou 100000'), ['out', 100000, 'salaire nounou', 'Famille']);
assert.deepEqual(p('5000 3 pains'), ['out', 5000, '3 pains', 'Alimentation']);
assert.deepEqual(p('5000'), ['out', 5000, 'Dépense', 'Autre']);
assert.deepEqual(p('3000 mofo gasy', { 'mofo gasy': 'Loisirs' }), ['out', 3000, 'mofo gasy', 'Loisirs']);
for (const bad of ['', 'courses', '0 pain', '1,5 pain', '12kg riz']) assert.equal(p(bad), null, bad);
assert.equal(L.parseAmount('12 500'), 12500);
assert.equal(L.parseAmount('-5'), null);
assert.equal(L.addMonths('2026-12', 1), '2027-01');
assert.equal(L.addMonths('2026-01', -1), '2025-12');

// Récurrence : jour 31 ramené à la fin du mois, pas de doublon, pas de résurrection
const s = L.emptyState(); s.start = 1000;
s.recurring.push({ id: 'r', kind: 'out', amount: 100, label: 'loyer', cat: 'Logement', day: 31, next: '2026-01' });
let i = 0; const id = () => 'e' + i++;
assert.equal(L.applyRecurring(s, '2026-03-30', id), 2);
assert.deepEqual(s.entries.map(e => e.date), ['2026-01-31', '2026-02-28']);
s.entries.pop();
assert.equal(L.applyRecurring(s, '2026-03-30', id), 0);

// Épargne : seuls les mois terminés comptent
s.entries.push({ id: 'a', kind: 'in', amount: 500, label: 'x', cat: null, date: '2026-02-10' }, { id: 'b', kind: 'in', amount: 9999, label: 'x', cat: null, date: '2026-03-01' });
assert.equal(L.savings(s, '2026-03', '2026-03'), 1400);
assert.equal(L.savings(s, '2026-01', '2026-03'), 900);
assert.deepEqual(L.monthTotals(s.entries, '2026-01'), { in: 0, out: 100, rest: -100, cats: { Logement: 100 } });

// Sauvegarde : aller-retour, puis rejet des fichiers abîmés
assert.deepEqual(L.validate(JSON.parse(JSON.stringify(s))), s);
for (const [k, v] of [['amount', '5'], ['amount', -1], ['date', '2026-02-30'], ['cat', 'Inconnue'], ['kind', 'z']]) {
  const c = structuredClone(s); c.entries[0][k] = v; assert.throws(() => L.validate(c), undefined, k);
}
assert.throws(() => L.validate(null));
// Données de l'ancienne version, sans seuils
const old = structuredClone(s); delete old.limits;
assert.deepEqual(L.validate(old).limits, {});

// Seuils : rien avant 3 mois complets, premier mois entamé tard ignoré
const o = (date, amount, cat = 'Transport', kind = 'out') => ({ id: date + amount, kind, amount, label: 'bus', cat: kind === 'in' ? null : cat, date });
const q = [o('2027-01-02', 10000), o('2027-02-02', 20000), o('2027-03-02', 31000)];
assert.equal(L.suggestLimits(q, '2027-03'), null);
assert.deepEqual(L.suggestLimits(q, '2027-04'), { Transport: 25000 });
assert.deepEqual(L.learnedMonths([o('2026-12-29', 5), ...q], '2027-03'), ['2027-01', '2027-02']);

// Budget par jour : charge mensuelle à venir déduite
const b = { ...L.emptyState(), entries: [o('2027-01-01', 100000, null, 'in'), o('2027-01-20', 40000)], recurring: [{ kind: 'out', amount: 10000, next: '2027-01', day: 30 }] };
assert.deepEqual(L.dailyBudget(b, '2027-01-22'), { perDay: 5000, days: 10, upcoming: 10000 });
assert.equal(L.dailyBudget(L.emptyState(), '2027-01-22'), null);
assert.deepEqual(L.dailyCumul(q, '2027-02').slice(0, 3), [0, 20000, 20000]);

// Conseils : comparaison à la même date, seuil à 80 %
const st = { ...L.emptyState(), limits: { Transport: 25000 }, entries: [o('2027-01-05', 10000), o('2027-01-25', 90000), o('2027-02-05', 20000)] };
assert.deepEqual(L.insights(st, '2027-02-10').map(x => [x.k, x.pct]), [['near', undefined], ['total', 100], ['rise', 100], ['top', 100]]);
assert.equal(L.favorites(q, '2027-03-10')[0].amount, 31000);
console.log('OK');
