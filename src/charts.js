// Every chart is plain HTML, so its labels stay selectable, scale with the
// reader's text size and need no library. Positions come from the data rows.

// Horizontal levels share one zero baseline. The printed value is in <strong>.
function drawLevels(id, items, places, limit) {
  byId(id).replaceChildren(...items.map(([label, value]) => {
    const row = el("div", undefined, "level-row");
    const caption = el("span", label, "level-label");
    caption.prepend(el("i"));
    const rail = el("span", undefined, "track");
    const bar = el("b");
    bar.style.width = value * 100 / limit + "%";
    rail.append(bar);
    row.append(caption, rail, el("strong", fmt(value, places)));
    return row;
  }));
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
function drawChange(id, start, reference, correction, net, places) {
  const first = reference - start;
  const limit = niceLimit(Math.max(Math.abs(first), Math.abs(net)));
  const at = value => 50 + value * 50 / limit;
  const steps = [
    ["To reference", 0, first, "reference"],
    ["Correction", first, net, "correction", correction],
    ["Net change", 0, net, "net"],
  ];
  const rows = steps.map(([label, from, to, kind, exact = to - from], i) => {
    const row = el("div", undefined, "change-row " + kind);
    const plot = el("span", undefined, "change-plot");
    plot.setAttribute("aria-hidden", "true");
    const width = Math.abs(at(to) - at(from));
    // A change too small to draw becomes a dot. It never disappears.
    const mark = el("i", undefined, width < 1.5 ? "dot" : to > from ? "arrow up" : "arrow down");
    mark.style.left = Math.min(at(from), at(to)) + (width < 1.5 ? width / 2 : 0) + "%";
    if (width >= 1.5) mark.style.width = width + "%";
    if (i < 2) {
      const join = el("i", undefined, "join");
      join.style.left = at(to) + "%";
      plot.append(join);
    }
    plot.append(mark);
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
  byId(id).replaceChildren(sides, ...rows, scale);
}

// The study axis marks the estimate and one standard error on either side.
function drawEffect(effect, error) {
  const limit = Math.max(2, Math.ceil(Math.abs(effect) + error));
  const at = value => 50 + value * 50 / limit;
  byId("study-mark").style.left = at(effect) + "%";
  const whisker = byId("study-error");
  // A precise estimate has a whisker shorter than its own marker. The note
  // beside the chart then gives the number instead.
  const small = error > 0 && error / limit < 0.035;
  whisker.hidden = !error || small;
  whisker.style.left = at(effect - error) + "%";
  whisker.style.width = at(effect + error) - at(effect - error) + "%";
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
