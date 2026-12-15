// Connexió amb Firebase (comptes + dades compartides entre Bali i Julia).
// Estructura a Firestore:
//   config/parella  = { bali: correu, julia: correu, robot: correu del compte d'avisos }
//   config/push     = { vapid: {publicKey, privateKey}, subs: { id: {persona, endpoint, keys, dispositiu} }, servidor, resumEnviat }
//   moviments/{id}  = despesa { tipus:'despesa', concepte, import (cèntims), pagador, percentBali, categoria, data, creat, creatPer }
//                     pagament { tipus:'pagament', import, de, a, estat:'pendent'|'confirmat'|'rebutjat', data, creat, creatPer }
//   agenda/{id}     = apunt { tipus:'apunt', text, data? (AAAA-MM-DD), fet, fetPer, creatPer, creat }
//                     event { tipus:'event', text, data, dataFi?, creatPer, creat }  ← calendari
//   avisos/{id}     = { per: 'bali'|'julia', titol, cos, tag, url, creat }  ← GitHub els envia al mòbil i els esborra
(function () {
  'use strict';
  const params = new URLSearchParams(location.search);
  // Només per a proves amb l'emulador de Firebase: ?emu=localhost:9099:8080
  const EMU = params.get('emu');
  const config = EMU ? { apiKey: 'demo-key', authDomain: 'demo-jb.firebaseapp.com', projectId: 'demo-jb' } : window.FIREBASE_CONFIG;

  let app, auth, db;
  const configurat = () => !!(config && config.apiKey);

  function init() {
    if (!configurat()) return false;
    app = FB.initializeApp(config);
    auth = FB.getAuth(app);
    let cache;
    try {
      cache = EMU ? FB.memoryLocalCache() : FB.persistentLocalCache({ tabManager: FB.persistentSingleTabManager() });
    } catch (_) {
      cache = FB.memoryLocalCache();
    }
    db = FB.initializeFirestore(app, { localCache: cache });
    if (EMU) {
      const [host, pAuth, pFs] = EMU.split(':');
      FB.connectAuthEmulator(auth, `http://${host}:${pAuth}`, { disableWarnings: true });
      FB.connectFirestoreEmulator(db, host, Number(pFs));
    }
    return true;
  }

  const refParella = () => FB.doc(db, 'config', 'parella');
  const refPush = () => FB.doc(db, 'config', 'push');
  const colMov = () => FB.collection(db, 'moviments');
  const colAvisos = () => FB.collection(db, 'avisos');
  const colAgenda = () => FB.collection(db, 'agenda');
  const correuActual = () => ((auth && auth.currentUser && auth.currentUser.email) || '').toLowerCase();

  // ---------- Comptes ----------
  const onAuth = (cb) => FB.onAuthStateChanged(auth, cb);
  const entrar = (email, pw) => FB.signInWithEmailAndPassword(auth, email.trim(), pw);
  const crearCompte = (email, pw) => FB.createUserWithEmailAndPassword(auth, email.trim(), pw);
  const sortir = () => FB.signOut(auth);
  const recuperar = (email) => FB.sendPasswordResetEmail(auth, email.trim());

  function missatgeError(e) {
    const c = (e && e.code) || '';
    const m = {
      'auth/invalid-email': 'El correu no és vàlid.',
      'auth/missing-password': 'Escriu la contrasenya.',
      'auth/weak-password': 'La contrasenya ha de tenir almenys 6 caràcters.',
      'auth/email-already-in-use': 'Ja hi ha un compte amb aquest correu. Prem «Entra».',
      'auth/invalid-credential': 'Correu o contrasenya incorrectes.',
      'auth/wrong-password': 'Contrasenya incorrecta.',
      'auth/user-not-found': 'No hi ha cap compte amb aquest correu. Prem «Crea el compte».',
      'auth/too-many-requests': 'Massa intents. Espera una mica i torna-ho a provar.',
      'auth/network-request-failed': 'No hi ha connexió a internet.',
      'permission-denied': 'No tens permís per fer això.',
      unavailable: 'No hi ha connexió a internet. Es guardarà quan en tornis a tenir.',
    };
    return m[c] || (e && e.message) || String(e);
  }

  // ---------- Parella (qui és qui) ----------
  const escoltarParella = (cb, err) => FB.onSnapshot(refParella(), (s) => cb(s.exists() ? s.data() : null), err);

  // "Sóc Bali" / "Sóc Julia": ocupa el lloc si està lliure
  function reclamar(persona) {
    const jo = correuActual();
    return FB.runTransaction(db, async (t) => {
      const s = await t.get(refParella());
      if (!s.exists()) {
        t.set(refParella(), { bali: persona === 'bali' ? jo : null, julia: persona === 'julia' ? jo : null, robot: null });
        return;
      }
      const d = s.data();
      if (d[persona] && d[persona] !== jo) throw new Error(`${persona === 'bali' ? 'Bali' : 'Julia'} ja té compte.`);
      t.update(refParella(), { [persona]: jo });
    });
  }

  // ---------- Moviments ----------
  function escoltarMoviments(cb, err) {
    return FB.onSnapshot(
      colMov(),
      { includeMetadataChanges: false },
      (s) => {
        const llista = s.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }), _pendent: d.metadata.hasPendingWrites }));
        const nous = s.docChanges().filter((c) => c.type === 'added').map((c) => ({ id: c.doc.id, ...c.doc.data({ serverTimestamps: 'estimate' }) }));
        cb(llista, nous, s.metadata.fromCache);
      },
      err
    );
  }

  function escoltarAgenda(cb, err) {
    return FB.onSnapshot(
      colAgenda(),
      (s) => {
        const llista = s.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }), _pendent: d.metadata.hasPendingWrites }));
        const nous = s.docChanges().filter((c) => c.type === 'added').map((c) => ({ id: c.doc.id, ...c.doc.data({ serverTimestamps: 'estimate' }) }));
        cb(llista, nous, s.metadata.fromCache);
      },
      err
    );
  }

  // Guarda un canvi i, a la vegada, deixa l'avís per a l'altra persona (tot junt o res).
  // operacio.col = 'moviments' (per defecte) o 'agenda'. operacio.ids = diversos documents a esborrar.
  function escriure(operacio, avis) {
    const b = FB.writeBatch(db);
    const col = operacio.col || 'moviments';
    let id = null;
    if (operacio.tipus === 'nou') {
      const r = FB.doc(FB.collection(db, col));
      id = r.id;
      b.set(r, { ...operacio.dades, creat: FB.serverTimestamp() });
    } else if (operacio.tipus === 'canvi') {
      id = operacio.id;
      b.update(FB.doc(db, col, operacio.id), { ...operacio.dades, modificat: FB.serverTimestamp() });
    } else if (operacio.tipus === 'esborrar') {
      for (const x of operacio.ids || [operacio.id]) b.delete(FB.doc(db, col, x));
      id = operacio.id;
    }
    if (avis) b.set(FB.doc(colAvisos()), { ...avis, creat: FB.serverTimestamp() });
    // Amb mala connexió, Firebase ho guarda al mòbil i ho envia després: no cal esperar
    const p = b.commit();
    return { id, fet: p };
  }

  // ---------- Avisos (notificacions) ----------
  const escoltarPush = (cb) => FB.onSnapshot(refPush(), (s) => cb(s.exists() ? s.data() : {}), () => cb({}));
  async function prepararVapid(generar) {
    return FB.runTransaction(db, async (t) => {
      const s = await t.get(refPush());
      const d = s.exists() ? s.data() : {};
      if (d.vapid && d.vapid.publicKey) return d.vapid;
      const vapid = await generar();
      if (s.exists()) t.update(refPush(), { vapid });
      else t.set(refPush(), { vapid, subs: {} });
      return vapid;
    });
  }
  const guardarSub = (id, sub) => FB.setDoc(refPush(), { subs: { [id]: sub } }, { merge: true });
  const guardarDispar = (dispar) => FB.setDoc(refPush(), { dispar }, { merge: true });
  const treureSub = (id) => FB.updateDoc(refPush(), { ['subs.' + id]: FB.deleteField() });

  // Compte d'avisos per a GitHub: es crea sense tancar la sessió actual (app secundària)
  async function crearCompteAvisos() {
    const pw = Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 56]).join('');
    const sec = FB.initializeApp(config, 'avisos-' + Date.now());
    const a2 = FB.getAuth(sec);
    if (EMU) {
      const [host, pAuth] = EMU.split(':');
      FB.connectAuthEmulator(a2, `http://${host}:${pAuth}`, { disableWarnings: true });
    }
    await FB.setPersistence(a2, FB.inMemoryPersistence);
    const domini = (config.authDomain || 'jb.app').toLowerCase();
    let correu = null;
    for (let n = 0; n < 5 && !correu; n++) {
      const em = `avisos-${Date.now().toString(36)}${n || ''}@${domini}`;
      try {
        await FB.createUserWithEmailAndPassword(a2, em, pw);
        correu = em;
      } catch (e) {
        if ((e && e.code) !== 'auth/email-already-in-use') throw e;
      }
    }
    try {
      await FB.signOut(a2);
    } catch (_) {}
    if (!correu) throw new Error("No s'ha pogut crear el compte d'avisos.");
    await FB.updateDoc(refParella(), { robot: correu });
    return correu + ' ' + pw;
  }

  window.Cloud = {
    configurat, init, onAuth, entrar, crearCompte, sortir, recuperar, missatgeError, correuActual,
    escoltarParella, reclamar, escoltarMoviments, escoltarAgenda, escriure, escoltarPush, prepararVapid, guardarSub, treureSub, guardarDispar,
    crearCompteAvisos, EMU,
  };
})();
