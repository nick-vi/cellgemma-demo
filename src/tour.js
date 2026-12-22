// The tour reads the same rows as the full guide. Opening or closing it never
// changes the reader's own selection. Only the final link switches to MDM2.
(() => {
  const tour = byId("tour");
  const labels = runLetters.length === 1 ? runLetters : ["A", "B"];
  const single = labels.length === 1;
  const target = single ? labels[0] : "B";
  const measured = readings.get("MDM2");
  const group = study.get("MDM2");
  const answers = [];
  let step = 0;
  const precision = n => fmt(Number(n),4);
  const starting = ["A","B"].map(k => +measured["control_" + k]);

  // key marks the row that answers the question, once the answer is out.
  function barChart(pairs, limit, key) {
    const chart = byId("tour-chart");
    for (const [name, value] of pairs) {
      const row = el("div", undefined, name === key ? "bar key" : "bar");
      addReading(row,name,value,limit,4);
      chart.append(row);
    }
  }

  function firstStop() {
    const higher = starting[0] > starting[1] ? "A" : "B";
    return {
      label: "Measured RNA",
      title: "One gene, two starting points",
      intro: "MDM2 is a gene. We can estimate its activity by measuring RNA. A and B are groups of lab-grown cells. Neither received the test drug.",
      draw(revealed) {
        barChart([["Profile A", starting[0]], ["Profile B", starting[1]]], Math.max(...starting), revealed && "Profile " + higher);
      },
      real:["profile", focusProfile, ".follow", "the measured MDM2 levels"],
      caption: "Starting RNA levels · Processed units",
      question: "Which profile starts higher?",
      choices: ["Profile A", "Profile B", "They’re equal"],
      answer: "Profile " + higher,
      explain: "MDM2 starts higher in " + higher + ". Groups of the same cell line can differ before treatment. That’s why the starting point matters."
    };
  }

  function secondStop() {
    const rows = labels.map(k => predictionTable(k).get("MDM2"));
    const up = labels.filter((k,i) => +rows[i].net_change > 0);
    const direction = +rows[0].net_change > 0 ? "Higher" : +rows[0].net_change < 0 ? "Lower" : "Unchanged";
    const answer = single ? direction : ["Neither", "Profile " + up[0], "Both"][up.length];
    const bothMinus = !single && rows.every(r=>r.tag==="-");
    const singleTag = rows[0].tag ? "The model gave MDM2 a " +
      (rows[0].tag==="+" ? "plus" : "minus") + " tag." : "The model’s list omitted MDM2.";
    const adjusted = rows.findIndex(r=>r.tag && +r.correction * (r.tag==="+" ? 1 : -1)<0);
    const summary = rows.map((r,i) => labels[i] + " " +
      (+r.net_change===0 ? "stays the same" : (+r.net_change>0 ? "rises by " : "falls by ") +
      fmt(Math.abs(+r.net_change),4))).join(" and ") + ".";
    let why = "A tag suggests a correction to a reference. Compare the prediction with its own start to get the net change.";
    if (rows.every(r=>!r.tag)) {
      why = "With no tag, the prediction keeps the reference. The reference can already differ from the starting level.";
    } else if (adjusted>=0) {
      const r = rows[adjusted];
      why = "The sign refers to a first estimate called the reference. In " + labels[adjusted] +
        " it was " + fmt(+r.reference,6) + ". A second model, the decoder, adjusted it by about " +
        signed(+r.correction,6) + ", opposite to the sign.";
    }
    return {
      label: "Saved prediction",
      title: bothMinus ? "Can a minus sign mean a rise?" : "Can a tag tell you the outcome?",
      intro: (single ? singleTag : bothMinus ? "Both runs gave MDM2 a minus tag." :
        "CellGemma gave each starting profile its own prediction.") +
        " Make a guess before you see the numbers. A tag alone can’t settle it.",
      draw(revealed) {
        const chart = byId("tour-chart");
        const grid = el("table", undefined, "tour-table");
        grid.setAttribute("aria-label","MDM2 predictions and starting levels");
        const head = grid.createTHead().insertRow();
        for (const label of ["Profile","Start","Tag","Prediction"]) {
          const th=el("th",label); th.scope="col"; head.append(th);
        }
        const body = grid.createTBody();
        rows.forEach((r,i) => {
          const tr=body.insertRow();
          if (revealed && +r.net_change > 0) tr.className="key";
          const th=el("th",labels[i]); th.scope="row"; tr.append(th);
          tr.insertCell().textContent=precision(r.control);
          tr.insertCell().textContent=r.tag==="-" ? "−" : r.tag || "None";
          const guess = tr.insertCell();
          guess.textContent = revealed ? precision(r.prediction) : "?";
          if (revealed) {
            const arrow = el("span", +r.net_change > 0 ? "↑ " : +r.net_change < 0 ? "↓ " : "= ");
            arrow.setAttribute("aria-hidden","true");
            guess.prepend(arrow);
          }
        });
        chart.append(grid);
      },
      real:["model", target, ".result-grid .comparison", "the saved MDM2 prediction for profile " + target],
      caption: "Processed RNA units · " + (labels.some(k=>runs[k].info.generation.stop_reason==="length") ?
        "The output limit may have cut the list short." : "Saved model output"),
      question: single ? "Where does the prediction end relative to its start?" : "Which prediction ends above its starting level?",
      choices: single ? ["Higher","Lower","Unchanged"] : ["Profile A","Profile B","Both","Neither"],
      answer,
      explain: summary + " " + why
    };
  }

  function lastStop() {
    const ratio = 2 ** Number(group.log2_fold_change);
    return {
      label: "Published study",
      title: "Can the lab settle it?",
      intro: "The Tahoe study compared treated cells with controls. For MDM2, " +
        stateOfStudy(group).replace(/^The /,"the "),
      draw() { barChart([["Control", 1],["Treated", ratio]], Math.max(1, ratio)); },
      real:["study", target, ".study-grid .comparison", "the published MDM2 estimate"],
      caption: "Group RNA level relative to the control group (1.0)",
      question: "Does this prove that a particular prediction was right?",
      choices: ["Yes, if the direction matches","No, the comparisons differ"],
      answer: "No, the comparisons differ",
      explain: "The study compares two groups on a ratio scale. The model predicts one profile’s level. We don’t know if its starting cells match the study group, and CellGemma learned from Tahoe data. We would need independent measurements to test accuracy."
    };
  }

  const stops = [firstStop,secondStop,lastStop];
  function reveal(choice) {
    answers[step] = choice;
    const item = stops[step]();
    byId("tour-chart").replaceChildren();
    item.draw(true);
    const status = byId("tour-feedback");
    for (const button of all("#tour-choices button")) {
      button.setAttribute("aria-pressed", String(choice === button.textContent));
      button.classList.toggle("answer", button.textContent === item.answer);
    }
    const lead = choice === null ? item.answer : choice === item.answer ? "That’s right" : "Answer · " + item.answer;
    status.replaceChildren(el("b", lead), el("p", item.explain));
    byId("tour-reveal").hidden = true;
    byId("tour-visit").hidden = false;
    byId("tour-next").hidden = false;
    if (choice === null) byId("tour-next").focus({preventScroll:true});
    if (status.getBoundingClientRect().bottom > tour.getBoundingClientRect().bottom) {
      tour.scrollTop = tour.scrollHeight;
    }
  }
  function drawStep() {
    const item=stops[step]();
    tour.dataset.step = String(step);
    fill("tour-count", "MDM2 · " + (step+1) + " of 3 · " + item.label);
    all(".tour-progress i").forEach((mark,i)=>mark.classList.toggle("filled",i<=step));
    fill("tour-title",item.title);
    fill("tour-intro",item.intro);
    byId("tour-chart").replaceChildren();
    item.draw(false);
    fill("tour-caption",item.caption);
    fill("tour-question",item.question);
    fill("tour-feedback","");
    byId("tour-choices").replaceChildren(...item.choices.map(text=>{
      const button=el("button",text);
      button.addEventListener("click",()=>reveal(text));
      return button;
    }));
    byId("tour-back").hidden=step===0;
    byId("tour-next").hidden=true;
    byId("tour-reveal").hidden=false;
    byId("tour-visit").hidden=true;
    fill("tour-next",step===2 ? "Explore MDM2 →" : step===0 ? "See the prediction →" : "See the study →");
    if (step in answers) reveal(answers[step]);
    if (tour.open) byId("tour-title").focus({preventScroll:true});
    tour.scrollTop=0;
  }
  // Leave the dialog for the real chart, mark it, and come back to the same
  // question. The reader's own view is kept and restored on return. The offer
  // appears only after an answer, so the guide cannot give one away.
  const chip = byId("tour-chip");
  let away;
  function go(fragment, then) {
    if (location.hash===fragment) { showPage(true); then(); return; }
    window.addEventListener("hashchange", then, {once:true});
    location.hash=fragment;
  }
  function unmark() { all(".spot").forEach(node=>node.classList.remove("spot")); }
  function endVisit() {
    unmark();
    away=null;
    chip.hidden=true;
    measureHeader();
  }
  function comeBack() {
    const {fragment, scroll}=away;
    endVisit();
    go(fragment,()=>{
      window.scrollTo(0,scroll);
      openSheet(tour);
      drawStep();
    });
  }
  byId("tour-visit").addEventListener("click",()=>{
    const [chapter, profile, selector, name]=stops[step]().real;
    away={fragment:fragmentFor(page,sharedPart), scroll:scrollY};
    tour.close();
    go(fragmentFor(chapter,"","MDM2",profile),()=>{
      const place=byId("page-"+chapter).querySelector(selector), heading=place.querySelector("h2");
      fill("tour-paused","Tour paused, step "+(step+1)+" of 3");
      chip.hidden=false;
      measureHeader();
      place.classList.add("spot");
      place.scrollIntoView({block:place.offsetHeight>innerHeight*.6 ? "start" : "center"});
      heading.tabIndex=-1;
      heading.focus({preventScroll:true});
      fill("say","Showing "+name+". Press Escape to return to the tour.");
    });
  });
  byId("tour-return").addEventListener("click",comeBack);
  byId("tour-stay").addEventListener("click",()=>{
    const heading=document.querySelector(".spot h2");
    endVisit();
    (heading || byId("lesson")).focus({preventScroll:true});
  });
  window.addEventListener("hashchange",()=>{ if (away) unmark(); });
  document.addEventListener("keydown",event=>{
    if (event.key==="Escape" && away && !event.defaultPrevented && !document.querySelector("dialog[open]")) comeBack();
  });
  byId("open-tour").addEventListener("click",()=>{
    if (away) endVisit();
    answers.length=0;
    step=0;
    drawStep();
    openSheet(tour);
  });
  byId("tour-back").addEventListener("click",()=>{ step--; drawStep(); });
  byId("tour-reveal").addEventListener("click",()=>reveal(null));
  byId("tour-next").addEventListener("click",()=>{
    if (step===2) {
      tour.close();
      location.hash = fragmentFor("model", "", "MDM2", target);
    } else {
      step++;
      drawStep();
    }
  });
})();
