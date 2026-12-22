// A manual setting lasts for this page. Toggling back to the system palette
// resumes following system changes. No preference or selection is persisted.
const themeButton = byId("theme");
let followSystem = true;
function setTheme(dark) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  themeButton.setAttribute("aria-pressed",String(dark));
  themeButton.title = dark ? "Switch to light mode" : "Switch to dark mode";
}
setTheme(systemDark.matches);
systemDark.addEventListener("change",event => {
  if (followSystem) setTheme(event.matches);
});
themeButton.addEventListener("click",() => {
  const dark = document.documentElement.dataset.theme!=="dark";
  followSystem = dark===systemDark.matches;
  setTheme(dark);
});

// The two reading levels share one selection and one set of measurements.
// Essential warnings remain visible at both levels.
const levelButtons = all("[data-level]");
const advancedNotes = all("main>section>details.notes:not(#practice),#about-run,#sim-files");
function setDepth(enabled) {
  document.documentElement.classList.toggle("in-depth-mode",enabled);
  for (const button of levelButtons) {
    button.setAttribute("aria-pressed",String((button.dataset.level==="depth")===enabled));
  }
  for (const note of advancedNotes) note.open=enabled;
}
for (const button of levelButtons) {
  button.addEventListener("click",()=>{
    setDepth(button.dataset.level==="depth");
    saveChoice();
  });
}

// Locate the gene in the exact lists the run received. Sorting the table again
// would lose the original tie order. Position in the prompt is one-based.
const inputRanks = new Map();
function promptPositions(label) {
  if (!inputRanks.has(label)) {
    const lines = runs[label].downloads["prompt.txt"].split("\n");
    const lists=["Source: ", "Mean Global prediction: "].map(prefix => {
      const line=lines.find(s=>s.startsWith(prefix));
      const names=line ? line.slice(prefix.length).trim().split(/\s+/).filter(Boolean) : [];
      return new Map(names.map((name,i)=>[name,i+1]));
    });
    inputRanks.set(label,lists);
  }
  return inputRanks.get(label);
}

const stages=all("#prediction-path button");
let activeStage="control";
const tracePlayer = makePlayer(byId("play-trace"), stages.length-1, (i, how) => {
  activeStage=stages[i].dataset.stage;
  // Read out a playback once, at its end. The address also waits for the end.
  byId("stage-text").setAttribute("aria-live", how==="play" ? "off" : "polite");
  showTrace(predictions.get(gene),how);
  if (how!=="play") rememberPart("step");
}, 1900);
function chooseStage(name) {
  tracePlayer.choose(stages.findIndex(button => button.dataset.stage===name));
}
stages.forEach((button,i) => {
  button.addEventListener("click", () => chooseStage(button.dataset.stage));
  button.addEventListener("keydown", event => {
    const next = {ArrowRight:i+1,ArrowLeft:i-1,ArrowDown:i+1,ArrowUp:i-1,Home:0,End:stages.length-1}[event.key];
    if (next===undefined) return;
    event.preventDefault();
    const target=stages[(next+stages.length)%stages.length];
    target.focus();
    chooseStage(target.dataset.stage);
  });
});
function showTrace(r, how) {
  if (!tracePlayer.playing) {
    tracePlayer.stage=stages.findIndex(button => button.dataset.stage===activeStage);
    tracePlayer.stop();
  }
  const [source, reference] = promptPositions(info.profile);
  const place = list => list.has(gene) ? "position " + list.get(gene) + " of " + list.size : "outside the list";
  const start = fmt(+r.control,6), base = fmt(+r.reference,6), result = fmt(+r.prediction,6);
  const shift = signed(+r.mean_shift,6), change = signed(+r.net_change,6), correction = signed(+r.correction,6);
  const tag = r.tag ? (r.tag==="-" ? "−" : "+") + gene : "No tag";
  const signal = r.tag ? "retained tag " + tag + " at output position " + r.position : "no retained tag";
  fill("prediction-depth",gene + " · Source " + place(source) + " · Reference " + place(reference) +
       " · " + signal + ". Net change from the control is " + change + " processed RNA units.");
  const trace = {
    control:[
      start, "Start with the measured profile",
      "In profile " + info.profile + ", " + gene + " starts at " + start +
      ". CellGemma reads a ranked list of genes and a description of the treatment. An input list can omit a gene that still has a measured value.",
      "Input list · " + gene + " · " + place(source)
    ],
    reference:[
      base, "Build a first estimate",
      "Add the typical change across treatments to the starting level. The reference stops at zero. Its ranked list also goes into the model.",
      "max(0, " + start + " + (" + shift + ")) ≈ " + base + " · " + place(reference)
    ],
    tag:[
      tag, "Read the signed list",
      r.tag ? "CellGemma returned " + tag + ". This suggests a correction " +
        (r.tag==="+" ? "above" : "below") + " the reference. The sign alone cannot tell us the change from the start." :
        "The list contains no tag for " + gene + ". The saved result keeps the reference." +
        (cfg.stop_reason==="length" ? " The output limit may have cut the list short." : ""),
      r.tag ? "Retained position " + r.position + " · " + r.occurrences +
        (+r.occurrences===1 ? " occurrence" : " occurrences") + " · rank " + r.rank + " within sign (from 0)" :
        "No tag → zero correction"
    ],
    correction:[
      correction, "Turn the tag into a number",
      r.tag ? "The Tahoe decoder uses the reference, sign, rank and list lengths to estimate a correction." +
        (Number(r.correction)*(r.tag==="+" ? 1 : -1)<0 ? " Here the numerical correction and the tag point in opposite directions." : "") :
        "With no tag the decoder makes no adjustment for this gene. The reference itself may already differ from the control.",
      base + " + (" + correction + ") ≈ " + result
    ],
    result:[
      result, "Compare with the starting point",
      "The predicted RNA level is " + preciseDifference(+r.net_change) + " the control for " + gene +
        ". This is a model estimate. The study reports a separate comparison between groups.",
      "Net change · " + result + " − " + start + " ≈ " + change
    ]
  };
  for (const button of stages) {
    button.setAttribute("aria-pressed",String(button.dataset.stage===activeStage));
    const value = trace[button.dataset.stage][0];
    button.querySelector("strong").textContent=value;
    button.setAttribute("aria-label",button.firstChild.textContent + " " + value);
  }
  const reach = niceLimit(Math.max(Math.abs(+r.reference - +r.control), Math.abs(+r.net_change)));
  drawPath("trace-path", {names:["Control","Reference","Prediction"], values:[+r.control,+r.reference,+r.prediction],
    moves:[+r.reference - +r.control, +r.correction], places:4, low:+r.control-reach, high:+r.control+reach,
    ends:[tickText(-reach),tickText(reach)], kind:"predicted", subject:undefined,
    stage:{control:0,reference:1,tag:1,correction:2,result:3}[activeStage],
    play:how && how!=="end" && activeStage!=="tag",
    // The tag gives a direction. Its size is unknown until the decoder runs.
    hint:activeStage==="tag" && (r.tag ? {sign:r.tag==="+" ? "up" : "down", text:r.tag==="+" ? "Suggests higher" : "Suggests lower"} :
      {sign:"none", text:"No tag"})});
  const [, title, reading, math] = trace[activeStage];
  fill("stage-title",title);
  fill("stage-reading",reading);
  fill("stage-math",math);
}

