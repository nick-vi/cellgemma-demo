// Say what an action did, and no more than the page can know. A browser does
// not report whether a download was saved, so the message says it was sent.
const notice = byId("toast");
let noticeTimer;
function notify(text, failed = false) {
  clearTimeout(noticeTimer);
  notice.classList.toggle("failed", failed);
  // Repeating the same action should be announced again.
  fill("toast-text", "");
  notice.classList.add("shown");
  requestAnimationFrame(() => fill("toast-text", text));
  if (!failed) noticeTimer = setTimeout(dismiss, 7000);
}
function dismiss() {
  clearTimeout(noticeTimer);
  notice.classList.remove("shown");
  fill("toast-text", "");
}
byId("toast-close").addEventListener("click", dismiss);
window.addEventListener("hashchange", dismiss);
// Make way for a control that takes the focus underneath the message.
document.addEventListener("focusin", event => {
  if (!notice.classList.contains("shown") || notice.contains(event.target)) return;
  const a = event.target.getBoundingClientRect(), b = notice.getBoundingClientRect();
  if (a.bottom > b.top && a.top < b.bottom && a.right > b.left && a.left < b.right) dismiss();
});
function fileSize(bytes) {
  return bytes < 1000 ? bytes + " bytes" : bytes < 1e6 ? Math.round(bytes / 1000) + " KB" : (bytes / 1e6).toFixed(1) + " MB";
}
