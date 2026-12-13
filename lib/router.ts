'use client';

import { useEffect, useState } from 'react';

export type Screen =
  | 'home'
  | 'lab'
  | 'lessons'
  | 'lesson'
  | 'assignments'
  | 'assignment'
  | 'classroom'
  | 'progress'
  | 'settings';

export interface Route {
  screen: Screen;
  id?: string;
  tab?: string;
}

const SCREENS: Screen[] = [
  'home',
  'lab',
  'lessons',
  'lesson',
  'assignments',
  'assignment',
  'classroom',
  'progress',
  'settings',
];

export function parseHash(hash: string): Route {
  const clean = hash.replace(/^#\/?/, '');
  const [path, query] = clean.split('?');
  const parts = path.split('/').filter(Boolean);
  const candidate = parts[0] as Screen | undefined;
  const screen = candidate && SCREENS.includes(candidate) ? candidate : 'home';
  const params = new URLSearchParams(query ?? '');
  return {
    screen,
    id: parts[1] ? decodeURIComponent(parts[1]) : undefined,
    tab: params.get('tab') ?? undefined,
  };
}

export function routeHash(route: Route): string {
  let hash = `#/${route.screen}`;
  if (route.id) hash += `/${encodeURIComponent(route.id)}`;
  if (route.tab) hash += `?tab=${encodeURIComponent(route.tab)}`;
  return hash;
}

export function navigate(screen: Screen, id?: string, tab?: string): void {
  if (typeof window === 'undefined') return;
  const next = routeHash({ screen, id, tab });
  if (window.location.hash === next) {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    return;
  }
  window.location.hash = next;
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>({ screen: 'home', id: undefined, tab: undefined });

  useEffect(() => {
    const sync = () => setRoute(parseHash(window.location.hash));
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  return route;
}
