import { 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { 
  doc, 
  getDoc, 
  setDoc, 
  updateDoc, 
  collection, 
  onSnapshot, 
  addDoc, 
  deleteDoc, 
  query, 
  orderBy, 
  serverTimestamp,
  arrayUnion
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

import { auth, db } from "./firebase.js";
import { members } from "./members.js";

// State Aplikasi
let currentUserData = null;
let firebaseUser = null;
let theaterList = [];
let redeemCodes = [];
let usersList = [];
let currentPage = "home";
let activeChatUnsubscribe = null;
let activeShowId = null;
let activeMemberFilter = "All";
let activeGenerationFilter = "All";
let activeTeamFilter = "All";
let selectedTopupAmount = 0;
let hlsInstance = null;

let settings = JSON.parse(localStorage.getItem("fans48_settings")) || {
  theme: "dark",
  fontColor: "#f1f1f1"
};

let authModal;
let playerModal;

document.addEventListener("DOMContentLoaded", () => {
  authModal = new bootstrap.Modal(document.getElementById("authModal"));
  playerModal = new bootstrap.Modal(document.getElementById("playerModal"));

  applySettings();
  // window.renderPage("home"); udah dihapus dari sini, biar gak balapan sama Firebase!
  updateAuthUI();

  try {
    initRealtimeListeners();
  } catch (e) {
    console.error("Firebase Listener Error:", e);
  }

  onAuthStateChanged(auth, async (user) => {
    firebaseUser = user;
    if (user) {
      try {
        await fetchUserData(user.uid);
      } catch (e) {
        console.error("Fetch User Error:", e);
      }
    } else {
      currentUserData = null;
    }
    updateAuthUI();
    
    // Halaman bakal dirender di sini, setelah status login bener-bener selesai dicek
    window.renderPage(currentPage);
  });
});

async function fetchUserData(uid) {
  try {
    const userDocRef = doc(db, "users", uid);
    const userSnap = await getDoc(userDocRef);
    
    if (userSnap.exists()) {
      currentUserData = { uid, ...userSnap.data() };
    } else {
      // Jika akun terdaftar di Auth tapi belum punya data di Firestore, tolak!
      toast("Data akun tidak ditemukan di database!", "error");
      await signOut(auth);
      currentUserData = null;
    }
  } catch (err) {
    console.error("Fetch User Data Error:", err);
    currentUserData = null;
  }
}

function initRealtimeListeners() {
  onSnapshot(collection(db, "theater"), (snapshot) => {
    theaterList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    if (currentPage === "theater" || currentPage === "admin") {
      window.renderPage(currentPage);
    }
  });

  onSnapshot(collection(db, "redeemCodes"), (snapshot) => {
    redeemCodes = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    if (currentPage === "topup" || currentPage === "admin") {
      window.renderPage(currentPage);
    }
  });

  onSnapshot(collection(db, "users"), (snapshot) => {
    usersList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    if (currentPage === "admin") {
      window.renderPage(currentPage);
    }
    if (firebaseUser) {
      const found = usersList.find(u => u.id === firebaseUser.uid);
      if (found) {
        currentUserData = found;
        updateAuthUI();
      }
    }
  });
}

// Exposed Global Window Methods
window.openAuth = function() {
  window.toggleAuth("login");
  const modalEl = document.getElementById("authModal");
  const modalObj = bootstrap.Modal.getInstance(modalEl) || new bootstrap.Modal(modalEl);
  modalObj.show();
};

window.toggleAuth = function(type) {
  const login = document.getElementById("loginForm");
  const register = document.getElementById("registerForm");
  const title = document.getElementById("authTitle");

  if (type === "register") {
    login.classList.add("d-none");
    register.classList.remove("d-none");
    title.innerHTML = '<i class="fa-solid fa-user-plus text-warning me-2"></i>Daftar Akun';
  } else {
    register.classList.add("d-none");
    login.classList.remove("d-none");
    title.innerHTML = '<i class="fa-solid fa-right-to-bracket text-danger me-2"></i>Login Akun';
  }
};

// Form Submit Login/Register Handler
document.addEventListener("submit", async (e) => {
  if (e.target && e.target.id === "loginForm") {
    e.preventDefault();
    const email = document.getElementById("loginEmail").value.trim();
    const pass = document.getElementById("loginPassword").value;
    try {
      await signInWithEmailAndPassword(auth, email, pass);
      toast("Berhasil masuk!", "success");
      authModal.hide();
    } catch (err) {
      toast("Gagal masuk: " + err.message, "error");
    }
 } else if (e.target && e.target.id === "registerForm") {
    e.preventDefault();
    const name = document.getElementById("regName").value.trim();
    let username = document.getElementById("regUsername").value.trim();
    if (!username.startsWith("@")) username = "@" + username;
    const email = document.getElementById("regEmail").value.trim();
    const pass = document.getElementById("regPassword").value;

    try {
      // 1. Buat akun di Firebase Authentication
      const userCred = await createUserWithEmailAndPassword(auth, email, pass);
      const uid = userCred.user.uid;

      // 2. SIMPAN DATA PROFIL KE FIRESTORE COLLECTION 'users'
      await setDoc(doc(db, "users", uid), {
        name: name,
        username: username,
        email: email,
        role: "pelanggan",
        cash: 0,
        unlockedShows: [],
        bio: "Halo JKT48 Fans!",
        avatar: "",
        bgImage: "",
        topOshis: ["", "", "", "", ""]
      });

      toast("Akun berhasil dibuat dan disimpan ke database!", "success");
      authModal.hide();
    } catch (err) {
      toast("Gagal daftar: " + err.message, "error");
      console.error("Register Error:", err);
    }
  }
});

window.logout = async function() {
  try {
    await signOut(auth);
    currentUserData = null;
    updateAuthUI();
    window.renderPage("home");
    toast("Berhasil keluar", "success");
  } catch (error) {
    toast("Gagal keluar: " + error.message, "error");
  }
};

function updateAuthUI() {
  const area = document.getElementById("userArea");
  const adminNav = document.getElementById("nav-admin-item");

  if (currentUserData && (currentUserData.role === "superadmin" || currentUserData.role === "admin")) {
    adminNav.classList.remove("d-none");
  } else {
    adminNav.classList.add("d-none");
  }

  if (!currentUserData) {
    area.innerHTML = `
    <button class="btn btn-outline-light fw-bold" onclick="window.openAuth()">
      <i class="fa-solid fa-right-to-bracket me-1"></i> Masuk / Daftar
    </button>`;
    return;
  }

  area.innerHTML = `
  <div class="cash-badge" onclick="window.renderPage('topup')">
    <i class="fa-solid fa-coins me-1"></i>
    ${currentUserData.cash.toLocaleString()} Cash
  </div>

  <div class="dropdown">
    <button class="btn btn-dark border-secondary dropdown-toggle" data-bs-toggle="dropdown">
      <i class="fa-solid fa-user-circle text-danger me-1"></i>
      ${escapeHTML(currentUserData.name)}
    </button>

    <ul class="dropdown-menu dropdown-menu-dark dropdown-menu-end">
      <li><span class="dropdown-item-text text-muted">${escapeHTML(currentUserData.username)}</span></li>
      <li><hr class="dropdown-divider"></li>
      <li><a class="dropdown-item" href="#" onclick="window.renderPage('profile')"><i class="fa-solid fa-id-card me-2"></i>Profil Saya</a></li>
      <li><a class="dropdown-item" href="#" onclick="window.renderPage('settings')"><i class="fa-solid fa-gear me-2"></i>Settings</a></li>
      ${canAccessAdmin() ? `<li><a class="dropdown-item text-danger fw-bold" href="#" onclick="window.renderPage('admin')"><i class="fa-solid fa-user-shield me-2"></i>Admin Panel</a></li>` : ""}
      <li><a class="dropdown-item text-danger" href="#" onclick="window.logout()"><i class="fa-solid fa-right-from-bracket me-2"></i>Keluar</a></li>
    </ul>
  </div>`;
}

function canAccessAdmin() {
  return currentUserData && (currentUserData.role === "superadmin" || currentUserData.role === "admin");
}

window.renderPage = function(page) {
  currentPage = page;
  document.querySelectorAll(".nav-link").forEach(x => x.classList.remove("active"));
  const activeNav = document.getElementById("nav-" + (page === "memberLive" ? "member-live" : page));
  if (activeNav) activeNav.classList.add("active");

  const container = document.getElementById("main-content");
  container.classList.add("page-hidden");

  setTimeout(() => {
    if (page === "home") container.innerHTML = getHomeHTML();
    else if (page === "theater") container.innerHTML = getTheaterHTML();
    else if (page === "memberLive") container.innerHTML = getMemberLiveHTML();
    else if (page === "member") container.innerHTML = getMemberHTML();
    else if (page === "topup") container.innerHTML = getTopupHTML();
    else if (page === "profile") {
      if (!currentUserData) {
        toast("Silakan login terlebih dahulu!", "error");
        window.openAuth();
        return;
      }
      container.innerHTML = getProfileHTML();
    }
    else if (page === "admin") {
      if (!canAccessAdmin()) {
        toast("Akses ditolak!", "error");
        window.renderPage("home");
        return;
      }
      container.innerHTML = getAdminHTML();
    } else if (page === "settings") container.innerHTML = getSettingsHTML();

    container.classList.remove("page-hidden");
  }, 200);
};

function getHomeHTML() {
  return `
  <div class="hero-banner mb-5 text-center text-lg-start">
    <div class="row align-items-center">
      <div class="col-lg-8">
        <h1 class="display-5 fw-bold mb-3">Selamat Datang di <span class="text-danger">Fans48</span> Hub</h1>
        <p class="lead text-muted mb-4">Platform terpadu streaming theater interaktif, siaran member, serta penukaran kode promo secara real-time melalui Firebase!</p>
        <div class="d-flex gap-3 justify-content-center justify-content-lg-start">
          <button class="btn btn-danger btn-lg fw-bold px-4" onclick="window.renderPage('theater')"><i class="fa-solid fa-play me-2"></i>Nonton Theater</button>
          <button class="btn btn-outline-warning btn-lg fw-bold px-4" onclick="window.renderPage('topup')"><i class="fa-solid fa-gift me-2"></i>Kode Redeem</button>
        </div>
      </div>
      <div class="col-lg-4 d-none d-lg-block text-center fs-1 text-danger">
        <i class="fa-solid fa-heart-pulse fa-5x opacity-75"></i>
      </div>
    </div>
  </div>
  
  <div class="section-title">
    <h3 class="fw-bold"><i class="fa-solid fa-star text-warning me-2"></i>Fitur Unggulan Fans48</h3>
  </div>

  <div class="row g-4">
    <div class="col-md-6 col-lg-4">
      <div class="card p-4 feature-card">
        <div class="text-danger fs-1 mb-3"><i class="fa-solid fa-building-columns"></i></div>
        <h5 class="fw-bold">Live & Replay Theater</h5>
        <p class="text-muted small">Akses siaran theater langsung dan rekaman pertunjukan secara instan.</p>
        <button class="btn btn-sm btn-outline-danger mt-auto align-self-start fw-bold" onclick="window.renderPage('theater')">Lihat Show <i class="fa-solid fa-arrow-right ms-1"></i></button>
      </div>
    </div>
    <div class="col-md-6 col-lg-4">
      <div class="card p-4 feature-card">
        <div class="text-danger fs-1 mb-3"><i class="fa-solid fa-tower-broadcast"></i></div>
        <h5 class="fw-bold">Live Streaming Member</h5>
        <p class="text-muted small">Saksikan siaran individu para member langsung dari aplikasi.</p>
        <button class="btn btn-sm btn-outline-danger mt-auto align-self-start fw-bold" onclick="window.renderPage('memberLive')">Tonton Live <i class="fa-solid fa-arrow-right ms-1"></i></button>
      </div>
    </div>
    <div class="col-md-6 col-lg-4">
      <div class="card p-4 feature-card">
        <div class="text-warning fs-1 mb-3"><i class="fa-solid fa-coins"></i></div>
        <h5 class="fw-bold">Top Up & Kode Redeem</h5>
        <p class="text-muted small">Tambahkan saldo Cash atau klaim bonus saldo lewat voucher admin.</p>
        <button class="btn btn-sm btn-outline-warning mt-auto align-self-start fw-bold" onclick="window.renderPage('topup')">Top Up Sekarang <i class="fa-solid fa-arrow-right ms-1"></i></button>
      </div>
    </div>
  </div>`;
}

function getTheaterHTML() {
  return `
  <div class="section-title">
    <h3 class="fw-bold"><i class="fa-solid fa-building-columns text-danger me-2"></i>Live & Replay Theater</h3>
    <small class="text-muted">Bayar 1 Cash untuk membuka akses per pertunjukan.</small>
  </div>
  <div class="row g-4">
    ${theaterList.length === 0 ? '<div class="col-12 text-muted">Belum ada pertunjukan tersedia.</div>' : theaterList.map(renderTheaterCard).join("")}
  </div>`;
}

function renderTheaterCard(t) {
  const unlocked = currentUserData && currentUserData.unlockedShows && currentUserData.unlockedShows.includes(t.id);
  return `
  <div class="col-md-6">
    <div class="card p-3 h-100">
      <div class="d-flex justify-content-between mb-3">
        <span class="badge ${t.category === "live" ? "badge-live" : t.category === "upcoming" ? "bg-warning text-dark" : "bg-info text-dark"}">
          ${t.category === "live" ? "LIVE NOW" : t.category === "upcoming" ? "UPCOMING" : "REPLAY"}
        </span>
        <span class="text-muted small">${escapeHTML(t.date || "")} • ${escapeHTML(t.time || "")}</span>
      </div>
      <h4 class="fw-bold">${escapeHTML(t.setlist || "")}</h4>
      <p class="text-danger fw-bold">${escapeHTML(t.team || "")}</p>
      <div class="mt-auto pt-3 border-top border-secondary d-flex justify-content-between align-items-center">
        <span class="text-muted"><i class="fa-solid fa-eye"></i> ${escapeHTML(t.viewers || "-")}</span>
        ${t.category === "upcoming"
          ? `<button class="btn btn-secondary btn-sm" disabled><i class="fa-solid fa-clock me-1"></i> Belum Mulai</button>`
          : unlocked
          ? `<button class="btn btn-success btn-sm fw-bold" onclick="window.watchShow('${t.id}')"><i class="fa-solid fa-play me-1"></i> Putar ${t.category === 'live' ? 'Live' : 'Replay'}</button>`
          : `<button class="btn btn-danger btn-sm fw-bold" onclick="window.watchShow('${t.id}')"><i class="fa-solid fa-ticket me-1"></i> Tonton 1 Cash</button>`
        }
      </div>
    </div>
  </div>`;
}

window.watchShow = async function(id) {
  if (!currentUserData) {
    toast("Silakan login terlebih dahulu!", "error");
    window.openAuth();
    return;
  }

  const unlocked = currentUserData.unlockedShows || [];

  if (unlocked.includes(id)) {
    window.openPlayer(id, "theater");
    return;
  }

  if (currentUserData.cash < 1) {
    toast("Cash tidak mencukupi!", "error");
    window.renderPage("topup");
    return;
  }

  try {
    const newCash = currentUserData.cash - 1;
    const userRef = doc(db, "users", currentUserData.uid);

    await updateDoc(userRef, {
      cash: newCash,
      unlockedShows: arrayUnion(id)
    });

    toast("Show berhasil dibuka! Mengarahkan ke link admin...", "success");
    window.openPlayer(id, "theater");
  } catch (error) {
    toast("Gagal memproses transaksi: " + error.message, "error");
  }
};

function getAdminHTML() {
  return `
  <div class="section-title">
    <h3 class="fw-bold"><i class="fa-solid fa-user-shield text-danger me-2"></i>Admin Control Panel</h3>
  </div>

  <!-- BUAT SHOW BARU -->
  <div class="card p-4 border-danger mb-4">
    <h5 class="text-danger fw-bold mb-3"><i class="fa-solid fa-plus me-2"></i>Tambah Show Baru</h5>
    <div class="row g-3">
      <div class="col-md-3"><input id="newSetlist" class="form-control" placeholder="Nama Setlist"></div>
      <div class="col-md-3"><input id="newTeam" class="form-control" placeholder="Nama Tim"></div>
      <div class="col-md-2">
        <select id="newCategory" class="form-select">
          <option value="upcoming">UPCOMING</option>
          <option value="live">LIVE</option>
          <option value="replay">REPLAY</option>
        </select>
      </div>
      <div class="col-md-3"><input id="newEmbedUrl" class="form-control" placeholder="Embed URL YouTube / Link"></div>
      <div class="col-md-1"><button class="btn btn-danger w-100 fw-bold" onclick="window.createShow()">Simpan</button></div>
    </div>
  </div>

  <!-- KELOLA KODE REDEEM -->
  <div class="card p-4 border-success mb-4">
    <h5 class="text-success fw-bold mb-3"><i class="fa-solid fa-gift me-2"></i>Buat Kode Redeem</h5>
    <div class="row g-3 mb-3">
      <div class="col-md-4"><input id="newRedeemCode" class="form-control text-uppercase" placeholder="Kode Promo"></div>
      <div class="col-md-3"><input id="newRedeemCash" type="number" min="1" class="form-control" placeholder="Jumlah Cash"></div>
      <div class="col-md-3"><input id="newRedeemQuota" type="number" min="1" class="form-control" placeholder="Kuota"></div>
      <div class="col-md-2"><button class="btn btn-success fw-bold w-100" onclick="window.createRedeemCode()">Buat Kode</button></div>
    </div>
    <div class="table-responsive">
      <table class="table align-middle">
        <thead><tr><th>Kode</th><th>Cash</th><th>Kuota</th><th>Aksi</th></tr></thead>
        <tbody>
          ${redeemCodes.map(r => `
            <tr>
              <td class="text-warning fw-bold">${escapeHTML(r.code)}</td>
              <td>+${r.cash}</td>
              <td>${r.usedCount || 0} / ${r.quota}</td>
              <td><button class="btn btn-sm btn-outline-danger" onclick="window.deleteRedeemCode('${r.id}')"><i class="fa-solid fa-trash"></i></button></td>
            </tr>`).join("")}
        </tbody>
      </table>
    </div>
  </div>

  <!-- INJECT CASH & UPDATE ROLE -->
  <div class="row g-4 mb-4">
    <div class="col-lg-6">
      <div class="card p-4 border-warning h-100">
        <h5 class="text-warning fw-bold mb-3"><i class="fa-solid fa-coins me-2"></i>Inject Cash User</h5>
        <form onsubmit="window.injectCash(event)">
          <div class="mb-3"><input id="injectUsername" class="form-control" placeholder="@username" required></div>
          <div class="mb-3"><input id="injectAmount" type="number" min="1" class="form-control" placeholder="Jumlah Cash" required></div>
          <button class="btn btn-warning text-dark fw-bold w-100">Proses Inject</button>
        </form>
      </div>
    </div>
    <div class="col-lg-6">
      <div class="card p-4 border-danger h-100">
        <h5 class="text-danger fw-bold mb-3"><i class="fa-solid fa-user-gear me-2"></i>Ubah Role User</h5>
        <form onsubmit="window.changeRole(event)">
          <div class="mb-3"><input id="roleUsername" class="form-control" placeholder="@username" required></div>
          <div class="mb-3">
            <select id="newRole" class="form-select">
              <option value="pelanggan">Pelanggan</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <button class="btn btn-danger fw-bold w-100">Update Role</button>
        </form>
      </div>
    </div>
  </div>

  <!-- DAFTAR USERS -->
  <div class="card p-4">
    <h5 class="fw-bold mb-3"><i class="fa-solid fa-users me-2"></i>Daftar Pengguna</h5>
    <div class="table-responsive">
      <table class="table align-middle">
        <thead><tr><th>Nama</th><th>Username</th><th>Email</th><th>Cash</th><th>Role</th></tr></thead>
        <tbody>
          ${usersList.map(u => `
            <tr>
              <td>${escapeHTML(u.name || "")}</td>
              <td class="text-warning">${escapeHTML(u.username || "")}</td>
              <td>${escapeHTML(u.email || "")}</td>
              <td>${(u.cash || 0).toLocaleString()}</td>
              <td><span class="badge ${u.role === "superadmin" ? "bg-danger" : u.role === "admin" ? "bg-warning text-dark" : "bg-secondary"}">${(u.role || "pelanggan").toUpperCase()}</span></td>
            </tr>`).join("")}
        </tbody>
      </table>
    </div>
  </div>`;
}

window.createShow = async function() {
  if (!canAccessAdmin()) return;
  const setlist = document.getElementById("newSetlist").value.trim();
  const team = document.getElementById("newTeam").value.trim();
  const category = document.getElementById("newCategory").value;
  const embedUrl = document.getElementById("newEmbedUrl").value.trim();

  if (!setlist || !team || !embedUrl) {
    toast("Isi seluruh data show!", "error");
    return;
  }

  try {
    await addDoc(collection(db, "theater"), {
      setlist,
      team,
      category,
      embedUrl,
      date: category === "live" ? "Hari Ini" : "Mendatang",
      time: "19:00 WIB",
      viewers: category === "live" ? "10.0k" : "-"
    });
    toast("Show baru disimpan ke Firestore!", "success");
    window.renderPage("admin");
  } catch (e) {
    toast("Gagal membuat show: " + e.message, "error");
  }
};

window.createRedeemCode = async function() {
  if (!canAccessAdmin()) return;
  const code = document.getElementById("newRedeemCode").value.trim().toUpperCase();
  const cash = parseInt(document.getElementById("newRedeemCash").value);
  const quota = parseInt(document.getElementById("newRedeemQuota").value);

  if (!code || !cash || !quota) {
    toast("Isi semua form kode redeem!", "error");
    return;
  }

  try {
    await addDoc(collection(db, "redeemCodes"), {
      code,
      cash,
      quota,
      usedCount: 0,
      usedBy: []
    });
    toast(`Kode redeem ${code} berhasil dibuat!`, "success");
  } catch (e) {
    toast("Gagal membuat kode: " + e.message, "error");
  }
};

window.deleteRedeemCode = async function(id) {
  if (!canAccessAdmin()) return;
  try {
    await deleteDoc(doc(db, "redeemCodes", id));
    toast("Kode redeem dihapus!", "success");
  } catch (e) {
    toast("Gagal menghapus: " + e.message, "error");
  }
};

window.injectCash = async function(e) {
  e.preventDefault();
  if (!canAccessAdmin()) return;

  let username = document.getElementById("injectUsername").value.trim().toLowerCase();
  if (!username.startsWith("@")) username = "@" + username;
  const amount = parseInt(document.getElementById("injectAmount").value);

  const target = usersList.find(u => (u.username || "").toLowerCase() === username);
  if (!target) {
    toast("Username tidak ditemukan!", "error");
    return;
  }

  try {
    await updateDoc(doc(db, "users", target.id), {
      cash: (target.cash || 0) + amount
    });
    toast(`Berhasil menambahkan ${amount} Cash!`, "success");
  } catch (err) {
    toast("Gagal inject: " + err.message, "error");
  }
};

window.changeRole = async function(e) {
  e.preventDefault();
  if (!canAccessAdmin()) return;

  let username = document.getElementById("roleUsername").value.trim().toLowerCase();
  if (!username.startsWith("@")) username = "@" + username;
  const role = document.getElementById("newRole").value;

  const target = usersList.find(u => (u.username || "").toLowerCase() === username);
  if (!target) {
    toast("User tidak ditemukan!", "error");
    return;
  }

  try {
    await updateDoc(doc(db, "users", target.id), { role });
    toast(`Role ${username} diperbarui menjadi ${role}`, "success");
  } catch (err) {
    toast("Gagal update role: " + err.message, "error");
  }
};

function getTopupHTML() {
  return `
  <div class="section-title">
    <h3 class="fw-bold"><i class="fa-solid fa-coins text-warning me-2"></i>Top Up Cash</h3>
  </div>
  <div class="card p-4 mb-4 border-warning">
    <h5 class="fw-bold text-warning mb-2"><i class="fa-solid fa-gift me-2"></i>Tukarkan Kode Promo</h5>
    <form onsubmit="window.redeemCode(event)" class="d-flex gap-2">
      <input id="userRedeemInput" class="form-control text-uppercase" placeholder="Masukkan Kode" required>
      <button class="btn btn-warning fw-bold px-4 text-dark"><i class="fa-solid fa-check me-1"></i>Klaim</button>
    </form>
  </div>
  <div class="row g-4">
    ${[10, 50, 100].map((cash, i) => `
      <div class="col-md-4">
        <div class="topup-card ${i === 1 ? "popular" : ""}" onclick="window.topup(${cash})">
          ${i === 1 ? '<span class="badge-popular">TERLARIS</span>' : ""}
          <i class="fa-solid fa-coins text-warning fs-2"></i>
          <h4 class="fw-bold">${cash} Cash</h4>
          <span class="text-muted">Rp${(cash * 1000).toLocaleString()}</span>
        </div>
      </div>`).join("")}
  </div>`;
}

window.redeemCode = async function(e) {
  e.preventDefault();
  if (!currentUserData) {
    toast("Silakan login dahulu!", "error");
    window.openAuth();
    return;
  }

  const inputCode = document.getElementById("userRedeemInput").value.trim().toUpperCase();
  const redeemObj = redeemCodes.find(r => r.code === inputCode);

  if (!redeemObj) {
    toast("Kode redeem tidak valid!", "error");
    return;
  }

  if ((redeemObj.usedCount || 0) >= redeemObj.quota) {
    toast("Kuota voucher habis!", "error");
    return;
  }

  const usedByArr = redeemObj.usedBy || [];
  if (usedByArr.includes(currentUserData.username)) {
    toast("Anda telah mengklaim voucher ini!", "error");
    return;
  }

  try {
    await updateDoc(doc(db, "users", currentUserData.uid), {
      cash: currentUserData.cash + redeemObj.cash
    });

    await updateDoc(doc(db, "redeemCodes", redeemObj.id), {
      usedCount: (redeemObj.usedCount || 0) + 1,
      usedBy: arrayUnion(currentUserData.username)
    });

    toast(`Berhasil klaim +${redeemObj.cash} Cash!`, "success");
  } catch (err) {
    toast("Gagal memproses voucher: " + err.message, "error");
  }
};

window.topup = function(amount) {
  if (!currentUserData) {
    toast("Silakan login dahulu!", "error");
    window.openAuth();
    return;
  }
  selectedTopupAmount = amount;
  window.bukaQrisModal();
};

window.bukaQrisModal = function() {
  document.getElementById('qrisModal').style.display = 'flex';
};

window.tutupQrisModal = function() {
  document.getElementById('qrisModal').style.display = 'none';
};

window.prosesKonfirmasiTopUp = async function() {
  if (!selectedTopupAmount || !currentUserData) return;

  try {
    await updateDoc(doc(db, "users", currentUserData.uid), {
      cash: (currentUserData.cash || 0) + selectedTopupAmount
    });

    toast(`Konfirmasi berhasil! Saldo +${selectedTopupAmount} Cash telah ditambahkan ke akun.`, "success");
    window.tutupQrisModal();
  } catch (e) {
    toast("Gagal memproses top up: " + e.message, "error");
  }
};

// --- HALAMAN MEMBER DENGAN URUTAN BADGE: TEAM DULU, BARU GEN ---
function getMemberHTML() {
  let filteredMembers = members;
  
  if (activeTeamFilter !== "All") {
    filteredMembers = filteredMembers.filter(m => m.team === activeTeamFilter);
  }
  
  if (activeGenerationFilter !== "All") {
    filteredMembers = filteredMembers.filter(m => m.generations === activeGenerationFilter);
  }

  const teams = ["All", "Team Dream", "Team Passion", "Team Love", "Trainee"];
  const generations = ["All", "Gen 1", "Gen 2", "Gen 3", "Gen 4", "Gen 5", "Gen 6", "Gen 7", "Gen 8", "Gen 9", "Gen 10", "Gen 11", "Gen 12", "Gen 13", "Gen 14"];

  return `
  <div class="section-title mb-3">
    <h3 class="fw-bold" style="color: var(--text-color) !important;"><i class="fa-solid fa-users text-danger me-2"></i>JKT48 Member</h3>
    <small class="text-muted">Pilih tim dan generasi member</small>
  </div>

  <!-- DROPDOWN FILTER SECTION (Adaptif mengikuti Theme Mode) -->
  <div class="d-flex flex-wrap gap-2 mb-4">
    <!-- Dropdown Filter Team -->
    <div class="dropdown">
      <button class="btn btn-outline-secondary btn-sm dropdown-toggle rounded-pill px-3 py-2 shadow-sm" type="button" data-bs-toggle="dropdown" style="color: var(--text-color); border-color: var(--card-border);">
        <i class="fa-solid fa-people-group text-danger me-1"></i> Tim: <b>${activeTeamFilter === 'All' ? 'Semua Team' : activeTeamFilter}</b>
      </button>
      <ul class="dropdown-menu shadow rounded-4 p-2 border-secondary" style="font-size: 13px;">
        ${teams.map(team => `
          <li>
            <a class="dropdown-item rounded-3 ${activeTeamFilter === team ? 'active bg-danger text-white' : ''}" href="#" onclick="window.filterMemberByTeam('${team}')">
              ${team === 'All' ? 'Semua Team' : team}
            </a>
          </li>
        `).join("")}
      </ul>
    </div>

    <!-- Dropdown Filter Generasi -->
    <div class="dropdown">
      <button class="btn btn-outline-secondary btn-sm dropdown-toggle rounded-pill px-3 py-2 shadow-sm" type="button" data-bs-toggle="dropdown" style="color: var(--text-color); border-color: var(--card-border);">
        <i class="fa-solid fa-layer-group text-warning me-1"></i> Generasi: <b>${activeGenerationFilter === 'All' ? 'Semua Gen' : activeGenerationFilter}</b>
      </button>
      <ul class="dropdown-menu shadow rounded-4 p-2 border-secondary" style="font-size: 13px; max-height: 250px; overflow-y: auto;">
        ${generations.map(gen => `
          <li>
            <a class="dropdown-item rounded-3 ${activeGenerationFilter === gen ? 'active bg-danger text-white' : ''}" href="#" onclick="window.filterMemberByGen('${gen}')">
              ${gen === 'All' ? 'Semua Gen' : gen}
            </a>
          </li>
        `).join("")}
      </ul>
    </div>
  </div>

  <div class="row g-4" style="min-height: 400px; display: flex; align-items: ${filteredMembers.length === 0 ? 'center' : 'stretch'}; justify-content: center;">
    ${filteredMembers.length === 0 ? `
      <!-- KUCING PUSING DI TENGAH KALO KOSONG -->
      <div class="col-12 text-center py-5 d-flex flex-column align-items-center justify-content-center">
        <img src="https://media.giphy.com/media/3ohs7KivF6cFyPaeDm/giphy.gif" 
             alt="Kucing Pusing" 
             style="width: 140px; height: 140px; object-fit: cover; border-radius: 50%; margin-bottom: 20px; border: 3px solid var(--card-border);">
        <h4 class="fw-bold mb-2" style="color: var(--text-color);">Waduh, Datanya Belum Ada Nih!</h4>
        <p class="text-muted small">Tunggu update selanjutnya ya sambil nunggu membernya dirilis.</p>
      </div>
    ` : filteredMembers.map(m => `
      <div class="col-sm-6 col-md-4 col-lg-3">
        <div class="card overflow-hidden h-100">
          <img src="${m.img}" class="w-100 member-img" style="height: 240px; object-fit: cover;">
          <div class="p-3">
            <div class="d-flex flex-wrap gap-1 mb-1">
              <span class="badge bg-secondary">${m.team || 'JKT48'}</span>
              <span class="badge bg-danger">${m.generations || 'Trainee'}</span>
            </div>
            <h5 class="fw-bold mt-1" style="color: var(--text-color);">${escapeHTML(m.stageName)}</h5>
            <small class="text-muted">${escapeHTML(m.fullName)}</small>
          </div>
        </div>
      </div>`).join("")}
  </div>`;
}

window.filterMemberByTeam = function(teamName) {
  activeTeamFilter = teamName;
  const container = document.getElementById("main-content");
  container.innerHTML = getMemberHTML();
};

window.filterMemberByGen = function(genName) {
  activeGenerationFilter = genName;
  const container = document.getElementById("main-content");
  container.innerHTML = getMemberHTML();
};

// --- HALAMAN PROFIL SAYA ---
function getProfileHTML() {
  const u = currentUserData || {};
  const topOshis = u.topOshis || ["", "", "", "", ""];
  const bgStyle = u.bgImage ? `background: url('${u.bgImage}') center/cover no-repeat;` : "";

  return `
  <div class="card overflow-hidden mb-4" style="${bgStyle}">
    <div class="card-body p-4" style="background: rgba(11,12,16,0.75); backdrop-filter: blur(8px);">
      <div class="row align-items-center">
        <div class="col-md-3 text-center mb-3 mb-md-0">
          <img src="${u.avatar || 'https://via.placeholder.com/150x150/e60012/FFFFFF?text=User'}" class="rounded-circle border border-danger shadow" style="width: 120px; height: 120px; object-fit: cover;">
        </div>
        <div class="col-md-9">
          <h2 class="fw-bold mb-1 text-white">${escapeHTML(u.name || 'User')} <span class="text-warning fs-5">(${escapeHTML(u.username || '@user')})</span></h2>
          <p class="text-muted mb-2"><i class="fa-solid fa-envelope me-1"></i> ${escapeHTML(u.email || '')}</p>
          <p class="mb-3 text-white">${escapeHTML(u.bio || 'Belum ada bio singkat.')}</p>
          <div class="cash-badge d-inline-block">
            <i class="fa-solid fa-coins me-1"></i> ${(u.cash || 0).toLocaleString()} Cash
          </div>
        </div>
      </div>
    </div>
  </div>

  <div class="row g-4">
    <!-- FORM EDIT PROFIL -->
    <div class="col-lg-6">
      <div class="card p-4 h-100">
        <h5 class="fw-bold mb-3"><i class="fa-solid fa-user-pen text-danger me-2"></i>Edit Profil & Informasi</h5>
        <form onsubmit="window.updateProfileData(event)">
          <div class="mb-3">
            <label class="form-label">Nama Lengkap</label>
            <input id="profileName" class="form-control" value="${escapeHTML(u.name || '')}" required>
          </div>
          <div class="mb-3">
            <label class="form-label">Username</label>
            <input id="profileUsername" class="form-control" value="${escapeHTML(u.username || '')}" required>
          </div>
          <div class="mb-3">
            <label class="form-label">Bio / Deskripsi</label>
            <textarea id="profileBio" class="form-control" rows="2" placeholder="Ceritakan tentang dirimu atau oshi-mu...">${escapeHTML(u.bio || '')}</textarea>
          </div>
          <div class="mb-3">
            <label class="form-label">URL Foto Profil (Avatar)</label>
            <input id="profileAvatar" class="form-control" value="${escapeHTML(u.avatar || '')}" placeholder="https://...">
          </div>
          <div class="mb-3">
            <label class="form-label">URL Foto Latar Belakang (Background)</label>
            <input id="profileBg" class="form-control" value="${escapeHTML(u.bgImage || '')}" placeholder="https://...">
          </div>
          <button type="submit" class="btn btn-danger w-100 fw-bold">Simpan Perubahan</button>
        </form>
      </div>
    </div>

    <!-- TOP 5 OSHI -->
    <div class="col-lg-6">
      <div class="card p-4 h-100">
        <h5 class="fw-bold mb-3"><i class="fa-solid fa-heart text-danger me-2"></i>Top 5 Oshi JKT48</h5>
        <form onsubmit="window.updateTopOshis(event)">
          <p class="text-muted small mb-3">Tuliskan nama 5 member JKT48 favoritmu:</p>
          ${[0, 1, 2, 3, 4].map(i => `
            <div class="mb-2 input-group">
              <span class="input-group-text bg-dark text-warning border-secondary">#${i+1}</span>
              <input id="oshi${i}" class="form-control oshi-input" value="${escapeHTML(topOshis[i] || '')}" placeholder="Nama Oshi ${i+1}">
            </div>
          `).join("")}
          <button type="submit" class="btn btn-warning text-dark w-100 fw-bold mt-3">Simpan Top 5 Oshi</button>
        </form>
      </div>
    </div>
  </div>`;
}

window.updateProfileData = async function(e) {
  e.preventDefault();
  if (!currentUserData) return;

  const name = document.getElementById("profileName").value.trim();
  let username = document.getElementById("profileUsername").value.trim();
  if (!username.startsWith("@")) username = "@" + username;
  const bio = document.getElementById("profileBio").value.trim();
  const avatar = document.getElementById("profileAvatar").value.trim();
  const bgImage = document.getElementById("profileBg").value.trim();

  try {
    await updateDoc(doc(db, "users", currentUserData.uid), {
      name,
      username,
      bio,
      avatar,
      bgImage
    });
    toast("Profil berhasil diperbarui!", "success");
    window.renderPage("profile");
  } catch (err) {
    toast("Gagal memperbarui profil: " + err.message, "error");
  }
};

window.updateTopOshis = async function(e) {
  e.preventDefault();
  if (!currentUserData) return;

  const topOshis = [
    document.getElementById("oshi0").value.trim(),
    document.getElementById("oshi1").value.trim(),
    document.getElementById("oshi2").value.trim(),
    document.getElementById("oshi3").value.trim(),
    document.getElementById("oshi4").value.trim()
  ];

  try {
    await updateDoc(doc(db, "users", currentUserData.uid), {
      topOshis
    });
    toast("Top 5 Oshi berhasil disimpan!", "success");
    window.renderPage("profile");
  } catch (err) {
    toast("Gagal menyimpan oshi: " + err.message, "error");
  }
};

function getMemberLiveHTML() {
  return `
  <div class="section-title">
    <h3 class="fw-bold"><i class="fa-solid fa-tower-broadcast text-danger me-2"></i>Live Member</h3>
  </div>
  <div class="row g-4">
    <div class="col-md-6">
      <div class="card p-4">
        <h5 class="fw-bold">Freya Jayawardana</h5>
        <p class="text-muted">Siaran Langsung Member</p>
        <button class="btn btn-danger" onclick="window.openPlayer('member1','member')">
          <i class="fa-solid fa-video me-1"></i> Tonton Live
        </button>
      </div>
    </div>
  </div>`;
}

function getSettingsHTML() {
  return `
  <div class="section-title">
    <h3 class="fw-bold"><i class="fa-solid fa-gear text-warning me-2"></i>Settings</h3>
  </div>
  <div class="card p-4">
    <h5 class="fw-bold">Tema Tampilan</h5>
    <div class="d-flex gap-3 mt-3">
      <button class="btn btn-dark" onclick="window.setTheme('dark')"><i class="fa-solid fa-moon me-2"></i>Dark</button>
      <button class="btn btn-light border" onclick="window.setTheme('light')"><i class="fa-solid fa-sun me-2"></i>Light</button>
    </div>
    <hr>
    <h5 class="fw-bold">Warna Font</h5>
    <div class="d-flex gap-3 mt-2">
      <div class="settings-color active" style="background:#f1f1f1" onclick="window.setFontColor('#f1f1f1')"></div>
      <div class="settings-color" style="background:#00d4ff" onclick="window.setFontColor('#00d4ff')"></div>
      <div class="settings-color" style="background:#ffb703" onclick="window.setFontColor('#ffb703')"></div>
      <div class="settings-color" style="background:#ff6b9d" onclick="window.setFontColor('#ff6b9d')"></div>
    </div>
  </div>`;
}

window.setTheme = function(theme) {
  settings.theme = theme;
  localStorage.setItem("fans48_settings", JSON.stringify(settings));
  applySettings();
  toast(theme === "dark" ? "Tema Gelap dipilih" : "Tema Terang dipilih", "success");
  window.renderPage("settings");
};

window.setFontColor = function(color) {
  settings.fontColor = color;
  localStorage.setItem("fans48_settings", JSON.stringify(settings));
  applySettings();
  window.renderPage("settings");
};

function applySettings() {
  if (settings.theme === "light") {
    document.body.classList.add("light-mode");
  } else {
    document.body.classList.remove("light-mode");
  }

  let finalColor = settings.fontColor;
  if (settings.theme === "light" && (finalColor === "#f1f1f1" || finalColor === "#ffffff")) {
    finalColor = "#171717";
  }
  document.documentElement.style.setProperty("--text-color", finalColor);
}

function formatEmbedUrl(url) {
  if (!url) return "";
  if (url.includes("watch?v=")) {
    const videoId = url.split("watch?v=")[1].split("&")[0];
    return `https://www.youtube.com/embed/${videoId}?autoplay=1`;
  } else if (url.includes("youtu.be/")) {
    const videoId = url.split("youtu.be/")[1].split("?")[0];
    return `https://www.youtube.com/embed/${videoId}?autoplay=1`;
  }
  return url;
}

window.openPlayer = function(id, type, streamType = "youtube") {
  activeShowId = id;
  let item = type === "theater" 
    ? theaterList.find(t => t.id === id) 
    : { setlist: "Freya Jayawardana - Live", embedUrl: "https://www.youtube.com/embed/5wG7DoCssag?autoplay=1" };

  if (!item) return;

  const titleEl = document.getElementById("playerTitle");
  if (titleEl) titleEl.innerText = item.setlist;

  const iframe = document.getElementById("streamIframe");
  const video = document.getElementById("hlsVideoPlayer");

  // Cek apakah ini format HLS (.m3u8) atau YouTube biasa
  if (streamType === "hls" || (item.embedUrl && item.embedUrl.includes(".m3u8"))) {
    if (iframe) iframe.classList.add("d-none");
    if (video) video.classList.remove("d-none");

    if (Hls.isSupported()) {
      if (hlsInstance) {
        hlsInstance.destroy();
      }
      hlsInstance = new Hls();
      hlsInstance.loadSource(item.embedUrl);
      hlsInstance.attachMedia(video);
      hlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(e => console.log("Auto-play blocked:", e));
      });
    } else if (video && video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = item.embedUrl;
      video.addEventListener('loadedmetadata', () => {
        video.play();
      });
    }
  } else {
    // Mode YouTube biasa
    if (video) {
      video.classList.add("d-none");
      video.pause();
      video.src = "";
    }
    if (iframe) {
      iframe.classList.remove("d-none");
      iframe.src = formatEmbedUrl(item.embedUrl);
    }
  }

  listenLiveChat(id);

  // Pengaman agar playerModal tidak undefined
  if (!playerModal) {
    const modalEl = document.getElementById("playerModal");
    if (modalEl) {
      playerModal = new bootstrap.Modal(modalEl);
    }
  }
  
  if (playerModal) {
    playerModal.show();
  }
};

