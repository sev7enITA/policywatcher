import { afterEach } from 'vitest';
import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

let root: Root | undefined;
let host: HTMLDivElement | undefined;
let initialUrl: string | undefined;

export function renderPage(element: ReactNode) {
  initialUrl = location.href;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  root.render(element);
}

afterEach(() => {
  root?.unmount();
  host?.remove();
  localStorage.clear();
  sessionStorage.clear();
  if (initialUrl) history.replaceState(null, '', initialUrl);
});
