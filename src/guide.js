"use strict";
const byId = id => document.getElementById(id);
const fill = (id, text) => { byId(id).textContent = text; };
const all = selector => Array.from(document.querySelectorAll(selector));
const data = JSON.parse(byId("lesson-data").textContent);
const {profiles, downloads, runs} = data;
const runLetters = Object.keys(runs);
let info = runs[runLetters[0]].info;
const design = data.study.condition;
let cfg = info.generation;
const nav = all(".sections a");
const symbols = [];
let page = "profile";
let gene = "MDM2";
let focusProfile = info.profile;

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

// These three pinned CSVs use simple numeric fields and gene symbols. The
// build checks that no quoted CSV fields are present. No arbitrary file input.
function table(name, files = downloads) {
  const [head, ...body] = files[name].trimEnd().split("\n");
  const keys = head.split(",");
  const index = new Map();
  for (const line of body) {
    const cells = line.split(",");
    const row = {};
    for (let i = 0; i < keys.length; i++) row[keys[i]] = cells[i];
    index.set(row.gene, row);
  }
  return index;
}
const readings = table("controls.csv");
// Parse each run only once. A new local run only contains one table.
const loadedRuns = new Map();
function predictionTable(label) {
  if (!loadedRuns.has(label)) loadedRuns.set(label, table("predictions.csv", runs[label].downloads));
  return loadedRuns.get(label);
}
let predictions;
const study = table("study.csv");
symbols.push(...readings.keys());
symbols.sort();

function showPage(moveFocus) {
  const [route, query] = location.hash.slice(1).split("?");
  const [key, requested, letter] = route.split("/");
  // In-page jumps keep the current chapter. On a fresh load there is no chapter
  // to keep, so a bookmarked or reloaded jump opens the first one.
  if (moveFocus && (key === "lesson" || key === "attribution")) return;
  const startSimulation = !key && data.ownSimulation;
  simPlayer.finish();
  const order = [...chapterNames.keys()], earlier = order.indexOf(page);
  page = startSimulation ? "simulate" : chapterNames.has(key) ? key : "profile";
  // Opening the guide is not a turn of the page. Neither is a new gene.
  if (moveFocus && order.indexOf(page) !== earlier) byId("lesson").dataset.turn = order.indexOf(page) > earlier ? "next" : "back";
  restoreView(new URLSearchParams(query));
  document.documentElement.dataset.page = page;
  for (const section of all("main>section")) section.hidden = section.id !== "page-" + page;
  for (const link of nav) {
    if (link.getAttribute("href").split("/")[0] === "#" + page) link.setAttribute("aria-current","page");
    else link.removeAttribute("aria-current");
  }
  document.title = byId("page-" + page).querySelector("h1").textContent + " · Reading CellGemma";
  const known = requested && readings.has(requested.toUpperCase());
  if (known) gene = requested.toUpperCase();
  atRest(() => selectProfile(profiles.some(p => p.letter === letter) ? letter : focusProfile));
  if (requested && !known) fill("search-status", "Unknown gene in this link. Showing " + gene + ".");
  if (moveFocus) byId("lesson").focus({preventScroll:true});
  window.scrollTo(0, 0);
  // The jumps below stop short of the header, so its size has to be known.
  measureHeader();
  if (startSimulation || sharedPart==="comparison") focusComparison();
  if (sharedPart==="step") focusExample("trace-title");
  if (sharedPart==="case") focusExample("pitfall-heading");
  if (page === "simulate" && openPractice) {
    byId("practice").open = true;
    byId("practice").scrollIntoView();
    byId("practice").querySelector("summary").focus({preventScroll:true});
    openPractice = false;
  }
}
let openPractice = false;
byId("open-practice").addEventListener("click", () => { openPractice = true; });

function suggestions() {
  const query = byId("symbol").value.trim().toUpperCase();
  const matches = query ? symbols.filter(s => s.startsWith(query)).slice(0, 10) : shortcuts;
  byId("suggestions").replaceChildren(...matches.map(s => new Option(s, s)));
}
byId("symbol").addEventListener("input", () => {
  fill("search-status", "");
  byId("symbol").removeAttribute("aria-invalid");
  suggestions();
});
byId("symbol").addEventListener("focus", event => event.target.select());
byId("lookup").addEventListener("submit", event => {
  event.preventDefault();
  const symbol = byId("symbol").value.trim().toUpperCase();
  if (!readings.has(symbol)) {
    fill("search-status", "No matching gene in the model table. A missing name is different from a value of zero. Try GAPDH.");
    byId("symbol").setAttribute("aria-invalid", "true");
    return;
  }
  showGene(symbol);
  if (page === "simulate" && data.simulation) {
    fill("search-status", "Comparing measured and simulated inputs for " + gene + ".");
    rememberPart("comparison");
    focusComparison();
  } else if (page === "simulate" || page === "sources") location.hash = fragmentFor("model");
  else {
    rememberPart("");
    fill("search-status", "Showing " + gene + " in the profile, prediction and study.");
    // From the top, bring the first chart into view. Farther down, the reader is
    // already looking at something, so update it in place.
    if (!headerTucked()) byId("page-" + page).querySelector(page === "profile" ? ".follow" : ".spread").scrollIntoView({block:"nearest"});
  }
});

