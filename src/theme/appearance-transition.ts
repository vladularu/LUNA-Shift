import { createContext } from "react";
import { MOTION } from "./motion";

// Opt in at the screen boundary. The native transition only runs when a
// colour actually changes, including when System resolves asynchronously.
export const AppearanceTransition = createContext(false);

export const surfaceTransition = {
  transitionProperty: "backgroundColor",
  transitionDuration: MOTION.duration.scene,
  transitionTimingFunction: "ease-in-out",
} as const;

export const textTransition = {
  transitionProperty: "color",
  transitionDuration: MOTION.duration.scene,
  transitionTimingFunction: "ease-in-out",
} as const;
