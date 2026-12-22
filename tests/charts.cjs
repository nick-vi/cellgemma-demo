/** The drawn marks must agree with the data rows, not only with their labels. */
const assert = require("node:assert/strict");

module.exports = async function checkCharts(page, html, width) {
  const $ = s => page.locator(s);
  const load = async (fragment, selector) => {
    await page.goto("about:blank");
    await page.goto(html + fragment);
    await $(selector).waitFor();
  };
  await load("#simulate/MDM2/A", "#sim-change");
  assert.deepEqual(await $("#sim-change .change-row>span:last-child").allTextContents(), ["−3","+2","−1"]);
  assert.deepEqual(await $("#sim-change .change-row .arrow").evaluateAll(marks=>marks.map(m=>m.classList.contains("up"))),
    [false,true,false]);

  await load("#model/MDM2/B", "#run-change");
  const limits = await page.evaluate(() => [info.tags.direction_disagreements, Array.from(predictions.values())
    .filter(r => r.tag && +r.correction * (r.tag === "+" ? 1 : -1) < 0).length]);
  assert.equal(limits[0], limits[1]);
  assert((await $("#adjustment-note").textContent()).includes(limits[1].toLocaleString("en-US") + " tagged genes"));
  // Redraw every gene once at full width and a sample at the others.
  const checked = await page.evaluate(step => {
    const near = (a, b) => Math.abs(a - b) < 0.02;
    let n = 0;
    for (const r of Array.from(predictions.values()).filter((_, i) => i % step === 0)) {
      const start = +r.control, first = +r.reference - start, net = +r.net_change;
      drawChange("run-change", start, +r.reference, +r.correction, net, 4);
      const rows = Array.from(document.querySelectorAll("#run-change .change-row"));
      const ends = document.querySelectorAll("#run-change .change-scale span span");
      const limit = niceLimit(Math.max(Math.abs(first), Math.abs(net)));
      if (limit < Math.max(Math.abs(first), Math.abs(net)) * 0.99999) throw Error("Clipped " + r.gene);
      if (net && ends[2].textContent !== tickText(limit)) throw Error("Scale " + r.gene);
      [[0, first], [first, net], [0, net]].forEach(([from, to], i) => {
        const mark = rows[i].querySelector(".arrow,.dot");
        const left = parseFloat(mark.style.left), size = parseFloat(mark.style.width) || 0;
        const low = 50 + Math.min(from, to) * 50 / limit, high = 50 + Math.max(from, to) * 50 / limit;
        if (mark.classList.contains("dot")) {
          if (high - low >= 1.5 || !near(left, (low + high) / 2)) throw Error("Dot " + r.gene);
        } else if (!near(left, low) || !near(left + size, high) || mark.classList.contains("up") !== to > from) {
          throw Error("Arrow " + r.gene);
        }
      });
      n++;
    }
    return n;
  }, width === 1200 ? 1 : 97);
  assert(checked > 200);

  // Every published estimate and its error bar fit on the axis.
  await load("#study/TNMD/A", "#study-axis");
  assert.match(await $("#study-note").textContent(), /1\.926.*direction is uncertain/);
  assert.match(await $("#paper-study").evaluate(node => { studySummary(); return node.textContent; }), /direction is uncertain/);
  const uncertain = await page.evaluate(step => {
    let count = 0;
    Array.from(study.values()).forEach((row, i) => {
      if (row.status !== "estimated") return;
      const effect = +row.log2_fold_change, error = +row.standard_error;
      const flagged = /direction is uncertain/.test(studyPrecision(row));
      if (flagged !== error >= Math.abs(effect)) throw Error(row.gene);
      if (flagged) count++;
      if (i % step) return;
      drawEffect(effect, error);
      const bar = byId("study-error").style;
      const left = parseFloat(bar.left), right = left + parseFloat(bar.width), mark = parseFloat(byId("study-mark").style.left);
      if (left < -0.01 || right > 100.01 || Math.abs(mark - (left + right) / 2) > 0.01) throw Error("Axis " + row.gene);
    });
    return count;
  }, width === 1200 ? 1 : 97);
  assert.equal(uncertain, 4677);
  await load("#study/TMEM176A/A", "#page-study");
  assert(await $("#study-axis").isHidden());

  // Windows contrast themes discard backgrounds unless a mark opts out.
  await page.emulateMedia({forcedColors:"active"});
  await load("#model/MDM2/A", "#run-levels");
  const visible = selector => $(selector).evaluateAll(nodes => {
    const base = getComputedStyle(document.body).backgroundColor;
    return nodes.length > 0 && nodes.every(node => {
      const color = getComputedStyle(node).backgroundColor;
      return color !== base && color !== "rgba(0, 0, 0, 0)";
    });
  });
  for (const selector of ["#run-levels b","#run-change .arrow","#adjustment-bar",
      "#genes [aria-pressed=true]","nav [aria-current]","#compare-head .selected"]) {
    if (await $(selector).first().isVisible()) assert(await visible(selector), "Lost in a contrast theme: " + selector);
  }
  // Transparent borders are painted in a contrast theme, which would leave solid blocks on the plot.
  await $("#play-trace").scrollIntoViewIfNeeded();
  const plot = await $("#trace-figure .path-plot").evaluate(node => {
    const style = getComputedStyle(node);
    return [style.borderTopColor, style.borderBottomColor, style.backgroundColor];
  });
  assert.deepEqual(plot, [plot[2], plot[2], plot[2]], "The step plot has no solid blocks");
  await page.emulateMedia({forcedColors:"none"});

  if (width === 320) {
    // A plot can fit the page while the text on its axis runs together.
    // Measure the visible words, since a grid cell can be wider than its text.
    const checkLabels = async (route, selector) => {
      await load(route, selector);
      await page.addStyleTag({content:":root{--display:Verdana,monospace;--text:Verdana,monospace}"});
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, route);
      const spaced = await $(selector).evaluate(axis => {
        const labels = Array.from(axis.children).filter(el => el.offsetWidth).map(el => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getBoundingClientRect();
        });
        return labels.length >= 3 && labels.every((a, i) => labels.slice(i+1).every(b =>
          a.bottom <= b.top || b.bottom <= a.top || a.right + 2 <= b.left || b.right + 2 <= a.left));
      });
      assert(spaced, "Crowded axis labels at " + route);
    };
    await checkLabels("#model/STPG1/B", "#run-change .change-scale>span");
    await checkLabels("#study/ALX4/A", "#study-ticks");
  }
};
