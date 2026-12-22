// Shared by the glossary, inline definitions and the illustrated cell.
function openSheet(dialog) {
  closeDefinition();
  dialog.showModal();
}
for (const dialog of all(".sheet")) {
  dialog.querySelector(".close-sheet").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
}
window.addEventListener("hashchange", () => {
  closeDefinition();
  for (const dialog of all(".sheet[open]")) dialog.close();
});

const vocabulary = {
  a549: ["A549", "A line of human lung cancer cells grown in a lab. Researchers can compare groups of these cells under different conditions."],
  adjusted: ["Adjusted p-value", "A measure of statistical evidence that accounts for testing many genes at once. It tells you neither the size of an effect nor how accurate CellGemma is."],
  membrane: ["Cell membrane", "The thin outer boundary of a cell. It helps control what passes into and out of the cell.", "Cell-Membrane-Plasma-Membrane"],
  model: ["CellGemma", "Google DeepMind’s AI model for estimating changes in gene activity. Here you are exploring saved runs on lab-grown cells."],
  control: ["Control", "The starting point for a comparison. The control cells in this study received the same carrier solution without the test drug."],
  correction: ["Correction", "An adjustment to the reference. Add it to the reference to get the predicted RNA level. A positive correction can still leave the prediction below the starting level."],
  decoder: ["Decoder", "A second, smaller model that converts the ranked plus and minus tags into numerical corrections. Its estimate can sometimes disagree with a tag."],
  gene: ["Gene", "A stretch of DNA that carries information a cell can use to make RNA. Some of this RNA carries instructions for making proteins.", "Gene"],
  expression: ["Gene expression", "How a cell uses a gene’s information. We use RNA levels as a clue to gene activity. They do not directly measure protein levels.", "Gene-Expression"],
  symbol: ["Gene symbol", "A short label for a gene, such as MDM2. Enter a symbol in the search box to follow it through this guide."],
  fold: ["Log₂ fold change", "A way to compare two groups. Here +1 means twice as much RNA in the treated group, −1 means half as much and 0 means equal levels. A blank means no estimate."],
  missing: ["Missing estimate", "The study gives no number for this gene in this comparison. An empty field gives no information about whether the groups were equal."],
  sampling: ["Model sampling", "Choosing each next piece of the model’s output from several options, with more likely options picked more often. Repeating a run can give a different list."],
  net: ["Net change", "The prediction minus the starting level. This answers whether the prediction is above, below or equal to the control."],
  nucleus: ["Nucleus", "The compartment that holds most of this cell’s DNA. The cell copies information from DNA into RNA here.", "Nucleus"],
  limit: ["Output limit", "The maximum number of tokens a run may generate. Tokens are pieces of the model’s text. Reaching this limit can cut a gene list short."],
  perturbation: ["Perturbation", "A change introduced to see how a cell responds. Here the change is exposure to the test drug."],
  units: ["Processed RNA units", "Measurements adjusted for the amount of RNA captured, then put on a logarithmic scale. The values are different from raw counts and from the study’s ratios."],
  profile: ["Profile", "A table of RNA readings, one per gene. Each measured profile here combines a group of similar control cells. A, B and C are separate starting points."],
  reference: ["Reference", "A first estimate of the treated level. It adds a typical change across treatments to the control, with a minimum of zero. The decoder can then adjust it."],
  rna: ["RNA", "Ribonucleic acid. Cells make RNA using information in DNA. Measuring RNA for a gene helps us estimate how active that gene is.", "Ribonucleic-Acid-RNA"],
  seed: ["Seed", "A number used to start a sequence of random choices. In the practice table the same settings and seed reproduce the same counts."],
  tag: ["Signed tag", "A plus or minus before a gene symbol. It suggests a direction relative to the reference. To learn the change from the start, check the numbers."],
  error: ["Standard error", "An estimate of how much a study result would vary across repeated samples. A larger standard error means less precision on the same scale."],
  synthetic: ["Synthetic profile", "An input made by simulation. Profile S uses the measured levels of A to draw new counts. It has no independently measured treatment response."],
  tahoe: ["Tahoe-100M", "A published collection of RNA measurements from cell lines exposed to different drugs. This guide uses one group comparison. The model also learned from Tahoe data."],
  token: ["Token", "A piece of text the model reads or writes. The model may use several pieces for a single gene name. A limit on tokens sets a limit on text length."],
  training: ["Training data", "Examples a model learned from. To see how well it handles new cases, test it on independent examples that were kept out of training."]
};

function searchText(s) {
  return s.normalize("NFKC").toLowerCase().trim().replace(/[\s-]+/g, " ");
}
const entries = new Map();
for (const [key, [title, description, article]] of Object.entries(vocabulary)) {
  const entry = el("div");
  const body = el("dd", description);
  entry.append(el("dt", title), body);
  if (article) {
    const a = el("a", "NIH glossary · " + title + " ↗");
    a.href = "https://www.genome.gov/genetics-glossary/" + article;
    a.rel = "noreferrer";
    a.target = "_blank";
    body.append(a);
  }
  entries.set(entry, searchText(title + " " + description));
  byId("definitions").append(entry);

  const tip = el("div", undefined, "definition");
  tip.id = "meaning-" + key;
  tip.hidden = true;
  tip.setAttribute("role", "tooltip");
  tip.append(el("b", title), document.createTextNode(description));
  document.body.append(tip);
}

