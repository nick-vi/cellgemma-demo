// Each + mark lights the part of the cell that it explains. The drawing stays
// the same portable file. The lit parts are copies laid over a veil, so nothing
// in the original has to be redrawn or carry extra markup.
const anatomy = document.querySelector(".anatomy");
(() => {
  const svg = anatomy.querySelector("svg"), ns = svg.namespaceURI;
  const make = (tag, attributes) => {
    const node = document.createElementNS(ns, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  };
  // The label group holds both captions and the line to the nucleus.
  const labels = keep => {
    const group = svg.querySelector("g[font-family]").cloneNode(true);
    for (const node of group.children) {
      const forRna = node.textContent === "RNA";
      if (forRna !== (keep === "rna")) node.setAttribute("visibility", "hidden");
    }
    return group;
  };
  const copy = selector => Array.from(svg.querySelectorAll(selector), node => node.cloneNode(true));
  const strand = svg.querySelector("#rna").getAttribute("d");
  const parts = {
    nucleus:[...copy(':scope>g[transform^="rotate(-18"]'), labels("nucleus")],
    rna:[...Array.from(svg.querySelectorAll('use[href="#rna"]'), use =>
      make("path", {d:strand, transform:use.getAttribute("transform"), class:"strand"})),
      ...copy(':scope>circle[cx="266"],:scope>path[d^="M254"],:scope>circle[cx="368"],:scope>circle[cx="368"]+g'), labels("rna")],
    membrane:[make("use", {href:"#outlineCell", class:"boundary"})]
  };
  for (const [part, nodes] of Object.entries(parts)) {
    const layer = make("g", {class:"lit", "data-lit":part, "aria-hidden":"true"});
    layer.append(make("rect", {width:"460", height:"348", class:"veil"}), ...nodes);
    svg.append(layer);
  }
})();
function lightPart(trigger) {
  if (trigger?.matches(".pin")) anatomy.dataset.part = trigger.dataset.term;
  else delete anatomy.dataset.part;
}