// Reading a counterexample never changes the current gene, exports or report.
// Switch the study chart or chapter only on the explicit "Load" action.
let activeCase = "missing";
const caseButtons = all("[data-case]");
for (const button of caseButtons) {
  button.addEventListener("click", () => {
    activeCase = button.dataset.case;
    showPitfall();
    rememberPart("case");
  });
}
function missingTagExample() {
  if (!predictions.get("GAPDH").tag) return predictions.get("GAPDH");
  for (const row of predictions.values()) if (!row.tag) return row;
}
function showPitfall() {
  const missing = study.get("TMEM176A");
  const uncertain = study.get("TNMD");
  const effect = Number(uncertain.log2_fold_change);
  const error = Number(uncertain.standard_error);
  const untagged = missingTagExample();
  const inspect = byId("inspect-case");
  const isPrediction = activeCase==="output";
  const cases = {
    missing: [
      missing.gene, "Does a blank mean no effect?",
      missing.study_gene + " · " + (missing.status==="unestimated" ? "No estimate reported" : "Estimate available"),
      "The published table leaves this value blank. Replacing it with zero would turn a gap in the data into a claim that both groups had equal RNA levels."
    ],
    uncertain: [
      uncertain.gene, "Does a positive estimate settle the direction?",
      uncertain.study_gene + " · " + signed(effect,3) + " log₂ fold change · Standard error " + fmt(error,3),
      "Here the standard error is larger than the estimate. Moving just one standard error down gives " +
      signed(effect-error,3) + " and one up gives " + signed(effect+error,3) +
      ". That range crosses zero. Be cautious about calling an increase."
    ],
    units: [
      "MDM2", "Can we subtract these numbers to get a prediction error?",
      "MDM2 · Model " + info.profile + " " + signed(+predictions.get("MDM2").net_change,3) +
      " processed units · Study " + signed(+study.get("MDM2").log2_fold_change,3) + " log₂ fold change",
      "The first number is a difference from one starting profile. The second is a log ratio between two groups. Compare directions here. To measure prediction error, first match the samples and scales."
    ],
    output: untagged && [
      untagged.gene, "Does a missing tag mean this gene stayed unchanged?",
      untagged.gene + " · Profile " + info.profile + " · Control " + fmt(+untagged.control,6) +
      " · Prediction " + fmt(+untagged.prediction,6),
      (cfg.stop_reason==="length" ? "This run reached the output limit. Its list may be incomplete. " : "") +
      "With no tag, the decoder keeps the reference value, which can already differ from the control. Only a measurement can tell you what happened in the lab."
    ]
  };
  if (!cases[activeCase]) activeCase="missing";
  for (const button of caseButtons) {
    button.hidden=!cases[button.dataset.case];
    button.setAttribute("aria-pressed",String(button.dataset.case===activeCase));
  }
  const [symbol, question, fact, explanation] = cases[activeCase];
  fill("case-question",question);
  fill("case-fact",fact);
  fill("case-explanation",explanation);
  inspect.textContent="Load " + symbol + (isPrediction ? " in Prediction →" : " in the study chart ↑");
  inspect.onclick = () => {
    if (isPrediction) {
      location.hash=fragmentFor("model", "step", symbol, info.profile, "tag");
    } else {
      sharedPart="";
      showGene(symbol);
      const chart = byId("study-result");
      chart.tabIndex=-1;
      chart.focus({preventScroll:true});
      chart.closest(".comparison").scrollIntoView({block:"center"});
    }
  };
}
