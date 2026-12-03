/** Shared placement for every native video guide in the optional Inpw workspace. */
export const inpwGuide = (): boolean => document.documentElement.dataset.inpwLayout === "pro";

export function placeInpwGuide(box: HTMLElement): boolean {
  const margin = 8;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const w = box.offsetWidth;
  const h = box.offsetHeight;
  const obstacles = Array.from(document.querySelectorAll<HTMLElement>(
    "#topbar, #sentence .sn-line, #sentence .sn-sheet, #sentence .sn-tag, #toolbar, #flyout, #items.open, #history, #viewcube-host, #left-col, #right-col, #undo-dock, #busy, .quick-action, #file-menu, #more-menu"
  )).filter(e => {
    const s = getComputedStyle(e);
    return e.getClientRects().length && s.visibility !== "hidden" && s.display !== "none";
  }).map(e => e.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0);
  const top = Math.max(margin, ...Array.from(document.querySelectorAll<HTMLElement>("#topbar, #sentence .sn-line")).map(e => e.getBoundingClientRect().bottom + margin));
  const xs = [width - w - margin, margin, (width - w) / 2, ...obstacles.flatMap(r => [r.right + margin, r.left - w - margin])];
  const ys = [top, height - h - margin, ...obstacles.flatMap(r => [r.bottom + margin, r.top - h - margin])];
  const candidates = xs.flatMap(x => ys.map(y => ({x, y}))).filter(({x,y}) => x >= margin && y >= top && x+w <= width-margin && y+h <= height-margin && !obstacles.some(r => x < r.right+margin && x+w > r.left-margin && y < r.bottom+margin && y+h > r.top-margin));
  candidates.sort((a,b) => (a.y-b.y) + 0.35*(b.x-a.x));
  const best = candidates[0];
  if (!best) return false;
  box.style.left = `${Math.round(best.x)}px`;
  box.style.top = `${Math.round(best.y)}px`;
  box.style.bottom = "auto";
  return true;
}
