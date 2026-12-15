// Càlculs de J & B: saldo entre Bali i Julia, repartiment de cada despesa i resum del mes.
// Tots els imports van en cèntims (enters) per no tenir errors d'arrodoniment.
// Funciona al navegador (window.Calculs) i a Node (require), per als avisos i les proves.
(function (arrel) {
  'use strict';

  const PERSONES = ['bali', 'julia'];
  const NOMS = { bali: 'Bali', julia: 'Julia' };
  const CATEGORIES = [
    { id: 'casa', nom: 'Casa i factures', icona: '🏠', color: '#ff2bd6' },
    { id: 'super', nom: 'Súper', icona: '🛒', color: '#b44dff' },
    { id: 'restaurants', nom: 'Restaurants', icona: '🍽️', color: '#00e5ff' },
    { id: 'oci', nom: 'Oci', icona: '🎉', color: '#ffd23f' },
    { id: 'viatges', nom: 'Viatges', icona: '✈️', color: '#39ffa0' },
    { id: 'transport', nom: 'Transport', icona: '🚗', color: '#ff7a3d' },
    { id: 'altres', nom: 'Altres', icona: '📦', color: '#8b8b99' },
  ];
  const MESOS = ['gener', 'febrer', 'març', 'abril', 'maig', 'juny', 'juliol', 'agost', 'setembre', 'octubre', 'novembre', 'desembre'];

  const altra = (p) => (p === 'bali' ? 'julia' : 'bali');
  const categoria = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1];

  // "12,5" / "12.50" / "1.234,56" → cèntims (1250, 1250, 123456). Retorna null si no és vàlid.
  function aCentims(text) {
    let t = String(text == null ? '' : text).replace(/[€\s]/g, '');
    if (!t) return null;
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    if (!/^\d+(\.\d{0,2})?$/.test(t)) return null;
    return Math.round(parseFloat(t) * 100);
  }

  // 4000 → "40,00 €"
  function euros(c) {
    const neg = c < 0;
    const abs = Math.abs(Math.round(c || 0));
    const ent = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (neg ? '−' : '') + ent + ',' + String(abs % 100).padStart(2, '0') + ' €';
  }

  // Part de cada persona en una despesa. percentBali = % que li toca pagar a Bali (0-100).
  function parts(imp, percentBali) {
    const pct = Math.min(100, Math.max(0, Number.isFinite(+percentBali) ? +percentBali : 50));
    const bali = Math.round((imp * pct) / 100);
    return { bali, julia: imp - bali };
  }

  // Quant deu "l'altra persona" a qui ha pagat aquesta despesa
  function deuteDespesa(m) {
    const p = parts(m.import, m.percentBali);
    return p[altra(m.pagador)];
  }

  // Saldo net en cèntims: positiu = Julia deu a Bali; negatiu = Bali deu a Julia.
  // Els pagaments (Bizum) només compten quan qui els rep els ha confirmat.
  function saldo(moviments) {
    let s = 0;
    for (const m of moviments || []) {
      if (m.tipus === 'despesa') {
        const d = deuteDespesa(m);
        s += m.pagador === 'bali' ? d : -d;
      } else if (m.tipus === 'pagament' && m.estat === 'confirmat') {
        // Qui paga (de) redueix el que deu a qui rep (a)
        s += m.de === 'julia' ? -m.import : m.import;
      }
    }
    return s;
  }

  // Qui deu a qui, des del punt de vista d'una persona
  function estatSaldo(moviments, jo) {
    const s = saldo(moviments);
    if (s === 0) return { zero: true, import: 0, deutor: null, creditor: null };
    const deutor = s > 0 ? 'julia' : 'bali';
    return { zero: false, import: Math.abs(s), deutor, creditor: altra(deutor), elMeuDeute: deutor === jo };
  }

  const clauMes = (data) => String(data || '').slice(0, 7); // "2026-11"
  function nomMes(clau) {
    const [a, m] = clau.split('-').map(Number);
    return MESOS[m - 1] + ' ' + a;
  }
  function mesAnterior(clau) {
    const [a, m] = clau.split('-').map(Number);
    return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`;
  }
  function mesSeguent(clau) {
    const [a, m] = clau.split('-').map(Number);
    return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
  }

  // Resum d'un mes: total gastat, per categories, qui ha pagat què i quant li toca a cadascú
  function resumMes(moviments, clau) {
    const desp = (moviments || []).filter((m) => m.tipus === 'despesa' && clauMes(m.data) === clau);
    const perCat = {};
    const pagat = { bali: 0, julia: 0 };
    const toca = { bali: 0, julia: 0 };
    let total = 0;
    for (const m of desp) {
      total += m.import;
      perCat[m.categoria || 'altres'] = (perCat[m.categoria || 'altres'] || 0) + m.import;
      pagat[m.pagador] += m.import;
      const p = parts(m.import, m.percentBali);
      toca.bali += p.bali;
      toca.julia += p.julia;
    }
    const categories = Object.entries(perCat)
      .map(([id, imp]) => ({ ...categoria(id), import: imp, percent: total ? Math.round((imp / total) * 100) : 0 }))
      .sort((a, b) => b.import - a.import);
    const anterior = (moviments || [])
      .filter((m) => m.tipus === 'despesa' && clauMes(m.data) === mesAnterior(clau))
      .reduce((s, m) => s + m.import, 0);
    return {
      clau, nom: nomMes(clau), total, despeses: desp.length, categories, pagat, toca,
      anterior, variacio: anterior ? Math.round(((total - anterior) / anterior) * 100) : null,
    };
  }

  // Número de la icona de l'app: Bizums que aquesta persona ha de confirmar + apunts pendents
  function pendents(moviments, agenda, persona) {
    const bizums = (moviments || []).filter((m) => m.tipus === 'pagament' && m.estat === 'pendent' && m.a === persona).length;
    const apunts = (agenda || []).filter((a) => a.tipus === 'apunt' && !a.fet).length;
    return bizums + apunts;
  }

  const api = {
    pendents, PERSONES, NOMS, CATEGORIES, MESOS, altra, categoria, aCentims, euros, parts, deuteDespesa,
    saldo, estatSaldo, clauMes, nomMes, mesAnterior, mesSeguent, resumMes,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else arrel.Calculs = api;
})(typeof window !== 'undefined' ? window : globalThis);