const maximum = Math.max(...profiles.map(profile => profile.top[0][1]));
function profileBar(symbol, value) {
  const button = el("button", undefined, "bar");
  button.title = "Follow " + symbol;
  button.dataset.symbol = symbol;
  button.addEventListener("click", () => showGene(symbol));
  addReading(button, symbol, value, maximum, 2);
  return button;
}
// Returns the bar so that a chart can move it.
function addReading(row, label, value, limit, places) {
  const rail = el("span", undefined, "track");
  const bar = el("i");
  bar.style.width = value * 100 / limit + "%";
  rail.append(bar);
  row.append(el("span", label), rail, el("span", fmt(value, places)));
  return bar;
}
// All three lists share one scale. A gene that appears in both lists slides to
// its new place. One that was absent draws in where it belongs.
let topList = [];
function showTopGenes(top) {
  const earlier = topList;
  topList = top;
  const buttons = top.map(([symbol, value]) => profileBar(symbol, value));
  const bars = buttons.map(button => button.querySelector("i"));
  byId("bars").replaceChildren(...buttons);
  if (earlier === top) return;
  const before = top.map(([symbol]) => earlier.findIndex(([name]) => name === symbol));
  const paint = shown => buttons.forEach((button, i) => {
    const shift = shown[i] - i;
    button.style.transform = shift ? "translateY(calc(" + shift + " * (100% + 1px)))" : "";
    bars[i].style.width = shown[top.length + i] * 100 / maximum + "%";
  });
  moveMarks("bars", [...top.keys(), ...top.map(([, value]) => value)], paint, {subject:"levels",
    begin:earlier.length ? [...before.map((place, i) => place < 0 ? i : place),
      ...before.map(place => place < 0 ? 0 : earlier[place][1])] : undefined});
}
function selectProfile(letter) {
  focusProfile = letter;
  const run = runs[letter] || runs[runLetters[0]];
  if (!predictions || info.profile !== run.info.profile) {
    info = run.info;
    cfg = info.generation;
    predictions = predictionTable(info.profile);
    makeShortcuts();
    showRunDetails();
  }
  for (const button of all("[data-run]")) {
    button.setAttribute("aria-pressed", String(button.dataset.run === info.profile));
  }
  const profile = profiles.find(p => p.letter === letter);
  for (const button of all("[data-profile]")) {
    button.setAttribute("aria-pressed", String(button.dataset.profile === letter));
    button.setAttribute("aria-label", "Profile " + button.dataset.profile);
  }
  showTopGenes(profile.top);
  fill("cell-note", "Profile " + letter + " has its highest reading at " + profile.top[0][0] + ".");
  fill("cell-stats", "Profile " + letter + " (" + profile.id + ") has " +
    profile.positive.toLocaleString("en-US") + " positive readings across 19,720 genes. The model run uses profile " + info.profile + ".");
  fill("profile-depth", "Profile " + letter + " · " + profile.id + " · " +
    profile.positive.toLocaleString("en-US") + " positive readings. Google combined similar cells, scaled the total to 1,543 and applied ln(1 + x). The readings are already normalized.");
  fill("gene-list", profile.top.map(([name]) => name).join(" "));
  showGene(gene);
}
function showControlGene() {
  for (const button of all("#bars button")) {
    button.setAttribute("aria-pressed", String(button.dataset.symbol === gene));
  }
  const values = profiles.map(p => Number(readings.get(gene)["control_" + p.letter]));
  const limit = Math.max(...values) || 1;
  drawReadings("gene-values", values.map((value, i) => ["Profile " + profiles[i].letter, value]), limit, gene);
  byId("gene-values").children[profiles.findIndex(p => p.letter === focusProfile)].classList.add("chosen");
}
function drawReadings(id, items, limit, subject) {
  const bars = [];
  byId(id).replaceChildren(...items.map(([label, value]) => {
    const row = el("div", undefined, "bar");
    row.setAttribute("role", "listitem");
    bars.push(addReading(row, label, value, limit, 6));
    return row;
  }));
  moveBars(id, bars, items.map(([, value]) => value), limit, subject);
}
for (const button of all("[data-profile]")) {
  button.addEventListener("click", () => selectProfile(button.dataset.profile));
}

if (runLetters.length === 1) for (const note of all("[data-many-runs]")) note.textContent = "Bars start at zero.";
for (const group of all("[data-runs]")) {
  if (runLetters.length === 1) {
    group.parentElement.hidden = true;
    continue;
  }
  for (const label of runLetters) {
    const button = el("button", label);
    button.dataset.run = label;
    button.setAttribute("aria-label", "Profile " + label);
    button.addEventListener("click", () => selectProfile(label));
    group.append(button);
  }
}

function fmt(n, places) {
  // Do not turn a small measured or predicted number into an apparent zero.
  const fixed = n.toFixed(places);
  const visible = n !== 0 && Number(fixed) === 0 ? n.toExponential(1) : fixed;
  return visible.replaceAll("-", "−");
}
function signed(n, places = 0) { return (n > 0 ? "+" : "") + fmt(n, places); }
function relative(n, places) {
  if (n === 0) return "equal to";
  return fmt(Math.abs(n), places) + (n > 0 ? " above" : " below");
}
const preset = byId("preset");
data.synthetic.forEach((row, index) => preset.add(new Option(row.label, String(index))));
const custom = new Option("Custom values", "custom");
custom.disabled = true;
preset.add(custom);

