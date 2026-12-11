import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, getDocs, setDoc, deleteDoc, onSnapshot, writeBatch,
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

/* ---------- 확인 창 (브라우저 기본 창 대신 화면 안에서 묻는다) ---------- */
function askConfirm(message, okText = "확인") {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    const box = document.createElement("div");
    box.className = "modal";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    const text = document.createElement("p");
    text.textContent = message;
    const row = document.createElement("div");
    row.className = "modal-btns";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "취소";
    const ok = document.createElement("button");
    ok.type = "button";
    ok.className = "primary";
    ok.textContent = okText;
    const finish = (answer) => {
      document.removeEventListener("keydown", onKey);
      overlay.remove();
      resolve(answer);
    };
    const onKey = (e) => { if (e.key === "Escape") finish(false); };
    cancel.addEventListener("click", () => finish(false));
    ok.addEventListener("click", () => finish(true));
    overlay.addEventListener("click", (e) => { if (e.target === overlay) finish(false); });
    document.addEventListener("keydown", onKey);
    row.append(cancel, ok);
    box.append(text, row);
    overlay.append(box);
    document.body.append(overlay);
    cancel.focus();
  });
}

/* ---------- 화면 전환 ---------- */
function showView(name) {
  for (const id of ["viewLogin", "viewDenied", "viewJoin", "viewSent", "viewApp"]) {
    const el = $(id);
    if (el) el.hidden = id !== name;
  }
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
    await showJoinFlow(user, email);
    return;
  }
  const name = memberSnap.data().name || email;
  $("userLabel").textContent = `${name} 님 (${email})`;
  showView("viewApp");
  startReports(user, email, name);
}

/* ---------- 가입 신청 (명단에 없는 사람) ---------- */
let stopWatching = null;

function unwatchMember() {
  if (stopWatching) {
    stopWatching();
    stopWatching = null;
  }
}

async function showJoinFlow(user, email) {
  $("joinEmail").textContent = email;
  const requested = (await getDoc(doc(db, "joinRequests", email))).exists();
  if (requested) {
    showView("viewSent");
  } else {
    $("joinName").value = (user.displayName || "").trim().slice(0, 20); // Google 이름을 미리 채운다
    showView("viewJoin");
  }
  // 명단(members)에 내 문서가 생기면(승인되면) 새로고침해서 작성 화면으로
  unwatchMember();
  stopWatching = onSnapshot(
    doc(db, "members", email),
    (snap) => { if (snap.exists()) location.reload(); },
    (err) => console.error(err)
  );
}

async function sendJoinRequest() {
  const user = auth.currentUser;
  const name = $("joinName").value.trim();
  if (!user) return;
  if (name.length < 1 || name.length > 20) {
    showToast("이름은 1~20자로 적어 주세요", true);
    return;
  }
  const email = user.email.toLowerCase();
  const btn = $("joinBtn");
  btn.disabled = true;
  try {
    await setDoc(doc(db, "joinRequests", email), {
      email,
      name,
      uid: user.uid,
      requestedAt: serverTimestamp()
    });
    showToast("가입 신청을 보냈어요");
    showView("viewSent");
  } catch (err) {
    console.error(err);
    showToast("가입 신청을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요", true);
  } finally {
    btn.disabled = false;
  }
}

async function cancelJoinRequest() {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await deleteDoc(doc(db, "joinRequests", user.email.toLowerCase()));
    showToast("신청을 취소했어요");
    await showJoinFlow(user, user.email.toLowerCase());
  } catch (err) {
    console.error(err);
    showToast("신청을 취소하지 못했어요", true);
  }
}

