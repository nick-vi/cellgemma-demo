// The header sticks to the top with its first row tucked out of sight. What
// stays is the gene and the profile, beside the chapters when they fit. There
// is only one of each control, so it always shows the current choice.
const header = byId("top"), chapterNav = header.querySelector("nav"), selector = header.querySelector(".selector");
const headerTucked = () => header.getBoundingClientRect().top < 0;
const tabsBelow = () => getComputedStyle(chapterNav).position === "fixed";
function measureHeader() {
  const edge = header.getBoundingClientRect(), status = byId("search-status").getBoundingClientRect();
  const field = selector.getBoundingClientRect(), tabs = chapterNav.getBoundingClientRect(), below = tabsBelow();
  let first = field.top;
  if (!below && tabs.bottom > field.top + 12) first = Math.min(first, tabs.top - 5);
  if (status.height && status.top < first) first = status.top;
  const root = document.documentElement.style;
  root.setProperty("--tuck", Math.max(0, Math.floor(first - edge.top)) + "px");
  root.setProperty("--bar", Math.ceil(edge.bottom - first) + "px");
  const navigation = below ? Math.ceil(tabs.height) : 0, chip = byId("tour-chip").offsetHeight;
  root.setProperty("--nav", navigation + "px");
  root.setProperty("--tabs", navigation + (chip ? chip + 14 : 0) + "px");
}
const headerSize = new ResizeObserver(measureHeader);
for (const part of [header, chapterNav, selector, byId("search-status"), byId("tour-chip")]) headerSize.observe(part);
// Jump past navigation without replacing the chapter, gene and profile in the URL.
document.querySelector(".skip").addEventListener("click", event => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  event.preventDefault();
  const lesson = byId("lesson");
  lesson.focus({preventScroll:true});
  lesson.scrollIntoView({block:"start"});
});
// The part of the window that no bar covers, with a small margin.
function clearArea() {
  const top = getComputedStyle(header).position === "sticky" && scrollY > 0 ? header.getBoundingClientRect().bottom : 0;
  const chip = byId("tour-chip");
  const end = chip.offsetHeight ? chip.getBoundingClientRect().top : tabsBelow() ? chapterNav.getBoundingClientRect().top : innerHeight;
  return [Math.max(0, top) + 8, end - 8];
}

// Each chapter offers the profiles it can show: three measured ones, the runs
// in this file, or the measured and simulated inputs.
const picker = byId("pick");
let pickerKind = "";
function showPicker() {
  const comparing = page === "simulate";
  const letters = comparing ? data.simulation ? ["A", "S"] : [] : page === "profile" ? profiles.map(p => p.letter) : runLetters;
  const current = comparing ? sampleInput : page === "profile" ? focusProfile : info.profile;
  const kind = page + letters.join("");
  if (kind !== pickerKind) {
    pickerKind = kind;
    picker.hidden = !letters.length;
    picker.setAttribute("aria-label", comparing ? "Input for the model comparison" : "Starting profile");
    picker.firstChild.textContent = comparing ? "Input" : "Profile";
    picker.lastChild.replaceChildren(...letters.map(letter => {
      const button = el("button", letter), name = comparing ? (letter === "S" ? "Simulated S" : "Measured A") : "Profile " + letter;
      button.type = "button";
      button.dataset.pick = letter;
      button.title = name;
      button.setAttribute("aria-label", name);
      button.addEventListener("click", () => choosePicked(letter));
      return button;
    }));
  }
  for (const button of picker.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.pick === current));
  }
}
function choosePicked(letter) {
  if (page !== "simulate") return selectProfile(letter);
  sampleInput = letter;
  showResampling();
  rememberPart("comparison");
  // The made-up example above does not use these inputs. Show what changed.
  const area = byId("resampled-levels").getBoundingClientRect(), [first, end] = clearArea();
  if (area.top < first || area.bottom > end) byId("resampled-levels").closest(".comparison").scrollIntoView({block:"nearest"});
}
