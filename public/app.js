import { firebaseConfig } from "./firebase-config.js";

document.getElementById("status").textContent =
  firebaseConfig.projectId === "YOUR_PROJECT_ID"
    ? "firebase-config.js 를 채워 주세요."
    : "Firebase 프로젝트: " + firebaseConfig.projectId;
