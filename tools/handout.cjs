/** Print the guide's current gene summary as a stand-alone, tagged PDF. */
const { chromium } = require("playwright-core");
const { resolve, dirname } = require("node:path");
const { existsSync, mkdirSync, writeFileSync } = require("node:fs");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");

const gene = (process.argv[2] || "MDM2").trim().toUpperCase();
assert(/^[A-Z0-9][A-Z0-9._-]*$/.test(gene), "Invalid gene symbol");
const filename = resolve(process.argv[3] || "output/pdf/cellgemma-" + gene.toLowerCase() + ".pdf");
assert(filename.toLowerCase().endsWith(".pdf"), "Choose a PDF filename");
const input = pathToFileURL(resolve(process.argv[4] || "index.html"));
const profile = process.argv[5]?.toUpperCase();
if (profile) assert(["A","B","C"].includes(profile),"Choose profile A, B or C");
input.hash = "study/" + gene + (profile ? "/" + profile : "");

(async () => {
  const browser = await chromium.launch({headless:true});
  try {
    const page = await browser.newPage({offline:true});
    const errors = [];
    page.on("pageerror", err => errors.push(err.message));
    page.on("request", req => { if (/^https?:/.test(req.url())) errors.push(req.url()); });
    await page.goto(input.href);
    assert.equal(await page.locator("#symbol").inputValue(), gene, "Unknown control gene");
    if (profile) assert.equal(await page.evaluate(()=>info.profile), profile, "Unavailable profile");
    await page.evaluate(symbol => { document.title = symbol + " gene summary | Reading CellGemma"; }, gene);
    const pdf = await page.pdf({preferCSSPageSize:true, printBackground:true, tagged:true});
    assert.deepEqual(errors,[]);
    assert.equal(await page.locator("#paper-levels>div").count(),3);
    assert((await page.locator("#paper-start").textContent()).startsWith(gene+" "));
    mkdirSync(dirname(filename), {recursive:true});
    if (existsSync(filename)) console.log("Replacing the requested PDF.");
    writeFileSync(filename,pdf);
    console.log("Printed", gene, "to", filename);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
