/** Authored 24px line icons, 2px stroke, round caps — one consistent set. */
const PATHS = {
  map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15',
  locate:
    'M12 2v3 M12 19v3 M2 12h3 M19 12h3 M19 12a7 7 0 1 1-14 0a7 7 0 1 1 14 0 M14 12a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
  play: 'M7 4l12 8-12 8z',
  pause: 'M8 5v14 M16 5v14',
  rain: 'M6 14a4 4 0 0 1-1-7.8A6 6 0 0 1 16 7a4 4 0 0 1 2 7H6z M8 17l-1 3 M13 17l-1 3 M18 17l-1 3',
  bell: 'M5 11V9a7 7 0 0 1 14 0v2l2 5H3z M10 20a2.5 2.5 0 0 0 4 0',
  report: 'M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h3',
  plus: 'M12 5v14 M5 12h14',
  clock: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0 M12 6v6l4 2',
  check: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0 M8 12l3 3 5-6',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4z M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z M5 11a7 7 0 0 0 14 0 M12 18v3',
  stop: 'M7 7h10v10H7z',
  pin: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  phone:
    'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  speaker: 'M4 9h4l5-4v14l-5-4H4z M17 9a4 4 0 0 1 0 6 M19.5 6.5a8 8 0 0 1 0 11',
  back: 'M15 5l-7 7 7 7',
  arrow: 'M5 12h14 M13 6l6 6-6 6',
  share: 'M12 3v12 M7 8l5-5 5 5 M5 14v6h14v-6',
  copy: 'M9 9h11v11H9z M5 15H4V4h11v1',
  download: 'M12 4v11 M7 10l5 5 5-5 M5 20h14',
  message: 'M4 5h16v11H9l-5 4z',
  alert: 'M12 3l10 18H2z M12 10v4 M12 17.5v.5',
  wave: 'M2 9c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2 M2 15c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2',
  external: 'M14 4h6v6 M20 4l-9 9 M18 14v6H4V6h6',
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName, cls = 'icon'): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}
