// Tiny classnames helper. Accepts strings, falsy values, and {key:bool} objects.
// Order is preserved; falsy values drop out.
export function cn(...args) {
  const out = [];
  for (const a of args) {
    if (!a) continue;
    if (typeof a === 'string') out.push(a);
    else if (typeof a === 'object') {
      for (const k of Object.keys(a)) if (a[k]) out.push(k);
    }
  }
  return out.join(' ');
}