const plus = n => (n < 0 ? " − " : " + ") + Math.abs(n);
function showSimStep(stage, [start, shift, extra, ref, result], how) {
  const stopped = start + shift < 0;
  const compared = result === start ? "equal to the start" : relative(result - start, 0) + " the start";
  const [sum, meaning] = [
    ["Start at " + start, "An imagined starting level."],
    [start + plus(shift) + " = " + fmt(start + shift, 0), stopped ? "A level cannot fall below zero, so the reference is 0." : "This is the reference."],
    [ref + plus(extra) + " = " + result, "The correction starts from the reference."],
    [(stopped ? "0" : start + plus(shift)) + plus(extra) + " = " + result, result + " is " + compared + "."]
  ][stage];
  const line = byId("sim-step");
  line.querySelector("strong").textContent = sum;
  line.querySelector("span").textContent = meaning;
  for (const button of all("[data-sim-step]")) {
    button.setAttribute("aria-pressed", String(+button.dataset.simStep === stage));
  }
  // Announce a chosen step, or the end of a playback, but not each frame of it.
  if (how && how !== "play") fill("say", sum + ". " + meaning);
}
function showSimulation(how) {
  const start = Number(byId("start").value);
  const shift = Number(byId("shift").value);
  const ref = Math.max(0, start + shift);
  const lowest = Math.max(-5, -ref);
  byId("adjust").min = String(lowest);
  // The slider's range shrinks near zero. Say why, or it looks stuck.
  byId("adjust-note").hidden = lowest === -5;
  fill("adjust-note", lowest === 0 ? "The reference is 0, so the correction can only go up. A level cannot fall below zero." :
    "The correction stops at " + fmt(lowest, 0) + " here. A level cannot fall below zero.");
  const extra = Number(byId("adjust").value);
  const result = ref + extra;
  fill("start-out", String(start));
  fill("shift-out", signed(shift));
  fill("adjust-out", signed(extra));
  const {stage} = simPlayer, play = how && how !== "end";
  const high = niceLimit(Math.max(10, start, ref, result));
  drawPath("sim-levels", {names:["Start", "Reference", "Result"], values:[start, ref, result],
    moves:[ref - start, extra], places:0, low:0, high, ends:["0", String(high)],
    kind:"simulated", subject:example, stage, play});
  drawChange("sim-change", start, ref, extra, result - start, 0, {subject:example, smallest:5, stage, play});
  showSimStep(stage, [start, shift, extra, ref, result], how);
  fill("sim-sentence", "The result is " + relative(extra, 0) + " the reference and " +
    relative(result - start, 0) + " the starting level." +
    (start + shift < 0 ? " The reference stops at zero." : ""));
  for (const {input, less, more} of steppers) {
    less.setAttribute("aria-disabled", String(+input.value <= +input.min));
    more.setAttribute("aria-disabled", String(+input.value >= +input.max));
  }
  fill("sim-math", [
    "Reference = max(0, " + start + " + (" + signed(shift) + ")) = " + ref,
    "Result = " + ref + " + (" + signed(extra) + ") = " + result,
    "Net change = " + result + " − " + start + " = " + signed(result - start)
  ].join("\n"));
  fill("arithmetic-depth", "The reference is max(0, " + start + " + (" + signed(shift) + ")) = " + ref +
    ". Adding " + signed(extra) + " gives " + result + ". Net change from the start is " + signed(result-start) + ".");
  return [start, shift, extra, ref, result, result - start];
}

// Dragging a slider changes one fictional gene. Another example is another gene.
let example = 0;
function choosePreset(index) {
  example = index;
  showWholeSum();
  const row = data.synthetic[index];
  preset.value = String(index);
  byId("start").value = row.start;
  byId("shift").value = row.usual_shift;
  byId("adjust").min = "-5";
  byId("adjust").value = row.correction;
  showSimulation();
}
preset.addEventListener("change", () => {
  choosePreset(Number(preset.value));
  rememberPart("");
});
// One tap moves a slider by exactly one. The buttons stay focusable at the end
// of the range, so keyboard focus is not lost there.
const steppers = ["start", "shift", "adjust"].map(id => {
  const input = byId(id), name = input.parentElement.querySelector("label").textContent.toLowerCase();
  const [less, more] = [[-1, "−", "Decrease "], [1, "+", "Increase "]].map(([by, sign, verb]) => {
    const button = el("button", sign, "stepper");
    button.setAttribute("aria-label", verb + name);
    button.addEventListener("click", () => {
      if (button.getAttribute("aria-disabled") === "true") return;
      input.value = Number(input.value) + by;
      input.dispatchEvent(new Event("input"));
      input.dispatchEvent(new Event("change"));
    });
    return button;
  });
  input.before(less);
  input.after(more);
  return {input, less, more};
});
let adjusting;
for (const id of ["start", "shift", "adjust"]) {
  byId(id).addEventListener("input", () => {
    preset.value = "custom";
    showWholeSum();
    showSimulation();
    // Point to the part of the chart that this slider controls.
    clearTimeout(adjusting);
    byId("page-simulate").dataset.adjusting = id;
    adjusting = setTimeout(() => delete byId("page-simulate").dataset.adjusting, 1200);
    sharedPart="";
  });
  byId(id).addEventListener("change", () => rememberPart(""));
}
byId("reset").addEventListener("click", () => {
  const same = preset.value === "0";
  choosePreset(0);
  notify(same ? "This is already the first example." :
    "Back to the first example: start 8, typical change −3, correction +2.");
  rememberPart("");
});
byId("save").addEventListener("click", () => {
  const columns = Object.keys(data.synthetic[0]);
  const row = ["synthetic", preset.selectedOptions[0].text, ...showSimulation()];
  const csv = encodeCsv([columns, row]);
  saveFile("synthetic-example.csv", csv);
});
for (const button of document.querySelectorAll("[data-file]")) {
  const file = button.dataset.file;
  button.addEventListener("click", () => {
    const selected = runs[info.profile].downloads;
    if (file in selected) saveFile(info.profile + "-" + file, selected[file]);
    else saveFile(file, downloads[file]);
  });
}
function encodeCsv(rows) {
  function field(value) {
    const text = String(value);
    return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
  }
  return rows.map(row => row.map(field).join(",") + "\n").join("");
}
function saveFile(name, csv) {
  const mime = name.endsWith(".csv") ? "text/csv" : name.endsWith(".json") ? "application/json" : "text/plain";
  const a = el("a");
  try {
    if (!("download" in a)) throw Error("No downloads");
    const file = new Blob([csv], {type: mime + ";charset=utf-8"});
    const url = URL.createObjectURL(file);
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify("Sent " + name + " (" + fileSize(file.size) + ") to your browser. Look in its downloads.");
  } catch {
    a.remove();
    notify("This browser could not save " + name + " from the page. Open the guide in Edge, Chrome, Firefox or Safari.", true);
  }
}