if (page === "member") {
  $("joinBtn").addEventListener("click", sendJoinRequest);
  $("cancelJoinBtn").addEventListener("click", cancelJoinRequest);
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
const STATUS_TEXT = { draft: "임시저장", submitted: "제출됨" };

function setStatusLabel(status) {
  const el = $("statusLabel");
  el.className = "status-label" + (status ? " " + status : "");
  el.textContent = status ? "상태: " + STATUS_TEXT[status] : "아직 저장하지 않았어요";
}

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
  setStatusLabel("");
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
  setStatusLabel("");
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
      setStatusLabel(d.status === "submitted" ? "submitted" : "draft"); // 상태가 없는 옛 보고는 임시저장으로 본다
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
    const items = snap.docs
      .map((d) => ({ week: d.data().week, status: d.data().status === "submitted" ? "submitted" : "draft" }))
      .sort((a, b) => (a.week < b.week ? 1 : -1));
    list.replaceChildren();
    if (items.length === 0) {
      const li = document.createElement("li");
      li.textContent = "아직 쓴 보고가 없어요";
      list.append(li);
      return;
    }
    for (const { week: w, status: st } of items) {
      const li = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = `${w} 주`;
      const badge = document.createElement("small");
      badge.className = "st " + st;
      badge.textContent = STATUS_TEXT[st];
      label.append(badge);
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
  if (!(await askConfirm(`${w} 주 보고를 삭제할까요?\n삭제하면 되돌릴 수 없어요.`, "삭제"))) return;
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

// status: "draft"(임시저장, 나만 보임) 또는 "submitted"(제출, 팀장에게 보임)
function statusNow() {
  const el = $("statusLabel");
  return el.classList.contains("submitted") ? "submitted" : el.classList.contains("draft") ? "draft" : "";
}

async function saveReport(status) {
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
  if (status === "draft" && statusNow() === "submitted" &&
      !(await askConfirm("이미 제출한 보고예요.\n임시저장하면 팀장 화면에서 사라져요. 계속할까요?", "임시저장"))) return;
  const btns = [$("draftBtn"), $("saveBtn")];
  btns.forEach((b) => (b.disabled = true));
  try {
    await setDoc(doc(db, "reports", `${me.uid}_${week}`), {
      uid: me.uid,
      email: me.email,
      name: me.name,
      week,
      done,
      plan,
      issue,
      status,
      updatedAt: serverTimestamp()
    });
    showToast(status === "submitted" ? "제출했어요. 팀장 화면에 보여요" : "임시저장했어요. 팀장에게는 보이지 않아요");
    setStatusLabel(status);
    $("draftNote").hidden = true;
    await refreshList();
  } catch (err) {
    console.error(err);
    showToast("저장하지 못했어요. 명단과 로그인 상태를 확인해 주세요", true);
  } finally {
    btns.forEach((b) => (b.disabled = false));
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
    if (done.value.trim() && !(await askConfirm("지난주 실적 칸에 이미 쓴 글이 있어요.\n불러온 계획으로 바꿀까요?", "바꾸기"))) return;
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

/* ---------- 팀장 취합 화면 (읽기 전용) ---------- */
let leaderWeek = "";
let leaderToken = 0;
let leaderActive = false;

// 기본 주차: 가장 최근 금요일이 속한 주의 월요일 (금·토·일이면 이번 주, 월~목이면 지난주)
function defaultLeaderWeek() {
  const today = new Date();
  const monday = mondayOf(today);
  const day = today.getDay();
  const afterFriday = day === 5 || day === 6 || day === 0;
  return ymd(afterFriday ? monday : new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7));
}

function startLeader() {
  leaderActive = true;
  loadJoinRequests();
  setLeaderWeek(defaultLeaderWeek());
}

function clearLeader() {
  leaderActive = false;
  joinToken++;
  $("joinCard").hidden = true;
  $("joinRows").replaceChildren();
  dashToken++;
  $("dRows").replaceChildren();
  $("barsRate").replaceChildren();
  $("barsIssue").replaceChildren();
  leaderReports = [];
  $("combinedWrap").hidden = true;
  $("combinedText").value = "";
  leaderToken++;
  $("reportRows").replaceChildren();
  $("numSubmit").textContent = $("numMiss").textContent = $("numIssue").textContent = "0";
  $("missNames").textContent = $("issueNames").textContent = "";
}

async function setLeaderWeek(monday) {
  leaderWeek = monday;
  $("weekLabel").textContent = `${monday} (월) 주`;
  $("weekDate").value = monday;
  await loadLeaderTable();
  if (dashActive) await loadDashboard(); // 주차 고르기는 두 탭이 같이 쓴다
}

let leaderReports = []; // 지금 화면에 보이는 제출된 보고 (이름순)

const byName = (a, b) => a.name.localeCompare(b.name, "ko") || a.email.localeCompare(b.email);

async function loadLeaderTable() {
  const token = ++leaderToken;
  try {
    // 그 주의 제출된 보고(week + status)와 명단 전체를 불러온다. 임시저장본은 규칙이 막아서 읽을 수 없다. 정렬은 화면에서.
    const [reportSnap, memberSnap] = await Promise.all([
      getDocs(query(collection(db, "reports"), where("week", "==", leaderWeek), where("status", "==", "submitted"))),
      getDocs(collection(db, "members"))
    ]);
    if (token !== leaderToken) return;

    const reports = reportSnap.docs.map((d) => {
      const r = d.data();
      const email = String(r.email || "").toLowerCase();
      return { email, name: r.name || email, done: r.done || "", plan: r.plan || "", issue: r.issue || "" };
    });
    const submitted = new Set(reports.map((r) => r.email));
    // 비교는 이름이 아니라 이메일로 (members 문서 ID와 보고의 email)
    const missing = memberSnap.docs
      .filter((d) => !submitted.has(d.id.toLowerCase()))
      .map((d) => ({ email: d.id.toLowerCase(), name: d.data().name || d.id }));

    reports.sort(byName);
    missing.sort(byName);
    renderLeader(reports, missing);
  } catch (err) {
    console.error(err);
    if (token === leaderToken) showToast("보고를 불러오지 못했어요", true);
  }
}

function renderLeader(reports, missing) {
  leaderReports = reports;
  $("combinedWrap").hidden = true; // 주차나 내용이 바뀌면 이전에 합친 글은 숨긴다
  // 같은 이름이 둘 이상이면 이름 옆에 이메일을 함께 보여 준다
  const nameCount = new Map();
  for (const p of [...reports, ...missing]) nameCount.set(p.name, (nameCount.get(p.name) || 0) + 1);
  const label = (p) => (nameCount.get(p.name) > 1 ? `${p.name} (${p.email})` : p.name);

  const nameCell = (p) => {
    const td = document.createElement("td");
    td.textContent = p.name;
    if (nameCount.get(p.name) > 1) {
      const em = document.createElement("span");
      em.className = "email";
      em.textContent = p.email;
      td.append(em);
    }
    return td;
  };
  const textCell = (text, extraClass) => {
    const td = document.createElement("td");
    td.className = "pre" + (extraClass ? " " + extraClass : "");
    td.textContent = text.trim() ? text : "-";
    return td;
  };

  const rows = [];
  for (const r of reports) {
    const tr = document.createElement("tr");
    tr.append(nameCell(r), textCell(r.done), textCell(r.plan), textCell(r.issue, r.issue.trim() ? "issue-cell" : ""));
    rows.push(tr);
  }
  for (const m of missing) {
    const tr = document.createElement("tr");
    tr.className = "missing";
    const td = document.createElement("td");
    td.colSpan = 3;
    const tag = document.createElement("span");
    tag.className = "tag-miss";
    tag.textContent = "미제출";
    td.append(tag);
    tr.append(nameCell(m), td);
    rows.push(tr);
  }
  if (rows.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 4;
    td.textContent = "이 주차에는 보고도, 등록된 명단도 없어요";
    tr.append(td);
    rows.push(tr);
  }
  $("reportRows").replaceChildren(...rows);

  const withIssue = reports.filter((r) => r.issue.trim());
  $("numSubmit").textContent = String(reports.length);
  $("numMiss").textContent = String(missing.length);
  $("numIssue").textContent = String(withIssue.length);
  $("missNames").textContent = missing.map(label).join(", ");
  $("issueNames").textContent = withIssue.map(label).join(", ");
}

/* ---------- 팀원 가입 신청 (팀장이 승인·거절) ---------- */
let joinToken = 0;

async function loadJoinRequests() {
  const token = ++joinToken;
  try {
    const snap = await getDocs(collection(db, "joinRequests"));
    if (token !== joinToken) return;
    const reqs = snap.docs
      .map((d) => ({ email: d.id.toLowerCase(), name: d.data().name || "", at: d.data().requestedAt?.toDate?.() || null }))
      .sort((a, b) => (a.at?.getTime() || 0) - (b.at?.getTime() || 0));
    renderJoinRequests(reqs);
  } catch (err) {
    console.error(err);
    if (token === joinToken) showToast("가입 신청을 불러오지 못했어요", true);
  }
}

function renderJoinRequests(reqs) {
  $("joinCard").hidden = reqs.length === 0; // 신청이 없으면 숨긴다
  $("joinTitle").textContent = `팀원 가입 신청 ${reqs.length}건`;
  $("joinRows").replaceChildren(...reqs.map((r) => {
    const row = document.createElement("div");
    row.className = "join-row";
    const nameInput = document.createElement("input"); // 승인 전에 이름을 고칠 수 있다
    nameInput.type = "text";
    nameInput.maxLength = 20;
    nameInput.value = r.name;
    const email = document.createElement("span");
    email.className = "jr-email";
    email.textContent = r.email;
    const time = document.createElement("span");
    time.className = "jr-time";
    time.textContent = r.at ? r.at.toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" }) : "";
    const ok = document.createElement("button");
    ok.type = "button";
    ok.className = "primary";
    ok.textContent = "승인";
    const no = document.createElement("button");
    no.type = "button";
    no.className = "danger";
    no.textContent = "거절";
    ok.addEventListener("click", () => approveRequest(r, nameInput, [ok, no]));
    no.addEventListener("click", () => rejectRequest(r, [ok, no]));
    row.append(nameInput, email, time, ok, no);
    return row;
  }));
}

// 승인: members/{이메일}에 name 한 칸을 만들고 신청 문서를 지운다 (한 번에)
async function approveRequest(r, nameInput, btns) {
  const name = nameInput.value.trim();
  if (name.length < 1 || name.length > 20) {
    showToast("이름은 1~20자로 적어 주세요", true);
    return;
  }
  btns.forEach((b) => (b.disabled = true));
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "members", r.email), { name });
    batch.delete(doc(db, "joinRequests", r.email));
    await batch.commit();
    showToast(`${name} 님을 승인했어요`);
    await Promise.all([loadJoinRequests(), loadLeaderTable(), dashActive ? loadDashboard() : null]);
  } catch (err) {
    console.error(err);
    showToast("승인하지 못했어요. 이미 명단에 있는 이메일인지 확인해 주세요", true);
    btns.forEach((b) => (b.disabled = false));
  }
}

