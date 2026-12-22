// Motion shows what changed. It never carries information of its own: every
// printed number is final from the first frame, and only marks move.
//
// The system setting decides at first. The button overrides it for this page,
// in either direction, and following resumes when the two agree again.
const calmSystem = matchMedia("(prefers-reduced-motion: reduce)");
const motionButton = byId("motion");
const motionListeners = [];
let followMotion = true;
const motionOn = () => document.documentElement.dataset.motion !== "off";
function setMotion(on) {
  document.documentElement.dataset.motion = on ? "on" : "off";
  motionButton.setAttribute("aria-pressed", String(on));
  motionButton.title = on ? "Turn animations off" : "Turn animations on";
  if (!on) settleCharts();
  for (const listener of motionListeners) listener(on);
}

// A chart is a list of plain numbers and a function that paints them. While a
// change plays, the same function paints values on the way between two states,
// so each mark agrees with the current axis in every frame.
//
// subject names what the marks stand for. If it stays the same, the marks glide
// from wherever they are now, even in the middle of an earlier change. A new
// subject starts from its own origin, because sliding one gene's mark into
// another's would suggest that the first gene had changed.
const tracks = new Map();
let arriving = true;
function moveMarks(id, to, paint, {subject, origin = to, begin, ms = 280} = {}) {
  const last = tracks.get(id);
  if (last) cancelAnimationFrame(last.frame);
  const track = {subject, to, paint, shown:to, frame:0};
  tracks.set(id, track);
  const still = !begin && (subject === undefined || !last) || arriving || !motionOn() || byId(id).closest("[hidden]");
  const from = begin || (last && last.subject === subject && last.to.length === to.length ? last.shown : origin);
  if (still || from.every((value, i) => value === to[i])) return paint(to);
  let started;
  const step = now => {
    started ??= now;
    const t = Math.min(1, (now - started) / ms), eased = 1 - (1 - t) ** 3;
    track.shown = t === 1 ? to : to.map((value, i) => from[i] + (value - from[i]) * eased);
    paint(track.shown);
    if (t < 1) track.frame = requestAnimationFrame(step);
  };
  track.shown = from;
  paint(from);
  track.frame = requestAnimationFrame(step);
}
function settleCharts() {
  for (const track of tracks.values()) {
    cancelAnimationFrame(track.frame);
    if (track.shown !== track.to) track.paint(track.shown = track.to);
  }
}
// Draw a page at rest. Opening a chapter is not a change in the data.
function atRest(draw) {
  arriving = true;
  try { draw(); } finally { arriving = false; }
}
// Point out an axis whose numbers have just changed under the same marks.
function flagScale(node) {
  if (motionOn() && !arriving) node.animate([{backgroundColor:"var(--tint)"}, {backgroundColor:"transparent"}], 900);
}

setMotion(!calmSystem.matches);
calmSystem.addEventListener("change", event => { if (followMotion) setMotion(!event.matches); });
motionButton.addEventListener("click", () => {
  const on = !motionOn();
  followMotion = on !== calmSystem.matches;
  setMotion(on);
});
