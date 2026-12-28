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
import { EvCharger, EvChargersResponse } from "./types/evChargers";

async function fetchChargers(): Promise<EvChargersResponse | null> {
  const backendUrl = process.env.EXPO_PUBLIC_BACKEND_URL;
  if (!backendUrl) return null;
  try {
    const res = await fetch(`${backendUrl}/ev-chargers`);
    return res.ok ? ((await res.json()) as EvChargersResponse) : null;
  } catch {
    return null;
  }
}

/** "Be.EV, IONITY and Zest" */
const networkNames = (chargers: EvCharger[]): string => {
  const names = [...new Set(chargers.map(({ network }) => network))]
    .filter((name) => name !== null)
    .sort((a, b) => a.localeCompare(b));
  if (names.length === 0) return "the charging networks";
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
};

/**
 * Public EV chargers within 3 miles, nearest first, with which are available
 * and what they cost. Only from the networks that have given the app their
 * feed (backend/src/evChargers.ts), so it says who and links to the rest.
 */
export default function EvChargers() {
  const [chargers, setChargers] = useState<EvChargersResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<"opening" | "refreshing" | null>("opening");
  const mounted = useRef(true);

  const load = useCallback(async () => {
    const result = await fetchChargers();
    if (!mounted.current) return;
    // What was there stays if a refresh fails, with a note above it.
    if (result) setChargers(result);
    setFailed(!result);
    setBusy(null);
  }, []);

  useEffect(() => {
    mounted.current = true;
    void load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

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
            style={[
              globalStyles.body,
              globalStyles.bodyMuted,
              { marginTop: 6 },
            ]}
          >
            Public chargers within 3 miles of Stockton Heath, nearest first
          </Text>
          {chargers?.checkedAt && (
            <Text style={[globalStyles.bodySmall, { marginTop: 8 }]}>
              Checked at {shortTime(new Date(chargers.checkedAt))}. Pull down to
              check again.
            </Text>
          )}
        </View>

        {busy === "opening" && (
          <ActivityIndicator style={{ marginVertical: 24 }} />
        )}

        {failed && (
          <View style={styles.error}>
            <Text style={globalStyles.body}>
              The chargers couldn&apos;t be checked just now. Try again shortly,
              or see them on Google Maps.
            </Text>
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

        {chargers && (
          <SourceNote
            label={`Availability and prices come from ${networkNames(chargers.data)}. Some networks also charge for staying too long, so check before you plug in. Other networks have chargers nearby too:`}
            url={GOOGLE_MAPS_EV_URL}
            linkText="see them all on Google Maps"
          />
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  error: {
    backgroundColor: theme.colors.white,
    borderRadius: 24,
    padding: 24,
    gap: 16,
  },
});
