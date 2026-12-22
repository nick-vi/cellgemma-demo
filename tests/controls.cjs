/** Finding your way: the fixed bars, definitions on small screens, the tour in
 *  context, enlarged charts and the messages that follow an action. */
const assert = require("node:assert/strict");

module.exports = async function checkControls(browser, engine, html, width) {
  const touch = width <= 390;
  const page = await browser.newPage({
    viewport:{width, height:784}, hasTouch:touch, offline:engine !== "webkit", acceptDownloads:true,
  });
  const problems = [];
  page.setDefaultTimeout(6000);
  page.on("pageerror", e => problems.push(e.message));
  page.on("console", m => { if (m.type() === "error") problems.push(m.text()); });
  await page.route(/^https?:/, r => { problems.push(r.request().url()); return r.abort(); });
  const audit = width === 1200 || width === 320;
  if (audit) await page.addInitScript({path:require.resolve("axe-core/axe.min.js")});
  const $ = s => page.locator(s);
  const context = {page, html, width, touch, $,
    activate:s => touch ? $(s).tap() : $(s).click(),
    async load(fragment) {
      await page.goto("about:blank");
      await page.goto(html + fragment);
      await $("#page-" + fragment.slice(1).split("/")[0]).waitFor();
    },
    // Wait for the page to report a value, for example after a scroll.
    async settle(read, message) {
      for (let i = 0; i < 60; i++) {
        if (await page.evaluate(read)) return;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      assert.fail(message || String(read));
    },
    async checkLayout() {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), page.viewportSize().width);
      assert.deepEqual(await page.evaluate(() => Array.from(document.querySelectorAll("dialog[open]"))
        .filter(d => d.scrollWidth > d.clientWidth + 1).map(d => d.id)), []);
      if (!audit) return;
      // Let any fade finish, so that contrast is measured on the final colors.
      await page.evaluate(() => Promise.allSettled(document.getAnimations().map(a => a.finished)));
      assert.deepEqual(await page.evaluate(async () => (await axe.run(document, {runOnly:{type:"tag",
        values:["wcag2a","wcag2aa","wcag21a","wcag21aa","best-practice"]}})).violations
        .map(v => [v.id, ...v.nodes.slice(0, 3).map(n => n.target.join(","))])), []);
    }};
  try {
    await checkBars(context);
    await checkDefinitions(context);
    await checkCell(context);
    await checkTour(context);
    await checkMovement(context);
    await checkEnlarged(context);
    await checkFeedback(context);
    await checkPredictionLabels(context);
    assert.deepEqual(problems, []);
    console.log(width + "px: fixed bars, focus, definitions on short screens, cell parts, tour in context, movement, enlarged charts, messages");
  } finally {
    await page.close();
  }
};

