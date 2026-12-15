// Envia els avisos (notificacions) als mòbils de Bali i Julia.
// L'executa GitHub cada 5 minuts (.github/workflows/avisos.yml), sense cap ordinador encès:
//  1. Entra a Firebase amb el compte d'avisos (secret AVISOS_CLAU = "correu contrasenya", el dona l'app a Ajustos).
//  2. Envia cada avís de la cua (avisos/) al mòbil de la persona que toca i l'esborra.
//  3. Recordatoris del calendari (i dels apunts amb data): el dia abans al vespre (a partir de les 20 h)
//     i el mateix dia al matí (a partir de les 8 h), a tots dos.
// L'app també posa en marxa aquest procés a l'instant quan apunteu alguna cosa (vegeu src/app.js → dispararAvisos).
//  4. El dia 1 de cada mes envia a tots dos el resum del mes anterior.
// Amb AVIS_PROVA=1 envia només un avís de prova a tots els mòbils.
const path = require('path');
const fs = require('fs');
const webpush = require('web-push');
const { initializeApp } = require('firebase/app');
const { getAuth, signInWithEmailAndPassword, connectAuthEmulator } = require('firebase/auth');
const {
  initializeFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, collection, updateDoc, deleteDoc, deleteField, terminate,
} = require('firebase/firestore');
const C = require('../src/calculs');
const D = require('../src/dates');

const [ROBOT, CONTRASENYA] = String(process.env.AVISOS_CLAU || '').trim().split(/\s+/);
const PROVA = process.env.AVIS_PROVA === '1';
const ZONA = 'Europe/Madrid';

function configFirebase() {
  if (process.env.JB_EMULADOR) return { apiKey: 'demo-key', authDomain: 'demo-jb.firebaseapp.com', projectId: 'demo-jb' };
  const window = {};
  new Function('window', fs.readFileSync(path.join(__dirname, '..', 'src', 'firebase-config.js'), 'utf8'))(window);
  return window.FIREBASE_CONFIG;
}

function araEspanya() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(process.env.JB_ARA ? new Date(process.env.JB_ARA) : new Date())
      .map((x) => [x.type, x.value])
  );
  return { avui: `${p.year}-${p.month}-${p.day}`, dia: +p.day, hora: +p.hour };
}