// Identical integer arithmetic to examples/synthetic_counts.py.
let csvPractice;
function makeCounts() {
  const cells = byId("sample-cells").valueAsNumber;
  const draws = byId("sample-draws").valueAsNumber;
  const initial = byId("sample-seed").valueAsNumber;
  const total = data.weights.reduce((acc, value) => acc + value, 0);
  const counts = data.weights.map(() => Array(cells).fill(0));
  let state = initial;
  for (let col = 0; col < cells; col++) {
    for (let j = 0; j < draws; j++) {
      state = (state * 48271) % 2147483647;
      let position = Math.floor(state * total / 2147483647);
      let k = 0;
      while (position >= data.weights[k]) position -= data.weights[k++];
      counts[k][col]++;
    }
  }
  const titles = ["fictional_gene", ...Array.from({length:cells}, (_, i) => "synthetic_" + (i + 1))];
  const matrix = [titles, ...counts.map((row, i) => ["TOY_" + String(i+1).padStart(2,"0"), ...row])];
  csvPractice = encodeCsv(matrix);
  const grid = byId("sample-table");
  grid.replaceChildren();
  const head = grid.createTHead().insertRow();
  const body = grid.createTBody();
  for (const title of titles) {
    const th = el("th", title);
    th.scope = "col";
    head.append(th);
  }
  for (const [label, ...row] of matrix.slice(1)) {
    const tr = body.insertRow();
    const name = el("th", label);
    name.scope = "row";
    tr.append(name);
    for (const count of row) tr.insertCell().textContent = count;
  }
  fill("sample-caption", "Generated " + cells + (cells === 1 ? " cell" : " cells") +
       " · " + draws + " draws each · seed " + initial + ".");
  const last = counts.length - 1;
  const zeros = counts[last].filter(x => x === 0).length;
  const probability = 100 * (1 - data.weights[last] / total) ** draws;
  const rate = probability < 0.1 ? "less than 0.1%" : "about " + probability.toFixed(1) + "%";
  fill("sample-zero", "TOY_08 represents one of the " + total + " beads in the bag. The chance of missing it on every draw in one cell is " +
       rate + ". The last row contains a zero in " + zeros + " out of " + cells + (cells === 1 ? " cell." : " cells."));
  byId("save-sample").disabled = false;
}
byId("sample-form").addEventListener("submit", event => {
  event.preventDefault();
  makeCounts();
});
byId("sample-form").addEventListener("input", () => {
  byId("save-sample").disabled = true;
  fill("sample-caption", "Generate a new table to apply these changes.");
});
byId("save-sample").addEventListener("click", () => saveFile("synthetic-counts.csv", csvPractice));

let simulatedCounts, simulatedResults, samplingTotal;
let sampleInput = "S";
function focusComparison() {
  byId("resampling").scrollIntoView();
  byId("sampling-heading").focus({preventScroll:true});
}
byId("jump-simulation").addEventListener("click", () => {
  rememberPart("comparison");
  focusComparison();
});
for (const button of all("[data-input]")) {
  button.addEventListener("click", () => {
    sampleInput = button.dataset.input;
    showResampling();
    rememberPart("comparison");
  });
}
function showResampling() {
  if (page !== "simulate" || !data.simulation) return;
  const {info: record, downloads: files} = data.simulation;
  const settings = record.generation;
  if (!simulatedCounts) {
    simulatedCounts = table("resampled-A.csv", files);
    simulatedResults = table("predictions.csv", files);
    samplingTotal = Array.from(readings.values()).reduce((sum,r)=>sum + Math.expm1(+r.control_A),0);
    byId("resampling").hidden = false;
    byId("jump-simulation").hidden = false;
    byId("own-simulation").hidden = !data.ownSimulation;
    for (const button of all("[data-sim-file]")) {
      const name = button.dataset.simFile;
      button.hidden = !(name in files);
      if (!button.hidden) button.addEventListener("click", () => {
        saveFile(name === "resampled-A.csv" ? name : "S-" + name, files[name]);
      });
    }
    for (const button of all("[data-trace-gene]")) {
      button.addEventListener("click", () => {
        sharedPart = "comparison";
        showGene(button.dataset.traceGene);
      });
    }
    const end = settings.stop_reason === "length" ? "the output limit" : "an end token";
    fill("sim-run-note", "CellGemma read the ranked lists from S and generated " +
      settings.generated_tokens.toLocaleString("en-US") + " tokens before reaching " + end +
      ". Generation used seed " + settings.seed + ". The sampling recipe uses its own seed." +
      (settings.max_new_tokens > 8192 ? " This run used an extended budget." : "") +
      (settings.generated_tokens + settings.input_tokens > 16384 ? " It exceeded the training window." : "") +
      (record.reconstruction ? " The numerical table was recovered from saved tokens." : ""));
  }
  const simulated = simulatedResults.get(gene);
  const measured = predictionTable("A").get(gene);
  const item = sampleInput === "S" ? simulated : measured;
  const selectedRun = sampleInput === "S" ? record : runs.A.info;
  for (const button of all("[data-input]")) {
    button.setAttribute("aria-pressed", String(button.dataset.input === sampleInput));
  }
  const n = Number(simulatedCounts.get(gene).synthetic_count);
  const original = Number(readings.get(gene).control_A);
  const levels = [["Measured A", original], ["Simulated S", +simulated.control],
                  ["Reference " + sampleInput, +item.reference], ["Prediction " + sampleInput, +item.prediction]];
  const bound = Math.max(original, +simulated.control, +measured.reference, +measured.prediction,
                         +simulated.reference, +simulated.prediction) || 1;
  drawReadings("resampled-levels", levels, bound, gene);
  for (const button of all("[data-trace-gene]")) {
    button.setAttribute("aria-pressed", String(button.dataset.traceGene === gene));
  }
  fill("sim-gene", gene);
  const probability = Math.expm1(original) / samplingTotal;
  const pZero = Math.exp(30000 * Math.log1p(-probability));
  const chance = pZero === 1 ? "100%" : pZero < 0.001 ? "less than 0.1%" :
    pZero > 0.999 ? "over 99.9%" : "about " + (100*pZero).toFixed(1) + "%";
  fill("sampling-probability", "For " + gene + ", the probability p of one draw landing on it is " +
    (probability === 0 ? "zero" : probability.toPrecision(4)) + ". With independent draws and replacement, " +
    "the chance of missing it every time is (1 − p) raised to the power of 30,000.");
  fill("sim-trace", gene + " came up " + n + (n === 1 ? " time" : " times") + " in 30,000 draws. " +
    (original === 0 ? "A zero weight means this gene could never be drawn." :
     "For a new set of draws, the chance of missing this gene is " + chance + "."));
  fill("sim-inference", "CellGemma’s prediction for " + sampleInput + " is " + preciseDifference(+item.net_change) +
    (sampleInput === "S" ? " the simulated start." : " the measured start.") +
    (selectedRun.generation.stop_reason === "length" ? " The signed list hit its limit and may be incomplete." : "") +
    (selectedRun.tags.roundoff_to_zero?.[gene] !== undefined ? " A one-step rounding error was set to zero." : ""));
}

