import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" }); // 로그인할 때마다 계정 고르기

const $ = (id) => document.getElementById(id);
const page = document.body.dataset.page; // "member" 또는 "leader"

/* ---------- 토스트 ---------- */
const toast = $("toast");
let toastTimer;
function showToast(message, isError = false) {
  toast.textContent = message;
  toast.classList.toggle("error", isError);
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-toast]");
  if (btn) showToast(btn.dataset.toast);
});

/* ---------- 앱 안 브라우저(카카오톡 등) 안내 ---------- */
const ua = navigator.userAgent;
const isKakao = /KAKAOTALK/i.test(ua);
const isInApp = isKakao || /NAVER\(inapp|FBAN|FBAV|Instagram|; wv\)|Line\//i.test(ua);
if (isInApp) {
  $("inappNotice").hidden = false;
  if (isKakao) {
    const link = $("openExternal");
    link.href = "kakaotalk://web/openExternal?url=" + encodeURIComponent(location.href);
    link.hidden = false;
  }
}

/* ---------- 화면 전환 ---------- */
function showView(name) {
  for (const id of ["viewLogin", "viewDenied", "viewApp"]) $(id).hidden = id !== name;
}

/* ---------- 로그인 / 로그아웃 ---------- */
$("loginBtn").addEventListener("click", async () => {
  if (auth.currentUser) {
    await signOut(auth);
    return;
  }
  if (isInApp) {
    showToast("앱 안 브라우저에서는 로그인할 수 없어요. 외부 브라우저로 열어 주세요", true);
    return;
  }
  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    if (err.code === "auth/popup-closed-by-user" || err.code === "auth/cancelled-popup-request") return;
    showToast(err.code === "auth/popup-blocked" ? "팝업이 막혀 있어요. 팝업을 허용해 주세요" : "로그인에 실패했어요", true);
    console.error(err);
  }
});

async function exists(path, id) {
  return (await getDoc(doc(db, path, id))).exists();
}

/* ---------- 팀원 화면 ---------- */
async function handleMember(user) {
  const email = user.email.toLowerCase();
  $("userLabel").textContent = email;
  const [memberSnap, isAdmin] = await Promise.all([
    getDoc(doc(db, "members", email)),
    exists("admins", user.uid)
  ]);
  $("adminBar").hidden = !isAdmin;
  if (!memberSnap.exists()) {
    $("deniedEmail").textContent = email;
    showView("viewDenied");
    return;
  }
  const name = memberSnap.data().name || email;
  $("userLabel").textContent = `${name} 님 (${email})`;
  showView("viewApp");
}

/* ---------- 팀장 화면 ---------- */
async function handleLeader(user) {
  $("userLabel").textContent = user.email;
  if (await exists("admins", user.uid)) {
    showView("viewApp");
    return;
  }
  $("deniedUid").textContent = user.uid;
  showView("viewDenied");
}
const copyBtn = $("copyUid");
if (copyBtn) {
  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("deniedUid").textContent);
      showToast("UID를 복사했어요");
    } catch {
      showToast("복사하지 못했어요. 직접 선택해서 복사해 주세요", true);
    }
  });
}

/* ---------- 로그인 상태 감시 ---------- */
onAuthStateChanged(auth, async (user) => {
  const adminBar = $("adminBar");
  if (adminBar) adminBar.hidden = true;
  if (!user) {
    $("userLabel").textContent = "";
    $("loginBtn").textContent = "로그인";
    showView("viewLogin");
    return;
  }
  $("loginBtn").textContent = "로그아웃";
  try {
    if (page === "leader") await handleLeader(user);
    else await handleMember(user);
  } catch (err) {
    console.error(err);
    showToast("확인하지 못했어요. 잠시 뒤 다시 시도해 주세요", true);
    showView("viewLogin");
  }
});
