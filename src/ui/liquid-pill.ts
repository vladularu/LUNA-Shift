// Positions are in segments, so a resize during a gesture keeps the same shape.
export function liquidPillFrame(head: number, tail: number, last: number) {
  "worklet";
  // A fast flick must not cover an entire neighbouring choice.
  const trail = Math.max(head - 0.52, Math.min(head + 0.52, tail));
  const left = Math.max(0, Math.min(last, head, trail));
  const right = Math.min(last + 1, Math.max(1, head + 1, trail + 1));
  const stretch = right - left - 1;
  // Pull the sides in slightly as the drop lengthens. At an outer stop
  // convert the residual spring travel into a small, bounded compression.
  const pressure = Math.min(0.06, Math.max(0, -tail, tail - last));
  return {
    left: left + (tail > last ? pressure : 0),
    width: 1 + stretch - pressure,
    inset: stretch * 5 - pressure * 12,
  };
}
