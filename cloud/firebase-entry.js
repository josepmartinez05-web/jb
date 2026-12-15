// Punt d'entrada per empaquetar Firebase en un sol fitxer (src/vendor/firebase.js).
// Regenerar amb: npm run build:firebase
export { initializeApp } from 'firebase/app';
export {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail,
  createUserWithEmailAndPassword, connectAuthEmulator, setPersistence, browserLocalPersistence, inMemoryPersistence,
} from 'firebase/auth';
export {
  initializeFirestore, persistentLocalCache, persistentSingleTabManager, memoryLocalCache,
  connectFirestoreEmulator, collection, doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, onSnapshot,
  writeBatch, serverTimestamp, deleteField, runTransaction, query, orderBy,
} from 'firebase/firestore';