async function checkBars({page, $, load, activate, width, settle, checkLayout}) {
  // The first keyboard action must appear above the sticky header. Using it
  // must keep the current chapter, including after a reload.
  await load("#study/TNMD/B");
  const pressed = () => $('#pick [aria-pressed="true"]').getAttribute("data-pick");
  const route = page.url(), profile = await pressed();
  await $(".skip").focus();
  assert(await $(".skip").evaluate(link => {
    const r = link.getBoundingClientRect();
    return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === link;
  }), "Skip link is visible above the header");
  await page.keyboard.press("Enter");
  await settle(() => document.activeElement === document.querySelector("main") &&
    document.querySelector("main").getBoundingClientRect().top >= document.querySelector("#top").getBoundingClientRect().bottom - 1);
  assert.equal(page.url(), route);
  await page.reload();
  await $("#page-study").waitFor();
  assert.equal(page.url(), route);
  assert.equal(await pressed(), profile);
  assert.equal(await $("#symbol").inputValue(), "TNMD");

  // A name that is cut short can look like another gene.
  await load("#profile/HSP90AA1/A");
  assert(await $("#symbol").evaluate(field => field.scrollWidth <= field.clientWidth), "The gene box shows all of HSP90AA1");
  if (width === 320) {
    await load("#simulate/MDM2/A");
    await page.addStyleTag({content:":root{--display:Verdana,monospace;--text:Verdana,monospace}"});
    for (const w of [320,701]) {
      await page.setViewportSize({width:w,height:784});
      assert(await $("#sim-figure .walk").evaluate(bar => {
        const r = bar.getBoundingClientRect();
        return Array.from(bar.querySelectorAll("button")).every(b =>
          b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().right <= r.right + 1);
      }), "Simulation steps fit the panel at " + w);
      assert(await $("nav.sections").evaluate(nav => {
        const words = Array.from(nav.querySelectorAll("a"), link => {
          const range = document.createRange();
          range.selectNodeContents(link.lastChild);
          return range.getBoundingClientRect();
        });
        return words.every((r,i) => !i || r.left > words[i-1].right);
      }), "Chapter names are distinct at " + w);
    }
    await page.setViewportSize({width,height:784});
  }
  const many = await (async () => { await load("#model/MDM2/A"); return page.evaluate(() => runLetters.length === 3); })();
  await page.evaluate(() => scrollTo(0, 1000));
  await settle(() => headerTucked());
  const symbol = await $("#symbol").boundingBox();
  assert(symbol.y >= 0 && symbol.y < 60, "The gene stays on screen");
  assert(await $(".utilities").evaluate(m => m.getBoundingClientRect().bottom <= 1), "The first row scrolls away");
  const tabs = await $("nav.sections").boundingBox();
  if (width <= 900) assert(Math.abs(tabs.y + tabs.height - 784) < 1.5, "The chapters sit at the bottom edge");
  else assert(tabs.y >= 0 && tabs.y < 20);
  await checkLayout();

  // Changing the gene or profile far down the page keeps the reader's place.
  const place = await page.evaluate(() => scrollY);
  await $("#symbol").fill("hsp90aa1");
  await activate("#lookup button");
  assert.match(await $("#trace-title + .walk").textContent(), /HSP90AA1/);
  assert(Math.abs(await page.evaluate(() => scrollY) - place) < 60);
  const status = await $("#search-status").boundingBox();
  assert(status.y >= -1 && status.y < 90, "The message appears in the part of the header that stays");
  await $("#symbol").fill("not-a-gene");
  await activate("#lookup button");
  const complaint = await $("#search-status").boundingBox();
  assert(complaint.y >= -1 && complaint.y < 100);
  assert.match(await $("#search-status").textContent(), /No matching/);
  if (many) {
    await activate('#pick [data-pick="C"]');
    assert.equal(await page.evaluate(() => info.profile), "C");
    assert.equal(await $('#page-model [data-run="C"]').getAttribute("aria-pressed"), "true");
    // The choice follows the reader through every chapter and into the link.
    for (const chapter of ["study","sources","profile"]) {
      await activate('nav a[href^="#' + chapter + '"]');
      await $("#page-" + chapter).waitFor();
      assert.equal(await pressed(), "C");
      assert.equal(await $("#symbol").inputValue(), "HSP90AA1");
      assert.match(page.url(), /HSP90AA1\/C$/);
    }
  } else assert.equal(await $("#pick button").count(), 1);
  await load("#profile/MDM2/A");
  await activate('#pick [data-pick="B"]');
  assert.equal(await $("#bars button").first().getAttribute("data-symbol"), "PDE4D");
  await activate('nav a[href^="#simulate"]');
  await $("#page-simulate").waitFor();
  if (await page.evaluate(() => Boolean(data.simulation))) {
    assert.equal(await $("#pick").getAttribute("aria-label"), "Input for the model comparison");
    assert.equal(await pressed(), await page.evaluate(() => sampleInput));
    for (const letter of ["A","S"]) {
      await activate('#pick [data-pick="' + letter + '"]');
      assert.equal(await $('[data-input="' + letter + '"]').getAttribute("aria-pressed"), "true");
      assert.match(page.url(), new RegExp("input=" + letter));
      const box = await $("#resampled-levels").boundingBox();
      assert(box.y > 50 && box.y + box.height < 784, "Show the bars that the switch changes");
    }
    // The measured profile chosen earlier is still there afterwards.
    await activate('nav a[href^="#profile"]');
    await $("#page-profile").waitFor();
    assert.equal(await pressed(), "B");
  } else assert(await $("#pick").isHidden());

  // Nothing that takes focus may end up behind a bar, in either direction.
  for (const [w, h] of [[width, 784], [568, 320]]) {
    await page.setViewportSize({width:w, height:h});
    for (const chapter of ["model","study"]) {
      await load("#" + chapter + "/MDM2/A");
      await page.evaluate(() => scrollTo(0, 0));
      for (const key of ["Tab","Shift+Tab"]) {
        for (let i = 0; i < (h === 320 ? 48 : 30); i++) {
          await page.keyboard.press(key);
          const covered = await page.evaluate(() => {
            const node = document.activeElement;
            if (node === document.body) return "";
            const r = node.getBoundingClientRect();
            const points = [[.5,.5],[.08,.5],[.92,.5]].map(([x, y]) => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y));
            return points.some(hit => hit && (node.contains(hit) || hit.contains(node) && !hit.matches("header,nav,.definition"))) ? "" :
              (node.id || node.className || node.textContent.slice(0, 30)) + " " + [r.top, r.bottom].map(Math.round);
          });
          assert.equal(covered, "", key + " at " + w + "x" + h + " in " + chapter);
        }
      }
    }
  }
  await page.setViewportSize({width, height:784});
  // A jump stops below the bar.
  await load("#model/MDM2/A?step=tag");
  const bar = await page.evaluate(() => header.getBoundingClientRect().bottom);
  const title = await $("#trace-title").boundingBox();
  assert(title.y >= bar && title.y < bar + 40, "A shared step opens below the bar");
}

