/** Movement must never change what a chart says. The clock is under the test's
 *  control, so every state between two values can be checked exactly. */
const assert = require("node:assert/strict");

module.exports = async function checkMotion(browser, engine, html, width) {
  const touch = width <= 390;
  const page = await browser.newPage({viewport:{width, height:784}, hasTouch:touch, offline:engine !== "webkit"});
  const problems = [];
  page.setDefaultTimeout(6000);
  page.on("pageerror", e => problems.push(e.message));
  page.on("console", m => { if (m.type() === "error") problems.push(m.text()); });
  await page.route(/^https?:/, r => { problems.push(r.request().url()); return r.abort(); });
  await page.clock.install({time:new Date("2026-01-01T00:00:00Z")});
  const $ = s => page.locator(s);
  const context = {page, html, width, touch, $,
    activate:s => touch ? $(s).tap() : $(s).click(),
    // Let a number of milliseconds pass for timers and animation frames.
    pass:ms => page.clock.runFor(ms),
    async load(fragment) {
      await page.goto("about:blank");
      await page.goto(html + fragment);
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 50));
      await $("#page-" + fragment.slice(1).split("/")[0]).waitFor();
    }};
  try {
    await checkCharts(context);
    await checkControl(context);
    await checkSliders(context);
    assert.deepEqual(problems, []);
    console.log(width + "px: chart transitions, interruptions, motion control, sliders");
  } finally {
    await page.close();
  }
};

const near = (a, b, message) => assert(Math.abs(a - b) < 0.05, (message || "") + " " + a + " is not " + b);
const widths = $ => $("#run-levels b").evaluateAll(bars => bars.map(b => parseFloat(b.style.width)));
const arrows = ($, id) => $("#" + id + " .change-plot").evaluateAll(rows => rows.map(row => {
  const mark = row.querySelector(".arrow,.dot");
  const left = parseFloat(mark.style.left), size = parseFloat(mark.style.width) || 0;
  return {kind:mark.className, from:left, to:left + size};
}));

async function checkCharts({page, $, load, pass, activate}) {
  await load("#model/MDM2/A");
  const drawn = [await widths($), await arrows($, "run-change")];
  await pass(120);
  assert.deepEqual([await widths($), await arrows($, "run-change")], drawn, "Opening a chapter should not play anything");

  // Another gene has its own identity. Its marks grow from their own origins,
  // while every number is already final.
  const text = () => $("#page-model .result-grid .comparison").innerText();
  await page.evaluate(() => showGene("GAPDH"));
  const words = await text();
  assert.match(words, /1\.5175/);
  assert.deepEqual(await widths($), [0,0,0]);
  assert((await arrows($, "run-change")).every(a => a.kind === "dot"));
  await pass(100);
  const middle = await widths($);
  assert(middle.every(v => v > 0));
  assert.equal(await text(), words, "A printed number changed on the way");
  await pass(400);
  const settled = await widths($);
  assert(settled.every((v, i) => v > middle[i]));
  assert.equal(await text(), words);

  // Choosing the same gene again changes nothing, so nothing should replay.
  await page.evaluate(() => showGene("GAPDH"));
  assert.deepEqual(await widths($), settled);

  // The same gene in another run glides on one scale, even when interrupted.
  if (await page.evaluate(() => runLetters.length === 3)) {
    await page.evaluate(() => selectProfile("C"));
    assert.deepEqual(await widths($), settled);
    await pass(100);
    const partway = await widths($);
    assert.notDeepEqual(partway, settled);
    await page.evaluate(() => selectProfile("B"));
    (await widths($)).forEach((v, i) => near(v, partway[i], "Interrupted bar"));
    await pass(400);
    const limit = await page.evaluate(() => Math.max(...runLetters.flatMap(k => {
      const r = predictionTable(k).get("GAPDH");
      return [+r.control, +r.reference, +r.prediction];
    })));
    const values = await page.evaluate(() => ["control","reference","prediction"].map(k => +predictions.get("GAPDH")[k]));
    (await widths($)).forEach((v, i) => near(v, values[i] * 100 / limit));
    await load("#profile/MDM2/B");
    const places = () => $("#bars button").evaluateAll(rows => Object.fromEntries(rows.map(r => [r.dataset.symbol, r.style.transform])));
    await page.evaluate(() => selectProfile("C"));
    const moving = await places();
    assert.match(moving.AKAP12, /100%/, "A gene in both lists slides from its earlier place");
    assert.equal(moving.NDRG1, "", "A new gene does not borrow another gene's place");
    await pass(400);
    assert(Object.values(await places()).every(v => v === ""));
  }

  // Zero, tiny, uncertain and missing values.
  await load("#model/MDM2/A");
  const tiny = await page.evaluate(() => Array.from(predictions.values()).find(r => +r.prediction > 0 && +r.prediction < 5e-7).gene);
  for (const name of ["TNMD", tiny, "GAPDH"]) {
    await page.evaluate(symbol => showGene(symbol), name);
    for (const ms of [0, 60, 90, 400]) {
      await pass(ms);
      assert((await widths($)).every(v => v >= 0 && v <= 100), name);
      assert((await arrows($, "run-change")).every(a => a.from >= -0.01 && a.to <= 100.01), name);
    }
  }
  await load("#study/TNMD/A");
  const effect = () => page.evaluate(() => ["study-mark","study-error"].map(id => [byId(id).style.left, byId(id).style.width].map(parseFloat)));
  const [[mark], [low, span]] = await effect();
  near(mark, low + span / 2);
  await page.evaluate(() => showGene("TMEM176A"));
  assert(await $("#study-axis").isHidden());
  assert.equal(await $("#study-value").textContent(), "No estimate");
  await page.evaluate(() => showGene("MDM2"));
  assert.match(await $("#study-value").textContent(), /2\.927/);
  near((await effect())[0][0], 50, "A new estimate starts at the line for equal levels");
  await pass(400);
  assert((await effect())[0][0] < 10);
}