const termSearch = byId("term-search");
function filterTerms() {
  const query = searchText(termSearch.value);
  let found = 0;
  for (const [entry, text] of entries) {
    entry.hidden = !text.includes(query);
    if (!entry.hidden) found++;
  }
  byId("definitions").parentElement.scrollTop = 0;
  fill("term-count", found ? found + (found === 1 ? " definition" : " definitions") :
    "No match. Try a shorter word or clear the search.");
}
termSearch.addEventListener("input", filterTerms);
byId("open-glossary").addEventListener("click", () => {
  termSearch.value = "";
  filterTerms();
  openSheet(byId("glossary"));
});

// A tooltip is outside the chart's clipping region. Hover can cross the gap
// between a short term and its definition. Keyboard and tap use the same text.
let currentDefinition;
let definitionDelay;
function closeDefinition() {
  clearTimeout(definitionDelay);
  if (!currentDefinition) return;
  currentDefinition.tip.hidden = true;
  currentDefinition.trigger.removeAttribute("data-open");
  lightPart(null);
  currentDefinition = null;
}
// The definition never covers the word it explains, nor hides behind the bars
// at the edges of the screen. It goes above, below or beside the word. If the
// screen is too short for all of it, it takes the larger space and scrolls.
function positionDefinition() {
  if (!currentDefinition) return;
  const {trigger, tip} = currentDefinition;
  const t = trigger.getBoundingClientRect(), gap = 9;
  const [first, end] = trigger.closest("dialog") ? [8, innerHeight - 8] : clearArea();
  if (!t.width || t.bottom < first || t.top > end) return closeDefinition();
  const kept = tip.scrollTop;
  tip.style.width = tip.style.maxHeight = "";
  let {width, height} = tip.getBoundingClientRect();
  const above = t.top - gap - first, below = end - t.bottom - gap;
  let left = t.left + (t.width - width) / 2, top;
  if (height <= above) top = t.top - gap - height;
  else if (height <= below) top = t.bottom + gap;
  else {
    const beside = Math.max(t.left, innerWidth - t.right) - gap - 10;
    if (beside >= 220) {
      tip.style.width = Math.min(width, beside) + "px";
      ({width, height} = tip.getBoundingClientRect());
    }
    if (beside >= 220 && height <= end - first) {
      left = t.left > innerWidth - t.right ? t.left - gap - width : t.right + gap;
      top = Math.max(first, Math.min(t.top + (t.height - height) / 2, end - height));
    } else {
      tip.style.width = "";
      width = tip.getBoundingClientRect().width;
      left = t.left + (t.width - width) / 2;
      const space = Math.max(above, below);
      tip.style.maxHeight = space + "px";
      top = above >= below ? first : t.bottom + gap;
    }
  }
  tip.style.left = Math.max(10, Math.min(left, innerWidth - width - 10)) + "px";
  tip.style.top = top + "px";
  tip.scrollTop = kept;
}
function showDefinition(trigger, sticky = false) {
  clearTimeout(definitionDelay);
  if (trigger === currentDefinition?.trigger) {
    currentDefinition.sticky ||= sticky;
    return;
  }
  closeDefinition();
  const tip = byId(trigger.getAttribute("aria-describedby"));
  currentDefinition = {trigger, tip, sticky};
  trigger.dataset.open = "";
  // Everything outside an open dialog is behind it, including this text.
  (trigger.closest("dialog") || document.body).append(tip);
  lightPart(trigger);
  tip.hidden = false;
  positionDefinition();
}
function deferDismiss() {
  clearTimeout(definitionDelay);
  definitionDelay = setTimeout(() => {
    if (!currentDefinition || currentDefinition.sticky) return;
    const {trigger,tip} = currentDefinition;
    if (trigger !== document.activeElement && !tip.matches(":hover") && !trigger.matches(":hover")) closeDefinition();
  }, 180);
}
for (const trigger of all("[data-term]")) {
  const tip = byId("meaning-" + trigger.dataset.term);
  trigger.setAttribute("aria-describedby", tip.id);
  trigger.addEventListener("pointerenter", event => {
    if (event.pointerType === "mouse" && !currentDefinition?.sticky) showDefinition(trigger);
  });
  trigger.addEventListener("pointerleave", deferDismiss);
  trigger.addEventListener("focus", () => showDefinition(trigger));
  trigger.addEventListener("blur", () => {
    if (currentDefinition?.trigger === trigger) {
      currentDefinition.sticky = false;
      // Do not linger over whatever takes the focus next.
      if (currentDefinition.tip.matches(":hover") || trigger.matches(":hover")) deferDismiss();
      else closeDefinition();
    }
  });
  trigger.addEventListener("click", () => {
    if (currentDefinition?.trigger === trigger && currentDefinition.sticky) closeDefinition();
    else showDefinition(trigger, true);
  });
}
for (const tip of all(".definition")) {
  tip.addEventListener("pointerenter", () => clearTimeout(definitionDelay));
  tip.addEventListener("pointerleave", deferDismiss);
}
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && currentDefinition) {
    closeDefinition();
    event.preventDefault();
  }
  // Arrow keys read a definition that did not fit, then move the page again.
  const by = {ArrowDown:40, ArrowUp:-40}[event.key], tip = currentDefinition?.tip;
  if (!by || !tip || document.activeElement !== currentDefinition.trigger) return;
  const before = tip.scrollTop;
  tip.scrollTop += by;
  if (tip.scrollTop !== before) event.preventDefault();
});
document.addEventListener("pointerdown", event => {
  if (!event.target.closest("[data-term],.definition")) closeDefinition();
});
window.addEventListener("resize", positionDefinition);
document.addEventListener("scroll", event => {
  if (!event.target.classList?.contains("definition")) positionDefinition();
}, true);