async function checkDefinitions({page, $, load, width}) {
  // On a short screen a definition once covered the very word it explained.
  let scrolled = 0;
  for (const [w, h] of [[568, 320], [width, 320], [width, 784]]) {
    await page.setViewportSize({width:w, height:h});
    for (const [route, selector] of [["#model/MDM2/A", '#page-model .band [data-term="correction"]'],
        ["#model/MDM2/A", '#compare [data-term="sampling"]'], ["#study/MDM2/A", ".scale-help"],
        ["#profile/MDM2/A", '.pin[data-term="nucleus"]']]) {
      await load(route);
      if (!await $(selector).isVisible()) continue;
      for (const align of ["center","start","end"]) {
        await page.evaluate(() => document.activeElement.blur());
        await $(selector).evaluate((node, block) => node.scrollIntoView({block}), align);
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        await $(selector).focus();
        const at = w + "x" + h + " " + selector + " " + align;
        const tip = $(".definition:visible");
        assert.equal(await tip.count(), 1, at);
        const found = await $(selector).evaluate(node => {
          const t = node.getBoundingClientRect(), tip = currentDefinition.tip, d = tip.getBoundingClientRect();
          const [first, end] = clearArea();
          const hit = document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2);
          return {seen:node.contains(hit), apart:d.right <= t.left || d.left >= t.right || d.bottom <= t.top || d.top >= t.bottom,
            inside:d.top >= first - 1 && d.bottom <= end + 1 && d.left >= 0 && d.right <= innerWidth,
            height:d.height, scrolls:tip.scrollHeight > tip.clientHeight + 1};
        });
        assert(found.seen && found.apart && found.inside && found.height > 48, at + " " + JSON.stringify(found));
        if (!found.scrolls) continue;
        const read = () => tip.evaluate(node => node.scrollTop + node.clientHeight >= node.scrollHeight - 2);
        const start = await page.evaluate(() => scrollY);
        for (let i = 0; i < 12 && !await read(); i++) await page.keyboard.press("ArrowDown");
        assert(await read(), at + ": the rest of the text can be reached");
        assert.equal(await page.evaluate(() => scrollY), start, "Reading a definition does not move the page");
        scrolled++;
      }
    }
  }
  if (width === 320) assert(scrolled > 0, "Check at least one definition that has to scroll");
  await page.setViewportSize({width, height:784});
}

async function checkCell({page, $, load, activate, touch, settle}) {
  await load("#profile/MDM2/A");
  const still = () => page.evaluate(() => Promise.allSettled(document.getAnimations().map(a => a.finished)));
  const lit = async () => await still() && $(".lit").evaluateAll(groups => groups.filter(g => getComputedStyle(g).visibility === "visible")
    .map(g => g.dataset.lit));
  // The drawing is found by its own shapes. Losing one must fail here.
  assert.deepEqual(await $(".lit").evaluateAll(groups => Object.fromEntries(groups.map(g => [g.dataset.lit, g.children.length]))),
    {nucleus:3, rna:12, membrane:2});
  assert.deepEqual(await lit(), []);
  for (const part of ["nucleus","rna","membrane"]) {
    const pin = '.pin[data-term="' + part + '"]';
    if (touch) await activate(pin);
    else await $(pin).hover();
    assert.equal(await $(".anatomy").getAttribute("data-part"), part);
    assert.deepEqual(await lit(), [part]);
    const inside = await $('[data-lit="' + part + '"]').evaluate(g => {
      const shape = g.children[1].getBoundingClientRect(), svg = g.ownerSVGElement.getBoundingClientRect();
      return shape.width > 20 && shape.left >= svg.left - 5 && shape.right <= svg.right + 5;
    });
    assert(inside, part);
    if (touch) await activate(pin);
    else await page.mouse.move(2, 2);
    await settle(() => !document.querySelector(".anatomy").dataset.part);
    await page.evaluate(() => document.activeElement.blur());
    await $(pin).focus();
    assert.equal(await $(".anatomy").getAttribute("data-part"), part);
    await page.keyboard.press("Escape");
    assert.equal(await $(".anatomy").getAttribute("data-part"), null);
    await page.evaluate(() => document.activeElement.blur());
  }
}

