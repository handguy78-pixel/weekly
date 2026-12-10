// 디자인 단계: 토스트 모양만 미리 보여 주는 코드입니다. (실제 기능은 3번부터 붙입니다)
const toast = document.getElementById("toast");
let timer;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(timer);
  timer = setTimeout(() => toast.classList.remove("show"), 2200);
}

document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-toast]");
  if (btn) showToast(btn.dataset.toast);
});
