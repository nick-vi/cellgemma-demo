/** Reader-facing interactions, tested separately from the scientific file checks. */
const assert = require("node:assert/strict");

module.exports = async function checkReading(browser, engine, html, width) {
  const touch = width <= 390;
  const page = await browser.newPage({
    viewport: {width, height: 784}, hasTouch:touch, offline:engine !== "webkit", reducedMotion:"reduce",
  });
  const problems = [];
  page.setDefaultTimeout(5500);
  page.on("pageerror", e => problems.push(e.message));
  page.on("console", m => { if (m.type()==="error") problems.push(m.text()); });
  await page.route(/^https?:/, r => { problems.push(r.request().url()); return r.abort(); });
  const $ = s => page.locator(s);
  const audit = width === 1200 || width === 320;
  if (audit) await page.addInitScript({path:require.resolve("axe-core/axe.min.js")});
  async function checkLayout() {
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    assert.deepEqual(await page.evaluate(()=>Array.from(document.querySelectorAll("dialog[open]"))
      .filter(d=>d.scrollWidth>d.clientWidth+1).map(d=>d.id)),[]);
    if (!audit) return;
    const issues = await page.evaluate(async () => {
      const result = await axe.run(document,{runOnly:{type:"tag",
        values:["wcag2a","wcag2aa","wcag21a","wcag21aa","best-practice"]}});
      return result.violations.map(v=>[v.id,...v.nodes.slice(0,3).map(n=>n.target.join(","))]);
    });
    assert.deepEqual(issues,[]);
  }
  const activate = async selector => {
    if (touch) await $(selector).tap();
    else await $(selector).click();
  };
  try {
    await page.goto(html+"#profile/MDM2/A");
    await $("#page-profile").waitFor();
    const originalState = await page.evaluate(()=>location.hash);
    assert(await $("#bars").evaluate(e=>e.scrollWidth<=e.clientWidth));
    assert(await page.evaluate(()=>Array.from(document.querySelectorAll("[data-term]")).every(b =>
      document.getElementById(b.getAttribute("aria-describedby"))?.textContent.length > 25)));
    for (const key of ["nucleus","rna","membrane"]) {
      const selector = '.pin[data-term="'+key+'"]';
      const tip = $("#meaning-"+key);
      if (touch) await activate(selector);
      else await $(selector).hover();
      await tip.waitFor();
      const b = await tip.boundingBox();
      assert(b.x>=0 && b.x+b.width<=width && b.y>=0 && b.y+b.height<=784);
      if (touch) await activate(selector);
      else {
        await tip.hover();
        assert(await tip.isVisible());
        await page.keyboard.press("Escape");
      }
      await tip.waitFor({state:"hidden"});
    }
    const term = $('.welcome [data-term="rna"]');
    await term.focus();
    await $("#meaning-rna").waitFor();
    await page.keyboard.press("Escape");
    assert(await $("#meaning-rna").isHidden());
    await activate("#open-glossary");
    assert(await $("#glossary").isVisible());
    const input = $("#term-search");
    assert(await input.evaluate(e=>e===document.activeElement));
    assert.equal(await $("#definitions>div:visible").count(),28);
    await checkLayout();
    await input.fill("training data");
    assert.equal(await $("#definitions dt:visible").textContent(),"Training data");
    await input.fill("log2");
    assert.equal(await $("#definitions dt:visible").textContent(),"Log₂ fold change");
    await input.fill("average-no-such-term");
    assert.match(await $("#term-count").textContent(),/No match/);
    await input.fill("nucleus");
    assert.equal(await $("#definitions dt:visible").textContent(),"Nucleus");
    await page.keyboard.press("Escape");
    if (await $("#glossary").isVisible()) await page.keyboard.press("Escape");
    assert(await $("#glossary").isHidden());
    assert.equal(await page.evaluate(()=>location.hash),originalState);
    await activate("#open-glossary");
    assert.equal(await input.inputValue(),"");
    await activate("#glossary .close-sheet");
    assert(await $("#glossary").isHidden());
    await activate("#open-tour");
    await $("#tour-title").waitFor();
    assert.match(await $("#tour-count").textContent(),/1 of 3/);
    await $("#tour-choices button").nth(1).click();
    assert.match(await $("#tour-feedback").textContent(),/Profile A/);
    assert.equal(await $("#tour-choices .answer").textContent(),"Profile A");
    await page.keyboard.press("Escape");
    assert(await $("#tour").isHidden());
    assert.equal(await page.evaluate(()=>location.hash),originalState);
    await activate("#open-tour");
    assert.equal(await $("#tour-feedback").textContent(),"");
    await activate("#tour-reveal");
    await activate("#tour-next");
    const tourRows = await page.evaluate(()=> {
      const ls=runLetters.length===1 ? runLetters : ["A","B"];
      return ls.map(label=>[label,predictionTable(label).get("MDM2")]);
    });
    assert.deepEqual(await $(".tour-table td:last-child").allTextContents(),tourRows.map(()=>"?"));
    await activate("#tour-choices button:first-child");
    assert.deepEqual(await $(".tour-table td:last-child").allTextContents(),tourRows.map(([,row])=>
      (+row.net_change>0?"↑ ":+row.net_change<0?"↓ ":"= ")+Number(row.prediction).toFixed(4)));
    if (tourRows.length===2) {
      assert.equal(await $("#tour-choices .answer").textContent(),"Profile B");
      assert.match(await $("#tour-feedback").textContent(),/0\.651789/);
    }
    await checkLayout();
    await activate("#tour-next");
    assert.match(await $("#tour-intro").textContent(),/87% lower/);
    await activate("#tour-back");
    assert(await $("#tour-next").isVisible());
    await activate("#tour-next");
    await activate("#tour-reveal");
    assert.match(await $("#tour-feedback").textContent(),/independent measurements/);
    await activate("#tour-next");
    await $("#page-model").waitFor();
    assert.equal(await page.evaluate(()=>info.profile),tourRows.at(-1)[0]);
    assert.equal(await $("#symbol").inputValue(),"MDM2");
    assert(await $("#prediction-depth").isHidden());
    const isLimited=await page.evaluate(()=>cfg.stop_reason==="length");
    await activate('[data-level="depth"]');
    assert(await $("#prediction-depth").isVisible());
    assert(await $("#run-math").isVisible());
    assert.equal(await $("#truncated").isVisible(),isLimited);
    const inputRank = await page.evaluate(()=>runs[info.profile].downloads["prompt.txt"]
      .split("\n").find(l=>l.startsWith("Source: ")).split(" ").indexOf("MDM2"));
    assert((await $("#prediction-depth").textContent()).includes(
      inputRank===-1 ? "Source outside the list" : "Source position " + inputRank + " of"));
    await activate('[data-stage="reference"]');
    assert.match(await $("#stage-math").textContent(),/max\(0,/);
    await $('[data-stage="reference"]').focus();
    await page.keyboard.press("ArrowRight");
    assert.equal(await $('[data-stage="tag"]').getAttribute("aria-pressed"),"true");
    await activate('[data-stage="correction"]');
    if (tourRows.length===2) {
      assert.match(await $("#stage-reading").textContent(),/opposite directions/);
      await activate('#page-model [data-run="A"]');
      assert.match(await $("#stage-math").textContent(),/0\.894536/);
      assert.match(await $("#prediction-depth").textContent(),/Source position 5 of 1000/);
    }
    await activate('[data-stage="result"]');
    assert.match(await $("#stage-math").textContent(),/Net change/);
    await activate('[data-stage="tag"]');
    await $("#symbol").fill("GAPDH");
    await activate("#lookup button");
    if (tourRows.length===2) {
      assert.match(await $("#stage-reading").textContent(),/no tag for GAPDH/);
      assert.equal(await $('[data-stage="tag"] strong').textContent(),"No tag");
    }
    await checkLayout();
    await activate('[data-level="basics"]');
    assert(await $("#prediction-depth").isHidden());
    assert(await $("#run-math").isHidden());
    assert.equal(await $("#symbol").inputValue(),"GAPDH");
    assert.equal(await $("#truncated").isVisible(),isLimited);
    await activate('nav a[href^="#profile"]');
    await $("#page-profile").waitFor();
    await activate("#research-path");
    await $("#page-model").waitFor();
    assert(await $("#prediction-depth").isVisible());
    assert.equal(await $("#symbol").inputValue(),"GAPDH");
    await activate('nav a[href^="#simulate"]');
    await $("#page-simulate").waitFor();
    const sampled=await page.evaluate(()=>Boolean(data.simulation));
    assert.equal(await $("#jump-simulation").isVisible(),sampled);
    if (sampled) {
      await activate("#jump-simulation");
      assert(await $("#sampling-heading").evaluate(node=>node===document.activeElement));
      await activate('[data-trace-gene="LAS1L"]');
      const barValues = () => $("#resampled-levels .bar>span:last-child").allTextContents();
      const bars = () => $("#resampled-levels i").evaluateAll(rows=>rows.map(row=>row.style.width));
      const oldBars = await bars();
      const oldLevels = await barValues();
      assert.deepEqual(oldLevels.slice(0,2),["0.037183","0.000000"]);
      await activate('[data-input="A"]');
      assert.deepEqual(await barValues(),["0.037183","0.000000","0.045418","0.046061"]);
      assert.deepEqual((await bars()).slice(0,2), oldBars.slice(0,2));
      assert.match(await $("#sim-inference").textContent(),/above the measured start/);
      assert.equal(await $("#sim-gene").textContent(),"LAS1L");
      assert.equal(await $("#resampled-levels .bar:last-child span:first-child").textContent(),"Prediction A");
      await checkLayout();
      await activate('[data-input="S"]');
      assert.deepEqual(await barValues(),oldLevels);
      assert.deepEqual(await bars(),oldBars);
      assert.match(await $("#sim-inference").textContent(),/the simulated start/);
      await activate('[data-trace-gene="TNMD"]');
      assert.match(await $("#sim-trace").textContent(),/zero weight/);
    }
    await activate('nav a[href^="#study"]');
    await $("#page-study").waitFor();
    const beforeCase=await $("#symbol").inputValue();
    const originalStudy=await $("#study-value").textContent();
    assert.match(await $("#case-fact").textContent(),/TMEM176A .* No estimate reported/);
    await activate('[data-case="uncertain"]');
    assert.match(await $("#case-fact").textContent(),/TNMD .*1\.201 .*1\.926/);
    assert.match(await $("#case-explanation").textContent(),/0\.725.*3\.127/);
    assert.equal(await $("#symbol").inputValue(),beforeCase);
    assert.equal(await $("#study-value").textContent(),originalStudy);
    await checkLayout();
    await activate("#inspect-case");
    assert.equal(await $("#symbol").inputValue(),"TNMD");
    assert.match(await $("#study-value").textContent(),/1\.201/);
    assert.match(await $("#study-depth").textContent(),/Adjusted p-value unavailable/);
    await activate('[data-case="missing"]');
    await activate("#inspect-case");
    assert.equal(await $("#symbol").inputValue(),"TMEM176A");
    assert.equal(await $("#study-value").textContent(),"No estimate");
    assert(await $("#study-axis").isHidden());
    await activate('[data-case="units"]');
    assert.match(await $("#case-fact").textContent(),/MDM2 .*processed units.*2\.927 log₂/);
    await activate('[data-case="output"]');
    assert.equal((await $("#case-explanation").textContent()).includes("may be incomplete"),isLimited);
    const outputGene=await $("#case-fact").textContent();
    await activate("#inspect-case");
    await $("#page-model").waitFor();
    assert.equal(await $("#symbol").inputValue(),outputGene.split(" ")[0]);
    assert.equal(await $('[data-stage="tag"] strong').textContent(),"No tag");
    assert.equal(await $('[data-stage="tag"]').getAttribute("aria-pressed"),"true");
    await require("./links.cjs")(page,html,activate,checkLayout);
    await require("./appearance.cjs")(page,html,activate,checkLayout);
    assert.deepEqual(problems,[]);
    console.log(width+"px: definitions, tour, levels, prediction steps, comparisons, study examples, sharing, themes, keyboard and "+(touch?"touch":"hover"));
  } finally {
    await page.close();
  }
};
