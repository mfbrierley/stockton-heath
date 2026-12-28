import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useSyncExternalStore } from "react";

export type Fuel = "E10" | "B7_STANDARD";

// Saved on the phone, so the prices open on the fuel last chosen - someone
// who drives a diesel doesn't have to switch each time they open the app.
const FUEL_CHOICE_KEY = "fuelPricesFuelType";

type State = {
  fuel: Fuel;
  /**
   * False until the saved choice has been read, so a diesel driver never sees
   * the petrol list first. A failed read counts as read, and shows petrol.
   */
  loaded: boolean;
};

let state: State = { fuel: "E10", loaded: false };
let reading = false;
const listeners = new Set<() => void>();

const setState = (next: State) => {
  state = next;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const getSnapshot = () => state;

const readSavedChoice = async () => {
  if (reading || state.loaded) return;
  reading = true;
  let fuel: Fuel = "E10";
  try {
    if ((await AsyncStorage.getItem(FUEL_CHOICE_KEY)) === "B7_STANDARD") {
      fuel = "B7_STANDARD";
    }
  } catch {
    // Petrol, then.
  }
  setState({ fuel, loaded: true });
};

const chooseFuel = (fuel: Fuel) => {
  setState({ fuel, loaded: true });
  AsyncStorage.setItem(FUEL_CHOICE_KEY, fuel).catch(() => {});
};

/**
 * Petrol or diesel, one choice for Home's prices, the fuel prices page and
 * Village's row, so they stay in step.
 */
export function useFuelChoice() {
  const { fuel, loaded } = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getSnapshot,
  );

  useEffect(() => {
    void readSavedChoice();
  }, []);

  return { fuel, loaded, chooseFuel };
}
