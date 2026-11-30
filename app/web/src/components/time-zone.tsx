"use client";

import { createContext, useContext, type ReactNode } from "react";

const TimeZoneContext = createContext("UTC");

/** Gives client components the user's time zone (US-37), read once on the server by a layout. */
export function TimeZoneProvider({ timeZone, children }: { timeZone: string; children: ReactNode }) {
  return <TimeZoneContext.Provider value={timeZone}>{children}</TimeZoneContext.Provider>;
}

/** The time zone dates are shown in: the user's preference inside a provider, UTC elsewhere. */
export function useTimeZone(): string {
  return useContext(TimeZoneContext);
}
