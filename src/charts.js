// Every chart is plain HTML, so its labels stay selectable, scale with the
// reader's text size and need no library. Positions come from the data rows.

// Horizontal levels share one zero baseline. The printed value is in <strong>.
function drawLevels(id, items, places, limit, subject) {
  const bars = [];
  byId(id).replaceChildren(...items.map(([label, value]) => {
    const row = el("div", undefined, "level-row");
    const caption = el("span", label, "level-label");
    caption.prepend(el("i"));
    const rail = el("span", undefined, "track");
    const bar = el("b");
    bars.push(bar);
    rail.append(bar);
    row.append(caption, rail, el("strong", fmt(value, places)));
    return row;
  }));
  moveBars(id, bars, items.map(([, value]) => value), limit, subject);
}
// An earlier value can lie beyond the end of a new scale. It starts at the edge.
function moveBars(id, bars, values, limit, subject) {
  const paint = shown => bars.forEach((bar, i) => {
    bar.style.width = Math.min(100, shown[i] * 100 / limit) + "%";
  });
  moveMarks(id, values, paint, {subject, origin:values.map(() => 0)});
}

// Round up to 1, 2, 2.5 or 5 times a power of ten for a readable scale end.
function niceLimit(value) {
  if (!(value > 0)) return 1;
  const unit = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find(n => n * unit >= value * 0.999999);
  return Number((step * unit).toPrecision(3));
}
function tickText(value) {
  if (value === 0) return "0";
  const size = Math.abs(value) < 0.001 ? value.toExponential() : String(Number(value.toPrecision(3)));
  return ((value > 0 ? "+" : "") + size).replaceAll("-", "−");
}

// Two steps and their total, all measured from the starting level. The first
// arrow runs from the start to the reference. The correction continues from
// there. The net change returns to the start line, so its direction can
// disagree with the correction without looking like a mistake.
//
// smallest keeps a slider's axis steady instead of rescaling at every step.
function drawChange(id, start, reference, correction, net, places, {subject, smallest = 0, stage = 3, play} = {}) {
  const first = reference - start;
  const limit = niceLimit(Math.max(smallest, Math.abs(first), Math.abs(net)));
  const at = value => 50 + Math.max(-1, Math.min(1, value / limit)) * 50;
  const steps = [
    ["To reference", 0, first, "reference"],
    ["Correction", first, net, "correction", correction],
    ["Net change", 0, net, "net"],
  ];
  const marks = [], joins = [];
  const rows = steps.map(([label, from, to, kind, exact = to - from], i) => {
    const row = el("div", undefined, "change-row " + kind + (i < stage ? "" : " later"));
    const plot = el("span", undefined, "change-plot");
    plot.setAttribute("aria-hidden", "true");
    if (i < 2) plot.append(joins[i] = el("i", undefined, "join"));
    plot.append(marks[i] = el("i"));
    row.append(el("span", label), plot, el("span", signed(exact, places)));
    return row;
  });
  const scale = el("div", undefined, "change-scale");
  scale.setAttribute("aria-hidden", "true");
  const ends = el("span");
  ends.append(el("span", tickText(-limit)), el("span", "Start"), el("span", tickText(limit)));
  scale.append(ends);
  const sides = el("div", undefined, "change-sides");
  sides.setAttribute("aria-hidden", "true");
  const names = el("span");
  names.append(el("span", "Lower"), el("span", "Higher"));
  sides.append(names);
  const host = byId(id);
  host.replaceChildren(sides, ...rows, scale);
  const paint = shown => marks.forEach((mark, i) => {
    const from = at(shown[2*i]), to = at(shown[2*i + 1]), width = Math.abs(to - from);
    // A change too small to draw becomes a dot. It never disappears.
    const small = width < 1.5;
    mark.className = small ? "dot" : to > from ? "arrow up" : "arrow down";
    mark.style.left = Math.min(from, to) + (small ? width / 2 : 0) + "%";
    mark.style.width = small ? "" : width + "%";
    if (joins[i]) joins[i].style.left = to + "%";
  });
  // Every arrow draws outward from the point where that step begins.
  const drawn = [0, first, first, net, 0, net], origin = [0, 0, first, first, 0, 0];
  const begin = play && stage ? drawn.map((value, i) => i >> 1 === stage - 1 ? origin[i] : value) : undefined;
  moveMarks(id, drawn, paint, {subject, origin, begin, ms:begin ? 520 : 280});
  if (subject !== undefined && host.subject === subject && host.limit !== limit) flagScale(ends);
  Object.assign(host, {subject, limit});
}

// The study axis marks the estimate and one standard error on either side.
function drawEffect(effect, error, subject) {
  const limit = Math.max(2, Math.ceil(Math.abs(effect) + error));
  const at = value => 50 + value * 50 / limit;
  const whisker = byId("study-error");
  // A precise estimate has a whisker shorter than its own marker. The note
  // beside the chart then gives the number instead.
  const small = error > 0 && error / limit < 0.035;
  whisker.hidden = !error || small;
  // A new gene's estimate moves out from the line that means equal levels.
  moveMarks("study-axis", [effect, error], ([middle, reach]) => {
    byId("study-mark").style.left = at(middle) + "%";
    whisker.style.left = at(middle - reach) + "%";
    whisker.style.width = at(middle + reach) - at(middle - reach) + "%";
  }, {subject, origin:[0, 0]});
  const step = Math.ceil(limit / 3);
  const ticks = [];
  for (let n = -Math.floor(limit / step) * step; n <= limit; n += step) {
    const tick = el("span", tickText(n));
    if (n !== 0 && Math.abs(n) + step <= limit) tick.className = "minor";
    tick.append(el("small", n === 0 ? "Equal" : n > 0 ? 2 ** n + "×" : "1/" + 2 ** -n));
    tick.style.left = at(n) + "%";
    ticks.push(tick);
  }
  byId("study-ticks").replaceChildren(...ticks);
  return small;
}
