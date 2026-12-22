// The calculation as a path: the start, the reference and the result, joined
// by the two steps between them. Height is the value. The dashed line carries
// the starting level across, so "below the start" can be seen as well as read.
//
// state holds three heights and how much of each step is drawn, from 0 to 1:
// to the reference, to the result, and the net change beside the result.
const STEP_X = [17, 50, 83];
function drawPath(id, {names, values, moves, places, low, high, ends, stage, play, subject, hint, kind}) {
  const host = byId(id);
  const at = value => 100 - Math.max(0, Math.min(100, (value - low) * 100 / (high - low)));
  const plot = el("div", undefined, "path-plot");
  const part = (className, text) => {
    const node = el("i", text, className);
    node.setAttribute("aria-hidden", "true");
    plot.append(node);
    return node;
  };
  part("path-end high", ends[1]);
  const base = part("path-end low", ends[0]);
  // The slider plot shows levels. The prediction axis shows change from the
  // control, so zero on that axis belongs on the dashed control line.
  if (kind === "simulated") {
    part("path-floor").style.top = at(0) + "%";
    base.dataset.floor = "";
  } else {
    part("path-end zero", "0").style.top = at(values[0]) + "%";
  }
  const start = part("path-start");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  const lines = ["reference", "correction"].map(name => {
    const line = document.createElementNS(svg.namespaceURI, "line");
    line.setAttribute("class", name);
    svg.append(line);
    return line;
  });
  plot.append(svg);
  const net = part("path-net");
  const deltas = [1, 2].map(i => part("path-delta " + ["", "reference", "correction"][i],
    signed(moves[i-1], places)));
  const stations = names.map((name, i) => {
    const node = el("div", undefined, "path-point");
    node.style.left = STEP_X[i] + "%";
    // Put each number on the side of its point that the line leaves free.
    const [start, reference, result] = values;
    const below = [reference > start, reference < start || reference === start && result > start, result < reference][i];
    node.append(el("span", name), el("i"), el("strong", fmt(values[i], places), below ? "below" : ""));
    plot.append(node);
    return node;
  });
  const bead = part("path-bead");
  const tag = hint ? part("path-hint " + hint.sign, hint.text) : null;
  host.dataset.kind = kind;
  host.replaceChildren(plot);

  const paint = shown => {
    const y = shown.slice(0, 3).map(at), done = shown.slice(3);
    start.style.top = y[0] + "%";
    stations.forEach((node, i) => {
      node.style.setProperty("--y", y[i] + "%");
      node.classList.toggle("later", i > 0 && done[i-1] < 1);
    });
    bead.hidden = true;
    lines.forEach((line, i) => {
      const x = STEP_X[i] + (STEP_X[i+1] - STEP_X[i]) * done[i], end = y[i] + (y[i+1] - y[i]) * done[i];
      line.setAttribute("x1", STEP_X[i]);
      line.setAttribute("y1", y[i]);
      line.setAttribute("x2", x);
      line.setAttribute("y2", end);
      line.style.visibility = done[i] ? "" : "hidden";
      deltas[i].style.left = (STEP_X[i] + STEP_X[i+1]) / 2 + "%";
      deltas[i].style.top = (y[i] + y[i+1]) / 2 + "%";
      deltas[i].classList.toggle("later", done[i] < 0.5);
      if (done[i] > 0 && done[i] < 1) {
        bead.hidden = false;
        bead.style.left = x + "%";
        bead.style.top = end + "%";
      }
    });
    const tip = y[0] + (y[2] - y[0]) * done[2];
    net.hidden = !done[2];
    net.style.top = Math.min(y[0], tip) + "%";
    net.style.height = Math.abs(tip - y[0]) + "%";
    if (tag) tag.style.setProperty("--level", y[1] + "%");
  };
  const drawn = [1, 2, 3].map(step => stage >= step ? 1 : 0);
  const state = [...values, ...drawn];
  // Playing a step draws only that step. The earlier ones stay in place. New
  // values glide to their heights, and going back removes later steps at once.
  const last = tracks.get(id), playing = play && stage > 0;
  const begin = playing ? [...values, ...drawn.map((v, i) => i === stage - 1 ? 0 : v)] :
    last && subject !== undefined && last.subject === subject ? [...last.shown.slice(0, 3), ...drawn] : undefined;
  moveMarks(id, state, paint, {subject, begin, ms:playing ? 520 : 280});
}

// One button plays a sequence of steps, and a click on any step goes straight
// to it. The button always offers the way out: while playing it shows the end
// result. Without motion the same button moves one step per press.
function makePlayer(button, last, show, hold = 700) {
  const player = {stage:last, playing:false};
  let timer;
  const icon = {play:"M8 5v14l11-7Z", skip:"M5 5v14l9-7ZM17 5v14", again:"M19 12a7 7 0 1 1-2-5l2 2V4m0 5h-5", next:"M9 5l7 7-7 7"};
  function relabel() {
    const [text, shape] = player.playing ? ["Show result", "skip"] :
      !motionOn() ? player.stage === last ? ["Step through", "next"] : ["Next step", "next"] :
      player.played ? ["Play again", "again"] : ["Play the steps", "play"];
    button.querySelector("span").textContent = text;
    button.querySelector("path").setAttribute("d", icon[shape]);
  }
  function go(stage, how) {
    player.stage = stage;
    show(stage, how);
    relabel();
  }
  // Leave the steps as they are, for example because the reader took over.
  player.stop = () => {
    clearTimeout(timer);
    player.playing = false;
    relabel();
  };
  player.finish = () => {
    if (!player.playing) return;
    player.stop();
    go(last, "end");
  };
  player.choose = stage => {
    player.stop();
    go(stage, "choose");
  };
  function advance() {
    if (player.stage === last - 1) {
      player.playing = false;
      player.played = true;
      go(last, "end-play");
    } else {
      go(player.stage + 1, "play");
      timer = setTimeout(advance, 520 + hold);
    }
  }
  button.addEventListener("click", () => {
    if (player.playing) player.finish();
    else if (!motionOn()) player.choose(player.stage === last ? 0 : player.stage + 1);
    else {
      player.playing = true;
      go(0, "play");
      timer = setTimeout(advance, hold);
    }
  });
  motionListeners.push(on => { if (!on) player.finish(); relabel(); });
  relabel();
  return player;
}

const simPlayer = makePlayer(byId("play-sim"), 3, (stage, how) => showSimulation(how));
for (const button of all("[data-sim-step]")) {
  button.addEventListener("click", () => simPlayer.choose(+button.dataset.simStep));
}
// New values always show the finished sum, even in the middle of a playback.
function showWholeSum() {
  simPlayer.stage = 3;
  simPlayer.stop();
}
