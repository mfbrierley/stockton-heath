import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import BackHeader from "../components/BackHeader";
import Button from "../components/Button";
import EvChargerCard from "../components/EvChargerCard";
import SourceNote from "../components/SourceNote";
import { shortTime } from "../utils/bridgeAlerts";
import { GOOGLE_MAPS_EV_URL } from "../utils/dataSources";
import { globalStyles } from "./styles/globalStyles";
import { theme } from "./styles/theme";
import { EvChargersResponse } from "./types/evChargers";

const UNAVAILABLE =
  "The chargers couldn't be checked just now. Try again shortly, or see them on Google Maps.";
const LIMIT_REACHED =
  "The app has used up its live checks for this month. You can still see which chargers are free on Google Maps.";

/** Asks for the nearest 20 or so places, or for those after them. */
async function fetchChargers(page?: string): Promise<EvChargersResponse> {
  const backendUrl = process.env.EXPO_PUBLIC_BACKEND_URL;
  if (!backendUrl) throw new Error(UNAVAILABLE);
  const query = page ? `?page=${encodeURIComponent(page)}` : "";
  const res = await fetch(`${backendUrl}/ev-chargers${query}`).catch(() => null);
  if (!res?.ok) {
    const body = await res?.json().catch(() => null);
    throw new Error(body?.reason === "limit" ? LIMIT_REACHED : UNAVAILABLE);
  }
  return (await res.json()) as EvChargersResponse;
}

/**
 * Public EV chargers within 3 miles, nearest first, and which are free. Every
 * request is a live check with a monthly allowance (backend/src/evChargers.ts),
 * so it only asks when the page opens, is pulled down, or is asked for more.
 */
export default function EvChargers() {
  const [chargers, setChargers] = useState<EvChargersResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"opening" | "refreshing" | "more" | null>(
    "opening",
  );
  const mounted = useRef(true);

  const load = useCallback(async (page?: string) => {
    try {
      const result = await fetchChargers(page);
      if (!mounted.current) return;
      setError(null);
      setChargers((shown) => {
        if (!page || !shown) return result;
        const ids = new Set(shown.data.map(({ id }) => id));
        return {
          data: [
            ...shown.data,
            ...result.data.filter(({ id }) => !ids.has(id)),
          ].sort((a, b) => a.distanceMiles - b.distanceMiles),
          next: result.next,
          // The older of the two, since the first ones weren't asked again.
          fetchedAt: shown.fetchedAt,
        };
      });
    } catch (err) {
      if (mounted.current)
        setError(err instanceof Error ? err.message : UNAVAILABLE);
    } finally {
      if (mounted.current) setBusy(null);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  const next = chargers?.next;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.neutral200 }}>
      <BackHeader />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}
        refreshControl={
          <RefreshControl
            refreshing={busy === "refreshing"}
            onRefresh={() => {
              if (busy) return;
              setBusy("refreshing");
              void load();
            }}
            tintColor={theme.colors.green800}
          />
        }
      >
        <View>
          <Text style={[globalStyles.heading, globalStyles.headingBold]}>
            EV charging
          </Text>
          <Text
            style={[globalStyles.body, globalStyles.bodyMuted, { marginTop: 6 }]}
          >
            Public chargers within 3 miles of Stockton Heath, nearest first
          </Text>
          {chargers && (
            <View style={styles.checked}>
              <Text style={[globalStyles.bodySmall, { flex: 1 }]}>
                Checked at {shortTime(new Date(chargers.fetchedAt))}. Pull down
                to check again.
              </Text>
              <Text style={styles.google}>Google Maps</Text>
            </View>
          )}
        </View>

        {busy === "opening" && (
          <ActivityIndicator style={{ marginVertical: 24 }} />
        )}

        {error && (
          <View style={styles.error}>
            <Text style={globalStyles.body}>{error}</Text>
            <Button
              variant="primary"
              width="full"
              onPress={() =>
                void Linking.openURL(GOOGLE_MAPS_EV_URL).catch(() => {})
              }
            >
              See chargers on Google Maps
            </Button>
          </View>
        )}

        {chargers?.data.map((charger) => (
          <EvChargerCard key={charger.id} charger={charger} />
        ))}

        {chargers && chargers.data.length === 0 && !next && (
          <Text style={[globalStyles.body, globalStyles.bodyMuted]}>
            No chargers found.
          </Text>
        )}

        {next && (
          <Button
            variant="primary"
            width="full"
            loading={busy === "more"}
            disabled={busy !== null}
            onPress={() => {
              setBusy("more");
              void load(next);
            }}
          >
            Show chargers further away
          </Button>
        )}

        {chargers && (
          <SourceNote
            label="Which chargers are free comes from their networks through Google Maps, and not every network shares it. Prices aren't included: check the network's own app before you plug in. Google's terms and privacy policy apply to this information:"
            url="https://policies.google.com"
          />
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  checked: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 8,
  },
  // Google's own rules for its name as a credit: a plain sans-serif, 12 to 16
  // pt, this grey, on one line.
  google: {
    fontSize: 14,
    lineHeight: 20,
    color: "#5E5E5E",
  },
  error: {
    backgroundColor: theme.colors.white,
    borderRadius: 24,
    padding: 24,
    gap: 16,
  },
});
