"use client";

import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import type { ReduceMotion } from "@/lib/preferences";

const MotionContext = createContext<ReduceMotion>("system");
const query = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function MotionPreference({ value, children }: { value: ReduceMotion; children: ReactNode }) {
  return <MotionContext.Provider value={value}>{children}</MotionContext.Provider>;
}

export function usePrefersReducedMotion() {
  const preference = useContext(MotionContext);
  const system = useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
  return preference === "always" || (preference === "system" && system);
}
