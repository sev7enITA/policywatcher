import { afterEach } from 'vitest';
import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

let root: Root | undefined;
let host: HTMLDivElement | undefined;

export function renderPage(element: ReactNode) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  root.render(element);
}

afterEach(() => {
  root?.unmount();
  host?.remove();
  localStorage.clear();
});