// 거절: 확인 창 뒤 신청 문서만 지운다
async function rejectRequest(r, btns) {
  if (!(await askConfirm(`${r.name} (${r.email}) 님의 가입 신청을 거절할까요?`, "거절"))) return;
  btns.forEach((b) => (b.disabled = true));
  try {
    await deleteDoc(doc(db, "joinRequests", r.email));
    showToast("가입 신청을 거절했어요");
    await loadJoinRequests();
  } catch (err) {
    console.error(err);
    showToast("거절하지 못했어요", true);
    btns.forEach((b) => (b.disabled = false));
  }
}

/* ---------- 대시보드 탭 (읽기 전용, 새로 저장하는 데이터 없음) ---------- */
let dashActive = false;
let dashToken = 0;
const DASH_WEEKS = 8;
const LOW_RATE = 0.7; // 70% 아래는 빨간 막대

const shortWeek = (w) => `${w.slice(5, 7)}/${w.slice(8)}`;
const pct = (r) => Math.round(r * 100);
function signed(n, unit) {
  if (n === 0) return "변동 없음";
  return `${n > 0 ? "▲" : "▼"}${Math.abs(n)}${unit}`;
}
function setDashTab(name) {
  dashActive = name === "dash";
  $("tabWeekly").hidden = dashActive;
  $("tabDash").hidden = !dashActive;
  $("tabBtnWeekly").classList.toggle("active", !dashActive);
  $("tabBtnDash").classList.toggle("active", dashActive);
  if (dashActive) loadDashboard();
}