async function checkTour({page, $, load, activate, settle, checkLayout}) {
  await load("#profile/GAPDH/C?depth=1");
  await page.evaluate(() => scrollTo(0, 420));
  const before = await page.evaluate(() => [location.hash, scrollY]);
  await activate("#open-tour");
  const start = await page.evaluate(() => scrollY);
  const places = [[".follow","profile"], [".result-grid .comparison","model"], [".study-grid .comparison","study"]];
  for (const [step, [selector, chapter]] of places.entries()) {
    assert(await $("#tour-visit").isHidden(), "The guide would give the answer away");
    assert.equal(await $("#tour .key").count(), 0);
    await activate("#tour-choices button:first-child");
    const chosen = await $('#tour-choices [aria-pressed="true"]').textContent();
    const answer = await $("#tour-feedback").textContent();
    assert.equal(await $("#tour .key").count() > 0, step === 0 || step === 1 && await page.evaluate(() =>
      (runLetters.length === 1 ? runLetters : ["A","B"]).some(k => +predictionTable(k).get("MDM2").net_change > 0)));
    await activate("#tour-visit");
    await settle(() => document.querySelector(".spot"));
    assert(await $("#tour").isHidden());
    await $("#page-" + chapter).waitFor();
    assert(await $("#page-" + chapter + " " + selector).evaluate(node => node.classList.contains("spot")));
    assert.equal(await $("#symbol").inputValue(), "MDM2");
    assert(await page.evaluate(() => {
      const heading = document.activeElement, box = heading.getBoundingClientRect(), [first, end] = clearArea();
      return heading.matches(".spot h2") && box.top >= first - 8 && box.bottom <= end;
    }), "Focus moves to the marked chart, clear of the bars");
    assert.match(await $("#tour-paused").textContent(), new RegExp("step " + (step + 1) + " of 3"));
    assert.match(await $("#say").textContent(), /Escape/);
    if (step === 1) await checkLayout();
    if (step === 1) await page.keyboard.press("Escape");
    else await activate("#tour-return");
    await settle(() => tour.open);
    assert.equal(await page.evaluate(() => document.activeElement.id), "tour-title");
    assert.deepEqual([await $('#tour-choices [aria-pressed="true"]').textContent(), await $("#tour-feedback").textContent()],
      [chosen, answer], "The same question and answer are waiting");
    assert.equal(await $(".spot").count(), 0);
    assert(await $("#tour-chip").isHidden());
    assert.deepEqual(await page.evaluate(() => [location.hash, scrollY]), [before[0], start], "The reader's own view is back");
    if (step < 2) await activate("#tour-next");
  }
  // Staying keeps the chart. Moving on by hand drops the mark, not the offer.
  await activate("#tour-visit");
  await settle(() => document.querySelector(".spot"));
  await activate('nav a[href^="#sources"]');
  await $("#page-sources").waitFor();
  assert.equal(await $(".spot").count(), 0);
  assert(await $("#tour-chip").isVisible());
  await activate("#tour-stay");
  assert(await $("#tour-chip").isHidden());
  assert(await $("#page-sources").isVisible());
  await page.keyboard.press("Escape");
  assert(await $("#tour").isHidden(), "Escape has nothing left to return to");
}

async function checkMovement({page, $, load, activate}) {
  const name = selector => $(selector).evaluate(node => getComputedStyle(node).animationName);
  await load("#profile/MDM2/A");
  assert.equal(await name("#page-profile .intro"), "none", "Opening the guide should not play anything");
  await activate('nav a[href^="#study"]');
  await $("#page-study").waitFor();
  assert.equal(await name("#page-study .intro"), "from-right");
  await activate('nav a[href^="#model"]');
  await $("#page-model").waitFor();
  assert.equal(await name("#page-model .band .intro"), "from-left");
  await activate("#open-glossary");
  assert.equal(await name("#glossary"), "settle");
  await page.keyboard.press("Escape");
  if (await $("#glossary").isVisible()) await page.keyboard.press("Escape");
  await activate("#motion");
  await activate("#open-glossary");
  assert.equal(await name("#glossary"), "none");
  await activate("#glossary .close-sheet");
  assert.equal(await name("#page-model .band .intro"), "none");
}

