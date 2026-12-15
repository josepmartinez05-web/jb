const test = require('node:test');
const assert = require('node:assert');
const C = require('../src/calculs');

const desp = (pagador, imp, percentBali = 50, extra = {}) => ({ tipus: 'despesa', pagador, import: imp, percentBali, data: '2026-12-10', categoria: 'casa', ...extra });
const pag = (de, imp, estat) => ({ tipus: 'pagament', de, a: C.altra(de), import: imp, estat, data: '2026-12-11' });

test('factura de llum de 100 € pagada per Bali a mitges: Julia deu 50 €', () => {
  const e = C.estatSaldo([desp('bali', 10000)], 'bali');
  assert.deepStrictEqual([e.deutor, e.creditor, e.import, e.elMeuDeute], ['julia', 'bali', 5000, false]);
});

test('les despeses es compensen entre elles', () => {
  // Bali paga 100 (Julia deu 50), Julia paga 60 (Bali deu 30), Bali paga 40 (Julia deu 20) → Julia deu 40
  const m = [desp('bali', 10000), desp('julia', 6000), desp('bali', 4000)];
  assert.strictEqual(C.saldo(m), 4000);
});

test('repartiment amb percentatge', () => {
  assert.deepStrictEqual(C.parts(10000, 70), { bali: 7000, julia: 3000 });
  // Bali paga 100 però a Bali li toca el 70 %: Julia deu 30
  assert.strictEqual(C.saldo([desp('bali', 10000, 70)]), 3000);
  // Julia paga 100 i tot és de Bali (100 %): Bali deu 100
  assert.strictEqual(C.saldo([desp('julia', 10000, 100)]), -10000);
  // Cèntims senars: no es perd cap cèntim
  const p = C.parts(1001, 50);
  assert.strictEqual(p.bali + p.julia, 1001);
});

test('el Bizum només compta quan està confirmat', () => {
  const base = [desp('bali', 8000)]; // Julia deu 40
  assert.strictEqual(C.saldo([...base, pag('julia', 4000, 'pendent')]), 4000);
  assert.strictEqual(C.saldo([...base, pag('julia', 4000, 'rebutjat')]), 4000);
  assert.strictEqual(C.saldo([...base, pag('julia', 4000, 'confirmat')]), 0);
  assert.ok(C.estatSaldo([...base, pag('julia', 4000, 'confirmat')], 'bali').zero);
  // Pagament parcial
  assert.strictEqual(C.saldo([...base, pag('julia', 1500, 'confirmat')]), 2500);
  // Bali paga a Julia
  assert.strictEqual(C.saldo([desp('julia', 6000), pag('bali', 3000, 'confirmat')]), 0);
});

test('imports escrits a mà', () => {
  assert.strictEqual(C.aCentims('100'), 10000);
  assert.strictEqual(C.aCentims('12,5'), 1250);
  assert.strictEqual(C.aCentims('12.50'), 1250);
  assert.strictEqual(C.aCentims('1.234,56'), 123456);
  assert.strictEqual(C.aCentims('1.234'), 123400);
  assert.strictEqual(C.aCentims('40 €'), 4000);
  assert.strictEqual(C.aCentims('abc'), null);
  assert.strictEqual(C.aCentims(''), null);
  assert.strictEqual(C.euros(123456), '1.234,56 €');
  assert.strictEqual(C.euros(5), '0,05 €');
});

test('resum del mes per categories', () => {
  const m = [
    desp('bali', 10000, 50, { categoria: 'casa', data: '2026-11-03' }),
    desp('julia', 6000, 50, { categoria: 'super', data: '2026-11-12' }),
    desp('bali', 4000, 50, { categoria: 'super', data: '2026-11-20' }),
    desp('bali', 9999, 50, { categoria: 'oci', data: '2026-12-01' }), // un altre mes
    desp('julia', 10000, 50, { categoria: 'oci', data: '2026-10-05' }),
    pag('julia', 4000, 'confirmat'),
  ];
  const r = C.resumMes(m, '2026-11');
  assert.strictEqual(r.total, 20000);
  assert.strictEqual(r.nom, 'novembre 2026');
  assert.deepStrictEqual(r.categories.map((c) => [c.id, c.import, c.percent]), [['casa', 10000, 50], ['super', 10000, 50]]);
  assert.deepStrictEqual(r.pagat, { bali: 14000, julia: 6000 });
  assert.deepStrictEqual(r.toca, { bali: 10000, julia: 10000 });
  assert.strictEqual(r.variacio, 100);
  assert.strictEqual(C.mesAnterior('2026-01'), '2025-12');
  assert.strictEqual(C.mesSeguent('2026-12'), '2027-01');
});

test("número de la icona: Bizums per confirmar + apunts pendents", () => {
  const movs = [
    { tipus: 'pagament', de: 'julia', a: 'bali', import: 4000, estat: 'pendent' },
    { tipus: 'pagament', de: 'julia', a: 'bali', import: 1000, estat: 'confirmat' },
    { tipus: 'despesa', pagador: 'bali', import: 1000, percentBali: 50 },
  ];
  const agenda = [{ tipus: 'apunt', text: 'paper', fet: false }, { tipus: 'apunt', text: 'llet', fet: true }, { tipus: 'event', text: 'Itàlia', data: '2026-12-26' }, { tipus: 'apunt', text: 'DNI' }];
  assert.strictEqual(C.pendents(movs, agenda, 'bali'), 3);
  assert.strictEqual(C.pendents(movs, agenda, 'julia'), 2);
  assert.strictEqual(C.pendents([], [], 'julia'), 0);
});
