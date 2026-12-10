import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, getDocs, setDoc, deleteDoc,
  collection, query, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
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
  startReports(user, email, name);
}

/* ---------- 주차 계산 (내 컴퓨터의 연·월·일 기준) ---------- */
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function parseYmd(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function mondayOf(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 일요일 0 → 6일 전 월요일
  d.setDate(d.getDate() - (day === 0 ? 6 : day - 1));
  return d;
}
function addDays(s, n) {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

/* ---------- 내 보고 (팀원 화면) ---------- */
const MAX_LEN = 2000;
let me = null;       // { uid, email, name }
let week = "";       // 지금 보고 있는 주의 월요일
let loadToken = 0;   // 늦게 도착한 응답이 화면을 덮지 않게

function startReports(user, email, name) {
  me = { uid: user.uid, email, name };
  setWeek(ymd(mondayOf(new Date())));
  refreshList();
}

function clearReports() {
  me = null;
  loadToken++;
  $("reportList").replaceChildren();
  for (const id of ["doneInput", "planInput", "issueInput"]) $(id).value = "";
}

async function setWeek(monday) {
  week = monday;
  $("weekLabel").textContent = `${week} (월) 주`;
  $("weekDate").value = week;
  await loadWeek();
}

// 문서 ID로 바로 읽지 않고, uid + week 조건으로 찾는다 (없는 문서를 바로 읽으면 규칙이 막는다)
async function loadWeek() {
  const token = ++loadToken;
  $("draftNote").hidden = true;
  const inputs = ["doneInput", "planInput", "issueInput"].map($);
  inputs.forEach((el) => (el.value = ""));
  try {
    const snap = await getDocs(query(
      collection(db, "reports"),
      where("uid", "==", me.uid),
      where("week", "==", week)
    ));
    if (token !== loadToken) return;
    if (!snap.empty) {
      const d = snap.docs[0].data();
      $("doneInput").value = d.done ?? "";
      $("planInput").value = d.plan ?? "";
      $("issueInput").value = d.issue ?? "";
    }
  } catch (err) {
    console.error(err);
    if (token === loadToken) showToast("보고를 불러오지 못했어요", true);
  }
}

// 목록은 uid 조건만으로 불러오고, 정렬은 화면에서 한다
async function refreshList() {
  const list = $("reportList");
  try {
    const snap = await getDocs(query(collection(db, "reports"), where("uid", "==", me.uid)));
    const weeks = snap.docs.map((d) => d.data().week).sort().reverse();
    list.replaceChildren();
    if (weeks.length === 0) {
      const li = document.createElement("li");
      li.textContent = "아직 쓴 보고가 없어요";
      list.append(li);
      return;
    }
    for (const w of weeks) {
      const li = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = `${w} 주`;
      const btns = document.createElement("span");
      btns.className = "btns";
      const open = document.createElement("button");
      open.type = "button";
      open.textContent = "열기";
      open.addEventListener("click", () => setWeek(w));
      const del = document.createElement("button");
      del.type = "button";
      del.className = "danger";
      del.textContent = "삭제";
      del.addEventListener("click", () => deleteReport(w));
      btns.append(open, del);
      li.append(label, btns);
      list.append(li);
    }
  } catch (err) {
    console.error(err);
    showToast("보고 목록을 불러오지 못했어요", true);
  }
}

async function deleteReport(w) {
  if (!confirm(`${w} 주 보고를 삭제할까요?\n삭제하면 되돌릴 수 없어요.`)) return;
  try {
    await deleteDoc(doc(db, "reports", `${me.uid}_${w}`));
    showToast("삭제했어요");
    if (w === week) await loadWeek();
    await refreshList();
  } catch (err) {
    console.error(err);
    showToast("삭제하지 못했어요", true);
  }
}

async function saveReport() {
  const done = $("doneInput").value;
  const plan = $("planInput").value;
  const issue = $("issueInput").value;
  if (![done, plan, issue].some((v) => v.trim())) {
    showToast("내용을 한 칸 이상 적어 주세요", true);
    return;
  }
  if ([done, plan, issue].some((v) => v.length > MAX_LEN)) {
    showToast(`각 칸은 ${MAX_LEN}자까지 쓸 수 있어요`, true);
    return;
  }
  const btn = $("saveBtn");
  btn.disabled = true;
  try {
    await setDoc(doc(db, "reports", `${me.uid}_${week}`), {
      uid: me.uid,
      email: me.email,
      name: me.name,
      week,
      done,
      plan,
      issue,
      updatedAt: serverTimestamp()
    });
    showToast("저장했어요");
    $("draftNote").hidden = true;
    await refreshList();
  } catch (err) {
    console.error(err);
    showToast("저장하지 못했어요. 명단과 로그인 상태를 확인해 주세요", true);
  } finally {
    btn.disabled = false;
  }
}

// 7일 전 월요일 주차의 내 보고에서 plan(이번 주 계획)을 '지난주 실적' 칸에 초안으로 채운다
async function loadLastPlan() {
  const lastWeek = addDays(week, -7);
  const thisWeek = week;
  const token = loadToken;
  const btn = $("loadLastBtn");
  btn.disabled = true;
  try {
    const snap = await getDocs(query(
      collection(db, "reports"),
      where("uid", "==", me.uid),
      where("week", "==", lastWeek)
    ));
    if (token !== loadToken || thisWeek !== week) return; // 그 사이 주차가 바뀌었으면 중단
    if (snap.empty) {
      showToast("지난주 보고가 없어요");
      return;
    }
    const plan = snap.docs[0].data().plan ?? "";
    if (!plan.trim()) {
      showToast("지난주 보고에 이번 주 계획이 비어 있어요");
      return;
    }
    const done = $("doneInput");
    if (done.value.trim() && !confirm("지난주 실적 칸에 이미 쓴 글이 있어요.\n불러온 계획으로 바꿀까요?")) return;
    done.value = plan;
    $("draftNote").hidden = false;
    showToast("지난주 계획을 불러왔어요");
  } catch (err) {
    console.error(err);
    showToast("지난주 계획을 불러오지 못했어요", true);
  } finally {
    btn.disabled = false;
  }
}

if (page === "member") {
  $("loadLastBtn").addEventListener("click", () => me && loadLastPlan());
  $("saveBtn").addEventListener("click", saveReport);
  $("prevWeek").addEventListener("click", () => me && setWeek(addDays(week, -7)));
  $("nextWeek").addEventListener("click", () => me && setWeek(addDays(week, 7)));
  $("weekDate").addEventListener("change", (e) => {
    if (!me || !e.target.value) return;
    setWeek(ymd(mondayOf(parseYmd(e.target.value)))); // 고른 날짜가 속한 주의 월요일로
  });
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
  if (page === "member") clearReports();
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
