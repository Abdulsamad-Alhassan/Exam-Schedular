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

const APP_ID = "finals-command-center";

const app = initializeApp(FIREBASE_CONFIG);
export const auth = getAuth(app);
export const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();

function getUserDocRef(uid) {
  return doc(db, "artifacts", APP_ID, "users", uid, "scheduler", "state");
}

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
  const snap = await getDoc(getUserDocRef(uid));
  return snap.exists() ? snap.data() : null;
}

export async function saveCloudState(uid, stateObj) {
  await setDoc(getUserDocRef(uid), { ...stateObj, updatedAt: Date.now() });
}
