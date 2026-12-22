/** The clipboard mock keeps OS clipboard contents out of these offline tests. */
const assert = require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {resolve}=require("node:path");

module.exports = async function checkLinks(page, html, activate, checkLayout) {
  const $ = s=>page.locator(s);
  const base="https://nick-vi.github.io/cellgemma-demo/";
  const link=$("#share-link");
  const close=()=>activate("#share-view .close-sheet");
  const publicEdition=await page.evaluate(()=>data.publicEdition);
  await activate("#open-share");
  await checkLayout();
  if (!publicEdition) {
    assert(await $("#private-run").isVisible());
    assert(await $("#copy-link").isHidden());
    assert.equal(await link.inputValue(),"");
    assert.equal(await $("[data-share]:visible").count(),0);
    await close();
    return;
  }
  assert(await $("#private-run").isHidden());
  assert.match(await link.inputValue(),/\?depth=1&step=tag$/);
  await close();

  async function load(fragment, selector) {
    // Discard all state, including any previously chosen chapter or explanation level.
    await page.goto("about:blank");
    await page.goto(html + fragment);
    await $(selector).waitFor();
  }
  const step="#model/MDM2/B?depth=1&step=correction";
  await load(step+"&ignore=secret-marker","#page-model");
  assert.equal(await $("#symbol").inputValue(),"MDM2");
  assert.equal(await $("#page-model [data-run=B]").getAttribute("aria-pressed"),"true");
  assert(await $("#prediction-depth").isVisible());
  assert.match(await $("#stage-reading").textContent(),/opposite directions/);
  assert.equal(await page.evaluate(()=>location.hash),step);
  await $("#symbol").fill("not-submitted");
  await activate('[data-share="step"]');
  assert.equal(await link.inputValue(),base+step);
  assert.match(await $("#share-context").textContent(),/MDM2 .* Profile B .* Correction/);
  await page.evaluate(()=>{
    Object.defineProperty(navigator,"clipboard",{configurable:true,value:{
      async writeText(value) { window.copiedValue=value; },
    }});
  });
  await activate("#copy-link");
  assert.equal(await page.evaluate(()=>window.copiedValue),base+step);
  assert.equal(await $("#copy-status").textContent(),"Link copied.");
  await page.evaluate(()=>{navigator.clipboard.writeText=async()=>{throw new Error("Unavailable")};});
  await activate("#copy-link");
  assert.match(await $("#copy-status").textContent(),/Link selected/);
  assert(await link.evaluate(input=>input.selectionStart===0 && input.selectionEnd===input.value.length));
  await close();

  await load("#study/TMEM176A/C?case=uncertain","#page-study");
  assert.equal(await $("#study-value").textContent(),"No estimate");
  assert.match(await $("#case-fact").textContent(),/TNMD/);
  assert(await $("#study-depth").isHidden());
  await activate('[data-share="case"]');
  assert.equal(await link.inputValue(),base+"#study/TMEM176A/C?case=uncertain");
  await close();
  const comparison="#simulate/LAS1L/A?input=A&levels=4%2C-2%2C-1";
  await load(comparison,"#resampling");
  assert.equal(await $("#sim-gene").textContent(),"LAS1L");
  assert.equal(await $('[data-input="A"]').getAttribute("aria-pressed"),"true");
  assert.equal(await $("#sampling-heading").evaluate(h=>h===document.activeElement),true);
  assert.equal(await $("#start").inputValue(),"4");
  assert.equal(await $("#shift").inputValue(),"-2");
  assert.equal(await $("#adjust").inputValue(),"-1");
  await activate('[data-share="comparison"]');
  assert.equal(await link.inputValue(),base+comparison);
  await close();
  await activate('[data-input="S"]');
  await activate("#open-share");
  assert.equal(await link.inputValue(),base+comparison.replace("input=A","input=S"));
  await close();
  await activate("#reset");
  await activate("#open-share");
  assert.equal(await link.inputValue(),base+"#simulate/LAS1L/A");
  await close();

  await load("#simulate/MDM2/C?input=Q&levels=1,-5,-1&depth=invalid","#page-simulate");
  assert.equal(await $("#start").inputValue(),"8");
  assert.equal(await $("#adjust").inputValue(),"2");
  assert.equal(await page.evaluate(()=>location.hash),"#simulate/MDM2/C");
  await load("#model/%3Csvg%3E/X?step=unknown&depth=invalid","#page-model");
  assert.match(await $("#search-status").textContent(),/Unknown gene/);
  assert.equal(await page.evaluate(()=>location.hash),"#model/MDM2/A");
  await activate("#open-share");
  assert.equal(await link.inputValue(),base+"#model/MDM2/A");
  await close();

  // Resolve the actual links printed in both public entry points. Use only
  // their fragments so even this check stays offline and cannot send a query.
  if (page.viewportSize().width===1200) {
    const read=name=>readFileSync(resolve(__dirname,"..",name),"utf8");
    const notebook=JSON.parse(read("walkthrough.ipynb")).cells
      .filter(c=>c.cell_type==="markdown").map(c=>c.source.join("")).join("\n");
    const fragments=new Set();
    for (const source of [read("README.md"),notebook]) {
      const references=Array.from(source.matchAll(/\]\((https:\/\/[^)]+)\)/g),m=>m[1])
        .filter(href=>href.startsWith(base+"#"));
      assert(references.length>0);
      for (const url of references) fragments.add(new URL(url).hash);
    }
    for (const hash of fragments) {
      const [path,query]=hash.slice(1).split("?");
      const [chapter,symbol,profile]=path.split("/");
      const params=new URLSearchParams(query);
      await load(hash,"#page-"+chapter);
      assert.equal(await page.evaluate(()=>location.hash),hash);
      assert.equal(await $("#symbol").inputValue(),symbol);
      assert.equal(await page.evaluate(()=>info.profile),profile);
      for (const key of ["step","input","case"]) {
        if (!params.has(key)) continue;
        const attribute="data-"+(key==="step" ? "stage" : key);
        const pressed=$("["+attribute+"][aria-pressed=true]");
        assert.equal(await pressed.getAttribute(attribute),params.get(key));
      }
    }
  }
};
