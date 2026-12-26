
// The full-screen button, shown when the page has a canvas. It is outside <body>, so that a program may replace all of that.
{
  const full = fullCanvas(), root = document.documentElement, button = document.createElement("button");
  let idle;
  const wake = () => { clearTimeout(idle); button.classList.remove("idle"); idle = setTimeout(() => button.classList.add("idle"), 2000); };
  const show = on => {
    full.set(on); button.title = on ? "Exit full screen (Esc)" : "Full screen"; button.setAttribute("aria-label", button.title);
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${on ? "M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" : "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"}"/></svg>`; wake();
  };
  const toggle = on => {
    if (on) root.requestFullscreen?.().catch(() => { /* it still fills the window, as on iPhone */ }); else if (document.fullscreenElement) document.exitFullscreen();
    show(on);
  };
  button.id = "p5py-fullscreen"; button.type = "button"; button.hidden = true; root.append(button); show(false);
  button.onclick = () => { toggle(!full.on); button.blur(); }; // so that the space bar goes to the program
  for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend", "click"]) button.addEventListener(type, e => e.stopPropagation()); // not a click on the sketch
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) show(false); });
  addEventListener("keydown", e => { if (full.on && e.key === "Escape") toggle(false); });
  for (const type of ["pointermove", "pointerdown"]) addEventListener(type, wake, true);
  const look = () => { button.hidden = !full.canvas(); };
  new MutationObserver(look).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["width", "height"] }); look();
}