async function loadDashboard() {
  const token = ++dashToken;
  // 고른 주를 끝으로 최근 8주 (오래된 주 → 고른 주)
  const weeks = Array.from({ length: DASH_WEEKS }, (_, i) => addDays(leaderWeek, -7 * (DASH_WEEKS - 1 - i)));
  try {
    // reports는 where week in [8주] 한 번으로. (제출된 보고만 읽을 수 있도록 규칙이 요구해서 status 조건을 함께 건다)
    const [reportSnap, memberSnap] = await Promise.all([
      getDocs(query(collection(db, "reports"), where("week", "in", weeks), where("status", "==", "submitted"))),
      getDocs(collection(db, "members"))
    ]);
    if (token !== dashToken) return;

    // 제출 여부는 members 명단의 이메일로 판단 (이름 아님)
    const members = memberSnap.docs
      .map((d) => ({ email: d.id.toLowerCase(), name: d.data().name || d.id }))
      .sort(byName);
    const memberEmails = new Set(members.map((m) => m.email));
    const submitted = new Map(weeks.map((w) => [w, new Set()]));
    const issues = new Map(weeks.map((w) => [w, 0]));
    for (const d of reportSnap.docs) {
      const r = d.data();
      const email = String(r.email || "").toLowerCase();
      if (!memberEmails.has(email) || !submitted.has(r.week)) continue;
      submitted.get(r.week).add(email);
      if (String(r.issue || "").trim()) issues.set(r.week, issues.get(r.week) + 1);
    }
    renderDashboard(weeks, members, submitted, issues);
  } catch (err) {
    console.error(err);
    if (token === dashToken) showToast("대시보드를 불러오지 못했어요", true);
  }
}

