import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { BusinessListing } from "../app/types/businessListing";
import {
  fetchLocalBusinesses,
  latestBusinesses,
  subscribeToBusinesses,
} from "./localBusinesses";

// Whether the Shop Local tab should be showing.
//
// The backend is the switch: it returns an empty page until launch day
// (backend/src/launch.ts), however much is approved and paid for. So the tab
// appears on launch day by itself, and it never appears empty, because an
// empty page keeps it hidden.
//
// One request shared by every caller, Home's offers included, made at start-up
// and again whenever the app comes back to the foreground. Until the first
// answer arrives, and if it never does, the tab stays hidden - a missing tab is
// a far smaller fault than an empty one.
//
// The tab is always on in development, so the screen can be worked on before
// launch.

let inFlight = false;

const check = async () => {
  if (inFlight) return;
  inFlight = true;
  try {
    await fetchLocalBusinesses();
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

// The listings as last fetched by anything in the app, kept up to date.
export function useLatestBusinesses(): BusinessListing[] {
  useEffect(start, []);
  return useSyncExternalStore(subscribeToBusinesses, latestBusinesses);
}

export function useLocalBusinessesLive(): boolean {
  const listings = useLatestBusinesses();
  return __DEV__ || listings.length > 0;
}
