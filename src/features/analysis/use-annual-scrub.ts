import { useLayoutEffect, useState } from "react";
import { PanResponder } from "react-native";
// Keep one responder throughout a drag, including across selection changes.
function createScrubber() {
  let width = 0,
    start = 0,
    active = 0,
    count = 0;
  let select: (index: number) => void;
  const move = (dx: number) => {
    if (!width || !count) return;
    const i = Math.min(count - 1, Math.max(0, start + Math.round((dx * count) / width)));
    if (i !== active) {
      active = i;
      select(i);
    }
  };
  const pan = PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) =>
      Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderGrant: (_, g) => move(g.dx),
    onPanResponderMove: (_, g) => move(g.dx),
  });
  return {
    handlers: pan.panHandlers,
    layout: (w: number) => {
      width = w;
    },
    begin: (i: number) => {
      start = i;
      active = i;
    },
    configure: (size: number, fn: typeof select) => {
      count = size;
      select = fn;
    },
  };
}
export function useAnnualScrub(count: number, select: (index: number) => void) {
  const [scrub] = useState(createScrubber);
  useLayoutEffect(() => {
    scrub.configure(count, select);
  }, [scrub, count, select]);
  return scrub;
}
