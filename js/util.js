// Shared helpers.
export function rand(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const $ = id => document.getElementById(id);

export function store(key, val) {
  try {
    if (val === undefined) return JSON.parse(localStorage.getItem('aura.' + key));
    localStorage.setItem('aura.' + key, JSON.stringify(val));
  } catch { return null; }
}
