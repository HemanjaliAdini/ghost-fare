/** Hash routing for deep links: #scan=a, #scan=b, #scan=c, #seance. Anything else is the landing page. */

export type Route =
  | { view: 'landing' }
  | { view: 'scan'; which: 'a' | 'b' | 'c' }
  | { view: 'seance' };

export function parseRoute(hash: string): Route {
  const h = hash.replace(/^#\/?/, '').trim().toLowerCase();
  if (h === 'seance') return { view: 'seance' };
  const m = /^scan=(a|b|c)$/.exec(h);
  if (m) return { view: 'scan', which: m[1] as 'a' | 'b' | 'c' };
  return { view: 'landing' };
}

export function routeHash(r: Route): string {
  switch (r.view) {
    case 'scan':
      return `#scan=${r.which}`;
    case 'seance':
      return '#seance';
    default:
      return '';
  }
}
