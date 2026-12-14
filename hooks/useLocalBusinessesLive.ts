import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { BusinessListing } from "../app/types/businessListing";
import { fetchLocalBusinesses } from "./localBusinesses";

// Whether the Businesses tab should be showing, and who is in the Featured
// spot for the Home screen's Local spotlight.
//
// The backend is the switch: it returns an empty page until launch day
// (backend/src/launch.ts), however much is approved and paid for. So the tab
// appears on launch day by itself, and it never appears empty, because an
// empty page keeps it hidden.
//
// One request shared by every caller, made at start-up and again whenever the
// app comes back to the foreground, so the spotlight changes hands when the
// Featured booking does without anyone having to restart the app. Until the
// first answer arrives, and if it never does, the tab stays hidden and there
// is no spotlight - a missing card is a far smaller fault than a broken one.
//
// The tab is always on in development, so the screen can be worked on before
// launch.

type State = { live: boolean; featured: BusinessListing | null };

let state: State = { live: false, featured: null };
let inFlight = false;
const listeners = new Set<() => void>();

const check = async () => {
  if (inFlight) return;
  inFlight = true;
  try {
    const page = await fetchLocalBusinesses();
    state = {
      live: page.featured !== null || page.listings.length > 0,
      featured: page.featured,
    };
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
  const current = useSyncExternalStore(subscribe, () => state.live);
  return __DEV__ || current;
}

export function useFeaturedBusiness(): BusinessListing | null {
  useEffect(start, []);
  return useSyncExternalStore(subscribe, () => state.featured);
}
