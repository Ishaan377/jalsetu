/** Tiny DOM helpers. All text goes through textContent / attributes — never innerHTML. */

export type Child = Node | string | number | null | undefined | false;
type Handler = (ev: Event) => void;
export type Props = Record<string, string | number | boolean | Handler | null | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'value' && 'value' in el) {
      (el as HTMLInputElement).value = String(value);
    } else if (key === 'checked' && 'checked' in el) {
      (el as HTMLInputElement).checked = Boolean(value);
    } else {
      el.setAttribute(key, value === true ? '' : String(value));
    }
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

/** Remember which element had focus (by id) so a re-render can restore it. */
export function captureFocus(): { id: string; start: number | null; end: number | null } | null {
  const a = document.activeElement as HTMLInputElement | null;
  if (!a?.id) return null;
  return { id: a.id, start: a.selectionStart ?? null, end: a.selectionEnd ?? null };
}

export function restoreFocus(f: ReturnType<typeof captureFocus>): void {
  if (!f) return;
  const el = document.getElementById(f.id) as HTMLInputElement | null;
  if (!el) return;
  el.focus({ preventScroll: true });
  if (f.start !== null && typeof el.setSelectionRange === 'function') {
    try {
      el.setSelectionRange(f.start, f.end ?? f.start);
    } catch {
      /* not a text input */
    }
  }
}
