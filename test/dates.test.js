const test = require('node:test');
const assert = require('node:assert');
const D = require('../src/dates');

const AVUI = '2026-12-15'; // dimarts
const det = (t) => D.detectarData(t, AVUI);
const data = (t) => (det(t) || {}).data || null;

test('dies de la setmana (català i castellà)', () => {
  assert.strictEqual(data('Comprar paper divendres'), '2026-12-18');
  assert.strictEqual(data('comprar papel para el próximo viernes'), '2026-12-18');
  assert.strictEqual(data('Trucar a la mama dilluns'), '2026-12-21');
  assert.strictEqual(data('sopar dimarts'), '2026-12-22'); // avui és dimarts → el de la setmana que ve
  assert.strictEqual(data('Cine el sábado'), '2026-12-19');
  assert.strictEqual(data('reunió dimecres'), '2026-12-16');
  assert.deepStrictEqual(det('Comprar paper divendres'), { data: '2026-12-18', tros: 'divendres' });
});

test('avui, demà i demà passat', () => {
  assert.strictEqual(data('Pagar la llum avui'), AVUI);
  assert.strictEqual(data('Rentar el cotxe demà'), '2026-12-16');
  assert.strictEqual(data('ir al médico mañana'), '2026-12-16');
  assert.strictEqual(data('demà passat dinar amb els pares'), '2026-12-17');
  assert.strictEqual(data('pasado mañana'), '2026-12-17');
  assert.strictEqual(data('correr por la mañana'), null);
});

test('dates amb números', () => {
  assert.strictEqual(data('Viatge a Itàlia 3/1'), '2027-01-03'); // ja ha passat aquest any → l'any que ve
  assert.strictEqual(data('Dentista 20/12'), '2026-12-20');
  assert.strictEqual(data('boda 12-6-2027'), '2027-06-12');
  assert.strictEqual(data('Viatge a Itàlia el 20 de desembre'), '2026-12-20');
  assert.strictEqual(data('aniversari 2 de febrer'), '2027-02-02');
  assert.strictEqual(data('cumple 14 diciembre 2027'), '2027-12-14');
  assert.strictEqual(data("sopar 8 d'abril"), '2027-04-08');
  assert.strictEqual(data('pagar el 20'), '2026-12-20');
  assert.strictEqual(data('revisió dia 3'), '2027-01-03');
  assert.strictEqual(data('31/2'), null);
  assert.strictEqual(det('Dentista 20 de desembre a les 5').tros, '20 de desembre');
});

test('textos sense data', () => {
  assert.strictEqual(data('Comprar paper'), null);
  assert.strictEqual(data('Comprar 2 llets'), null);
  assert.strictEqual(data('el 20% de descompte'), null);
  assert.strictEqual(data('Dilema: rentadora'), null);
});

test('format i calendari', () => {
  assert.strictEqual(D.curta('2026-12-18'), 'dv 18 des');
  assert.strictEqual(D.llarga('2026-12-18'), 'divendres 18 de desembre');
  assert.strictEqual(D.llarga('2027-04-08'), "dijous 8 d'abril");
  assert.strictEqual(D.relativa('2026-12-16', AVUI), 'demà');
  assert.strictEqual(D.relativa('2026-12-20', AVUI), 'en 5 dies');
  const g = D.graella('2026-12');
  assert.strictEqual(g.length, 42);
  assert.strictEqual(g[0].data, '2026-11-30'); // dilluns
  assert.strictEqual(g.find((x) => x.delMes).data, '2026-12-01');
  assert.ok(D.cauEn({ data: '2027-01-03', dataFi: '2027-01-10' }, '2027-01-05'));
  assert.ok(!D.cauEn({ data: '2027-01-03', dataFi: '2027-01-10' }, '2027-01-11'));
  assert.ok(D.cauEn({ data: '2027-01-03' }, '2027-01-03'));
});
