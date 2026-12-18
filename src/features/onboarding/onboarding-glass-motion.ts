// Coordinates and timing from the approved 390 × 844 Mondglas prototype.
export function smooth(a: number, b: number, t: number) {
  "worklet";
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

function spline(u: number, a: number, b: number, m: number, n: number) {
  "worklet";
  return a + (b - a) * u * u * (3 - 2 * u) + u * (1 - u) * ((1 - u) * m - u * n);
}

export function edge(t: number) {
  "worklet";
  return t <= 0.5
    ? spline(2 * t, 687, 309, -475, -134)
    : spline(Math.min(1, (t - 0.5) / 0.32), 309, 256, -85.76, 0);
}

export function radius(t: number) {
  "worklet";
  return 235 - 99 * smooth(0.005, 0.51, t) - 101 * smooth(0.478, 0.823, t);
}

// Invert the travel curve so the rim initially tracks the finger point for point.
export function pullProgress(distance: number) {
  "worklet";
  if (distance <= 0) return 0;
  if (distance >= 676) return 1;
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 16; i++) {
    const t = (lo + hi) / 2;
    if (687 - edge(t) + 245 * smooth(0.42, 1, t) < distance) lo = t;
    else hi = t;
  }
  return (lo + hi) / 2;
}

export function shouldOpen(distance: number, velocity: number) {
  "worklet";
  return distance > 74 || (distance > 27 && velocity > 370);
}

export function releaseCurve(progress: number, open: boolean, velocity: number) {
  "worklet";
  const delta = Number(open) - progress;
  const d = Math.abs(delta);
  const duration = !open && d < 0.35 ? 220 + 310 * d : Math.max(300, Math.pow(d, 0.79) * 1820);
  const slope = delta === 0 ? 0 : Math.min(2.4, Math.max(0, (velocity * duration) / delta));
  return { duration, slope };
}
