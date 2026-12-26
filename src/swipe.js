// Swipe rows: left reveals a delete button, right (sets only) completes.
export const OPEN = -84;   // width of the delete button
export const COMPLETE = 72; // how far right counts as "done"

/** Where the row sits while dragging. `start` is 0, or OPEN if it was already open. */
export function position(start, dx, canComplete) {
  return Math.max(OPEN - 16, Math.min(canComplete ? COMPLETE + 24 : 0, start + dx));
}

/** What happens when the finger lifts at x. */
export function release(x, canComplete) {
  if (x < OPEN / 2) return 'open';
  if (canComplete && x >= COMPLETE) return 'complete';
  return 'close';
}

const TRASH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 4h4M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg>';

/** Wraps content in a swipeable row. `complete` is the action for a right swipe, if any. */
export function row(content, { act, data, label, complete }) {
  return `<div class="swipe"${complete ? ` data-complete="${complete}" ${data}` : ''}>
    ${complete ? '<span class="swipe-check" aria-hidden="true">✓</span>' : ''}
    <button class="swipe-delete" data-act="${act}" ${data} aria-label="${label}">${TRASH}</button>
    <div class="swipe-content">${content}</div></div>`;
}

export function attach(root, onComplete) {
  let drag = null, opened = null, swallow = false;
  const place = (el, x, animate) => {
    const content = el.querySelector('.swipe-content');
    content.style.transition = animate ? 'transform .18s' : 'none';
    content.style.transform = x ? `translateX(${x}px)` : '';
    el.classList.toggle('left', x < 0);
    el.classList.toggle('right', x > 0);
  };
  const close = () => { if (opened?.isConnected) place(opened, 0, true); opened = null; };

  root.addEventListener('pointerdown', e => {
    swallow = false;
    if (opened && !opened.isConnected) opened = null; // it was deleted or redrawn
    if (e.target.closest('.swipe-delete')) return;
    const el = e.target.closest('.swipe');
    // A tap anywhere else only closes the open row.
    if (opened && opened !== el) { close(); swallow = true; }
    if (el && e.isPrimary) drag = { el, id: e.pointerId, x: e.clientX, y: e.clientY, start: el === opened ? OPEN : 0, at: 0, moving: false };
  });

  root.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moving) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; } // scrolling
      if (Math.abs(dx) < 10) return;
      drag.moving = true;
      document.activeElement?.blur?.();
    }
    drag.at = position(drag.start, dx, !!drag.el.dataset.complete);
    place(drag.el, drag.at, false);
  });

  const end = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const { el, moving, at } = drag;
    drag = null;
    if (!moving) return;
    swallow = true;
    const result = e.type === 'pointercancel' ? 'close' : release(at, !!el.dataset.complete);
    place(el, result === 'open' ? OPEN : 0, true);
    opened = result === 'open' ? el : null;
    if (result === 'complete') onComplete(el.dataset.complete, el.dataset);
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', end);

  // The click that follows a swipe must not also press whatever is under the finger.
  document.addEventListener('click', e => {
    if (swallow && !e.target.closest('.swipe-delete')) { e.stopPropagation(); e.preventDefault(); }
    swallow = false;
  }, true);
}