function renderDashboard(weeks, members, submitted, issues) {
  const total = members.length;
  const rates = weeks.map((w) => (total ? submitted.get(w).size / total : null));
  const last = weeks.length - 1;
  const cur = weeks[last];
  const prev = weeks[last - 1];

  // 같은 이름이 둘 이상이면 이름 옆에 이메일
  const nameCount = new Map();
  for (const m of members) nameCount.set(m.name, (nameCount.get(m.name) || 0) + 1);
  const label = (m) => (nameCount.get(m.name) > 1 ? `${m.name} (${m.email})` : m.name);

  // 카드 1: 고른 주 제출률
  if (total === 0) {
    $("dRate").textContent = "-";
    $("dRateSub").textContent = "등록된 명단이 없어요";
  } else {
    $("dRate").textContent = `${pct(rates[last])}%`;
    $("dRateSub").textContent =
      `${submitted.get(cur).size}/${total}명 · 지난주 대비 ${signed(pct(rates[last]) - pct(rates[last - 1]), "%p")}`;
  }
  // 카드 2: 8주 평균
  if (total === 0) {
    $("dAvg").textContent = "-";
    $("dAvgSub").textContent = "";
  } else {
    const avg = rates.reduce((a, b) => a + b, 0) / rates.length;
    $("dAvg").textContent = `${pct(avg)}%`;
    $("dAvgSub").textContent = `${shortWeek(weeks[0])} ~ ${shortWeek(cur)} (${DASH_WEEKS}주)`;
  }
  // 카드 3: 이슈·요청 건수
  $("dIssue").textContent = `${issues.get(cur)}건`;
  $("dIssueSub").textContent = `지난주 대비 ${signed(issues.get(cur) - issues.get(prev), "건")}`;
  // 카드 4: 최근 2주 연속 미제출
  const streak = members.filter((m) => !submitted.get(cur).has(m.email) && !submitted.get(prev).has(m.email));
  $("dMiss2").textContent = `${streak.length}명`;
  $("dMiss2Names").textContent = streak.length ? streak.map(label).join(", ") : "없어요";
  const streakSet = new Set(streak.map((m) => m.email));

  // 막대그래프 (CSS로만)
  const makeBars = (box, values, maxValue, textOf, classOf) => {
    box.replaceChildren(...weeks.map((w, i) => {
      const col = document.createElement("div");
      col.className = "bar-col" + (i === last ? " sel" : "");
      const val = document.createElement("div");
      val.className = "bar-val";
      val.textContent = values[i] === null ? "-" : textOf(values[i]);
      const area = document.createElement("div");
      area.className = "bar-area";
      const bar = document.createElement("div");
      bar.className = "bar " + classOf(values[i]) + (i === last ? " sel" : "");
      bar.style.height = `${maxValue > 0 && values[i] ? Math.min(100, (values[i] / maxValue) * 100) : 0}%`;
      area.append(bar);
      const lab = document.createElement("div");
      lab.className = "bar-label";
      lab.textContent = shortWeek(w);
      col.append(val, area, lab);
      return col;
    }));
  };
  makeBars($("barsRate"), rates, 1, (r) => `${pct(r)}%`, (r) => (r !== null && r < LOW_RATE ? "low" : ""));
  const issueCounts = weeks.map((w) => issues.get(w));
  makeBars($("barsIssue"), issueCounts, Math.max(1, ...issueCounts), (n) => String(n), () => "issue");

  // 사람별 8주 제출 현황표
  const head = document.createElement("tr");
  const thName = document.createElement("th");
  thName.textContent = "이름";
  head.append(thName);
  weeks.forEach((w, i) => {
    const th = document.createElement("th");
    th.className = "dot" + (i === last ? " sel-week" : "");
    th.textContent = shortWeek(w);
    head.append(th);
  });
  const thRate = document.createElement("th");
  thRate.className = "dot";
  thRate.textContent = "제출률";
  head.append(thRate);
  $("dHead").replaceChildren(head);

  const rows = members.map((m) => {
    const tr = document.createElement("tr");
    if (streakSet.has(m.email)) tr.className = "streak";
    const tdName = document.createElement("td");
    tdName.textContent = m.name;
    if (nameCount.get(m.name) > 1) {
      const em = document.createElement("span");
      em.className = "email";
      em.textContent = m.email;
      tdName.append(em);
    }
    tr.append(tdName);
    let count = 0;
    for (const w of weeks) {
      const yes = submitted.get(w).has(m.email);
      if (yes) count++;
      const td = document.createElement("td");
      td.className = "dot " + (yes ? "yes" : "no");
      td.textContent = yes ? "●" : "○";
      td.title = yes ? "제출" : "미제출";
      tr.append(td);
    }
    const tdRate = document.createElement("td");
    tdRate.className = "dot";
    tdRate.textContent = `${pct(count / weeks.length)}%`;
    tr.append(tdRate);
    return tr;
  });
  if (rows.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = weeks.length + 2;
    td.textContent = "등록된 명단이 없어요";
    tr.append(td);
    rows.push(tr);
  }
  $("dRows").replaceChildren(...rows);
}

