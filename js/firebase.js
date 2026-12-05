import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

// =========================================
// KONFIGURASI PROYEK FIREBASE ANDA
// =========================================
const firebaseConfig = {
  apiKey: "AIzaSyAnqW79drGUG_0jfqJaXOqy0uxPzoZJz-M",
  authDomain: "fans48-app.firebaseapp.com",
  projectId: "fans48-app",
  storageBucket: "fans48-app.firebasestorage.app",
  messagingSenderId: "44407114480",
  appId: "1:44407114480:web:1ec3875a60c53d68455035",
  measurementId: "G-K6TG962WQ6"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
