/** Offline browser checks. Usage: npm test [-- path/to/index.html]
 *  Add --widths=1200,320 to check only some widths, for example to run several
 *  processes side by side. --reading-only, --guide-only, --motion-only and
 *  --controls-only each run one part.
 *  The default checks everything. */
const engines = require("playwright-core");
const checkReading = require("./reading.cjs");
const checkMotion = require("./motion.cjs");
const checkControls = require("./controls.cjs");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");

const argumentsList = process.argv.slice(2);
const parts = ["reading","guide","motion","controls"];
const chosenParts = parts.filter(part=>argumentsList.includes("--"+part+"-only"));
assert(chosenParts.length<2, "Choose one part, or none to run all of them");
const runs = part => !chosenParts.length || chosenParts[0]===part;
const engine = argumentsList.find(arg=>arg.startsWith("--engine="))?.split("=")[1] || "chromium";
assert(["chromium","firefox","webkit"].includes(engine), "Unknown browser engine");
const html = pathToFileURL(resolve(argumentsList.find(arg=>!arg.startsWith("--")) || "index.html")).href;
const allWidths = [1200, 768, 390, 320];
const chosenWidths = argumentsList.find(arg=>arg.startsWith("--widths="))?.split("=")[1].split(",").map(Number);
const widths = chosenWidths || allWidths;
assert(widths.length && widths.every(width=>allWidths.includes(width)), "Choose from "+allWidths.join(", "));
const file = name => readFileSync(resolve("data", name), "utf8");

async function capture(page, button) {
  // Chromium dropped the eleventh file in a burst of synthetic clicks. Use
  // a deliberate press for each save and never silently skip or retry one.
  try {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      button.click({delay: engine === "chromium" ? 160 : 0}),
    ]);
    assert.equal(await download.failure(), null);
    return {name:download.suggestedFilename(), body:readFileSync(await download.path(),"utf8")};
  } catch (error) {
    throw new Error("Failed to save from " + button + " at " + page.viewportSize().width + "px", {cause:error});
  }
}

function checkRunFile(saved, name, record) {
  assert.equal(saved.name,record.profile+"-"+name);
  if (name==="run.json") assert.deepEqual(JSON.parse(saved.body),record);
  else assert.equal(createHash("sha256").update(saved.body).digest("hex"),record.sha256[name],saved.name);
}

