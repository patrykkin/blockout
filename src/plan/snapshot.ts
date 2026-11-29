/**
 * The plan as it is on screen, for the PDF plan page: fitted to the floor, with no selection,
 * handles, marquee or unfinished outline. Null when nothing is drawn yet (no floor).
 */
export function planSnapshot(): string | null {
  const live = document.querySelector<SVGSVGElement>('svg.plan');
  const floor = live?.querySelector('.floor');
  if (!live || !floor) return null;
  const svg = live.cloneNode(true) as SVGSVGElement;
  svg.querySelectorAll('.handle, .handle-arm, .marquee, .draft, .draft-close').forEach((n) => n.remove());
  svg.querySelectorAll('.selected').forEach((n) => n.classList.remove('selected'));
  svg.setAttribute('class', 'plan'); // drops tool / selection state classes
  const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((a) => Number(floor.getAttribute(a)));
  svg.setAttribute('viewBox', `${x! - 0.5} ${y! - 0.5} ${w! + 1} ${h! + 1}`);
  // Labels sized for the page (about 1/120 of the drawing), not for the zoom on screen.
  const label = Math.max(w!, h! * 1.45) / 120;
  svg.style.setProperty('--label', `${label}px`);
  svg.style.setProperty('--label-s', `${label * 0.82}px`);
  // The live plan is hidden while printing, so url(#…) must not point into it (masks, hatch): the copy gets its own ids.
  svg.querySelectorAll('[id]').forEach((n) => (n.id = `print-${n.id}`));
  return svg.outerHTML.replace(/url\(#/g, 'url(#print-');
}
