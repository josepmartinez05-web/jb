// J & B — despeses compartides de Bali i Julia.
// Tres pestanyes: 💸 Despeses (saldo, Bizums, moviments i resum del mes), 📝 Apunts (per no oblidar) i 📅 Calendari.
(function () {
  'use strict';
  const C = window.Calculs;
  const D = window.Dates;
  const { NOMS, CATEGORIES, euros, altra } = C;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const avui = () => new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD (hora local)
  const MESOS_CURTS = ['gen', 'febr', 'març', 'abr', 'maig', 'juny', 'jul', 'ag', 'set', 'oct', 'nov', 'des'];
  const dataCurta = (d) => {
    const [, m, dia] = String(d || '').split('-').map(Number);
    return m ? `${dia} ${MESOS_CURTS[m - 1]}` : '';
  };
  const VERSIO = '__APP_VERSION__';
  const URL_SECRET_GITHUB = 'https://github.com/josepmartinez05-web/jb/settings/secrets/actions/new';

  const estat = {
    usuari: undefined, // undefined = carregant; null = sense sessió
    parella: undefined,
    jo: null,
    moviments: [],
    carregat: false,
    push: {},
    mes: C.clauMes(avui()),
    senseConnexio: !navigator.onLine,
    agenda: [],
    agendaCarregada: false,
    pestanya: 'despeses',
    mesCal: C.clauMes(avui()),
    diaSel: avui(),
    esborrany: { text: '', data: null, manual: false }, // apunt que s'està escrivint
  };
  const PESTANYES = [
    { id: 'despeses', icona: '💸', nom: 'Despeses' },
    { id: 'apunts', icona: '📝', nom: 'Apunts' },
    { id: 'calendari', icona: '📅', nom: 'Calendari' },
  ];
  let desubs = [];

  const app = $('#app');
  const full = $('#full');

  // ---------- Missatges ----------
  let tToast;
  function toast(titol, cos = '') {
    const t = $('#toast');
    t.innerHTML = `<div class="ll">J&amp;B</div><div><b>${esc(titol)}</b>${cos ? `<span class="suau">${esc(cos)}</span>` : ''}</div>`;
    t.hidden = false;
    clearTimeout(tToast);
    tToast = setTimeout(() => (t.hidden = true), 4000);
  }
  $('#toast').addEventListener('click', () => ($('#toast').hidden = true));

  // ---------- Full inferior (formularis) ----------
  function obrirFull(html, muntar) {
    delete full.dataset.ajustos;
    full.innerHTML = `<div class="caixa" role="dialog"><div class="agafador"></div>${html}</div>`;
    full.hidden = false;
    document.body.style.overflow = 'hidden';
    full.onclick = (e) => {
      if (e.target === full || e.target.closest('[data-tanca]')) tancarFull();
    };
    if (muntar) muntar($('.caixa', full));
  }
  function tancarFull() {
    full.hidden = true;
    full.innerHTML = '';
    delete full.dataset.ajustos;
    document.body.style.overflow = '';
  }

  // ---------- Inici ----------
  function inici() {
    if (!window.Cloud || !Cloud.configurat()) {
      app.innerHTML = `<div class="entrar"><div class="logo gran">J <span>&amp;</span> B</div>
        <p class="lema">Falta connectar l'app amb Firebase.</p>
        <p class="suau">Cal posar la configuració del projecte a <code>firebase-config.js</code>.</p></div>`;
      return;
    }
    Cloud.init();
    Cloud.onAuth((u) => {
      desubs.forEach((f) => f());
      desubs = [];
      estat.usuari = u;
      estat.parella = undefined;
      estat.jo = null;
      estat.moviments = [];
      estat.carregat = false;
      estat.agenda = [];
      estat.agendaCarregada = false;
      if (u) escoltarParella();
      pintar();
    });
    window.addEventListener('online', () => ((estat.senseConnexio = false), pintar()));
    window.addEventListener('offline', () => ((estat.senseConnexio = true), pintar()));
    const q = new URLSearchParams(location.search);
    const mes = q.get('mes');
    if (/^\d{4}-\d{2}$/.test(mes || '')) estat.mes = mes;
    let tab = q.get('tab');
    try {
      tab = tab || localStorage.getItem('jb-pestanya');
    } catch (_) {}
    if (PESTANYES.some((p) => p.id === tab)) estat.pestanya = tab;
    const dia = q.get('dia');
    if (/^\d{4}-\d{2}-\d{2}$/.test(dia || '')) (estat.diaSel = dia), (estat.mesCal = dia.slice(0, 7));
    registrarSW();
  }

  function escoltarParella() {
    desubs.push(
      Cloud.escoltarParella(
        (p) => {
          estat.parella = p;
          const correu = Cloud.correuActual();
          const jo = p && p.bali === correu ? 'bali' : p && p.julia === correu ? 'julia' : null;
          const canvi = jo !== estat.jo;
          estat.jo = jo;
          if (jo && canvi) {
            escoltarDades();
            revisarSubscripcio();
          }
          pintar();
        },
        (e) => {
          console.warn(e);
          estat.parella = null;
          pintar();
        }
      )
    );
  }

  let dadesActives = false;
  function escoltarDades() {
    if (dadesActives) return;
    dadesActives = true;
    desubs.push(() => (dadesActives = false));
    desubs.push(
      Cloud.escoltarMoviments(
        (llista, nous, deCache) => {
          // Avís dins l'app quan l'altra persona apunta alguna cosa mentre la tens oberta
          if (estat.carregat && !deCache) {
            for (const m of nous) {
              if (m.creatPer && m.creatPer !== estat.jo) {
                if (m.tipus === 'despesa') toast(`💸 Nova despesa de ${NOMS[m.creatPer]}`, `${m.concepte} · ${euros(m.import)}`);
                else if (m.tipus === 'pagament' && m.a === estat.jo) toast(`💶 ${NOMS[m.de]} diu que t'ha pagat`, `${euros(m.import)} · Confirma si t'ha arribat`);
              }
            }
          }
          estat.moviments = llista;
          estat.carregat = true;
          pintar();
        },
        (e) => {
          console.warn(e);
          toast('No es poden llegir les dades', Cloud.missatgeError(e));
        }
      )
    );
    desubs.push(
      Cloud.escoltarAgenda(
        (llista, nous, deCache) => {
          if (estat.agendaCarregada && !deCache) {
            for (const a of nous) {
              if (a.creatPer && a.creatPer !== estat.jo)
                toast(a.tipus === 'event' ? `📅 ${NOMS[a.creatPer]} ha afegit al calendari` : `📝 ${NOMS[a.creatPer]} ha apuntat`, a.text + (a.data ? ' · ' + D.curta(a.data) : ''));
            }
          }
          estat.agenda = llista;
          estat.agendaCarregada = true;
          pintar();
        },
        (e) => console.warn('Agenda', e)
      )
    );
    desubs.push(Cloud.escoltarPush((d) => ((estat.push = d || {}), revisarServidor(), full.dataset.ajustos && pintarAjustos())));
  }

  // ---------- Pintar ----------
  function pintar() {
    if (estat.usuari === undefined) return;
    if (!estat.usuari) return pintarEntrar();
    if (estat.parella === undefined) {
      app.innerHTML = '<div class="carregant"><div class="logo gran">J <span>&amp;</span> B</div></div>';
      return;
    }
    if (!estat.jo) return pintarTria();
    pintarPrincipal();
    actualitzarInsignia();
  }

  function pintarEntrar() {
    app.innerHTML = `<div class="entrar">
      <div class="logo gran">J <span>&amp;</span> B</div>
      <p class="lema">Les despeses de Julia i Bali, a mitges 💗</p>
      <form id="fEntrar" autocomplete="on">
        <div class="camp"><label class="k" for="eCorreu">Correu</label><input id="eCorreu" class="entrada" type="email" autocomplete="username" inputmode="email" required /></div>
        <div class="camp"><label class="k" for="eClau">Contrasenya</label><input id="eClau" class="entrada" type="password" autocomplete="current-password" required /></div>
        <div class="error" id="eError"></div>
        <div class="peu">
          <button class="boto ple" type="submit">Entra</button>
          <button class="boto buit" type="button" id="eCrear">Crea el compte</button>
        </div>
      </form>
      <button class="enllac" id="eOblit">He oblidat la contrasenya</button>
    </div>`;
    const err = $('#eError');
    const dades = () => [$('#eCorreu').value, $('#eClau').value];
    $('#fEntrar').addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = '';
      try {
        await Cloud.entrar(...dades());
      } catch (x) {
        err.textContent = Cloud.missatgeError(x);
      }
    });
    $('#eCrear').addEventListener('click', async () => {
      err.textContent = '';
      const [c, p] = dades();
      if (!c || !p) return (err.textContent = 'Escriu el correu i una contrasenya (mínim 6 caràcters).');
      try {
        await Cloud.crearCompte(c, p);
      } catch (x) {
        err.textContent = Cloud.missatgeError(x);
      }
    });
    $('#eOblit').addEventListener('click', async () => {
      const c = $('#eCorreu').value;
      if (!c) return (err.textContent = 'Escriu primer el teu correu.');
      try {
        await Cloud.recuperar(c);
        err.textContent = '';
        toast('📧 Correu enviat', 'Mira la safata d’entrada per canviar la contrasenya');
      } catch (x) {
        err.textContent = Cloud.missatgeError(x);
      }
    });
  }

  function pintarTria() {
    const p = estat.parella || {};
    const lliures = C.PERSONES.filter((x) => !p[x]);
    app.innerHTML = `<div class="entrar">
      <div class="logo gran">J <span>&amp;</span> B</div>
      ${
        lliures.length
          ? `<p class="lema">Hola! Qui ets?</p>
             <div class="tria">${C.PERSONES.map((x) => `<button data-soc="${x}" ${p[x] ? 'disabled' : ''}>${NOMS[x]}${p[x] ? '<br><span class="suau">ja té compte</span>' : ''}</button>`).join('')}</div>
             <p class="suau">Només s'ha de triar la primera vegada.</p>`
          : `<p class="lema">Aquest compte (${esc(Cloud.correuActual())}) no és ni de Bali ni de Julia.</p>`
      }
      <div class="error" id="tError"></div>
      <button class="enllac" id="tSortir">Surt i entra amb un altre compte</button>
    </div>`;
    app.querySelectorAll('[data-soc]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await Cloud.reclamar(b.dataset.soc);
        } catch (x) {
          $('#tError').textContent = Cloud.missatgeError(x);
        }
      })
    );
    $('#tSortir').addEventListener('click', () => Cloud.sortir());
  }

  // Ordre: més nou primer (per data i, el mateix dia, per hora d'apuntar-ho)
  const ordenar = (a, b) => (b.data || '').localeCompare(a.data || '') || temps(b.creat) - temps(a.creat);
  const temps = (t) => (t && t.toMillis ? t.toMillis() : t && t.seconds ? t.seconds * 1000 : 0);

  function htmlItem(m) {
    const jo = estat.jo;
    if (m.tipus === 'pagament') {
      const cls = m.estat === 'confirmat' ? 'pagat' : m.estat === 'pendent' ? 'pendent' : 'rebutjat';
      const icona = m.estat === 'confirmat' ? '✅' : m.estat === 'pendent' ? '⏳' : '❌';
      const sub =
        m.estat === 'confirmat' ? `${NOMS[m.de]} ha pagat a ${NOMS[m.a]} · ${dataCurta(m.data)}`
        : m.estat === 'pendent' ? `Esperant que ${m.a === jo ? 'ho confirmis' : NOMS[m.a] + ' ho confirmi'}`
        : `A ${NOMS[m.a]} no li ha arribat · ${dataCurta(m.data)}`;
      const lbl = m.estat === 'confirmat' ? 'Pagat' : m.estat === 'pendent' ? 'Pendent' : 'No ha arribat';
      return `<button class="item ${cls} ${m._pendent ? 'enviant' : ''}" data-mov="${esc(m.id)}">
        <div class="icona">${icona}</div>
        <div class="mig"><div class="t">Bizum de ${NOMS[m.de]}</div><div class="s">${esc(sub)}</div></div>
        <div class="dreta"><div class="t">${euros(m.import)}</div><div class="s">${lbl}</div></div></button>`;
    }
    const cat = C.categoria(m.categoria);
    const deute = C.deuteDespesa(m);
    const deutor = altra(m.pagador);
    const pct = Math.round(m.percentBali == null ? 50 : m.percentBali);
    const repart = pct === 50 ? '50/50' : `${pct}/${100 - pct}`;
    const dreta = deute ? `${deutor === jo ? 'Deus' : NOMS[deutor] + ' deu'} ${euros(deute)}` : 'Sense deute';
    return `<button class="item ${m._pendent ? 'enviant' : ''}" data-mov="${esc(m.id)}">
      <div class="icona">${cat.icona}</div>
      <div class="mig"><div class="t">${esc(m.concepte || cat.nom)}</div><div class="s">Ha pagat ${NOMS[m.pagador]} · ${repart} · ${dataCurta(m.data)}</div></div>
      <div class="dreta"><div class="t">${euros(m.import)}</div><div class="s">${esc(dreta)}</div></div></button>`;
  }

  function htmlResum(r) {
    if (!r.despeses) return `<div class="buit-llista">Encara no hi ha despeses aquest mes.</div>`;
    const varia =
      r.variacio == null ? '' : `<div style="text-align:right"><div class="k">vs. ${esc(C.nomMes(C.mesAnterior(r.clau)).split(' ')[0])}</div>
        <div style="font-weight:700;margin-top:6px;color:${r.variacio > 0 ? 'var(--vermell)' : 'var(--verd)'}">${r.variacio > 0 ? '+' : r.variacio < 0 ? '−' : ''}${Math.abs(r.variacio)}%</div></div>`;
    return `<div class="resum">
      <div class="totals"><div><div class="k">Total gastat · ${r.despeses} ${r.despeses === 1 ? 'despesa' : 'despeses'}</div><div class="v">${euros(r.total)}</div></div>${varia}</div>
      <div class="barra">${r.categories.map((c) => `<div style="width:${(c.import / r.total) * 100}%;background:${c.color}"></div>`).join('')}</div>
      ${r.categories
        .map((c) => `<div class="cat"><div class="punt" style="background:${c.color}"></div><div class="nom">${c.icona} ${esc(c.nom)}</div><b>${euros(c.import)}</b><div class="pc">${c.percent}%</div></div>`)
        .join('')}
      <div class="qui-paga">
        ${C.PERSONES.map((p) => `<div><div class="k">Ha pagat ${NOMS[p]}</div><div class="v">${euros(r.pagat[p])}</div><div class="s">Li tocava ${euros(r.toca[p])}</div></div>`).join('')}
      </div></div>`;
  }

  // Pantalla principal: capçalera, la pestanya triada i la barra de pestanyes a baix
  function pintarPrincipal() {
    const jo = estat.jo;
    const tab = estat.pestanya;
    // Si s'està escrivint un apunt, no perdre el text ni el cursor en tornar a pintar
    const actiu = document.activeElement && document.activeElement.id;
    const cursor = actiu === 'aText' ? document.activeElement.selectionStart : null;
    const scroll = window.scrollY;
    const pendentsApunts = estat.agenda.filter((a) => a.tipus === 'apunt' && !a.fet).length;
    const perConfirmar = estat.moviments.filter((m) => m.tipus === 'pagament' && m.estat === 'pendent' && m.a === jo).length;
    const insignia = { despeses: perConfirmar, apunts: pendentsApunts, calendari: 0 };
    app.innerHTML = `<div class="pagina">
      ${estat.senseConnexio ? '<div class="fora-linia">📴 Sense connexió: el que apuntis s’enviarà quan en tornis a tenir</div>' : ''}
      <div class="cap">
        <div class="logo">J <span>&amp;</span> B</div>
        <div class="cap-dreta"><div class="pastilla">Hola, <b>${NOMS[jo]}</b></div><button class="boto-icona" id="bAjustos" aria-label="Ajustos">⚙️</button></div>
      </div>
      ${tab === 'apunts' ? htmlApunts() : tab === 'calendari' ? htmlCalendari() : htmlDespeses()}
    </div>
    <nav class="pestanyes">${PESTANYES.map(
      (p) => `<button data-tab="${p.id}" class="${p.id === tab ? 'on' : ''}"><span class="ic">${p.icona}</span><span>${p.nom}</span>${insignia[p.id] ? `<span class="insignia">${insignia[p.id]}</span>` : ''}</button>`
    ).join('')}</nav>`;
    window.scrollTo(0, scroll);
    $('#bAjustos').onclick = () => fullAjustos();
    app.querySelectorAll('[data-tab]').forEach(
      (b) =>
        (b.onclick = () => {
          if (estat.pestanya === b.dataset.tab) return window.scrollTo({ top: 0, behavior: 'smooth' });
          estat.pestanya = b.dataset.tab;
          try {
            localStorage.setItem('jb-pestanya', estat.pestanya);
          } catch (_) {}
          pintar();
          window.scrollTo(0, 0);
        })
    );
    if (tab === 'apunts') lligarApunts(actiu === 'aText', cursor);
    else if (tab === 'calendari') lligarCalendari();
    else lligarDespeses();
  }

  function htmlDespeses() {
    const jo = estat.jo;
    const altre = altra(jo);
    const movs = estat.moviments.slice().sort(ordenar);
    const s = C.estatSaldo(movs, jo);
    const perConfirmar = movs.filter((m) => m.tipus === 'pagament' && m.estat === 'pendent' && m.a === jo);
    const elsMeusPendents = movs.filter((m) => m.tipus === 'pagament' && m.estat === 'pendent' && m.de === jo);
    const delMes = movs.filter((m) => C.clauMes(m.data) === estat.mes);
    const r = C.resumMes(movs, estat.mes);
    const mesActual = C.clauMes(avui());

    const textSaldo = !estat.carregat ? 'Carregant…' : s.zero ? 'Esteu en paus 💗' : s.elMeuDeute ? `Deus a ${NOMS[altre]}` : `${NOMS[altre]} et deu`;
    return `<div class="saldo ${s.zero && estat.carregat ? 'zero' : ''}">
        <div class="etiqueta">Saldo actual</div>
        <div class="qui">${esc(textSaldo)}</div>
        <div class="xifra">${euros(s.import)}</div>
        <div class="botons"><button class="boto ple" id="bAfegir">+ Despesa</button><button class="boto buit" id="bPagat">✓ Pagat</button></div>
      </div>

      ${perConfirmar
        .map(
          (m) => `<div class="confirmar">
        <div class="etiqueta">⏳ Pagament pendent de verificar</div>
        <div class="qui">${NOMS[m.de]} t'ha enviat</div>
        <div class="xifra">${euros(m.import)}</div>
        <div class="nota">per Bizum · ${dataCurta(m.data)}<br>Mira el banc abans de confirmar-ho.</div>
        <button class="boto ple" data-confirma="${esc(m.id)}">✓ Sí, m'ha arribat</button>
        <button class="boto gris" data-rebutja="${esc(m.id)}">✕ No m'ha arribat</button></div>`
        )
        .join('')}
      ${elsMeusPendents.map((m) => `<div class="esperant">⏳ <span>Esperant que ${NOMS[m.a]} confirmi el teu Bizum de <b>${euros(m.import)}</b>.</span></div>`).join('')}

      <div class="seccio"><h3>Moviments</h3>
        <div class="mes"><button id="mAnt" aria-label="Mes anterior">‹</button><span>${esc(C.nomMes(estat.mes))}</span><button id="mSeg" aria-label="Mes següent" ${estat.mes >= mesActual ? 'disabled' : ''}>›</button></div>
      </div>
      ${delMes.length ? delMes.map(htmlItem).join('') : `<div class="buit-llista">${estat.carregat ? 'No hi ha moviments aquest mes.' : 'Carregant…'}</div>`}

      <div class="seccio"><h3>Resum de ${esc(C.nomMes(estat.mes).split(' ')[0])}</h3></div>
      ${htmlResum(r)}`;
  }

  function lligarDespeses() {
    $('#bAfegir').onclick = () => fullDespesa();
    $('#bPagat').onclick = () => fullPagament(C.estatSaldo(estat.moviments, estat.jo));
    $('#mAnt').onclick = () => ((estat.mes = C.mesAnterior(estat.mes)), pintar());
    $('#mSeg').onclick = () => ((estat.mes = C.mesSeguent(estat.mes)), pintar());
    app.querySelectorAll('[data-mov]').forEach((b) => (b.onclick = () => obrirMoviment(b.dataset.mov)));
    app.querySelectorAll('[data-confirma]').forEach((b) => (b.onclick = () => respondrePagament(b.dataset.confirma, true)));
    app.querySelectorAll('[data-rebutja]').forEach((b) => (b.onclick = () => respondrePagament(b.dataset.rebutja, false)));
  }

  // ---------- Número a la icona de l'app (iPhone i Android amb l'app instal·lada) ----------
  let insigniaActual = null;
  function actualitzarInsignia() {
    if (!estat.carregat || !estat.agendaCarregada || !('setAppBadge' in navigator)) return;
    const n = C.pendents(estat.moviments, estat.agenda, estat.jo);
    if (n === insigniaActual) return;
    insigniaActual = n;
    (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
  }

  // ---------- 📝 Apunts (per no oblidar) ----------
  // Ordre: pendents primer (els que tenen data, per data; després els més nous), i els fets al final
  function ordenarApunts(a, b) {
    if (!!a.fet !== !!b.fet) return a.fet ? 1 : -1;
    if (a.fet) return temps(b.fetQuan) - temps(a.fetQuan);
    if (!!a.data !== !!b.data) return a.data ? -1 : 1;
    return (a.data || '').localeCompare(b.data || '') || temps(b.creat) - temps(a.creat);
  }

  function htmlXipData(a) {
    if (!a.data) return '';
    const passat = !a.fet && a.data < avui();
    const prop = !a.fet && !passat && a.data <= D.sumaDies(avui(), 1);
    return `<span class="xip-data ${passat ? 'passat' : prop ? 'aviat' : ''}">📅 ${esc(D.curta(a.data))}${a.dataFi ? ' → ' + esc(D.curta(a.dataFi)) : ''} · ${esc(D.relativa(a.data, avui()))}</span>`;
  }

  function htmlApunt(a) {
    return `<div class="apunt ${a.fet ? 'fet' : ''} ${a._pendent ? 'enviant' : ''}">
      <button class="apunt-text" data-edita="${esc(a.id)}">
        <div class="t">${esc(a.text)}</div>
        <div class="s">${NOMS[a.creatPer] || ''}${a.fet && a.fetPer ? ` · fet per ${NOMS[a.fetPer]}` : ''} ${htmlXipData(a)}</div>
      </button>
      <button class="boto-fet" data-fet="${esc(a.id)}" aria-pressed="${a.fet ? 'true' : 'false'}">${a.fet ? '✓ Fet' : 'Fet'}</button>
    </div>`;
  }

  function htmlApunts() {
    const e = estat.esborrany;
    const llista = estat.agenda.filter((a) => a.tipus === 'apunt').sort(ordenarApunts);
    const pendents = llista.filter((a) => !a.fet);
    const fets = llista.filter((a) => a.fet);
    return `<h2 class="titol-pestanya">Per no oblidar</h2>
      <div class="nou-apunt">
        <input id="aText" class="entrada" maxlength="200" placeholder="Comprar paper divendres…" value="${esc(e.text)}" enterkeyhint="done" autocomplete="off" />
        <div class="nou-apunt-fila">
          <label class="xip-tria ${e.data ? 'on' : ''}" id="aDataXip">
            <span id="aDataText">${e.data ? `📅 ${esc(D.curta(e.data))}${e.manual ? '' : ' · detectat'}` : '📅 Sense data'}</span>
            <input type="date" id="aData" value="${esc(e.data || '')}" aria-label="Data de l'apunt" />
          </label>
          ${e.data ? '<button class="treu-data" id="aTreuData" aria-label="Treu la data">✕</button>' : ''}
          <button class="boto ple petit" id="aAfegeix">Afegeix</button>
        </div>
      </div>
      ${!estat.agendaCarregada ? '<div class="buit-llista">Carregant…</div>' : ''}
      ${estat.agendaCarregada && !llista.length ? '<div class="buit-llista">No teniu res apuntat.<br>Escriu a dalt el que no us heu d\'oblidar.</div>' : ''}
      ${pendents.map(htmlApunt).join('')}
      ${fets.length ? `<div class="seccio"><h3>Fets (${fets.length})</h3><button class="enllac-petit" id="aEsborraFets">Esborra els fets</button></div>${fets.map(htmlApunt).join('')}` : ''}`;
  }

  function lligarApunts(teniaFocus, cursor) {
    const inp = $('#aText');
    const e = estat.esborrany;
    const pintaXip = () => {
      $('#aDataXip').classList.toggle('on', !!e.data);
      $('#aDataText').textContent = e.data ? `📅 ${D.curta(e.data)}${e.manual ? '' : ' · detectat'}` : '📅 Sense data';
      const t = $('#aTreuData');
      if (e.data && !t) $('#aDataXip').insertAdjacentHTML('afterend', '<button class="treu-data" id="aTreuData" aria-label="Treu la data">✕</button>');
      if (!e.data && t) t.remove();
      if ($('#aTreuData')) $('#aTreuData').onclick = treu;
    };
    const treu = () => {
      e.data = null;
      e.manual = true; // no tornar-la a detectar
      $('#aData').value = '';
      pintaXip();
    };
    if (teniaFocus) {
      inp.focus();
      if (cursor != null) inp.setSelectionRange(cursor, cursor);
    }
    inp.addEventListener('input', () => {
      e.text = inp.value;
      if (!e.manual) {
        const d = D.detectarData(inp.value, avui());
        e.data = d ? d.data : null;
        pintaXip();
      }
      if (!inp.value) (e.manual = false), (e.data = null), pintaXip();
    });
    inp.addEventListener('keydown', (ev) => ev.key === 'Enter' && afegirApunt());
    $('#aData').addEventListener('change', (ev) => {
      e.data = ev.target.value || null;
      e.manual = true;
      pintaXip();
    });
    if ($('#aTreuData')) $('#aTreuData').onclick = treu;
    $('#aAfegeix').onclick = afegirApunt;
    app.querySelectorAll('[data-fet]').forEach((b) => (b.onclick = () => canviarFet(b.dataset.fet)));
    app.querySelectorAll('[data-edita]').forEach((b) => (b.onclick = () => fullAgenda(estat.agenda.find((x) => x.id === b.dataset.edita))));
    if ($('#aEsborraFets'))
      $('#aEsborraFets').onclick = () => {
        const ids = estat.agenda.filter((a) => a.tipus === 'apunt' && a.fet).map((a) => a.id);
        if (!ids.length || !confirm(`Esborrar ${ids.length} ${ids.length === 1 ? 'apunt fet' : 'apunts fets'}?`)) return;
        desar({ col: 'agenda', tipus: 'esborrar', ids });
      };
  }

  function afegirApunt() {
    const e = estat.esborrany;
    const text = (e.text || '').trim();
    if (!text) return $('#aText') && $('#aText').focus();
    const jo = estat.jo;
    const dades = { tipus: 'apunt', text: text.slice(0, 200), data: e.data || null, fet: false, creatPer: jo };
    desar(
      { col: 'agenda', tipus: 'nou', dades },
      { per: altra(jo), titol: `📝 ${NOMS[jo]} ha apuntat`, cos: text + (dades.data ? ` · 📅 ${D.curta(dades.data)}` : ''), tag: 'apunt', url: './?tab=apunts' }
    );
    estat.esborrany = { text: '', data: null, manual: false };
    toast('📝 Apuntat', `${NOMS[altra(jo)]} rebrà un avís`);
    pintar();
    $('#aText') && $('#aText').focus();
  }

  function canviarFet(id) {
    const a = estat.agenda.find((x) => x.id === id);
    if (!a) return;
    const fet = !a.fet;
    a.fet = fet; // es veu al moment, sense esperar Firebase
    a.fetPer = fet ? estat.jo : null;
    a.fetQuan = fet ? { seconds: Date.now() / 1000 } : null;
    desar({ col: 'agenda', tipus: 'canvi', id, dades: { fet, fetPer: fet ? estat.jo : null, fetQuan: fet ? FB.serverTimestamp() : null } });
    pintar();
  }

  // Editar un apunt o un esdeveniment del calendari (o crear-ne un de nou al calendari)
  function fullAgenda(a, diaNou) {
    if (!a && !diaNou) return;
    const jo = estat.jo;
    const nou = !a;
    const event = nou || a.tipus === 'event';
    const v = a || { tipus: 'event', text: '', data: diaNou, dataFi: null };
    obrirFull(
      `<h2>${nou ? '📅 Nou al calendari' : event ? '📅 Edita' : '📝 Edita l\'apunt'}</h2>
      <div class="camp"><label class="k" for="gText">${event ? 'Què hi ha?' : 'Apunt'}</label><input id="gText" class="entrada" maxlength="200" placeholder="Viatge a Itàlia…" value="${esc(v.text)}" /></div>
      <div class="camp"><label class="k" for="gData">${event ? 'Dia' : 'Data (opcional)'}</label><input id="gData" class="entrada" type="date" value="${esc(v.data || '')}" /></div>
      ${event ? `<div class="camp"><label class="k" for="gFi">Fins a (opcional, si dura diversos dies)</label><input id="gFi" class="entrada" type="date" value="${esc(v.dataFi || '')}" /></div>` : ''}
      ${!nou && !event ? `<p class="suau">${a.fet ? `✓ Fet${a.fetPer ? ' per ' + NOMS[a.fetPer] : ''}` : 'Pendent'} · apuntat per ${NOMS[a.creatPer] || '?'}</p>` : ''}
      <div class="error" id="gError"></div>
      <div class="peu"><button class="boto ple" id="gDesa">${nou ? 'Afegeix al calendari' : 'Desa els canvis'}</button>
      ${nou ? '' : `<button class="boto perill" id="gEsborra">🗑️ Esborra</button>`}
      <button class="boto gris" data-tanca>Cancel·la</button></div>`,
      (r) => {
        if (nou) setTimeout(() => $('#gText', r).focus(), 250);
        $('#gDesa', r).onclick = () => {
          const text = $('#gText', r).value.trim();
          const data = $('#gData', r).value || null;
          let dataFi = event ? $('#gFi', r).value || null : null;
          if (!text) return ($('#gError', r).textContent = 'Escriu què és.');
          if (event && !data) return ($('#gError', r).textContent = 'Tria el dia.');
          if (dataFi && dataFi < data) return ($('#gError', r).textContent = 'La data final ha de ser després del primer dia.');
          if (dataFi === data) dataFi = null;
          if (nou) {
            desar(
              { col: 'agenda', tipus: 'nou', dades: { tipus: 'event', text, data, dataFi, creatPer: jo } },
              {
                per: altra(jo),
                titol: `📅 ${NOMS[jo]} ha afegit al calendari`,
                cos: `${text} · ${D.curta(data)}${dataFi ? ' → ' + D.curta(dataFi) : ''}`,
                tag: 'calendari',
                url: `./?tab=calendari&dia=${data}`,
              }
            );
            toast('📅 Afegit al calendari', `${NOMS[altra(jo)]} rebrà un avís`);
          } else {
            desar({ col: 'agenda', tipus: 'canvi', id: a.id, dades: event ? { text, data, dataFi } : { text, data } });
          }
          if (data) (estat.diaSel = data), (estat.mesCal = data.slice(0, 7));
          tancarFull();
          pintar();
        };
        if (!nou)
          $('#gEsborra', r).onclick = () => {
            if (!confirm(`Esborrar «${a.text}»?`)) return;
            desar({ col: 'agenda', tipus: 'esborrar', id: a.id });
            tancarFull();
          };
      }
    );
  }

  // ---------- 📅 Calendari ----------
  const delDia = (dia) =>
    estat.agenda
      .filter((a) => D.cauEn(a, dia))
      .sort((a, b) => (a.tipus === b.tipus ? 0 : a.tipus === 'event' ? -1 : 1) || (a.fet ? 1 : 0) - (b.fet ? 1 : 0));

  function htmlElementAgenda(a, dia) {
    const event = a.tipus === 'event';
    const rang = a.dataFi ? `${D.curta(a.data)} → ${D.curta(a.dataFi)}` : '';
    return `<button class="item agenda-item ${a.fet ? 'pagat' : ''}" data-edita="${esc(a.id)}">
      <div class="icona">${event ? '📅' : a.fet ? '✅' : '📝'}</div>
      <div class="mig"><div class="t ${a.fet ? 'ratllat' : ''}">${esc(a.text)}</div>
      <div class="s">${event ? 'Calendari' : 'Apunt'} · ${NOMS[a.creatPer] || ''}${rang ? ' · ' + esc(rang) : dia ? '' : ' · ' + esc(D.curta(a.data))}</div></div>
      ${!event ? `<span class="mini-fet" data-fet="${esc(a.id)}">${a.fet ? '✓ Fet' : 'Fet'}</span>` : ''}
    </button>`;
  }

  function htmlCalendari() {
    const hui = avui();
    const g = D.graella(estat.mesCal);
    const dies = ['Dl', 'Dt', 'Dc', 'Dj', 'Dv', 'Ds', 'Dg'];
    const sel = estat.diaSel;
    const d = delDia(sel);
    const propers = estat.agenda
      .filter((a) => a.data && (a.dataFi || a.data) >= hui && !a.fet && !(a.data <= sel && sel <= (a.dataFi || a.data)))
      .sort((a, b) => a.data.localeCompare(b.data))
      .slice(0, 6);
    return `<div class="seccio" style="margin-top:4px"><h2 class="titol-pestanya" style="margin:0">Calendari</h2>
        <div class="mes"><button id="cAnt" aria-label="Mes anterior">‹</button><span>${esc(D.NOMS_MESOS[+estat.mesCal.slice(5) - 1] + ' ' + estat.mesCal.slice(0, 4))}</span><button id="cSeg" aria-label="Mes següent">›</button></div></div>
      <div class="calendari">
        ${dies.map((x) => `<div class="cap-dia">${x}</div>`).join('')}
        ${g
          .map((c) => {
            const items = estat.agenda.filter((a) => D.cauEn(a, c.data));
            const events = items.filter((a) => a.tipus === 'event');
            const apunts = items.filter((a) => a.tipus === 'apunt');
            const tot = items.length && items.every((a) => a.tipus === 'apunt' && a.fet);
            const inici = events.some((e) => e.dataFi && e.data === c.data);
            const fi = events.some((e) => e.dataFi && e.dataFi === c.data);
            const mig = events.some((e) => e.dataFi && e.data < c.data && c.data < e.dataFi);
            const cls = ['dia', c.delMes ? '' : 'fora', items.length ? (tot ? 'te-fet' : 'te') : '', c.data === hui ? 'avui' : '', c.data === sel ? 'sel' : '', inici ? 'r-inici' : '', fi ? 'r-fi' : '', mig ? 'r-mig' : ''].filter(Boolean).join(' ');
            const punts = [...events.slice(0, 2).map(() => '<i class="p-ev"></i>'), ...apunts.slice(0, 2).map((a) => `<i class="${a.fet ? 'p-fet' : 'p-ap'}"></i>`)].join('');
            return `<button class="${cls}" data-dia="${c.data}"><span>${c.dia}</span><span class="punts">${punts}</span></button>`;
          })
          .join('')}
      </div>
      <div class="llegenda"><span><i class="p-ev"></i> Calendari</span><span><i class="p-ap"></i> Apunt</span><span><i class="p-fet"></i> Fet</span></div>
      <div class="seccio"><h3>${esc(D.llarga(sel))}${sel === hui ? ' · avui' : ''}</h3></div>
      ${d.length ? d.map((a) => htmlElementAgenda(a, sel)).join('') : '<div class="buit-llista">Res apuntat aquest dia.</div>'}
      <button class="boto ple" id="cAfegeix" style="margin-top:6px">+ Afegeix al ${esc(D.curta(sel))}</button>
      ${propers.length ? `<div class="seccio"><h3>Properament</h3></div>${propers.map((a) => htmlElementAgenda(a)).join('')}` : ''}`;
  }

  function lligarCalendari() {
    $('#cAnt').onclick = () => ((estat.mesCal = C.mesAnterior(estat.mesCal)), pintar());
    $('#cSeg').onclick = () => ((estat.mesCal = C.mesSeguent(estat.mesCal)), pintar());
    app.querySelectorAll('[data-dia]').forEach(
      (b) =>
        (b.onclick = () => {
          estat.diaSel = b.dataset.dia;
          if (b.dataset.dia.slice(0, 7) !== estat.mesCal) estat.mesCal = b.dataset.dia.slice(0, 7);
          pintar();
        })
    );
    $('#cAfegeix').onclick = () => fullAgenda(null, estat.diaSel);
    app.querySelectorAll('[data-edita]').forEach(
      (b) =>
        (b.onclick = (ev) => {
          const f = ev.target.closest('[data-fet]');
          if (f) return canviarFet(f.dataset.fet);
          fullAgenda(estat.agenda.find((x) => x.id === b.dataset.edita));
        })
    );
  }

  // ---------- Despeses ----------
  function fullDespesa(m) {
    const jo = estat.jo;
    const nova = !m;
    const v = m
      ? { import: m.import, concepte: m.concepte || '', data: m.data, pagador: m.pagador, categoria: m.categoria || 'altres', percentBali: m.percentBali == null ? 50 : m.percentBali }
      : { import: null, concepte: '', data: avui(), pagador: jo, categoria: 'casa', percentBali: 50 };
    obrirFull(
      `<h2>${nova ? 'Nova despesa' : 'Edita la despesa'}</h2>
      <div class="camp"><label class="k" for="dImport">Import (€)</label><input id="dImport" class="entrada gran" inputmode="decimal" placeholder="0,00" value="${v.import ? esc((v.import / 100).toFixed(2).replace('.', ',')) : ''}" /></div>
      <div class="camp"><label class="k" for="dConcepte">Concepte</label><input id="dConcepte" class="entrada" maxlength="60" placeholder="Factura de la llum, súper…" value="${esc(v.concepte)}" /></div>
      <div class="camp"><span class="k">Qui ha pagat?</span><div class="segment" id="dPagador">${C.PERSONES.map((p) => `<button data-p="${p}" class="${v.pagador === p ? 'on' : ''}">${NOMS[p]}</button>`).join('')}</div></div>
      <div class="camp"><span class="k">Categoria</span><div class="xips" id="dCat">${CATEGORIES.map((c) => `<button class="xip ${v.categoria === c.id ? 'on' : ''}" data-c="${c.id}">${c.icona} ${esc(c.nom)}</button>`).join('')}</div></div>
      <div class="camp"><span class="k">Repartiment</span><div class="repart">
        <input type="range" id="dPct" min="0" max="100" step="5" value="${v.percentBali}" aria-label="Percentatge de Bali" />
        <div class="valors" id="dValors"></div>
        <div class="xips"><button class="xip" data-pct="50">50/50</button><button class="xip" data-pct="100">Tot de Bali</button><button class="xip" data-pct="0">Tot de Julia</button></div>
      </div></div>
      <div class="camp"><label class="k" for="dData">Data</label><input id="dData" class="entrada" type="date" value="${esc(v.data)}" max="${avui()}" /></div>
      <div class="error" id="dError"></div>
      <div class="peu"><button class="boto ple" id="dDesa">${nova ? 'Desa la despesa' : 'Desa els canvis'}</button>
      ${nova ? '' : '<button class="boto perill" id="dEsborra">🗑️ Esborra la despesa</button>'}
      <button class="boto gris" data-tanca>Cancel·la</button></div>`,
      (r) => {
        const valors = () => {
          const imp = C.aCentims($('#dImport', r).value) || 0;
          const pct = +$('#dPct', r).value;
          const p = C.parts(imp, pct);
          $('#dValors', r).innerHTML = `<span>Bali <b>${pct}%</b> · ${euros(p.bali)}</span><span>Julia <b>${100 - pct}%</b> · ${euros(p.julia)}</span>`;
          r.querySelectorAll('[data-pct]').forEach((b) => b.classList.toggle('on', +b.dataset.pct === pct));
        };
        valors();
        $('#dImport', r).addEventListener('input', valors);
        $('#dPct', r).addEventListener('input', valors);
        r.querySelectorAll('[data-pct]').forEach((b) => (b.onclick = () => (($('#dPct', r).value = b.dataset.pct), valors())));
        r.querySelectorAll('#dPagador button').forEach((b) => (b.onclick = () => r.querySelectorAll('#dPagador button').forEach((x) => x.classList.toggle('on', x === b))));
        r.querySelectorAll('#dCat .xip').forEach((b) => (b.onclick = () => r.querySelectorAll('#dCat .xip').forEach((x) => x.classList.toggle('on', x === b))));
        if (nova) setTimeout(() => $('#dImport', r).focus(), 250);

        $('#dDesa', r).onclick = () => {
          const imp = C.aCentims($('#dImport', r).value);
          if (!imp || imp <= 0) return ($('#dError', r).textContent = "Escriu l'import (per exemple 12,50).");
          if (imp > 100000000) return ($('#dError', r).textContent = 'Import massa gran.');
          const categoria = $('#dCat .xip.on', r).dataset.c;
          const dades = {
            tipus: 'despesa',
            import: imp,
            concepte: $('#dConcepte', r).value.trim() || C.categoria(categoria).nom,
            pagador: $('#dPagador .on', r).dataset.p,
            percentBali: +$('#dPct', r).value,
            categoria,
            data: $('#dData', r).value || avui(),
          };
          const altre = altra(jo);
          let avis;
          if (nova) {
            dades.creatPer = jo;
            const d = C.deuteDespesa(dades);
            const sobre =
              dades.pagador === jo ? (d ? `Li deus ${euros(d)}` : 'No et toca pagar res') : `Diu que l'has pagat tu · Et deu ${euros(d)}`;
            avis = { per: altre, titol: `💸 Nova despesa de ${NOMS[jo]}`, cos: `${dades.concepte} · ${euros(imp)} · ${sobre}`, tag: 'despesa', url: `./?mes=${C.clauMes(dades.data)}` };
          } else {
            dades.modificatPer = jo;
            avis = { per: altre, titol: `✏️ ${NOMS[jo]} ha canviat una despesa`, cos: `${dades.concepte} · ${euros(imp)}`, tag: 'despesa', url: `./?mes=${C.clauMes(dades.data)}` };
          }
          desar(nova ? { tipus: 'nou', dades } : { tipus: 'canvi', id: m.id, dades }, avis);
          if (C.clauMes(dades.data) !== estat.mes) estat.mes = C.clauMes(dades.data);
          tancarFull();
          toast(nova ? '✅ Despesa apuntada' : '✅ Canvis desats', `${NOMS[altre]} rebrà un avís`);
        };
        if (!nova)
          $('#dEsborra', r).onclick = () => {
            if (!confirm(`Segur que vols esborrar «${m.concepte}» (${euros(m.import)})?`)) return;
            desar({ tipus: 'esborrar', id: m.id }, { per: altra(jo), titol: `🗑️ ${NOMS[jo]} ha esborrat una despesa`, cos: `${m.concepte} · ${euros(m.import)}`, tag: 'despesa', url: './' });
            tancarFull();
            toast('🗑️ Despesa esborrada');
          };
      }
    );
  }

  function desar(operacio, avis) {
    const { fet } = Cloud.escriure(operacio, avis);
    fet.then(() => avis && dispararAvisos()).catch((e) => {
      console.warn(e);
      toast("⚠️ No s'ha pogut desar", Cloud.missatgeError(e));
    });
  }

  // ---------- Avisos a l'instant: l'app demana a GitHub que els enviï ara mateix ----------
  // Fa servir un permís de GitHub (token) que només pot posar en marxa els avisos d'aquest repositori.
  // Es guarda a Firebase (config/push.dispar), que només poden llegir Bali, Julia i el compte d'avisos.
  const URL_DISPAR = 'https://api.github.com/repos/josepmartinez05-web/jb/actions/workflows/avisos.yml/dispatches';
  let tDispar = null;
  function dispararAvisos(ara) {
    const token = estat.push && estat.push.dispar && estat.push.dispar.token;
    if (!token) return Promise.resolve(false);
    clearTimeout(tDispar);
    return new Promise((ok) => {
      // S'espera uns segons per agrupar diversos canvis seguits en un sol enviament
      tDispar = setTimeout(async () => {
        try {
          const r = await fetch(URL_DISPAR, {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
            body: JSON.stringify({ ref: 'main' }),
          });
          if (r.status === 401 || r.status === 403 || r.status === 404) {
            console.warn('GitHub no accepta el permís dels avisos', r.status);
            if (!estat.avisTokenMostrat) (estat.avisTokenMostrat = true), toast('⚠️ Els avisos no surten a l’instant', 'El permís de GitHub ha caducat: revisa-ho a ⚙️ Ajustos');
          }
          ok(r.ok);
        } catch (e) {
          console.warn('Avisos', e);
          ok(false);
        }
      }, ara ? 0 : 2500);
    });
  }

  // En obrir l'app: si GitHub fa estona que no revisa els avisos, es posa en marxa (recordatoris pendents)
  let revisatEnObrir = false;
  function revisarServidor() {
    if (revisatEnObrir || !estat.push || !estat.push.dispar) return;
    revisatEnObrir = true;
    const sv = estat.push.servidor;
    const fa = sv && sv.revisat ? Date.now() - new Date(sv.revisat).getTime() : Infinity;
    if (fa > 20 * 60000) dispararAvisos(true);
    const cad = estat.push.dispar.caduca;
    if (cad && cad <= D.sumaDies(avui(), 14))
      setTimeout(() => toast(cad < avui() ? '🔑 El permís de GitHub ha caducat' : '🔑 El permís de GitHub caduca el ' + D.curta(cad), 'Renova\'l a ⚙️ Ajustos → Avisos a l\'instant'), 1500);
  }

  function obrirMoviment(id) {
    const m = estat.moviments.find((x) => x.id === id);
    if (!m) return;
    if (m.tipus === 'despesa') return fullDespesa(m);
    const jo = estat.jo;
    const titol = m.estat === 'confirmat' ? '✅ Bizum confirmat' : m.estat === 'pendent' ? '⏳ Bizum pendent' : "❌ Bizum que no ha arribat";
    const potEsborrar = m.de === jo || m.estat === 'confirmat';
    obrirFull(
      `<h2>${titol}</h2>
      <p>${NOMS[m.de]} → ${NOMS[m.a]} · <b>${euros(m.import)}</b> · ${dataCurta(m.data)}</p>
      ${m.estat === 'rebutjat' ? `<p class="suau">${NOMS[m.a]} va dir que no li havia arribat. Si ja està solucionat, esborra'l i torna a marcar «Pagat».</p>` : ''}
      ${m.estat === 'pendent' && m.a === jo ? '<p class="suau">Confirma-ho amb els botons grocs de la pantalla principal.</p>' : ''}
      <div class="peu">
        ${potEsborrar ? `<button class="boto perill" id="pEsborra">${m.estat === 'pendent' ? '✕ Anul·la aquest pagament' : '🗑️ Esborra aquest pagament'}</button>` : ''}
        <button class="boto gris" data-tanca>Tanca</button></div>`,
      (r) => {
        if (potEsborrar)
          $('#pEsborra', r).onclick = () => {
            if (m.estat === 'confirmat' && !confirm('Aquest Bizum ja estava confirmat. Si l’esborres, el deute tornarà a aparèixer. Continuar?')) return;
            desar({ tipus: 'esborrar', id: m.id }, { per: altra(jo), titol: `🗑️ ${NOMS[jo]} ha esborrat un Bizum`, cos: `${NOMS[m.de]} → ${NOMS[m.a]} · ${euros(m.import)}`, tag: 'pagament', url: './' });
            tancarFull();
          };
      }
    );
  }

  // ---------- Pagat (Bizum) ----------
  function fullPagament(s) {
    const jo = estat.jo;
    const altre = altra(jo);
    const pendentsMeus = estat.moviments.filter((m) => m.tipus === 'pagament' && m.estat === 'pendent' && m.de === jo).reduce((t, m) => t + m.import, 0);
    if (!estat.carregat) return;
    if (s.zero || !s.elMeuDeute) {
      return obrirFull(
        `<h2>✓ Pagat</h2>
        <p>${s.zero ? 'Ara mateix no hi ha cap deute entre vosaltres. 💗' : `Ara mateix no deus res: és ${NOMS[altre]} qui et deu <b>${euros(s.import)}</b>.`}</p>
        ${s.zero ? '' : `<p class="suau">Quan ${NOMS[altre]} et faci el Bizum, l'haurà de marcar com a «Pagat» des del seu mòbil i a tu et sortirà per confirmar-lo.</p>`}
        <div class="peu"><button class="boto gris" data-tanca>D'acord</button></div>`
      );
    }
    const falta = Math.max(0, s.import - pendentsMeus);
    obrirFull(
      `<h2>✓ He pagat a ${NOMS[altre]}</h2>
      <p>Deus <b>${euros(s.import)}</b> a ${NOMS[altre]}.${pendentsMeus ? ` Ja tens <b>${euros(pendentsMeus)}</b> pendents que confirmi.` : ''}</p>
      <div class="camp"><label class="k" for="pImport">Quant li has enviat per Bizum? (€)</label>
        <input id="pImport" class="entrada gran" inputmode="decimal" value="${falta ? (falta / 100).toFixed(2).replace('.', ',') : ''}" /></div>
      <p class="suau">${NOMS[altre]} rebrà un avís i haurà de confirmar que li ha arribat. Fins llavors no es resta del deute.</p>
      <div class="error" id="pError"></div>
      <div class="peu"><button class="boto ple" id="pDesa">✓ Marca com a pagat</button><button class="boto gris" data-tanca>Cancel·la</button></div>`,
      (r) => {
        $('#pDesa', r).onclick = () => {
          const imp = C.aCentims($('#pImport', r).value);
          if (!imp || imp <= 0) return ($('#pError', r).textContent = "Escriu l'import del Bizum.");
          if (imp > s.import) return ($('#pError', r).textContent = `No pot ser més del que deus (${euros(s.import)}).`);
          desar(
            { tipus: 'nou', dades: { tipus: 'pagament', import: imp, de: jo, a: altre, estat: 'pendent', data: avui(), creatPer: jo } },
            { per: altre, titol: `💶 ${NOMS[jo]} diu que t'ha pagat`, cos: `Bizum de ${euros(imp)} · T'ha arribat? Obre J & B per confirmar-ho`, tag: 'pagament', url: './' }
          );
          tancarFull();
          toast('⏳ Pagament enviat', `Ara ${NOMS[altre]} ha de confirmar que li ha arribat`);
        };
      }
    );
  }

  function respondrePagament(id, arribat) {
    const m = estat.moviments.find((x) => x.id === id);
    if (!m) return;
    const jo = estat.jo;
    if (arribat) {
      // Saldo que quedarà un cop confirmat
      const despres = C.estatSaldo(estat.moviments.map((x) => (x.id === id ? { ...x, estat: 'confirmat' } : x)), m.de);
      const queda = despres.zero ? 'Deute saldat 🎉' : despres.elMeuDeute ? `Encara li deus ${euros(despres.import)}` : `Ara ${NOMS[jo]} et deu ${euros(despres.import)}`;
      desar(
        { tipus: 'canvi', id, dades: { estat: 'confirmat', confirmatPer: jo } },
        { per: m.de, titol: `✅ ${NOMS[jo]} ha confirmat el teu Bizum`, cos: `${euros(m.import)} rebuts · ${queda}`, tag: 'pagament', url: './' }
      );
      toast('✅ Bizum confirmat', despres.zero ? 'Esteu en paus 💗' : queda.replace('li deus', 'et deu'));
    } else {
      if (!confirm(`Segur que no t'ha arribat el Bizum de ${euros(m.import)}?`)) return;
      desar(
        { tipus: 'canvi', id, dades: { estat: 'rebutjat', confirmatPer: jo } },
        { per: m.de, titol: `❌ A ${NOMS[jo]} no li ha arribat el Bizum`, cos: `${euros(m.import)} · Parleu-ne i torna'l a marcar quan estigui fet`, tag: 'pagament', url: './' }
      );
      toast('Avisarem a ' + NOMS[m.de], "Li direm que no t'ha arribat");
    }
  }

  // ---------- Ajustos i avisos ----------
  const pushPossible = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
  const esIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const instalada = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const idPush = () => {
    let id = localStorage.getItem('jb-push-id');
    if (!id) {
      id = 'm' + Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('jb-push-id', id);
    }
    return id;
  };
  const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const deB64url = (s) => {
    const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
    return Uint8Array.from(b, (c) => c.charCodeAt(0));
  };
  // Claus VAPID (identifiquen qui envia els avisos). Es creen una sola vegada i es guarden a Firebase.
  async function generarVapid() {
    const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const pub = await crypto.subtle.exportKey('raw', k.publicKey);
    const jwk = await crypto.subtle.exportKey('jwk', k.privateKey);
    return { publicKey: b64url(pub), privateKey: jwk.d };
  }

  async function subscriure() {
    const vapid = await Cloud.prepararVapid(generarVapid);
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub) {
      const actual = sub.options && sub.options.applicationServerKey ? b64url(sub.options.applicationServerKey) : null;
      if (actual && actual !== vapid.publicKey) {
        await sub.unsubscribe();
        sub = null;
      }
    }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deB64url(vapid.publicKey) });
    const j = sub.toJSON();
    await Cloud.guardarSub(idPush(), {
      persona: estat.jo,
      endpoint: j.endpoint,
      keys: j.keys,
      dispositiu: esIOS() ? 'iPhone' : /android/i.test(navigator.userAgent) ? 'Android' : 'Navegador',
      actualitzat: new Date().toISOString(),
    });
    localStorage.setItem('jb-avisos', '1');
  }

  async function activarAvisos() {
    if (esIOS() && !instalada()) {
      return obrirFull(
        `<h2>🔔 Primer, instal·la l'app</h2>
        <p>A l'iPhone, els avisos només funcionen si J & B està a la pantalla d'inici:</p>
        <ol class="passos"><li>Obre aquesta pàgina amb <b>Safari</b>.</li><li>Prem el botó <b>Compartir</b> (el quadrat amb la fletxa).</li><li>Tria <b>Afegeix a la pantalla d'inici</b>.</li><li>Obre J & B des de la icona nova i torna a prémer «Activa els avisos».</li></ol>
        <div class="peu"><button class="boto gris" data-tanca>D'acord</button></div>`
      );
    }
    if (!pushPossible()) return toast('Aquest navegador no permet avisos', 'Prova amb Chrome (Android) o Safari (iPhone)');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return toast('Avisos no permesos', 'Els pots activar als ajustos del mòbil');
    try {
      await subscriure();
      toast('🔔 Avisos activats', `T'avisarem quan ${NOMS[altra(estat.jo)]} apunti alguna cosa`);
    } catch (e) {
      console.warn(e);
      toast("No s'han pogut activar els avisos", Cloud.missatgeError(e));
    }
    pintarAjustos();
  }

  async function desactivarAvisos() {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) await sub.unsubscribe();
      await Cloud.treureSub(idPush());
    } catch (_) {}
    localStorage.removeItem('jb-avisos');
    toast('🔕 Avisos desactivats en aquest mòbil');
    pintarAjustos();
  }

  // En obrir l'app: si tenia els avisos activats, revisar que la subscripció segueix guardada
  async function revisarSubscripcio() {
    if (!pushPossible() || localStorage.getItem('jb-avisos') !== '1' || Notification.permission !== 'granted') return;
    try {
      await subscriure();
    } catch (e) {
      console.warn('Avisos', e);
    }
  }

  function fullAjustos() {
    obrirFull('<div id="ajustos"></div>');
    full.dataset.ajustos = '1';
    pintarAjustos();
  }

  function pintarAjustos() {
    const cont = $('#ajustos');
    if (!cont) return;
    const jo = estat.jo;
    const altre = altra(jo);
    const actius = localStorage.getItem('jb-avisos') === '1' && pushPossible() && Notification.permission === 'granted';
    const subs = Object.values((estat.push && estat.push.subs) || {});
    const subsAltre = subs.filter((x) => x.persona === altre).length;
    const sv = estat.push && estat.push.servidor;
    const fa = sv && sv.revisat ? (Date.now() - new Date(sv.revisat).getTime()) / 60000 : null;
    const robot = estat.parella && estat.parella.robot;
    let servidor;
    const dispar = estat.push && estat.push.dispar;
    const quanFa = (m) => (m < 60 ? `fa ${Math.max(1, Math.round(m))} min` : m < 1440 ? `fa ${Math.round(m / 60)} h` : `fa ${Math.round(m / 1440)} dies`);
    if (fa != null && (fa < 60 || dispar))
      servidor = `<p class="estat-ok">✅ Funcionant</p><p class="suau">Última revisió: ${quanFa(fa)}.<br>${esc(sv.resultat || '')}</p>`;
    else if (fa != null)
      servidor = `<p class="estat-mal">⚠️ GitHub no revisa els avisos des de fa ${fa < 1440 ? Math.round(fa / 60) + ' h' : Math.round(fa / 1440) + ' dies'}.</p><p class="suau">Comprova el secret <code>AVISOS_CLAU</code> a GitHub.</p><button class="boto buit" id="aRobot">🔑 Genera una clau nova</button>`;
    else if (robot)
      servidor = `<p class="suau">Compte d'avisos creat. Falta guardar la clau a GitHub com a secret <code>AVISOS_CLAU</code>. Quan hi sigui, aquí sortirà «✅ Funcionant» (uns minuts).</p><button class="boto buit" id="aRobot">🔑 Genera una clau nova</button>`;
    else servidor = `<p class="suau">Només cal fer-ho una vegada (Bali o Julia, des de qualsevol mòbil).</p><button class="boto ple" id="aRobot">☁️ Prepara l'enviament d'avisos</button>`;

    cont.innerHTML = `<h2>⚙️ Ajustos</h2>
      <div class="bloc"><h4>🔔 Avisos en aquest mòbil</h4>
        <p class="${actius ? 'estat-ok' : 'suau'}">${actius ? `Activats: t'avisarem quan ${NOMS[altre]} apunti una despesa, un Bizum, un apunt o una cosa al calendari.` : 'Desactivats.'}</p>
        ${actius ? '<button class="boto buit" id="aProva">📨 Envia\'m un avís de prova</button><button class="boto gris" id="aDesactiva">Desactiva els avisos</button>' : '<button class="boto ple" id="aActiva">🔔 Activa els avisos</button>'}
        <p class="suau" style="margin-top:10px">${NOMS[altre]} ${subsAltre ? `té els avisos activats (${subsAltre} ${subsAltre === 1 ? 'mòbil' : 'mòbils'}).` : 'encara no té els avisos activats.'}</p>
      </div>
      <div class="bloc"><h4>☁️ Enviament d'avisos</h4>${servidor}</div>
      <div class="bloc"><h4>⚡ Avisos a l'instant</h4>
        ${
          dispar && dispar.token
            ? `<p class="estat-ok">✅ Activats: els avisos surten en menys d'un minut.</p><p class="suau">Permís posat per ${NOMS[dispar.posatPer] || '?'}${dispar.caduca ? ' · caduca el ' + esc(D.curta(dispar.caduca)) : ''}.</p><button class="boto gris" id="aDispar">🔑 Canvia el permís de GitHub</button>`
            : `<p class="suau">Sense això, els avisos depenen de GitHub, que de vegades triga hores. Només cal fer-ho una vegada.</p><button class="boto ple" id="aDispar">⚡ Activa els avisos a l'instant</button>`
        }
      </div>
      <div class="bloc"><h4>👤 Compte</h4><p class="suau">${NOMS[jo]} · ${esc(Cloud.correuActual())}</p><button class="boto gris" id="aSortir">Surt</button></div>
      <p class="suau" style="text-align:center">J & B · versió ${esc(VERSIO)}</p>
      <div class="peu"><button class="boto gris" data-tanca>Tanca</button></div>`;
    const on = (id, f) => $(id, cont) && ($(id, cont).onclick = f);
    on('#aActiva', activarAvisos);
    on('#aDesactiva', desactivarAvisos);
    on('#aProva', () => {
      desar({}, { per: jo, titol: '🔔 Prova de J & B', cos: 'Els avisos funcionen en aquest mòbil 💗', tag: 'prova', url: './' });
      toast('📨 Avís de prova en camí', estat.push && estat.push.dispar ? 'Arribarà en menys d’un minut' : 'Pot trigar: activa els avisos a l’instant');
    });
    on('#aSortir', () => {
      tancarFull();
      Cloud.sortir();
    });
    on('#aRobot', prepararServidor);
    on('#aDispar', fullDispar);
  }

  // Permís de GitHub per posar en marxa els avisos a l'instant
  function fullDispar() {
    const fa1any = D.sumaDies(avui(), 365);
    obrirFull(
      `<h2>⚡ Avisos a l'instant</h2>
      <p>Cal un permís de GitHub que només serveix per posar en marxa els avisos de J & B. Es fa una sola vegada:</p>
      <ol class="passos">
        <li>Prem <b>Obre GitHub</b> (entra amb el teu compte si t'ho demana).</li>
        <li><b>Token name</b>: <code>J&amp;B avisos</code></li>
        <li><b>Expiration</b>: tria la data més llunyana que et deixi (o <i>No expiration</i>).</li>
        <li><b>Repository access</b>: <i>Only select repositories</i> → tria <b>jb</b>.</li>
        <li><b>Permissions</b> → <b>Repository permissions</b> → <b>Actions</b>: <i>Read and write</i>.</li>
        <li>Prem el botó verd <b>Generate token</b> i copia el codi (comença per <code>github_pat_</code>).</li>
        <li>Torna aquí, enganxa'l a sota i prem <b>Desa</b>.</li>
      </ol>
      <a class="boto buit" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">🌐 Obre GitHub</a>
      <div class="camp" style="margin-top:14px"><label class="k" for="dToken">Permís (token)</label><input id="dToken" class="entrada" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…" /></div>
      <div class="camp"><label class="k" for="dCaduca">Quan caduca? (per avisar-vos abans)</label><input id="dCaduca" class="entrada" type="date" value="${fa1any}" /></div>
      <div class="error" id="dErr"></div>
      <div class="peu"><button class="boto ple" id="dDesa">Desa</button><button class="boto gris" data-tanca>Cancel·la</button></div>`,
      (r) => {
        $('#dDesa', r).onclick = async () => {
          const token = $('#dToken', r).value.trim();
          if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(token)) return ($('#dErr', r).textContent = 'Aquest codi no sembla un permís de GitHub (ha de començar per github_pat_).');
          $('#dDesa', r).disabled = true;
          $('#dErr', r).textContent = 'Provant el permís…';
          let ok = false, estatHttp = 0;
          try {
            const resp = await fetch(URL_DISPAR, { method: 'POST', headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'main' }) });
            ok = resp.status === 204 || resp.ok;
            estatHttp = resp.status;
          } catch (_) {}
          $('#dDesa', r).disabled = false;
          if (!ok)
            return ($('#dErr', r).textContent =
              estatHttp === 403 || estatHttp === 404
                ? 'GitHub diu que aquest permís no pot posar en marxa els avisos. Revisa que tingui el repositori jb i «Actions: Read and write».'
                : estatHttp === 401 ? 'GitHub no reconeix aquest permís. Copia\'l sencer i torna-ho a provar.' : 'No s\'ha pogut provar (sense connexió?).');
          await Cloud.guardarDispar({ token, posatPer: estat.jo, caduca: $('#dCaduca', r).value || null, quan: new Date().toISOString() });
          tancarFull();
          toast('⚡ Avisos a l\'instant activats', 'Ara arribaran en menys d\'un minut');
        };
      }
    );
  }

  async function prepararServidor() {
    let clau;
    try {
      clau = await Cloud.crearCompteAvisos();
    } catch (e) {
      return toast("No s'ha pogut preparar", Cloud.missatgeError(e));
    }
    obrirFull(
      `<h2>☁️ Últim pas: guardar la clau a GitHub</h2>
      <p>Així GitHub podrà enviar els avisos als vostres mòbils, encara que l'app estigui tancada.</p>
      <ol class="passos"><li>Prem <b>Copia la clau</b>.</li><li>Prem <b>Obre GitHub</b> (entra amb el teu compte de GitHub si t'ho demana).</li>
        <li>A <b>Name</b> escriu: <code>AVISOS_CLAU</code></li><li>A <b>Secret</b> enganxa la clau.</li><li>Prem el botó verd <b>Add secret</b>.</li></ol>
      <div class="camp"><input id="clau" class="entrada" readonly value="${esc(clau)}" /></div>
      <p class="suau">Aquesta clau només es mostra ara. Si la perds, torna a Ajustos i genera'n una altra.</p>
      <div class="peu"><button class="boto buit" id="cCopia">📋 Copia la clau</button><a class="boto ple" href="${URL_SECRET_GITHUB}" target="_blank" rel="noopener">🌐 Obre GitHub</a><button class="boto gris" data-tanca>Fet</button></div>`,
      (r) => {
        $('#cCopia', r).onclick = async () => {
          const i = $('#clau', r);
          i.select();
          try {
            await navigator.clipboard.writeText(i.value);
          } catch (_) {
            document.execCommand('copy');
          }
          toast('📋 Clau copiada');
        };
      }
    );
  }

  // ---------- Service worker (funciona sense connexió i s'actualitza sol) ----------
  function registrarSW() {
    if (!('serviceWorker' in navigator) || Cloud.EMU) return;
    const teniaControl = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW', e));
    let recarregat = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!teniaControl || recarregat) return;
      recarregat = true;
      location.reload();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') navigator.serviceWorker.getRegistration().then((r) => r && r.update());
    });
  }

  window.JB = { estat, pintar, generarVapid }; // per a proves
  inici();
})();