async function check(browser, width) {
  // WebKit's offline emulation rejects even the initial file:// URL. Reject
  // HTTP(S) requests explicitly in every engine, and fail the test on any attempt.
  const page = await browser.newPage({viewport:{width,height:860}, offline:engine!=="webkit", acceptDownloads:true});
  await page.route(/^https?:/, route=>route.abort());
  const problems = [];
  page.setDefaultTimeout(10000);
  page.on("pageerror", e => problems.push(e.message));
  page.on("console", message => { if (message.type() === "error") problems.push(message.text()); });
  page.on("request", req => { if (/^https?:/.test(req.url())) problems.push(req.url()); });
  const audit = width === allWidths[0] || width === allWidths.at(-1);
  if (audit) await page.addInitScript({path:require.resolve("axe-core/axe.min.js")});

  const $ = selector => page.locator(selector);
  async function screen(name) {
    await $("#page-"+name).waitFor({state:"visible"});
    assert.equal(await $("main>section:visible").count(),1);
    assert.equal((await $("nav a[aria-current]").getAttribute("href")).split("/")[0], "#"+name);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),width,"Horizontal overflow on "+name);
  }
  async function accessibility() {
    if (!audit) return;
    const issues = await page.evaluate(async () => {
      const result = await axe.run(document, {runOnly:{type:"tag",
        values:["wcag2a","wcag2aa","wcag21a","wcag21aa","best-practice"]}});
      return result.violations.map(v=>[v.id,...v.nodes.slice(0,3).map(n=>n.target.join(","))]);
    });
    assert.deepEqual(issues,[]);
  }
  async function seek(name) {
    await $("#symbol").fill(name);
    await $("#lookup button").click();
  }
  const readings = selector => $(selector+" strong").allTextContents();

  await page.goto(html);
  const ownSimulation = await page.evaluate(()=>data.ownSimulation);
  if (ownSimulation) {
    await screen("simulate");
    assert(await $("#own-simulation").isVisible());
    await $('nav a[href^="#profile"]').click();
  }
  await screen("profile");
  assert.equal(await $(".recap").count(),5);
  assert.equal(await $(".paths>*").count(),3);
  assert.match(await $("#profile-heading").textContent(),/CellGemma/);
  assert.deepEqual(await page.evaluate(() =>
    Array.from(document.querySelectorAll('a[href^="https:"]')).filter(link =>
      link.target !== "_blank" && !link.closest("#printout") ||
      link.target === "_blank" && !link.relList.contains("noreferrer")).map(a => a.href)
  ),[]);
  assert.equal(await $("#bars button").count(),8);
  assert.equal(await page.evaluate(()=>readings.size),19720);
  assert.equal(await page.evaluate(()=>predictions.size),19720);
  assert.equal(await page.evaluate(()=>study.size),19720);
  for (const [letter,highest] of [["B","PDE4D"],["C","AKAP12"],["A","SERPINE1"]]) {
    await $('[data-profile="'+letter+'"]').click();
    assert.equal(await $("#bars button").first().getAttribute("data-symbol"),highest);
  }
  await $("#bars button").first().click();
  assert.equal(await $("#symbol").inputValue(),"SERPINE1");
  await seek("missing-symbol");
  assert.match(await $("#search-status").textContent(),/No matching/);
  assert.equal(await $(".follow [data-gene]").textContent(),"SERPINE1");
  await seek(" tnmd ");
  assert.deepEqual(await $("#gene-values .bar>span:last-child").allTextContents(),Array(3).fill("0.000000"));
  await seek("gapdh");
  assert.deepEqual(await $("[data-gene-search]").evaluateAll(links=>links.map(a=>a.href)),
    Array(2).fill("https://www.proteinatlas.org/search/GAPDH"));
  assert.equal(await $("#gene-values .bar>span:last-child").first().textContent(),"1.517536");
  await $("#page-profile summary").click();
  assert.match(await $("#cell-stats").textContent(),/95_006_105-lib_1873/);
  await accessibility();
  await $("#page-profile .next").click();
  await screen("simulate");

  for (const [index,values] of [[1,["6","10","9"]],[2,["7","5","5"]],[3,["2","0","1"]],[0,["8","5","7"]]]) {
    await $("#preset").selectOption(String(index));
    assert.deepEqual(await readings("#sim-levels"),values);
  }
  await $("#adjust").focus();
  await page.keyboard.press("ArrowRight");
  assert.deepEqual(await readings("#sim-levels"), ["8","5","8"]);
  const sim = await capture(page,$("#save"));
  assert.equal(sim.body.split("\n")[1],"synthetic,Custom values,8,-3,3,5,8,0");
  const trials = await page.evaluate(() => {
    let n = 0;
    for (let start=0;start<=12;start++) for(let shift=-5;shift<=5;shift++) for(let extra=-5;extra<=5;extra++) {
      const adj = document.getElementById("adjust");
      document.getElementById("start").value = start;
      document.getElementById("shift").value = shift;
      adj.min = -5;
      adj.value = extra;
      adj.dispatchEvent(new Event("input"));
      const actual = Array.from(document.querySelectorAll("#sim-levels strong"), el=>Number(el.textContent));
      const ref = Math.max(0,start+shift);
      const expected = [start,ref,Math.max(0,ref+extra)];
      if (String(actual) !== String(expected)) throw Error(actual+" vs "+expected);
      ++n;
    }
    return n;
  });
  assert.equal(trials,1573);
  await $("#reset").click();
  await $("#practice summary").click();
  assert.equal((await capture(page,$("#save-sample"))).body,file("synthetic-counts.csv"));
  assert((await $("#sample-zero").textContent()).includes((100*(32/33)**30).toFixed(1)+"%"));
  await $("#sample-cells").fill("9");
  assert.equal(await $("#save-sample").isDisabled(),true);
  await $("#sample-draws").fill("47");
  await $("#sample-seed").fill("21");
  await $("#sample-form button").click();
  const result = await capture(page,$("#save-sample"));
  const values = result.body.trim().split("\n").slice(1).map(line=>line.split(",").slice(1).map(Number));
  assert.equal(values.length,8);
  assert.equal(values[0].length,9);
  assert((await $("#sample-zero").textContent()).includes(values[7].filter(n=>n===0).length+" out of 9"));
  for(let i=0;i<9;i++) assert.equal(values.reduce((total,r)=>total+r[i],0),47);
  const hasSimulation = await page.evaluate(()=>Boolean(data.simulation));
  if (hasSimulation) {
    assert.equal(await $("#resampling").isVisible(),true);
    assert.equal(await $("#own-simulation").isVisible(),ownSimulation);
    await $('[data-trace-gene="LAS1L"]').click();
    assert.match(await $("#sim-trace").textContent(),/LAS1L came up 0 times/);
    assert.match(await $("#sim-trace").textContent(),/47.9%/);
    assert.equal(await $("#sim-gene").textContent(),"LAS1L");
    await $('[data-trace-gene="TNMD"]').click();
    assert.match(await $("#sim-trace").textContent(),/zero weight/);
    await seek("MDM2");
    assert.match(await $("#sim-trace").textContent(),/MDM2 came up 72 times/);
    assert.equal(await $("#sim-gene").textContent(),"MDM2");
    const simInfo = await page.evaluate(()=>data.simulation.info);
    assert.equal(simInfo.profile,"S");
    assert.equal(simInfo.synthetic_input.kind,"synthetic");
    assert.equal((await $("#sim-inference").textContent()).includes("incomplete"),simInfo.generation.stop_reason==="length");
    const table = await page.evaluate(()=>data.simulation.downloads["predictions.csv"]);
    const values = table.split("\n").find(line=>line.startsWith("MDM2,")).split(",");
    assert.deepEqual(await $("#resampled-levels .bar>span:last-child").allTextContents(),
      ["1.457636",...[1,3,8].map(i=>Number(values[i]).toFixed(6))]);
    await $("#sim-files summary").click();
    assert.equal(await $("#sim-check-command").textContent(),"uv run --locked python examples/resample.py");
    assert.match(await $("#sim-command").textContent(),/run --fetch --profile S/);
    const sample = await capture(page,$('[data-sim-file="resampled-A.csv"]'));
    assert.equal(sample.name,"resampled-A.csv");
    assert.equal(sample.body,file("resampled-A.csv"));
    for (const name of [...Object.keys(simInfo.sha256), "run.json"]) {
      const out = await capture(page,$('[data-sim-file="'+name+'"]'));
      checkRunFile(out,name,simInfo);
      if (!ownSimulation) assert(out.body===file("runs/S/"+name),name);
    }
    await seek("GAPDH");
  } else assert.equal(await $("#resampling").isVisible(),false);
  await screen("simulate");
  await accessibility();

  await $("#page-simulate .next").click();
  await screen("model");
  assert.deepEqual(await $("#page-model [data-gene]").allTextContents(),["GAPDH","GAPDH"]);
  const meta = await page.evaluate(()=>info);
  const keys = await page.evaluate(()=>Object.keys(runs));
  assert([1,3].includes(keys.length));
  if (keys.length===3) {
    assert.deepEqual(keys,["A","B","C"]);
    assert.equal(await $("#compare").isVisible(),true);
    assert.equal(await $("#compare-title").textContent(),"GAPDH across three profiles");
    const combined = await capture(page, $("#save-comparison"));
    assert.equal(combined.name,"GAPDH-profiles.csv");
    const [header,...records] = combined.body.trim().split("\n").map(s => s.split(","));
    assert.deepEqual(records.map(row=>row[1]),keys);
    for (const label of ["B","C","A"]) {
      await $('#page-model [data-run="'+label+'"]').click();
      const chosen = await page.evaluate(()=>info);
      assert.equal(chosen.profile,label);
      const expected = file("runs/"+label+"/predictions.csv").split("\n").find(line=>line.startsWith("GAPDH,")).split(",");
      const item = records.find(row=>row[1]===label);
      assert.equal(item.length,header.length);
      assert.deepEqual(item.slice(0,9),["GAPDH",label,...[1,3,8,10,9,4,7].map(col=>expected[col])]);
      assert.equal(item[header.indexOf("run_started_utc")],chosen.started_utc);
      assert.equal(item[header.indexOf("stop_reason")],chosen.generation.stop_reason);
      assert.equal(await $("#compare-head .selected").textContent(),label);
      const displayed = await $("#compare-body .selected").allTextContents();
      assert.equal(displayed.length,6);
      assert.equal(displayed[2],expected[4]==="+"?"Plus":expected[4]==="-"?"Minus":"None");
      assert.deepEqual([displayed[0],displayed[1],displayed[4]],
        [1,3,8].map(col=>Number(expected[col]).toFixed(4)));
      assert.deepEqual(await readings("#run-levels"),[1,3,8].map(col=>Number(expected[col]).toFixed(4)));
      assert.equal(await $("#truncated").isVisible(),chosen.generation.stop_reason === "length");
      assert.equal(await $('#page-model [data-run="'+label+'"]').getAttribute("aria-pressed"),"true");
    }
  } else {
    assert.equal(await $("#page-model [data-runs]").isVisible(),false);
    assert.equal(await $("#compare").isVisible(),false);
    assert.deepEqual(await $("#page-model [data-profile-run]").allTextContents(),[meta.profile,meta.profile]);
  }
  assert.equal(await $("#truncated").isVisible(),meta.generation.stop_reason === "length");
  assert.equal(await $("#extended").isVisible(),meta.generation.max_new_tokens > 8192);
  const corrections = Object.keys(meta.tags.roundoff_to_zero || {});
  assert.equal(await $("#roundoff").isVisible(),corrections.length>0);
  for (const symbol of corrections) assert((await $("#roundoff").textContent()).includes(symbol));
  if (meta.generation.max_new_tokens>8192) {
    const warning = await $("#extended").textContent();
    const total = meta.generation.input_tokens+meta.generation.generated_tokens;
    assert(warning.includes(total.toLocaleString("en-US")));
    assert.equal(warning.includes("exceeds"),total>16384);
  }
  for (const button of await $("#genes button").all()) {
    await button.click();
    const id = await button.getAttribute("data-gene-name");
    assert.deepEqual(await $("#page-model [data-gene]").allTextContents(),[id,id]);
    const expected = await page.evaluate(name => {
      const r = predictions.get(name);
      return [r.control,r.reference,r.prediction].map(v=>fmt(Number(v),4));
    },id);
    assert.deepEqual(await readings("#run-levels"),expected);
    assert.equal(await button.getAttribute("aria-pressed"),"true");
  }
  const changed = await page.evaluate(()=>Array.from(predictions.values()).filter(r => +r.correction!==0).length);
  const tiny = await page.evaluate(()=>Array.from(predictions.values()).find(
    r=>Number(r.prediction)>0 && Number(r.prediction)<0.0000005));
  assert(tiny);
  await seek(tiny.gene);
  const small = (await readings("#run-levels"))[2];
  assert.match(small,/e−/);
  assert(Number(small.replace("−","-"))>0);
  assert(await $("#tiny-note").isVisible());
  assert.equal(await page.evaluate(()=>fmt(0,4)),"0.0000");
  assert.equal(await $("#adjusted-count").textContent(),changed.toLocaleString("en-US")+" changed");
  assert.equal(await $("#kept-count").textContent(),(19720-changed).toLocaleString("en-US")+" unchanged");
  const mismatch = await page.evaluate(() => Array.from(predictions.values()).find(
    r=>r.tag && Number(r.correction)*(r.tag==="+"?1:-1)<0)?.gene);
  if (mismatch) {
    await seek(mismatch);
    assert.match(await $("#model-tip").textContent(),/opposite directions/);
  }
  await seek("MDM2");
  if (keys.length===3) {
    assert.equal(await $("#compare-title").textContent(),"MDM2 across three profiles");
    assert.match(await $("#compare-lesson").textContent(),/same minus tag appears in A and B/);
    assert.match(await $("#compare-lesson").textContent(),/falls from the control in A and rises in B/);
  }
  await $("#page-model summary").click();
  for (const name of ["prompt.txt","response.txt","tokens.json"]) {
    const raw = await capture(page,$('#page-model [data-file="'+name+'"]'));
    checkRunFile(raw,name,meta);
  }
  await screen("model");
  await accessibility();
  await $("#page-model .next").click();
  await screen("study");
  assert.equal(await $("#page-study [data-gene]").textContent(),"MDM2");
  assert.match(await $("#study-value").textContent(),/2\.927/);
  if (keys.length===3) {
    await $('#page-study [data-run="C"]').click();
    assert.match(await $("#study-model").textContent(),/profile C/);
    assert.match(await $("#study-value").textContent(),/2\.927/);
    assert.equal((await capture(page,$("#save-gene"))).name,"MDM2-C-summary.csv");
    await $('#page-study [data-run="A"]').click();
  }
  await seek("TMEM176A");
  assert.equal(await $("#study-value").textContent(),"No estimate");
  assert.equal(await $("#study-axis").isVisible(),false);
  const exported = (await capture(page,$("#save-gene"))).body;
  assert.match(exported,/,unestimated,,,,11,/);
  const [columns, fields] = exported.trim().split("\n").map(line=>
    line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(v=>v.replace(/^"|"$/g, "").replaceAll('""','"')));
  assert.equal(fields[columns.indexOf("run_started_utc")], meta.started_utc);
  assert.equal(await page.evaluate(() => encodeCsv([['a,b','c"d','e\nf']])), '"a,b","c""d","e\nf"\n');
  assert.equal(columns.length,fields.length);
  assert.equal(fields[columns.indexOf("stop_reason")],meta.generation.stop_reason);
  assert.equal(fields[columns.indexOf("profile")],meta.profile);
  await seek("c5orf22");
  await $("#page-study summary").click();
  assert.match(await $("#study-math").textContent(),/C5orf22/);
  await accessibility();
  await seek("GAPDH");
  await page.emulateMedia({media:"print"});
  await page.evaluate(()=>window.dispatchEvent(new Event("beforeprint")));
  assert.equal(await $("#printout").isVisible(),true);
  assert.match(await $("#paper-start").textContent(),/GAPDH/);
  assert.deepEqual(await $("#paper-levels>div>span:last-child").allTextContents(),
    await page.evaluate(()=>["control","reference","prediction"].map(k=>
      Number(predictions.get("GAPDH")[k]).toFixed(6))));
  assert.match(await $("#paper-study").textContent(),/2,481/);
  await page.emulateMedia({media:"screen"});

  await $("#page-study .next").click();
  await screen("sources");
  for (const name of ["controls.csv","synthetic-counts.csv","study.csv","predictions.csv"]) {
    const saved = await capture(page,$('[data-file="'+name+'"]'));
    assert.equal(saved.name,name === "predictions.csv" ? meta.profile+"-"+name : name);
    if (name === "predictions.csv") checkRunFile(saved,name,meta);
    else assert(saved.body === file(name),"Changed bytes in "+name);
  }
  const command = await $("#run-command").textContent();
  assert.match(command,/cellgemma_demo run --fetch/);
  assert.equal(command.includes("--max-new-tokens 16384"),meta.generation.max_new_tokens===16384);
  if (meta.profile!=="A") assert(command.includes("--profile "+meta.profile));
  await $("#windows-setup summary").click();
  assert.equal(await $("#winget-command").textContent(),"winget install --id=astral-sh.uv -e");
  assert.match(await $("#windows-setup").textContent(),/WinError 126/);
  const read = "uv run --locked python examples/read_data.py --gene GAPDH --profile ";
  assert.equal(await $("#read-command").textContent(),read+meta.profile);
  for (const device of ["cpu","cuda","mps","auto"]) {
    await $("#device").selectOption(device);
    const extra = device==="cuda" ? "cuda" : "model";
    const prefix = "uv run --locked --extra "+extra+" python -m cellgemma_demo ";
    assert.equal(await $("#doctor-command").textContent(),prefix+"doctor");
    assert.equal(await $("#verify-command").textContent(),prefix+"verify --decode");
    const selectors = ["#run-command",...(hasSimulation ? ["#sim-command"] : [])];
    for (const selector of selectors) {
      const text = await $(selector).textContent();
      assert(text.startsWith(prefix+"run --fetch"));
      assert(!text.includes("\n"));
      assert.equal(text.match(/--device (\w+)/)?.[1],device==="auto" ? undefined : device);
      const letter = selector==="#sim-command" ? "S" : meta.profile;
      assert.equal(text.match(/--profile (\w)/)?.[1] || "A",letter);
    }
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  }
  assert.equal(await $("#run-command").textContent(),command);
  if (engine==="chromium") {
    for (const id of ["read-command","doctor-command","verify-command","run-command"]) {
      await $("#"+id).click();
      assert.equal(await page.evaluate(()=>String(window.getSelection())),await $("#"+id).textContent());
    }
  }
  await accessibility();
  await $("#about-run summary").click();
  assert.equal(await $("#recovery-note").isVisible(),Boolean(meta.reconstruction));
  if (meta.reconstruction) {
    const raw = await capture(page,$('[data-file="generation.json"]'));
    checkRunFile(raw,"generation.json",meta);
    const original = JSON.parse(raw.body);
    assert.deepEqual(original.generation,meta.generation);
    for (const key of ["prompt.txt","response.txt","tokens.json"]) {
      assert.equal(original.sha256[key],meta.sha256[key]);
    }
  }
  for (const name of ["tokens.json","run.json"]) {
    const saved = await capture(page,$('#page-sources [data-file="'+name+'"]'));
    checkRunFile(saved,name,meta);
  }
  if (keys.length===3) {
    await $("#device").selectOption("cpu");
    await $('#page-sources [data-run="B"]').click();
    assert.match(await $("#run-command").textContent(),/--profile B --device cpu/);
    assert.equal(await $("#read-command").textContent(),read+"B");
    const justB = await capture(page,$('[data-file="predictions.csv"]'));
    assert.equal(justB.name,"B-predictions.csv");
    assert(justB.body===file("runs/B/predictions.csv"));
    const configB = await capture(page,$('[data-file="run.json"]'));
    assert.equal(configB.name,"B-run.json");
    assert.equal(JSON.parse(configB.body).profile,"B");
    await $('#page-sources [data-run="A"]').click();
    await $("#device").selectOption("auto");
  }
  await $("#attribution>summary").click();
  await $("#attribution details summary").click();
  await screen("sources");
  await accessibility();
  await $("#open-practice").click();
  await screen("simulate");
  assert(await $("#sample-form").isVisible());
  await page.goBack();
  await screen("sources");
  await page.goto(html+"#model/MDM2/B");
  await screen("model");
  assert.equal(await $("#symbol").inputValue(),"MDM2");
  await page.reload();
  assert.equal(await $("#symbol").inputValue(),"MDM2");
  assert.equal(await page.evaluate(()=>info.profile),keys.length===3?"B":keys[0]);
  await page.goto(html+"#study/NO-SUCH-SYMBOL/C");
  await screen("study");
  assert.match(await $("#search-status").textContent(),/Unknown gene/);
  await require("./charts.cjs")(page,html,width);
  // Reloading after the skip link once left the guide without any data.
  for (const jump of ["#lesson","#attribution"]) {
    await page.goto("about:blank");
    await page.goto(html+jump);
    await screen("profile");
    assert.equal(await $("#bars button").count(),8);
    assert.equal(await $("#gene-values .bar").count(),3);
  }
  assert.deepEqual(problems,[]);
  await page.close();
  console.log(width+"px: five chapters, "+trials+" slider cases, lookups, study gaps, exports, print, history, no HTTP"+
              (audit?", axe checks":""));
}

(async()=>{
  const browser = await engines[engine].launch({headless:true});
  console.log(engine, browser.version());
  try {
    for (const width of widths) {
      if (runs("reading")) await checkReading(browser, engine, html, width);
      if (runs("motion")) await checkMotion(browser, engine, html, width);
      if (runs("controls")) await checkControls(browser, engine, html, width);
      if (runs("guide")) await check(browser,width);
    }
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