let shortcuts;
function makeShortcuts() {
  byId("genes").replaceChildren();
  shortcuts = ["MDM2","HSP90AA1","GAPDH","ZMIZ2","DHRS2","TMEM176A"];
  const rows = Array.from(predictions.values());
  // Pick pedagogical examples in the published order, without ranking by effect size.
  const reversal = rows.find(r => r.tag === "+" && Number(r.occurrences) === 1 &&
    Number(r.correction) >= 0.0001 && Number(r.net_change) <= -0.0001);
  if (reversal && !shortcuts.includes(reversal.gene)) shortcuts[3] = reversal.gene;
  const disagreement = rows.find(r => r.tag && Number(r.occurrences) === 1 &&
    Number(r.correction) * (r.tag === "+" ? 1 : -1) < -0.0001 && !shortcuts.includes(r.gene));
  if (disagreement) shortcuts[4] = disagreement.gene;
  for (const name of shortcuts) {
    const record = predictions.get(name);
    const button = el("button", name);
    button.dataset.geneName = name;
    let label = record.tag === "+" ? "Plus tag" : record.tag === "-" ? "Minus tag" : "No tag";
    if (name === disagreement?.gene) label = "Sign conflict";
    else if (name === reversal?.gene) label = "Plus, net drop";
    else if (study.get(name).status === "unestimated") label = "Study gap";
    button.append(el("small", label));
    button.addEventListener("click", () => showGene(name));
    byId("genes").append(button);
  }
}
function showModel(r) {
  const x = Number(r.control), base = Number(r.reference), estimated = Number(r.prediction);
  for (const button of all("[data-gene-name]")) {
    button.setAttribute("aria-pressed", String(button.dataset.geneName === gene));
  }
  // One scale for all of this gene's runs. Switching profiles then moves the
  // bars by the real difference. Other chapters need only the current run.
  const siblings = page === "model" ? runLetters.map(label => predictionTable(label).get(gene)) : [r];
  drawLevels("run-levels", [["Control", x], ["Reference", base], ["Prediction", estimated]], 4,
             Math.max(...siblings.flatMap(s => [+s.control, +s.reference, +s.prediction])) || 1, gene);
  drawChange("run-change", x, base, +r.correction, +r.net_change, 4, {subject:gene});
  byId("tiny-note").hidden = ![x,base,estimated,+r.mean_shift,+r.correction,+r.net_change].some(
    n => n !== 0 && Math.abs(n) < 0.00005);
  const count = Number(r.occurrences);
  const tag = r.tag ? r.tag + gene : "No tag for " + gene;
  let explanation = r.tag ? "The decoder used a " + (r.tag === "+" ? "plus" : "minus") +
    " tag for " + gene + " at position " + Number(r.position).toLocaleString("en-US") +
    " in the list." : "The list omitted " + gene + ", so the decoder kept its reference.";
  if (count === 2) explanation += " The gene appears twice.";
  else if (count > 2) explanation += " The gene appears " + count + " times.";
  fill("tag-detail", explanation);
  fill("run-sentence", "The prediction is " + preciseDifference(+r.correction) + " the reference and " +
       preciseDifference(+r.net_change) + " the control.");
  tracePlayer.stop();
  showTrace(r);
  let note = "The tag describes a direction relative to the reference. The net change compares the final prediction with the control.";
  if (!r.tag) note = "The decoder leaves this gene at its reference. The typical change can still move it away from the starting level.";
  else if (Number(r.correction) * (r.tag === "+" ? 1 : -1) < 0) {
    note = "The "+(r.tag === "+" ? "plus" : "minus")+" tag and the numerical correction point in opposite directions here. The decoder learned a value without a hard sign constraint. Use the decoded numbers for the comparison.";
  } else if (+r.correction * +r.net_change < 0) {
    note = "The correction and net change point in opposite directions. The reference had already moved farther the other way.";
  } else if (Math.abs(+r.correction) < 0.00001) note = "The numerical correction is very close to zero. A tag alone does not tell you the size of a change.";
  byId("model-tip").replaceChildren(el("b", "Look closely"), document.createTextNode(" " + note));
  fill("run-math", [tag + (r.tag ? " · position " + r.position + " · rank " + r.rank + " within its sign" : ""),
    "Control          " + fmt(x, 6),
    "Typical change   " + signed(+r.mean_shift, 6),
    "Reference        " + fmt(base, 6),
    "Correction       " + signed(+r.correction, 6),
    "Prediction       " + fmt(estimated, 6),
    "Net change       " + signed(+r.net_change, 6)].join("\n"));
}
function preciseDifference(delta) {
  if (delta === 0) return "equal to";
  // Agree with the four decimal places printed beside the charts.
  if (Math.abs(delta) < 0.00005) return "less than 0.0001 " + (delta < 0 ? "below" : "above");
  return relative(delta, 4);
}
function showComparison() {
  if (page !== "model" || runLetters.length !== 3) return;
  byId("compare").hidden = false;
  fill("compare-title", gene + " across three profiles");
  const row = (title, values, header = false) => {
    const tr = el("tr");
    const name = el("th", title);
    name.scope = header ? "col" : "row";
    tr.append(name);
    values.forEach((value, i) => {
      const cell = el(header ? "th" : "td", value);
      const label = runLetters[i];
      cell.dataset.column = label;
      if (header) cell.scope = "col";
      if (label === info.profile) cell.classList.add("selected");
      tr.append(cell);
    });
    return tr;
  };
  const measures = [
    ["Control", "control"], ["Reference", "reference"], ["Tag", "tag"],
    ["Correction", "correction"], ["Prediction", "prediction"], ["Net change", "net_change"]
  ];
  const results = runLetters.map(label => predictionTable(label).get(gene));
  byId("compare-head").replaceChildren(row("Profile", runLetters, true));
  byId("compare-body").replaceChildren(...measures.map(([title, key]) =>
    row(title, results.map(result => {
      if (key === "tag") return result.tag === "+" ? "Plus" : result.tag === "-" ? "Minus" : "None";
      const value = Number(result[key]);
      return key === "net_change" || key === "correction" ? signed(value, 4) : fmt(value, 4);
    }))));
  let lesson = "A tag describes a direction relative to the reference. The net change uses the original starting level.";
  if (results.every(r => !r.tag)) {
    lesson = "None of these lists named this gene. Every prediction therefore keeps the reference, even when it differs from the control.";
  } else {
    const match = results.findIndex(r => r.tag && results.some(s => s.tag === r.tag && +s.net_change * +r.net_change < 0));
    if (match !== -1) {
      const first = results[match];
      const other = results.findIndex(r=>r.tag===first.tag && +r.net_change * +first.net_change<0);
      const down = +first.net_change < 0 ? match : other;
      const up = down === match ? other : match;
      lesson = "The same " + (first.tag === "+" ? "plus" : "minus") + " tag appears in " +
        runLetters[down] + " and " + runLetters[up] + ". The predicted level falls from the control in " +
        runLetters[down] + " and rises in " + runLetters[up] + ". Read the numbers to tell which way it moved.";
    }
  }
  fill("compare-lesson", lesson);
  const limited = runLetters.filter(label => runs[label].info.generation.stop_reason === "length");
  fill("compare-note", "Processed RNA units. Net change is prediction minus control." +
    (limited.length ? " The signed list may be incomplete for " + limited.join(", ") + "." : ""));
}
byId("save-comparison").addEventListener("click", () => {
  const columns = ["gene","profile","control_processed","reference_processed","prediction_processed",
                   "net_change_processed","correction_processed","retained_sign","occurrences",
                   "model_revision","run_started_utc","seed","generated_tokens","max_new_tokens","stop_reason"];
  const rows = runLetters.map(label => {
    const run = runs[label].info;
    const settings = run.generation;
    const r = predictionTable(label).get(gene);
    return [gene, label, r.control, r.reference, r.prediction, r.net_change, r.correction, r.tag, r.occurrences,
            run.revision, run.started_utc, settings.seed, settings.generated_tokens, settings.max_new_tokens,
            settings.stop_reason];
  });
  saveFile(gene + "-profiles.csv", encodeCsv([columns, ...rows]));
});
function stateOfStudy(row) {
  if (row.status !== "estimated") return "No group estimate was reported for this gene.";
  const effect = Number(row.log2_fold_change);
  const factor = 2 ** effect;
  if (factor > 0.05 && factor < 2 && Math.abs(factor - 1) > 0.005) {
    return "The treated group’s estimated RNA level was about " + Math.round(Math.abs(factor - 1) * 100) +
      "% " + (factor < 1 ? "lower" : "higher") + " than the control group’s.";
  }
  return "The estimated ratio of RNA levels in the treated and control groups was " + Number(factor.toPrecision(4)) + ".";
}
// More than a quarter of the published estimates are no larger than their
// standard error. Say so wherever the estimate is put into words.
function studyPrecision(row) {
  if (row.status !== "estimated") return "";
  if (row.standard_error === "") return "The study gives no standard error, so the precision is unknown.";
  const effect = Math.abs(Number(row.log2_fold_change)), error = Number(row.standard_error);
  const size = "The standard error is " + fmt(error, 3);
  if (error >= effect) return size + ", at least as large as the estimate. Even the direction is uncertain.";
  if (error * 2 > effect) return size + ", more than half the estimate. Treat the direction with caution.";
  return size + ".";
}
function showStudy(row, r) {
  if (page === "study") showPitfall();
  const measured = row.status === "estimated";
  const effect = measured ? Number(row.log2_fold_change) : null;
  fill("study-value", measured ? signed(effect, 3) + " log₂ fold change" : "No estimate");
  fill("study-reading", stateOfStudy(row));
  byId("study-axis").hidden = !measured;
  // There is nothing to enlarge without an estimate.
  document.querySelector('[data-enlarge="study-figure"]').hidden = !measured;
  if (measured) {
    const small = drawEffect(effect, Number(row.standard_error), gene);
    fill("study-note", studyPrecision(row) + (small ? " That is too small to draw on this scale." : ""));
  } else fill("study-note", "The study has a row for this gene, but its fold-change field is blank. Missing and zero mean different things.");
  fill("study-model", "For " + gene + ", CellGemma predicts a change of " + signed(+r.net_change, 6) +
       " processed RNA units from profile " + info.profile + ".");
  fill("study-measure", measured ? "For " + row.study_gene + ", Tahoe reports a group log₂ fold change of " + signed(effect, 3) +
       ". The model’s number uses a different scale." :
       "The result for " + row.study_gene + " is unavailable. We still have the model prediction.");
  const p = row.adjusted_p;
  const adj = p === "" ? "unavailable" : Number(p) === 0 ? "0 at file precision" : Number(p).toPrecision(4);
  fill("study-depth", "Plate " + design.plate + " · " + row.study_gene + " · " +
    (measured ? "log₂ fold change " + signed(effect,6) + ". Standard error " +
      (row.standard_error === "" ? "unavailable" : fmt(+row.standard_error,6)) + ". Adjusted p-value " + adj + "." :
      "No fold change was estimated. The standard error and adjusted p-value are also missing."));
  fill("study-math", [
    "Reported symbol    " + row.study_gene,
    "Model symbol       " + gene,
    "log₂ fold change   " + (measured ? signed(effect, 6) : "unavailable"),
    "Standard error     " + (row.standard_error === "" ? "unavailable" : fmt(+row.standard_error, 6)),
    "Adjusted p-value   " + adj,
    "Group ratio        " + (measured ? "2^(" + fmt(effect, 4) + ") ≈ " + (2**effect).toPrecision(4) : "unavailable")
  ].join("\n"));
}
function showGene(symbol) {
  gene = symbol;
  fill("read-command", "uv run --locked python examples/read_data.py --gene " + gene + " --profile " + info.profile);
  fill("search-status", "");
  byId("symbol").removeAttribute("aria-invalid");
  byId("symbol").value = symbol;
  all("[data-gene]").forEach(s => { s.textContent = symbol; });
  for (const link of all("[data-gene-search]")) {
    link.href = "https://www.proteinatlas.org/search/" + encodeURIComponent(symbol);
    link.textContent = "Search the Human Protein Atlas for " + symbol + " ↗";
  }
  showControlGene();
  showModel(predictions.get(gene));
  showComparison();
  showResampling();
  showStudy(study.get(gene), predictions.get(gene));
  suggestions();
  saveChoice();
}
function studySummary() {
  const read = id => byId(id).textContent;
  const r = predictions.get(gene), s = study.get(gene);
  fill("paper-start", gene + " had a processed RNA level of " + fmt(+r.control, 6) +
    " in profile " + info.profile + " (" + info.profile_id + "). This profile combines measurements from a group of control cells.");
  fill("paper-model", read("run-sentence") + " " + read("tag-detail") +
    (r.tag && +r.correction * (r.tag === "+" ? 1 : -1) < 0 ?
      " The numerical correction and tag point in opposite directions." : "") +
    (cfg.stop_reason === "length" ? " The model reached its output limit. Tags may be missing." : "") +
    (cfg.input_tokens + cfg.generated_tokens > 16384 ? " The run exceeded the training window." : ""));
  const maximum = Math.max(+r.control, +r.reference, +r.prediction) || 1;
  const levels = [["Control",r.control], ["Reference",r.reference], ["Prediction",r.prediction]];
  byId("paper-levels").replaceChildren(...levels.map(([label, value]) => {
    const line = el("div");
    addReading(line, label, +value, maximum, 6);
    return line;
  }));
  const changes = [["Typical change",r.mean_shift], ["Correction",r.correction], ["Net change",r.net_change]];
  byId("paper-numbers").replaceChildren(...changes.map(([label, value]) => {
    const number = el("span",label);
    number.append(el("strong",signed(+value,6)));
    return number;
  }));
  const observed = s.status === "estimated" ?
    "Tahoe estimates a log₂ fold change of " + signed(+s.log2_fold_change,3) + " for " +
    s.study_gene + ". " + stateOfStudy(s) + " " + studyPrecision(s) :
    "The published row for " + s.study_gene + " has no estimate. A missing value and a measured zero mean different things.";
  fill("paper-study", "Tahoe-100M compared 2,481 treated cells with 4,846 controls on plate 11 (panobinostat, 0.5 µM). " + observed);
  fill("paper-limits", "The model predicts a level for one profile. The study compares groups using a different scale. Tahoe also contributed to training. This comparison cannot independently establish accuracy.");
  fill("paper-source", "Model " + info.revision.slice(0,12) + " · Tahoe " + data.study.revision.slice(0,12) +
    " · " + info.started_utc.slice(0,10) + " · Seed " + cfg.seed + " · " +
    cfg.generated_tokens.toLocaleString("en-US") + " tokens" + (cfg.max_new_tokens > 8192 ? " (extended budget)" : ""));
}
window.addEventListener("beforeprint", studySummary);
byId("print-report").addEventListener("click", () => {
  studySummary();
  try { window.print(); } catch { notify("This browser cannot print from the page. Save the gene CSV instead.", true); }
});
byId("save-gene").addEventListener("click", () => {
  const r = predictions.get(gene), s = study.get(gene);
  const columns = ["gene","profile","control_processed","reference_processed","prediction_processed",
                   "net_change_processed","study_symbol","study_status","study_log2_fold_change","study_standard_error",
                   "study_adjusted_p","study_plate","model_revision","study_revision","run_started_utc",
                   "correction_processed","retained_sign","occurrences","seed","generated_tokens","max_new_tokens","stop_reason"];
  const one = [gene, info.profile, r.control, r.reference, r.prediction, r.net_change, s.study_gene,
               s.status, s.log2_fold_change, s.standard_error, s.adjusted_p, design.plate,
               info.revision, data.study.revision, info.started_utc,
               r.correction, r.tag, r.occurrences, cfg.seed, cfg.generated_tokens, cfg.max_new_tokens, cfg.stop_reason];
  saveFile(gene + "-" + info.profile + "-summary.csv", encodeCsv([columns, one]));
});
function runCommand(record, prefix, device) {
  const cfg = record.generation;
  return prefix + "run --fetch" +
    (record.profile === "A" ? "" : " --profile " + record.profile) +
    (device === "auto" ? "" : " --device " + device) +
    (cfg.seed === 42 ? "" : " --seed " + cfg.seed) +
    (cfg.precision === "bf16" ? "" : " --precision " + cfg.precision) +
    (cfg.max_new_tokens === 8192 ? "" : " --max-new-tokens " + cfg.max_new_tokens);
}
function showCommands() {
  const device = byId("device").value;
  const notes = {
    auto: "Automatic uses the CPU on Windows and Linux and prefers Apple’s GPU on supported Macs. Select NVIDIA GPU for CUDA.",
    cpu: "Use the CPU on Windows, macOS or Linux. A dedicated graphics card is optional.",
    cuda: "For Windows or Linux with a compatible NVIDIA GPU and driver. This setup installs the larger CUDA packages. Allow extra disk space.",
    mps: "Use Apple’s Metal backend on an Apple silicon Mac. CPU and GPU share memory."
  };
  const extra = device === "cuda" ? "cuda" : "model";
  const prefix = "uv run --locked --extra " + extra + " python -m cellgemma_demo ";
  fill("device-note", notes[device]);
  fill("doctor-command", prefix + "doctor");
  fill("verify-command", prefix + "verify --decode");
  fill("run-command", runCommand(info, prefix, device));
  if (data.simulation) fill("sim-command", runCommand(data.simulation.info, prefix, device));
}
byId("device").addEventListener("change", showCommands);
function showRunDetails() {
  showCommands();
  const tags = info.tags;
  const clipped = Object.keys(tags.roundoff_to_zero || {});
  byId("roundoff").hidden = clipped.length === 0;
  if (clipped.length) {
    fill("roundoff", "A rounding error put the prediction just below zero for " + clipped.join(", ") +
      ". The table uses zero. The original values are recorded in the run metadata.");
  }
  byId("recovery-note").hidden = !info.reconstruction;
  byId("page-sources").querySelector('[data-file="generation.json"]').hidden = !info.reconstruction;
  const number = value => value.toLocaleString("en-US");
  const shifted = Array.from(predictions.values()).filter(r => +r.prediction !== +r.reference).length;
  fill("adjusted-count", number(shifted) + " changed");
  fill("kept-count", number(predictions.size - shifted) + " unchanged");
  byId("adjustment-bar").style.width = (shifted / predictions.size * 100) + "%";
  fill("adjustment-note", "The list names " + number(tags.distinct_genes) + " distinct genes. The decoder changed " +
    number(shifted) + " of the " + number(predictions.size) +
    " reference values. For " + number(tags.direction_disagreements) + " tagged genes the correction points the other way " +
    "from the tag. A value that stays at its reference can still differ from its starting level.");
  const finished = cfg.stop_reason === "length" ? "reached its token limit" : "stopped at an end token";
  byId("truncated").hidden = cfg.stop_reason !== "length";
  byId("extended").hidden = cfg.max_new_tokens <= 8192;
  const length = cfg.input_tokens + cfg.generated_tokens;
  if (!byId("extended").hidden) {
    fill("extended", "This diagnostic allowed 16,384 new tokens, twice Google’s example limit. " +
      "The input and output together used " + number(length) + " tokens. " +
      (length > 16384 ? "This exceeds the 16,384-token training window. Treat the result with extra caution."
                      : "This fits within the 16,384-token training window."));
  }
  fill("run-details", "This run " + finished + " after " + cfg.generated_tokens.toLocaleString("en-US") +
    " generated tokens. It included " + number(tags.positive) + " plus tags and " + number(tags.negative) + " minus tags, covering " +
    number(tags.distinct_genes) + " distinct gene names. " + number(tags.repeated_genes) + " names repeated and " +
    tags.both_signs + " appeared with both signs. The decoder ignored " + tags.ignored_words + " unrecognized entries. For " + number(tags.direction_disagreements) +
    " genes the numerical correction pointed the other way from the retained tag.");
  fill("run-config", [
    "Model       " + info.model, "Revision    " + info.revision,
    "Profile     " + info.profile_id + " · A549",
    "Decoder     Tahoe", "Started     " + info.started_utc,
    "Runtime     " + cfg.device + " · " + cfg.precision + " · PyTorch " + info.runtime.torch,
    "Generation  " + cfg.seconds_to_generate.toLocaleString("en-US", {maximumFractionDigits:1}) + " seconds on this run",
    "Sampling    seed " + cfg.seed + " · temperature " + cfg.temperature,
    "Input       " + cfg.input_tokens + " tokens",
    "Output      " + cfg.generated_tokens + " tokens · " + cfg.stop_reason,
    "Limit       " + cfg.max_new_tokens + (cfg.max_new_tokens === 8192 ? " · model card" : " · extended diagnostic")
  ].join("\n"));
  all("[data-profile-run]").forEach(node => { node.textContent = info.profile; });
}
function startGuide() {
  choosePreset(0);
  makeCounts();
  showPage(false);
  window.addEventListener("hashchange", () => showPage(true));
}