async function checkEnlarged({page, $, load, activate, width, checkLayout, settle}) {
  const cases = [["profile","anatomy",/Schematic/,/does not show expression/], ["profile","bars",/Measured/,/full bar is 3\.0460/],
    ["profile","gene-values",/Measured/,/start at zero/], ["simulate","sim-figure",/made-up/,/Made-up units/],
    ["simulate","resampled-figure",/Simulated input/,/Hatched bars are simulated/], ["model","run-figure",/saved output/,/their own scale/],
    ["model","trace-figure",/saved output/,/dashed line/], ["study","study-figure",/Published/,/log₂/]];
  assert.deepEqual(await page.evaluate(() => figures.map(f => f.id).sort()), cases.map(c => c[1]).sort());
  const plot = {"anatomy":"svg", "bars":".track", "gene-values":".track", "sim-figure":".path-plot",
    "resampled-figure":".track", "run-figure":".level-row .track", "trace-figure":".path-plot", "study-figure":".line"};
  let first = true;
  for (const [chapter, id, kind, note] of cases) {
    if (first || !page.url().includes("#" + chapter)) await load("#" + chapter + "/MDM2/A");
    first = false;
    const button = '[data-enlarge="' + id + '"]', mark = "#" + id + " " + plot[id];
    if (!await $(button).isVisible()) continue;
    const at = () => $("#" + id).evaluate(node => [node.parentElement.className || node.parentElement.id,
      Array.from(node.parentElement.children).indexOf(node)].join());
    const home = await at(), words = await $("#" + id).textContent(), small = await $(mark).first().boundingBox();
    await activate(button);
    assert(await $("#zoom").isVisible());
    assert.equal(await page.evaluate(() => document.activeElement.id), "zoom-title");
    assert.match(await $("#zoom-label").textContent(), kind);
    assert.match(await $("#zoom-note").textContent(), note);
    if (chapter !== "simulate" && id !== "anatomy" && id !== "bars") assert.match(await $("#zoom-title").textContent(), /MDM2/);
    assert.equal(await $("#zoom #" + id).textContent(), words, "The enlarged chart shows the same values");
    const large = await $(mark).first().boundingBox();
    assert(large.width * large.height > small.width * small.height * 1.3, id + " should be larger at " + width);
    await checkLayout();
    if (id === "anatomy") {
      const wide = await $("#zoom-body").evaluate(b => b.scrollWidth > b.clientWidth + 1);
      assert.equal(wide, width <= 700);
      assert.equal(/Scroll sideways/.test(await $("#zoom-note").textContent()), wide);
      // Focusing the part furthest right has to bring it into view.
      const last = $("#zoom .pin").last();
      await last.focus();
      await settle(() => { const r = document.activeElement.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; });
      await page.keyboard.press("Escape");
      // A definition opened from inside has to appear in front of the dialog.
      await $("#zoom .pin").first().focus();
      const seen = await $(".definition:visible").evaluate(tip => {
        const r = tip.getBoundingClientRect();
        return tip.contains(document.elementFromPoint(r.left + 20, r.top + 20));
      });
      assert(seen);
      await page.keyboard.press("Escape");
      assert.equal(await $(".definition:visible").count(), 0);
      assert(await $("#zoom").isVisible(), "The first Escape closes only the definition");
    }
    if (id === "sim-figure") {
      await activate('#zoom [data-sim-step="1"]');
      assert.equal(await $("#sim-step strong").textContent(), "8 − 3 = 5");
      await activate('#zoom [data-sim-step="3"]');
    }
    if (id === "run-figure") await activate("#zoom .close-sheet");
    else await page.keyboard.press("Escape");
    await settle(() => !zoom.open && !zoomed);
    assert.equal(await at(), home, "The chart goes back to its place");
    assert(await $(button).evaluate(b => b === document.activeElement), "Focus returns to the button for " + id);
  }
  await load("#study/TMEM176A/A");
  assert(await $('[data-enlarge="study-figure"]').isHidden(), "Nothing to enlarge without an estimate");
  // Leaving through the browser's history also puts the chart back.
  await load("#profile/MDM2/A");
  await activate('nav a[href^="#model"]');
  await $("#page-model").waitFor();
  await activate('[data-enlarge="run-figure"]');
  await page.goBack();
  await $("#page-profile").waitFor();
  await settle(() => !zoom.open && !zoomed);
  assert.equal(await $("#page-model #run-figure").count(), 1);
}

