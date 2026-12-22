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
      await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished)));
      assert.deepEqual(await page.evaluate(async () => (await axe.run(document, {runOnly:{type:"tag",
        values:["wcag2a","wcag2aa","wcag21a","wcag21aa","best-practice"]}})).violations
        .map(v => [v.id, ...v.nodes.slice(0, 3).map(n => n.target.join(","))])), []);
    }};
  try {
    await checkBars(context);
    await checkDefinitions(context);
    assert.deepEqual(problems, []);
    console.log(width + "px: fixed bars, focus, definitions on short screens");
  } finally {
    await page.close();
  }
};

async function checkBars({page, $, load, activate, width, settle, checkLayout}) {
  const pressed = () => $('#pick [aria-pressed="true"]').getAttribute("data-pick");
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
            if (node === document.body || node.closest(".skip")) return "";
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
