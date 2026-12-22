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
    assert.equal(await $("#definitions>div:visible").count(),25);
    await checkLayout();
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
    assert.deepEqual(problems,[]);
    console.log(width+"px: glossary, cell labels, keyboard and "+(touch?"touch":"hover"));
  } finally {
    await page.close();
  }
};
