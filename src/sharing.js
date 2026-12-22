// Every public URL is rebuilt from validated selections. Never copy the current
// address: the guide can be opened from a private path or with query strings.
const publicGuide = "https://nick-vi.github.io/cellgemma-demo/";
const chapterNames = new Map(nav.map(a => [a.hash.slice(1),a.lastChild.textContent]));
const chapterLinks = all('a[href^="#"]').filter(a => chapterNames.has(a.hash.slice(1)));
for (const link of chapterLinks) link.dataset.chapter = link.hash.slice(1);
const sliderNames = ["start","shift","adjust"];
const inDepth = () => document.documentElement.classList.contains("in-depth-mode");
let sharedPart = "";

function fragmentFor(chapter, part="", symbol=gene, profile=focusProfile, step=activeStage, depth=inDepth()) {
  const query = new URLSearchParams();
  if (depth) query.set("depth","1");
  if (chapter==="model" && part==="step") query.set("step",step);
  if (chapter==="study" && part==="case") query.set("case",activeCase);
  if (chapter==="simulate") {
    if (part==="comparison") query.set("input",sampleInput);
    const values=sliderNames.map(id=>byId(id).value).join(",");
    if (values!=="8,-3,2") query.set("levels",values);
  }
  const suffix = query.toString();
  return "#" + chapter + "/" + encodeURIComponent(symbol) + "/" + profile + (suffix ? "?" + suffix : "");
}
function saveChoice() {
  showPicker();
  const fragment = fragmentFor(page, sharedPart);
  if (location.hash !== fragment) {
    // Some file viewers disallow changing the address. Sharing still works.
    try { history.replaceState(null, "", fragment); } catch {}
  }
  for (const a of chapterLinks) {
    const advanced = a.id==="research-path" || a.id==="code-path";
    a.setAttribute("href",fragmentFor(a.dataset.chapter,"",gene,focusProfile,activeStage,advanced || inDepth()));
  }
}
function rememberPart(part) {
  sharedPart=part;
  saveChoice();
}

function restoreView(query) {
  const depth=query.get("depth")==="1";
  if (depth!==inDepth()) setDepth(depth);
  sharedPart="";
  if (page==="model" && stages.some(button=>button.dataset.stage===query.get("step"))) {
    activeStage=query.get("step");
    sharedPart="step";
  }
  if (page==="study" && caseButtons.some(button=>button.dataset.case===query.get("case"))) {
    activeCase=query.get("case");
    sharedPart="case";
  }
  if (page!=="simulate") return;
  if (data.simulation && ["A","S"].includes(query.get("input"))) {
    sampleInput=query.get("input");
    sharedPart="comparison";
  }
  // Accept the same integer ranges and nonnegative result as the visible controls.
  const levels=query.get("levels");
  if (!/^\d{1,2},-?\d,-?\d$/.test(levels)) return choosePreset(0);
  const [start,shift,extra]=levels.split(",").map(Number);
  if (start>12 || Math.abs(shift)>5 || Math.abs(extra)>5 || Math.max(0,start+shift)+extra<0) return choosePreset(0);
  const exact=data.synthetic.findIndex(r=>+r.start===start && +r.usual_shift===shift && +r.correction===extra);
  if (exact>=0) choosePreset(exact);
  else {
    preset.value="custom";
    byId("start").value=start;
    byId("shift").value=shift;
    byId("adjust").min="-5";
    byId("adjust").value=extra;
    showSimulation();
  }
}
function focusExample(id) {
  const heading=byId(id);
  heading.focus({preventScroll:true});
  heading.scrollIntoView({block:"start"});
}

const shareSheet = byId("share-view");
const shareLink = byId("share-link");
function openShare(part) {
  byId("public-view").hidden=!data.publicEdition;
  byId("private-run").hidden=data.publicEdition;
  fill("copy-status","");
  if (data.publicEdition) {
    shareLink.value=publicGuide + fragmentFor(page,part);
    const context=[chapterNames.get(page)];
    if (part==="comparison") context.push(gene, sampleInput==="A" ? "Measured A" : "Simulated S");
    else if (page==="simulate") context.push("Fictional example",sliderNames.map(id=>byId(id+"-out").textContent).join(" / "));
    else context.push(gene,"Profile " + focusProfile);
    if (part==="step") context.push(stages.find(b=>b.dataset.stage===activeStage).firstChild.textContent);
    if (part==="case") context.push(caseButtons.find(b=>b.dataset.case===activeCase).textContent);
    if (inDepth()) context.push("In depth");
    fill("share-context",context.join(" · "));
  }
  openSheet(shareSheet);
}
byId("open-share").addEventListener("click",()=>openShare(sharedPart));
for (const button of all("[data-share]")) {
  button.hidden=!data.publicEdition;
  button.addEventListener("click",()=>openShare(button.dataset.share));
}
shareLink.addEventListener("click",()=>shareLink.select());
byId("copy-link").addEventListener("click",async ()=>{
  if (!data.publicEdition || !shareSheet.open) return;
  const value=shareLink.value;
  fill("copy-status","");
  try {
    await navigator.clipboard.writeText(value);
    if (shareSheet.open && shareLink.value===value) fill("copy-status","Link copied.");
  } catch {
    if (!shareSheet.open || shareLink.value!==value) return;
    shareLink.focus();
    shareLink.select();
    fill("copy-status","Link selected. Use Copy on your device or press Ctrl+C or ⌘C.");
  }
});
