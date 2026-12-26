/**
 * Makes the canvas as large as fits, in its own proportions, above any other controls.
 * Returns { on, canvas(), set(on) }. The styles are in the style sheet. The editor's preview uses this too.
 */
function fullCanvas() {
  const root = document.documentElement;
  const canvas = () => [...document.querySelectorAll("canvas")].find(c => c.width && c.height && c.getClientRects().length && getComputedStyle(c).visibility !== "hidden");
  const place = (w, h, top) => { for (const [k, v] of [["w", w], ["h", h], ["top", top]]) root.style.setProperty("--p5py-" + k, v + "px"); };
  const fit = () => {
    const c = full.on && canvas();
    for (const o of document.querySelectorAll("[data-p5py-full]")) if (o !== c) o.removeAttribute("data-p5py-full");
    root.toggleAttribute("data-p5py-on", !!c);
    if (!c) return;
    c.setAttribute("data-p5py-full", "");
    place(0, 0, 0); // without the canvas, what is left is the height of the controls
    const rest = Math.min(Math.ceil(document.body.getBoundingClientRect().height), innerHeight / 2);
    const scale = Math.min(innerWidth / c.width, (innerHeight - rest) / c.height), h = Math.floor(c.height * scale);
    place(Math.floor(c.width * scale), h, Math.max(0, Math.floor((innerHeight - rest - h) / 2)));
  };
  const changes = new MutationObserver(fit); // a canvas made or resized later
  const full = {
    on: false, canvas,
    set(on) {
      if (on === full.on) return;
      full.on = on; root.toggleAttribute("data-p5py-black", on); changes.disconnect();
      if (on) changes.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["width", "height"] });
      fit();
    },
  };
  addEventListener("resize", fit);
  return full;
}
