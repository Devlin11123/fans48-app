import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

// =========================================
// KONFIGURASI PROYEK FIREBASE ANDA
// =========================================
const firebaseConfig = {
  apiKey: "AIzaSyCEZEv9CKBLXgNcDSlpD4wjDMomzlIlCYc",
  authDomain: "fans-48-project.firebaseapp.com",
  databaseURL: "https://fans-48-project-default-rtdb.firebaseio.com",
  projectId: "fans-48-project",
  storageBucket: "fans-48-project.firebasestorage.app",
  messagingSenderId: "947248601631",
  appId: "1:947248601631:web:9d846644ee439cbd8fd32a",
  measurementId: "G-519WHGEDS9"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
