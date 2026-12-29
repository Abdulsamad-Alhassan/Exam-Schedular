import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyB9bYeC3jLBeee-Uv2YrD00TmuwgwTZZN8",
  authDomain: "exam-schedular-c186c.firebaseapp.com",
  projectId: "exam-schedular-c186c",
  storageBucket: "exam-schedular-c186c.firebasestorage.app",
  messagingSenderId: "574786691702",
  appId: "1:574786691702:web:36ef732a09cf09821a3557"
};

const app = initializeApp(FIREBASE_CONFIG);
export const auth = getAuth(app);
export const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();

export function listenToAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signInWithEmail(email, password) {
  return signInWithEmailAndPassword(auth, email, password);
}

export async function signUpWithEmail(email, password) {
  return createUserWithEmailAndPassword(auth, email, password);
}

export async function signOutUser() {
  return signOut(auth);
}

export async function loadCloudState(uid) {
  const ref = doc(db, "users", uid, "scheduler", "state");
  const snap = await getDoc(ref);
  return snap.exists() ? snap.data() : null;
}

export async function saveCloudState(uid, stateObj) {
  const ref = doc(db, "users", uid, "scheduler", "state");
  await setDoc(ref, { ...stateObj, updatedAt: Date.now() });
}