async function checkControl({page, $, load, pass, activate}) {
  const state = () => page.evaluate(() => document.documentElement.dataset.motion);
  // Browsers report a changed system setting a moment later.
  const follows = async value => {
    for (let i = 0; i < 40 && await state() !== value; i++) await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(await state(), value);
  };
  await load("#model/MDM2/A");
  assert.equal(await state(), "on");
  await page.evaluate(() => showGene("GAPDH"));
  await activate("#motion");
  assert.equal(await state(), "off");
  assert.equal(await $("#motion").getAttribute("aria-pressed"), "false");
  const at = await widths($);
  assert(at.every(v => v > 5), "Turning motion off finishes the movement");
  await pass(400);
  assert.deepEqual(await widths($), at);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".pin span")).transitionDuration), "0s");
  await page.evaluate(() => showGene("MDM2"));
  const still = await widths($);
  await pass(400);
  assert.deepEqual(await widths($), still);
  // The system setting applies until the reader overrides it, in both directions.
  await activate("#motion");
  await page.emulateMedia({reducedMotion:"reduce"});
  await follows("off");
  await activate("#motion");
  assert.equal(await state(), "on");
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.querySelector(".pin span")).transitionDuration), "0s");
  await load("#model/MDM2/A");
  assert.equal(await state(), "off");
  await page.emulateMedia({reducedMotion:"no-preference"});
  await follows("on");
}

async function checkSliders({page, $, load, pass, activate}) {
  await load("#simulate/MDM2/A");
  const press = async (id, key) => { await $("#" + id).focus(); await page.keyboard.press(key); };
  const before = await arrows($, "sim-change");
  await press("adjust", "ArrowRight");
  assert.equal(await $("#page-simulate").getAttribute("data-adjusting"), "adjust");
  (await arrows($, "sim-change")).forEach((a, i) => near(a.to, before[i].to, "A slider moves marks from where they were"));
  await pass(1300);
  assert.equal(await $("#page-simulate").getAttribute("data-adjusting"), null);
  assert.equal(await $("#sim-change .change-scale span span").first().textContent(), "−5");
  // The axis widens once, and the marks keep agreeing with it throughout.
  await press("shift", "Home");
  await press("adjust", "Home");
  assert.equal(await $("#sim-change .change-scale span span").first().textContent(), "−10");
  await pass(400);
  const [first, , net] = await arrows($, "sim-change");
  near(first.from, 25);
  near(net.from, 10);
  // Start 8, change −5: the correction cannot go below −3 and the page says so.
  assert.match(await $("#adjust-note").textContent(), /−3/);
  const less = $("button[aria-label='Decrease extra correction']"), more = $("button[aria-label='Increase extra correction']");
  assert.equal(await less.getAttribute("aria-disabled"), "true");
  await less.focus();
  await page.keyboard.press("Enter");
  assert.equal(await $("#adjust").inputValue(), "-3");
  assert(await less.evaluate(b => b === document.activeElement));
  await activate("button[aria-label='Increase extra correction']");
  assert.equal(await $("#adjust").inputValue(), "-2");
  assert.equal(await less.getAttribute("aria-disabled"), "false");
  assert.match(page.url(), /levels=8%2C-5%2C-2/);
  const size = await more.boundingBox();
  assert(size.width >= 40 && size.height >= 40);
  await activate("#reset");
  assert(await $("#adjust-note").isHidden());
}