/* ---- 한 번에 합치기 / 복사 / CSV ---- */
// 줄바꿈이 있는 글은 둘째 줄부터 들여써서 항목이 구분되게 한다
const indentLines = (text) => (text.trim() ? text.trim().split(/\r?\n/).join("\n    ") : "-");

function buildCombinedText() {
  const lines = [`[${leaderWeek} 주] 주간보고 제출 ${leaderReports.length}명`, ""];
  for (const r of leaderReports) {
    lines.push(`■ ${r.name}`);
    lines.push(`- 지난주 실적: ${indentLines(r.done)}`);
    lines.push(`- 이번 주 계획: ${indentLines(r.plan)}`);
    lines.push(`- 이슈·요청: ${indentLines(r.issue)}`);
    lines.push("");
  }
  return lines.join("\n").trimEnd();
}

function showCombined() {
  if (leaderReports.length === 0) {
    showToast("제출된 보고가 없어요", true);
    return null;
  }
  const text = buildCombinedText();
  $("combinedText").value = text;
  $("combinedWrap").hidden = false;
  return text;
}

async function copyCombined() {
  const text = showCombined();
  if (text === null) return;
  // 1순위: 클립보드 API, 막히면 2순위: 글 칸을 선택해 복사 명령 실행
  try {
    await navigator.clipboard.writeText(text);
    showToast("합친 글을 복사했어요");
    return;
  } catch (err) {
    console.warn("clipboard API 실패, 대체 방식으로 복사합니다", err);
  }
  const box = $("combinedText");
  box.readOnly = false;
  box.focus();
  box.select();
  box.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  box.readOnly = true;
  if (ok) {
    showToast("합친 글을 복사했어요");
  } else {
    showToast("자동 복사가 막혀 있어요. 선택된 글을 Ctrl+C로 복사해 주세요", true);
  }
}