// Test the text itself. A centered label can cover the adjacent diamond or
// another reading without making the page any wider.
async function checkPredictionLabels({page, $, load, activate, width}) {
  const profile = await page.evaluate(() => runLetters.includes("B") ? "B" : runLetters[0]);
  await page.emulateMedia({reducedMotion:"reduce"});
  // The first width with five steps side by side is the tightest fit.
  if (width === 768) await page.setViewportSize({width:701,height:784});
  for (const [symbol, step] of [["HSP90AA1","tag"], ["MDM2","result"]]) {
    await load("#model/" + symbol + "/" + profile + "?step=" + step);
    assert.equal(await $("#trace-path .path-hint").count(), step === "tag" ? 1 : 0);
    for (const enlarged of [false,true]) {
      if (enlarged) await activate('[data-enlarge="trace-figure"]');
      const problems = await $("#trace-figure").evaluate(figure => {
        const issues = [];
        const plot = figure.querySelector("#trace-path");
        for (const font of ["","Verdana,monospace"]) {
          for (const name of ["--text","--display"]) figure.style.setProperty(name, font);
          const box = plot.getBoundingClientRect();
          for (const amount of figure.querySelectorAll('[data-stage]:not([data-stage="tag"]) strong')) {
            const range = document.createRange();
            range.selectNodeContents(amount);
            if (range.getClientRects().length > 1) issues.push("Split number " + amount.textContent);
          }
          const seen = [];
          for (const node of plot.querySelectorAll(".path-point > *, .path-end, .path-delta, .path-hint")) {
            if (getComputedStyle(node).visibility !== "visible") continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            const label = node.textContent || "marker";
            const rect = node.textContent ? range.getBoundingClientRect() : node.getBoundingClientRect();
            if (rect.left < box.left - 1 || rect.right > box.right + 1) issues.push(label + " outside plot");
            for (const other of seen) {
              if (Math.min(rect.bottom,other.rect.bottom) - Math.max(rect.top,other.rect.top) > 1 &&
                  Math.min(rect.right,other.rect.right) - Math.max(rect.left,other.rect.left) > 1) {
                issues.push(label + " covers " + other.label);
              }
            }
            seen.push({label,rect});
          }
        }
        for (const name of ["--text","--display"]) figure.style.removeProperty(name);
        return issues;
      });
      assert.deepEqual(problems, [], [symbol,step,page.viewportSize().width,enlarged ? "enlarged" : "inline"].join(" "));
    }
  }
}

async function checkFeedback({page, $, load, activate, settle, checkLayout}) {
  const said = async pattern => {
    await settle(() => byId("toast-text").textContent);
    assert.match(await $("#toast-text").textContent(), pattern);
    assert(await $("#toast").isVisible());
  };
  await load("#simulate/MDM2/A");
  const [download] = await Promise.all([page.waitForEvent("download"), activate("#save")]);
  assert.equal(download.suggestedFilename(), "synthetic-example.csv");
  await said(/^Sent synthetic-example\.csv \(\d+ bytes\) to your browser/);
  await checkLayout();
  const box = await $("#toast").boundingBox();
  assert(box.y + box.height <= await page.evaluate(() => clearArea()[1] + 1), "The message stays clear of the chapters");
  await activate("#toast-close");
  assert(await $("#toast").isHidden());
  await activate("#reset");
  await said(/already the first example/);
  await $("#adjust").focus();
  await page.keyboard.press("ArrowRight");
  await activate("#toast-close");
  await activate("#reset");
  await said(/start 8, typical change −3, correction \+2/);
  assert.equal(await $("#adjust").inputValue(), "2");
  // A failure the page can detect is reported, and stays until dismissed.
  await page.evaluate(() => { URL.createObjectURL = () => { throw Error("Blocked"); }; });
  await activate("#save");
  await settle(() => /could not save synthetic-example\.csv/.test(byId("toast-text").textContent));
  assert(await $("#toast").evaluate(node => node.classList.contains("failed")));
  assert.equal(await $("a[download]").count(), 0);
  await activate('nav a[href^="#study"]');
  await $("#page-study").waitFor();
  assert(await $("#toast").isHidden());
  await page.evaluate(() => { window.print = () => { throw Error("Unavailable"); }; });
  await activate("#print-report");
  await said(/cannot print/);
}