window.closePlayer = function() {
  const iframe = document.getElementById("streamIframe");
  const video = document.getElementById("hlsVideoPlayer");

  if (iframe) iframe.src = "";
  if (video) {
    video.pause();
    video.src = "";
    video.classList.add("d-none");
  }

  if (hlsInstance) {
    hlsInstance.destroy();
    hlsInstance = null;
  }

  if (activeChatUnsubscribe) {
    activeChatUnsubscribe();
    activeChatUnsubscribe = null;
  }
};

function listenLiveChat(showId) {
  const chatBox = document.getElementById("chatContainer");
  chatBox.innerHTML = '<div class="text-muted small">Menghubungkan ke server obrolan...</div>';

  const chatQuery = query(collection(db, "theater", showId, "chats"), orderBy("timestamp", "asc"));

  if (activeChatUnsubscribe) activeChatUnsubscribe();

  activeChatUnsubscribe = onSnapshot(chatQuery, (snapshot) => {
    chatBox.innerHTML = "";
    snapshot.forEach(docSnap => {
      const data = docSnap.data();
      const div = document.createElement("div");
      div.className = "small mb-2";
      div.innerHTML = `<span class="text-warning fw-bold">${escapeHTML(data.sender || "Anonim")}:</span> <span class="text-white">${escapeHTML(data.message || "")}</span>`;
      chatBox.appendChild(div);
    });
    chatBox.scrollTop = chatBox.scrollHeight;
  });
}

window.sendMessage = async function(e) {
  e.preventDefault();
  if (!currentUserData) {
    toast("Harap login untuk mengirim pesan!", "error");
    return;
  }

  const input = document.getElementById("chatInput");
  const message = input.value.trim();
  if (!message || !activeShowId) return;

  try {
    await addDoc(collection(db, "theater", activeShowId, "chats"), {
      sender: currentUserData.name,
      message,
      timestamp: serverTimestamp()
    });
    input.value = "";
  } catch (err) {
    toast("Gagal mengirim pesan: " + err.message, "error");
  }
};

function toast(message, type) {
  const el = document.createElement("div");
  el.className = "position-fixed bottom-0 end-0 p-3";
  el.style.zIndex = "99999";
  el.innerHTML = `<div class="alert ${type === "success" ? "alert-success" : "alert-danger"} shadow">${escapeHTML(message)}</div>`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

function escapeHTML(str) {
  return String(str).replace(/[&<>'"]/g, tag => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#39;",
    '"': "&quot;"
  }[tag]));
}
