// Dates per al calendari i els apunts de J & B.
// detectarData("comprar paper divendres") → { data: '2026-12-18', tros: 'divendres' }
// Entén català i castellà: avui/hoy, demà/mañana, demà passat/pasado mañana, dies de la setmana,
// "el 20", "dia 20", "20/12", "20-12-2027", "20 de desembre", "20 diciembre"...
// Funciona al navegador (window.Dates) i a Node (require).
(function (arrel) {
  'use strict';

  const DIES = [
    ['diumenge', 'domingo'], ['dilluns', 'lunes'], ['dimarts', 'martes'], ['dimecres', 'miercoles'],
    ['dijous', 'jueves'], ['divendres', 'viernes'], ['dissabte', 'sabado'],
  ];
  const MESOS = [
    ['gener', 'enero', 'gen', 'ene'], ['febrer', 'febrero', 'febr', 'feb'], ['marc', 'marzo', 'mar'], ['abril', 'abr'],
    ['maig', 'mayo', 'may'], ['juny', 'junio', 'jun'], ['juliol', 'julio', 'jul'], ['agost', 'agosto', 'ag', 'ago'],
    ['setembre', 'septiembre', 'setiembre', 'set', 'sep', 'sept'], ['octubre', 'oct'], ['novembre', 'noviembre', 'nov'],
    ['desembre', 'diciembre', 'des', 'dic'],
  ];
  const NOMS_DIES = ['diumenge', 'dilluns', 'dimarts', 'dimecres', 'dijous', 'divendres', 'dissabte'];
  const DIES_CURTS = ['dg', 'dl', 'dt', 'dc', 'dj', 'dv', 'ds'];
  const NOMS_MESOS = ['gener', 'febrer', 'març', 'abril', 'maig', 'juny', 'juliol', 'agost', 'setembre', 'octubre', 'novembre', 'desembre'];
  const MESOS_CURTS = ['gen', 'febr', 'març', 'abr', 'maig', 'juny', 'jul', 'ag', 'set', 'oct', 'nov', 'des'];

  // Treballem amb dates "de calendari" (sense hores) en UTC per evitar problemes amb el canvi d'hora
  const aDate = (s) => new Date(s + 'T00:00:00Z');
  const aText = (d) => d.toISOString().slice(0, 10);
  const sumaDies = (s, n) => {
    const d = aDate(s);
    d.setUTCDate(d.getUTCDate() + n);
    return aText(d);
  };
  const diaSetmana = (s) => aDate(s).getUTCDay();
  const valida = (a, m, d) => {
    const x = new Date(Date.UTC(a, m - 1, d));
    return x.getUTCFullYear() === a && x.getUTCMonth() === m - 1 && x.getUTCDate() === d;
  };
  const fmt = (a, m, d) => `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

  // Treu accents i passa a minúscules, mantenint la mateixa llargada per poder tornar el tros original
  const normal = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`]/g, "'");

  const mesDeNom = (nom) => {
    const n = nom.replace(/\.$/, '');
    const i = MESOS.findIndex((noms) => noms.includes(n));
    return i < 0 ? null : i + 1;
  };

  function detectarData(text, avui) {
    const original = String(text || '');
    const t = normal(original).normalize('NFC');
    const [aA, mA, dA] = avui.split('-').map(Number);
    const res = (data, idx, len) => ({ data, tros: original.substr(idx, len).trim() });
    const L = '(?<![\\p{L}\\d])'; // inici de paraula
    const R = '(?![\\p{L}\\d])'; // final de paraula
    let m;

    // 20/12, 20-12-2027, 20.12.27
    if ((m = new RegExp(`${L}(\\d{1,2})[/\\-.](\\d{1,2})(?:[/\\-.](\\d{2,4}))?${R}`, 'u').exec(t))) {
      const d = +m[1], mes = +m[2];
      let a = m[3] ? +m[3] : aA;
      if (a < 100) a += 2000;
      if (valida(a, mes, d)) {
        let data = fmt(a, mes, d);
        if (!m[3] && data < avui) data = fmt(a + 1, mes, d);
        return res(data, m.index, m[0].length);
      }
    }
    // 20 de desembre (de 2027), 20 diciembre
    if ((m = new RegExp(`${L}(\\d{1,2})\\s+(?:de\\s+|d')?(\\p{L}+\\.?)(?:\\s+(?:de\\s+|del\\s+)?(\\d{4}))?`, 'u').exec(t))) {
      const mes = mesDeNom(m[2]);
      if (mes) {
        const d = +m[1];
        let a = m[3] ? +m[3] : aA;
        if (valida(a, mes, d)) {
          let data = fmt(a, mes, d);
          if (!m[3] && data < avui) data = fmt(a + 1, mes, d);
          const len = m[3] ? m[0].length : m[0].length - (m[0].length - m[0].indexOf(m[2]) - m[2].length);
          return res(data, m.index, len);
        }
      }
    }
    // demà passat / passat demà / pasado mañana
    if ((m = new RegExp(`${L}(dema passat|passat dema|pasado manana)${R}`, 'u').exec(t))) return res(sumaDies(avui, 2), m.index, m[0].length);
    if ((m = new RegExp(`${L}(avui|hoy|aquesta nit|esta noche)${R}`, 'u').exec(t))) return res(avui, m.index, m[0].length);
    if ((m = new RegExp(`${L}(dema|manana)${R}`, 'u').exec(t))) {
      // "per la mañana" / "de mañana" = matí, no demà
      const abans = t.slice(Math.max(0, m.index - 8), m.index);
      if (!/(la|por la|de)\s+$/.test(abans) || m[1] === 'dema') return res(sumaDies(avui, 1), m.index, m[0].length);
    }
    // Dies de la setmana: el proper (si avui és divendres, "divendres" és el de la setmana que ve)
    for (let i = 0; i < 7; i++) {
      for (const nom of DIES[i]) {
        if ((m = new RegExp(`${L}${nom}${R}`, 'u').exec(t))) {
          let n = (i - diaSetmana(avui) + 7) % 7;
          if (n === 0) n = 7;
          return res(sumaDies(avui, n), m.index, m[0].length);
        }
      }
    }
    // "el 20", "dia 20", "el dia 20"
    if ((m = new RegExp(`${L}(?:el dia|el|dia)\\s+(\\d{1,2})${R}(?!\\s*(?:%|€|euros?|h\\b|:))`, 'u').exec(t))) {
      const d = +m[1];
      let a = aA, mes = mA;
      if (d < dA) (mes = mes === 12 ? 1 : mes + 1), (a = mA === 12 ? aA + 1 : aA);
      if (valida(a, mes, d)) return res(fmt(a, mes, d), m.index, m[0].length);
    }
    return null;
  }

  // "dv. 18 des." per a les llistes; "divendres 18 de desembre" per als títols
  function curta(s) {
    if (!s) return '';
    const [, m, d] = s.split('-').map(Number);
    return `${DIES_CURTS[diaSetmana(s)]} ${d} ${MESOS_CURTS[m - 1]}`;
  }
  function llarga(s) {
    const [, m, d] = s.split('-').map(Number);
    const mes = NOMS_MESOS[m - 1];
    return `${NOMS_DIES[diaSetmana(s)]} ${d} ${/^[aeiou]/.test(mes) ? "d'" : 'de '}${mes}`;
  }
  // Text relatiu: "avui", "demà", "en 5 dies", "fa 2 dies"
  function relativa(s, avui) {
    const n = Math.round((aDate(s) - aDate(avui)) / 86400000);
    if (n === 0) return 'avui';
    if (n === 1) return 'demà';
    if (n === -1) return 'ahir';
    return n > 0 ? `en ${n} dies` : `fa ${-n} dies`;
  }

  // Graella del mes per al calendari (comença en dilluns). Retorna 6 setmanes de 7 dies.
  function graella(clau) {
    const [a, m] = clau.split('-').map(Number);
    const primer = fmt(a, m, 1);
    const desplac = (diaSetmana(primer) + 6) % 7; // dilluns = 0
    const inici = sumaDies(primer, -desplac);
    return Array.from({ length: 42 }, (_, i) => {
      const data = sumaDies(inici, i);
      return { data, dia: +data.slice(8), delMes: data.slice(0, 7) === clau };
    });
  }

  // Un element de l'agenda cau en aquest dia? (els events poden durar diversos dies)
  const cauEn = (e, dia) => !!e.data && (e.data === dia || (!!e.dataFi && e.data <= dia && dia <= e.dataFi));

  const api = { detectarData, curta, llarga, relativa, graella, cauEn, sumaDies, diaSetmana, NOMS_MESOS, normal };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else arrel.Dates = api;
})(typeof window !== 'undefined' ? window : globalThis);
