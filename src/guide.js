"use strict";
const data = JSON.parse(document.getElementById("lesson-data").textContent);
const byId = id => document.getElementById(id);
const fill = (id, value) => { byId(id).textContent = value; };
const nav = document.querySelectorAll(".sections a");
const names = ["cell", "simulate", "replay", "sources"];

function showPage(focus) {
  const key = location.hash.slice(1);
  if (key === "lesson" || key === "attribution") return;
  const id = names.includes(key) ? key : "cell";
  names.forEach(name => { byId("page-" + name).hidden = name !== id; });
  for (const link of nav) {
    if (link.hash === "#" + id) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  document.title = byId("page-" + id).querySelector("h1").textContent + " · Reading CellGemma";
  if (focus) byId("lesson").focus({preventScroll: true});
  window.scrollTo(0, 0);
}

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

const maximum = Math.max(...data.cells.map(c => c.top[0][1]));
function barRow(label, value, maximum, decimals) {
  const row = el("div", undefined, "bar");
  row.setAttribute("role", "listitem");
  const track = el("div", undefined, "track");
  const bar = el("i");
  bar.style.width = (value / maximum * 100) + "%";
  track.append(bar);
  row.append(el("span", label), track, el("span", value.toFixed(decimals)));
  return row;
}

function selectCell(index) {
  const cell = data.cells[index];
  document.querySelectorAll("[data-cell]").forEach((button, i) => {
    button.setAttribute("aria-pressed", String(index === i));
    button.setAttribute("aria-label", "Cell " + data.cells[i].letter);
    button.textContent = (i === index ? "Cell " : "") + data.cells[i].letter;
  });
  byId("bars").replaceChildren(...cell.top.map(([symbol, value]) =>
    barRow(symbol, value, maximum, 2)));
  fill("cell-note", "Cell " + cell.letter + "’s top reading is for " + cell.top[0][0] + ".");
  fill("cell-stats", "Cell " + cell.letter + " (" + cell.id + ") has " +
    cell.positive.toLocaleString("en-US") + " positive values across " +
    data.total.toLocaleString("en-US") + " genes.");
  fill("gene-list", cell.top.map(([gene]) => gene).join(" "));
}
document.querySelectorAll("[data-cell]").forEach((button, i) => {
  button.addEventListener("click", () => selectCell(i));
});

// Only the bundled, fixed CSV is read. Its symbols contain no commas or quotes.
const readings = new Map(data.downloads["controls.csv"].trimEnd().split("\n").slice(1).map(line => {
  const [symbol, ...values] = line.split(",");
  return [symbol, values.map(Number)];
}));
function lookup() {
  const symbol = byId("symbol").value.trim().toUpperCase();
  const values = readings.get(symbol);
  byId("gene-values").replaceChildren();
  if (!values) {
    fill("gene-status", "No matching symbol in this file. A missing row is different from a measured zero. Try GAPDH.");
    return;
  }
  fill("gene-status", symbol + " · Processed RNA values before the test drug");
  byId("gene-values").replaceChildren(...values.map((v, i) =>
    barRow("Cell " + data.cells[i].letter, v, Math.max(...values) || 1, 6)));
}
byId("lookup").addEventListener("submit", event => {
  event.preventDefault();
  lookup();
});
byId("symbol").addEventListener("input", () => {
  byId("gene-values").replaceChildren();
  fill("gene-status", "Press Enter or choose Look up to compare this gene.");
});

function fmt(n, places) { return n.toFixed(places).replace("-", "−"); }
function signed(n, places = 0) { return (n > 0 ? "+" : "") + fmt(n, places); }
function relative(n, places) {
  if (Math.abs(n) < 1e-7) return "equal to";
  return fmt(Math.abs(n), places) + (n > 0 ? " above" : " below");
}
function drawLevels(id, items, places, limit) {
  byId(id).replaceChildren(...items.map(([label, value]) => {
    const column = el("div", undefined, "column");
    const well = el("div", undefined, "well");
    const bar = el("b");
    bar.style.height = (value / limit * 76) + "%";
    if (value === 0) bar.style.border = "0";
    well.append(el("strong", fmt(value, places)), bar);
    const caption = el("div", label, "level-label");
    caption.prepend(el("i"));
    column.append(well, caption);
    return column;
  }));
}

const preset = byId("preset");
data.synthetic.forEach((row, index) => preset.add(new Option(row.label, String(index))));
const custom = new Option("Custom values", "custom");
custom.disabled = true;
preset.add(custom);

function showSimulation() {
  const start = Number(byId("start").value);
  const shift = Number(byId("shift").value);
  const ref = Math.max(0, start + shift);
  byId("adjust").min = String(Math.max(-5, -ref));
  const extra = Number(byId("adjust").value);
  const result = ref + extra;
  fill("start-out", String(start));
  fill("shift-out", signed(shift));
  fill("adjust-out", signed(extra));
  drawLevels("sim-levels", [["Start", start], ["Reference", ref], ["Result", result]], 0, Math.max(10, start, ref, result));
  fill("sim-sentence", "The result is " + relative(extra, 0) + " the reference and " +
    relative(result - start, 0) + " the starting level." +
    (start + shift < 0 ? " The reference stops at zero." : ""));
  fill("sim-math", [
    "Reference = max(0, " + start + " + (" + signed(shift) + ")) = " + ref,
    "Result = " + ref + " + (" + signed(extra) + ") = " + result,
    "Net change = " + result + " − " + start + " = " + signed(result - start)
  ].join("\n"));
  return [start, shift, extra, ref, result, result - start];
}

function choosePreset(index) {
  const row = data.synthetic[index];
  preset.value = String(index);
  byId("start").value = row.start;
  byId("shift").value = row.usual_shift;
  byId("adjust").min = "-5";
  byId("adjust").value = row.correction;
  showSimulation();
}
preset.addEventListener("change", () => choosePreset(Number(preset.value)));
for (const id of ["start", "shift", "adjust"]) {
  byId(id).addEventListener("input", () => {
    preset.value = "custom";
    showSimulation();
  });
}
byId("reset").addEventListener("click", () => choosePreset(0));
byId("save").addEventListener("click", () => {
  const columns = Object.keys(data.synthetic[0]);
  const row = ["synthetic", preset.selectedOptions[0].text, ...showSimulation()];
  const csv = [columns, row].map(values => values.join(",") + "\n").join("");
  saveCSV("synthetic-example.csv", csv);
});
for (const button of document.querySelectorAll("[data-file]")) {
  const file = button.dataset.file;
  button.addEventListener("click", () => saveCSV(file, data.downloads[file]));
}
function saveCSV(name, csv) {
  const url = URL.createObjectURL(new Blob([csv], {type:"text/csv;charset=utf-8"}));
  const a = el("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function selectGene(index) {
  const row = data.recording[index];
  const x = +row.control_A, ref = +row.reference, pred = +row.prediction;
  document.querySelectorAll("#genes button").forEach((button, i) => {
    button.setAttribute("aria-pressed", String(i === index));
  });
  fill("gene-name", row.gene);
  drawLevels("run-levels", [["Control", x], ["Reference", ref], ["Prediction", pred]],
    4, Math.max(x, ref, pred));
  fill("run-sentence", "The prediction for " + row.gene + " is " + relative(+row.correction, 4) +
    " the reference and " + relative(+row.net_change, 4) + " the control.");
  const mark = row.sign ? row.sign + row.gene + " (tag " + row.tag_position + " in the saved list)"
                        : "No tag for " + row.gene + " in the saved list";
  fill("run-math", [mark, "Control         " + fmt(x, 6),
    "Average shift  " + signed(+row.mean_shift, 6),
    "Reference       " + fmt(ref, 6),
    "Correction     " + signed(+row.correction, 6),
    "Prediction      " + fmt(pred, 6),
    "Net change     " + signed(+row.net_change, 6)].join("\n"));
}
data.recording.forEach((row, index) => {
  const button = el("button", row.gene);
  const tag = row.sign === "+" ? "Plus tag" : row.sign === "-" ? "Minus tag" : "No tag";
  button.append(el("small", tag));
  button.addEventListener("click", () => selectGene(index));
  byId("genes").append(button);
});

selectCell(0);
lookup();
choosePreset(0);
selectGene(0);
showPage(false);
window.addEventListener("hashchange", () => showPage(true));
