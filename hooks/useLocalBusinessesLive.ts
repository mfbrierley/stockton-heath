import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { fetchLocalBusinesses } from "./localBusinesses";

// Whether the Businesses tab should be showing.
//
// The backend is the switch: it returns an empty page until launch day
// (backend/src/launch.ts), however much is approved and paid for. So the tab
// appears on launch day by itself, and it never appears empty, because an
// empty page keeps it hidden.
//
// One request shared by every caller, made at start-up and again whenever the
// app comes back to the foreground. Until the first answer arrives, and if it
// never does, the tab stays hidden - a missing tab is a far smaller fault than
// an empty one.
//
// The tab is always on in development, so the screen can be worked on before
// launch.

let live = false;
let inFlight = false;
const listeners = new Set<() => void>();

const check = async () => {
  if (inFlight) return;
  inFlight = true;
  try {
    const page = await fetchLocalBusinesses();
    live = page.featured !== null || page.listings.length > 0;
    listeners.forEach((listener) => listener());
  } catch {
    // Offline or the backend is down: keep whatever was last known.
  } finally {
    inFlight = false;
  }
};

let started = false;
const start = () => {
  if (started) return;
  started = true;
  void check();
  AppState.addEventListener("change", (next) => {
    if (next === "active") void check();
  });
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useLocalBusinessesLive(): boolean {
  useEffect(start, []);
  const current = useSyncExternalStore(subscribe, () => live);
  return __DEV__ || current;
}
