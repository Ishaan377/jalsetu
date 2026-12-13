/** A side panel that slides in from the right, used for the menu and announcement lists. */
import { h } from './dom.js';

export interface Drawer {
  refresh(): void;
  close(): void;
}

let open: Drawer | null = null;

export function openDrawer(title: string, closeLabel: string, build: () => Node[]): Drawer {
  open?.close();
  const back = document.activeElement as HTMLElement | null;
  const body = h('div', { class: 'drawer-body' });
  const heading = h('h2', { class: 'drawer-title', id: 'drawer-title' }, title);
  const panel = h(
    'div',
    {
      class: 'drawer',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'drawer-title',
      tabindex: -1,
    },
    h(
      'div',
      { class: 'drawer-head' },
      heading,
      h(
        'button',
        { type: 'button', class: 'btn btn-secondary btn-sm', onClick: () => api.close() },
        closeLabel,
      ),
    ),
    body,
  );
  const overlay = h('div', { class: 'drawer-overlay', onClick: () => api.close() });
  const root = h('div', { class: 'drawer-root' }, overlay, panel);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') api.close();
    if (e.key === 'Tab') {
      const f = panel.querySelectorAll<HTMLElement>(
        'button, a[href], input, select, [tabindex="0"]',
      );
      if (!f.length) return;
      const first = f[0]!,
        last = f[f.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };
  const api: Drawer = {
    refresh() {
      body.replaceChildren(...build());
    },
    close() {
      document.removeEventListener('keydown', onKey);
      root.classList.add('closing');
      setTimeout(() => root.remove(), 200);
      document.documentElement.classList.remove('drawer-open');
      if (open === api) open = null;
      back?.focus?.();
    },
  };
  api.refresh();
  document.body.append(root);
  document.documentElement.classList.add('drawer-open');
  document.addEventListener('keydown', onKey);
  requestAnimationFrame(() => panel.focus());
  open = api;
  return api;
}

export function currentDrawer() {
  return open;
}
