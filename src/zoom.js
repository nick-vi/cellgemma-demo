// Enlarge a chart. The chart itself moves into the dialog and back, so there is
// never a second copy to fall out of step, and its controls keep working.
const zoom = byId("zoom");
const processed = value => fmt(value, 4) + " processed RNA units";
const figures = [
  {id:"anatomy", kind:"", label:"Schematic drawing", title:() => "A cell and a magnified piece of RNA",
    note:() => "The drawing does not show expression levels. Use the + marks to see what each part does."},
  {id:"bars", kind:"observed", label:"Measured RNA", title:() => "Highest RNA levels in profile " + focusProfile,
    note:() => "Bars start at zero, and a full bar is " + processed(maximum) + " in every profile. Pick a gene to follow it."},
  {id:"gene-values", kind:"observed", label:"Measured RNA", title:() => gene + " in three measured profiles",
    note:() => "Processed RNA units. Bars start at zero, and a full bar is the highest of the three."},
  {id:"sim-figure", kind:"synthetic", label:"Simulated with made-up numbers", title:() => "One fictional gene",
    note:() => "Made-up units. The arrows show the same steps, measured from the start."},
  {id:"resampled-figure", kind:"synthetic", label:"Simulated input, real CellGemma run", title:() => gene + " with measured and simulated input",
    note:() => "Processed RNA units. Hatched bars are simulated. The last two bars come from saved model runs."},
  {id:"run-figure", kind:"recorded", label:"Predicted by CellGemma, saved output", title:() => gene + " from profile " + info.profile,
    note:() => "Processed RNA units. Bars start at zero. The arrows measure from the control, on their own scale."},
  {id:"trace-figure", kind:"recorded", label:"Predicted by CellGemma, saved output", title:() => "Steps to the prediction for " + gene + ", profile " + info.profile,
    note:() => "The points show levels in processed RNA units. The scale on the left shows change from the control, marked by the dashed line."},
  {id:"study-figure", kind:"published", label:"Published group estimate", title:() => gene + " in the Tahoe-100M study",
    note:() => "A comparison of two groups on a log₂ scale. It does not use the model’s units."},
];
let zoomed;
for (const figure of figures) {
  const button = document.querySelector('[data-enlarge="' + figure.id + '"]');
  button.addEventListener("click", () => {
    const node = byId(figure.id), place = document.createComment(figure.id);
    zoom.dataset.chapter = page;
    zoom.dataset.figure = figure.id;
    fill("zoom-title", figure.title());
    fill("zoom-note", figure.note());
    byId("zoom-kind").className = "kicker " + figure.kind;
    fill("zoom-label", figure.label);
    node.replaceWith(place);
    byId("zoom-body").append(node);
    zoomed = {node, place, button};
    openSheet(zoom);
    const body = byId("zoom-body");
    if (body.scrollWidth > body.clientWidth + 1) {
      body.scrollLeft = 0;
      byId("zoom-note").append(" Scroll sideways to see all of it.");
    }
  });
}
zoom.addEventListener("close", () => {
  if (!zoomed) return;
  const {node, place, button} = zoomed;
  zoomed = null;
  closeDefinition();
  place.replaceWith(node);
  // Following a link closes the dialog too. Focus then belongs to the new page.
  if (button.offsetParent) button.focus({preventScroll:true});
});
