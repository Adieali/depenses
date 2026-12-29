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
console.log('OK');