async function main() {
  if (!ROBOT || !CONTRASENYA) {
    console.log("Falta el secret AVISOS_CLAU a GitHub: els avisos estan desactivats. Prepara'ls a l'app: ⚙️ Ajustos → Enviament d'avisos.");
    return;
  }
  const config = configFirebase();
  if (!config) throw new Error('Falta la configuració de Firebase a src/firebase-config.js');
  const app = initializeApp(config);
  const auth = getAuth(app);
  const db = initializeFirestore(app, {});
  if (process.env.JB_EMULADOR) {
    const [host, pAuth, pFs] = process.env.JB_EMULADOR.split(':');
    connectAuthEmulator(auth, `http://${host}:${pAuth}`, { disableWarnings: true });
    connectFirestoreEmulator(db, host, Number(pFs));
  }
  await signInWithEmailAndPassword(auth, ROBOT, CONTRASENYA);
  const refPush = doc(db, 'config', 'push');
  try {
    const dades = (await getDoc(refPush)).data() || {};
    const subs = { ...(dades.subs || {}) };
    const informe = [];
    const acabar = async (msg) => {
      console.log(msg);
      await updateDoc(refPush, { servidor: { revisat: new Date().toISOString(), resultat: msg } }).catch((e) => console.log('No es pot desar l’estat:', e.message));
    };
    if (!dades.vapid) return acabar('Encara cap mòbil ha activat els avisos.');
    webpush.setVapidDetails('https://josepmartinez05-web.github.io/jb/', dades.vapid.publicKey, dades.vapid.privateKey);

    const caducades = new Set();
    async function enviar(persones, avis) {
      let ok = 0;
      for (const [id, sub] of Object.entries(subs)) {
        if (caducades.has(id) || !persones.includes(sub.persona)) continue;
        try {
          await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(avis), { TTL: 24 * 3600, urgency: 'high' });
          ok++;
        } catch (e) {
          if (e.statusCode === 404 || e.statusCode === 410) caducades.add(id);
          else console.log(`Error enviant a ${sub.persona} (${sub.dispositiu || id}): ${e.statusCode || ''} ${e.body || e.message}`);
        }
      }
      return ok;
    }

    if (PROVA) {
      const n = await enviar(C.PERSONES, { titol: '🔔 Prova de J & B', cos: 'Els avisos funcionen en aquest mòbil 💗', tag: 'prova', url: './' });
      informe.push(`Prova enviada a ${n} mòbil(s)`);
    } else {
      // Cua d'avisos
      const cua = await getDocs(collection(db, 'avisos'));
      let enviats = 0;
      // Número per a la icona de l'app de cada persona (només es calcula si hi ha avisos per enviar)
      let insignies = {};
      if (cua.size) {
        const movs = (await getDocs(collection(db, 'moviments'))).docs.map((d) => d.data());
        const agenda = (await getDocs(collection(db, 'agenda'))).docs.map((d) => d.data());
        for (const p of C.PERSONES) insignies[p] = C.pendents(movs, agenda, p);
      }
      const massaVell = Date.now() - 12 * 3600 * 1000;
      for (const d of cua.docs) {
        const a = d.data();
        const quan = a.creat && a.creat.toMillis ? a.creat.toMillis() : Date.now();
        // Un avís de fa més de 12 hores ja no té sentit: s'esborra sense enviar-lo
        if (C.PERSONES.includes(a.per) && quan > massaVell) enviats += await enviar([a.per], { titol: a.titol, cos: a.cos, tag: a.tag, url: a.url, insignia: insignies[a.per] });
        await deleteDoc(d.ref);
      }
      informe.push(`${cua.size} avís(os) a la cua, ${enviats} entregat(s)`);

      const t = araEspanya();
      // Recordatoris: el mateix dia al matí (des de les 8 h) i el dia abans al vespre (des de les 20 h)
      const recordatoris = [
        { quan: t.hora >= 8 && dades.avisDia !== t.avui, dia: t.avui, camp: 'avisDia', titol: (n) => `☀️ Avui teniu ${n === 1 ? 'una cosa' : n + ' coses'}`, tag: 'avui' },
        { quan: t.hora >= 20 && dades.avisDema !== t.avui, dia: D.sumaDies(t.avui, 1), camp: 'avisDema', titol: (n) => `🔔 Demà teniu ${n === 1 ? 'una cosa' : n + ' coses'}`, tag: 'dema' },
      ].filter((r) => r.quan);
      if (recordatoris.length) {
        const agenda = (await getDocs(collection(db, 'agenda'))).docs.map((d) => d.data());
        for (const r of recordatoris) {
          const coses = agenda.filter((a) => a.data === r.dia && !(a.tipus === 'apunt' && a.fet));
          if (coses.length) {
            const text = coses.map((a) => (a.tipus === 'event' ? '📅 ' : '📝 ') + a.text + (a.dataFi ? ` (fins ${D.curta(a.dataFi)})` : '')).join(' · ');
            const n = await enviar(C.PERSONES, { titol: r.titol(coses.length), cos: text.slice(0, 250), tag: r.tag, url: `./?tab=calendari&dia=${r.dia}` });
            informe.push(`Recordatori ${r.tag === 'avui' ? "d'avui" : 'de demà'} (${coses.length}) enviat a ${n} mòbil(s)`);
          }
          await updateDoc(refPush, { [r.camp]: t.avui });
        }
      }
      // Resum del mes anterior, el dia 1 a partir de les 10 h
      const mesPassat = C.mesAnterior(t.avui.slice(0, 7));
      if (t.dia === 1 && t.hora >= 10 && dades.resumEnviat !== mesPassat) {
        const movs = (await getDocs(collection(db, 'moviments'))).docs.map((d) => d.data());
        const r = C.resumMes(movs, mesPassat);
        if (r.despeses) {
          const cats = r.categories.slice(0, 4).map((c) => `${c.icona} ${C.euros(c.import)}`).join(' · ');
          const n = await enviar(C.PERSONES, { titol: `📊 Resum de ${r.nom.split(' ')[0]}`, cos: `Total ${C.euros(r.total)} · ${cats}`, tag: 'resum', url: `./?mes=${mesPassat}` });
          informe.push(`Resum de ${r.nom} enviat a ${n} mòbil(s)`);
        }
        await updateDoc(refPush, { resumEnviat: mesPassat });
      }
    }
    if (caducades.size) {
      await updateDoc(refPush, Object.fromEntries([...caducades].map((id) => ['subs.' + id, deleteField()])));
      informe.push(`${caducades.size} mòbil(s) ja no reben avisos i s'han tret`);
    }
    await acabar(informe.join('. '));
  } finally {
    await terminate(db);
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error('Error:', e.message || e);
    process.exit(1);
  });
