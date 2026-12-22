/** Verify the initial system choice, the manual override and the light handout. */
const assert = require("node:assert/strict");

module.exports = async function checkAppearance(page, html, activate, checkLayout) {
  const $=s=>page.locator(s);
  const pressed=async dark=>{
    await page.waitForFunction(value=>document.documentElement.dataset.theme===value,dark?"dark":"light");
    assert.equal(await $("#theme").getAttribute("aria-pressed"),String(dark));
    assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).colorScheme),dark?"dark":"light");
  };
  await page.emulateMedia({colorScheme:"dark"});
  await page.goto("about:blank");
  await page.goto(html+"#profile/TMEM176A/C?depth=1");
  await pressed(true);
  const route = page.url();
  await activate("#theme");
  await pressed(false);
  assert.equal(page.url(),route);
  await activate("#theme");
  await pressed(true);
  await page.emulateMedia({colorScheme:"light"});
  await pressed(false);
  await page.emulateMedia({colorScheme:"dark"});
  await pressed(true);
  assert.equal(await $("#symbol").inputValue(),"TMEM176A");
  assert(await $("#profile-depth").isVisible());
  await checkLayout();

  await activate("#open-glossary");
  await checkLayout();
  await activate("#glossary .close-sheet");
  await activate("#open-tour");
  await activate("#tour-reveal");
  await activate("#tour-next");
  await activate("#tour-reveal");
  await checkLayout();
  await activate("#tour .close-sheet");
  await activate("#open-share");
  await checkLayout();
  await activate("#share-view .close-sheet");

  for (const key of ["simulate","model","study","sources"]) {
    await activate('nav a[href^="#'+key+'"]');
    await $("#page-"+key).waitFor();
    await pressed(true);
    if (key==="simulate") await activate("#practice summary");
    if (key==="model") await activate('[data-stage="result"]');
    if (key==="study") await activate('[data-case="uncertain"]');
    if (key==="sources") await activate("#windows-setup summary");
    await checkLayout();
  }
  await page.emulateMedia({media:"print",colorScheme:"dark"});
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).colorScheme),"light");
  assert(await $("#printout").isVisible());
  assert(await $("#theme").isHidden());
  await page.emulateMedia({media:"screen",colorScheme:"dark"});
  await pressed(true);
  await activate("#theme");
  await pressed(false);
  await page.reload();
  await pressed(true);
};