// 큰따옴표로 감싸고, 칸 안의 큰따옴표는 두 개로. 앞 공백을 빼고 = + - @ 로 시작하면 맨 앞에 작은따옴표를 붙여 수식 실행을 막는다
function csvCell(value) {
  let v = String(value ?? "");
  if (/^[=+\-@]/.test(v.trimStart())) v = "'" + v;
  return `"${v.replace(/"/g, '""')}"`;
}

function downloadCsv() {
  if (leaderReports.length === 0) {
    showToast("제출된 보고가 없어요", true);
    return;
  }
  const header = ["주차", "이름", "이메일", "지난주 실적", "이번 주 계획", "이슈·요청"];
  const rows = leaderReports.map((r) => [leaderWeek, r.name, r.email, r.done, r.plan, r.issue]);
  const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }); // BOM: 엑셀에서 한글이 깨지지 않게
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `주간보고_${leaderWeek}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast("CSV를 내려받았어요");
}

if (page === "leader") {
  $("tabBtnWeekly").addEventListener("click", () => setDashTab("weekly"));
  $("tabBtnDash").addEventListener("click", () => setDashTab("dash"));
  $("combineBtn").addEventListener("click", () => {
    if (showCombined() !== null) showToast("합친 글을 만들었어요");
  });
  $("copyBtn").addEventListener("click", copyCombined);
  $("csvBtn").addEventListener("click", downloadCsv);
  $("prevWeek").addEventListener("click", () => leaderActive && setLeaderWeek(addDays(leaderWeek, -7)));
  $("nextWeek").addEventListener("click", () => leaderActive && setLeaderWeek(addDays(leaderWeek, 7)));
  $("weekDate").addEventListener("change", (e) => {
    if (!leaderActive || !e.target.value) return;
    setLeaderWeek(ymd(mondayOf(parseYmd(e.target.value))));
  });
}

if (page === "member") {
  $("loadLastBtn").addEventListener("click", () => me && loadLastPlan());
  $("draftBtn").addEventListener("click", () => me && saveReport("draft"));
  $("saveBtn").addEventListener("click", () => me && saveReport("submitted"));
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
  // 관리자인지는 admins 컬렉션에 내 uid와 같은 ID의 문서가 있는지로 확인
  if (await exists("admins", user.uid)) {
    showView("viewApp");
    startLeader();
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
  if (page === "member") {
    unwatchMember();
    clearReports();
  }
  if (page === "leader") clearLeader();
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
