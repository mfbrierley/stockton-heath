import { ListGroup, ListRow } from "@/components/GroupedList";
import { useBankHolidays } from "@/hooks/useBankHolidays";
import { minutesLeftText, useBridgeStatus } from "@/hooks/useBridgeStatus";
import { useFuelChoice } from "@/hooks/useFuelChoice";
import {
  cheapestStation,
  refreshFuelPrices,
  useFuelPrices,
} from "@/hooks/useFuelPrices";
import { lastClosureText } from "@/utils/bridgeAlerts";
import {
  BROOMFIELDS_HOURS,
  LATCHFORD_MC_HOURS,
  openingText,
  POST_OFFICE_HOURS,
  STOCKTON_HEATH_MC_HOURS,
  STRETTON_MC_HOURS,
} from "@/utils/openingHours";
import Feather from "@expo/vector-icons/Feather";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useFocusEffect } from "@react-navigation/native";
import { router } from "expo-router";
import { ComponentProps, useCallback, useState } from "react";
import { ScrollView, Text } from "react-native";
import { globalStyles } from "../styles/globalStyles";
import { theme } from "../styles/theme";

const ICON_SIZE = 22;
const ICON_COLOUR = theme.colors.green800;

const featherIcon = (name: ComponentProps<typeof Feather>["name"]) => (
  <Feather name={name} size={ICON_SIZE} color={ICON_COLOUR} />
);

/**
 * Everything local that isn't bins or a business: the bridges and fuel, the
 * surgeries and dentists, and the leisure centre and Post Office. Each row
 * opens a page, and says the one thing worth knowing before you open it.
 */
export default function Village() {
  const [now, setNow] = useState(() => new Date());
  const bankHolidays = useBankHolidays();
  const { lastClosure, closing } = useBridgeStatus();
  const { fuel, loaded: fuelChoiceLoaded } = useFuelChoice();
  const { prices } = useFuelPrices();

  // While the tab is in view, keep the open and closed lines right.
  useFocusEffect(
    useCallback(() => {
      setNow(new Date());
      const interval = setInterval(() => setNow(new Date()), 30_000);
      return () => clearInterval(interval);
    }, []),
  );

  // The tab stays open in the background, so ask again each time it's opened.
  useFocusEffect(
    useCallback(() => {
      refreshFuelPrices().catch(() => {});
    }, []),
  );

  const cheapest = fuelChoiceLoaded ? cheapestStation(prices, fuel) : null;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.neutral200 }}
      contentContainerStyle={{
        paddingTop: 16,
        paddingHorizontal: 20,
        paddingBottom: 32,
        gap: 24,
      }}
    >
      <Text style={globalStyles.heading} accessibilityRole="header">
        Village
      </Text>

      <ListGroup title="Getting around">
        <ListRow
          tile={
            <MaterialCommunityIcons
              name="bridge"
              size={26}
              color={ICON_COLOUR}
            />
          }
          title="Swing bridges"
          subtitle={
            closing
              ? `Closing now. ${minutesLeftText(closing.minutesLeft)}`
              : lastClosure
                ? lastClosureText(lastClosure, now)
                : "Closures and alerts"
          }
          urgent={closing !== null}
          onPress={() => router.push("/bridge")}
        />
        <ListRow
          tile={featherIcon("droplet")}
          title="Fuel prices"
          subtitle={
            cheapest
              ? `Cheapest ${cheapest.fuel === "E10" ? "petrol" : "diesel"} ${cheapest.price}p at ${cheapest.station.display_name}`
              : "The cheapest petrol and diesel nearby"
          }
          onPress={() => router.push("/fuel-prices")}
        />
        <ListRow
          tile={featherIcon("zap")}
          title="EV charging"
          subtitle="Live availability and prices nearby"
          onPress={() => router.push("/ev-chargers")}
        />
      </ListGroup>

      <ListGroup title="Health">
        <ListRow
          tile={featherIcon("plus-square")}
          title="Stockton Heath Medical Centre"
          subtitle={openingText(STOCKTON_HEATH_MC_HOURS, now, bankHolidays)}
          onPress={() => router.push("/stockton-heath-medical-centre")}
        />
        <ListRow
          tile={featherIcon("plus-square")}
          title="Latchford Medical Centre"
          subtitle={openingText(LATCHFORD_MC_HOURS, now, bankHolidays)}
          onPress={() => router.push("/latchford-medical-centre")}
        />
        <ListRow
          tile={featherIcon("plus-square")}
          title="Stretton Medical Centre"
          subtitle={openingText(STRETTON_MC_HOURS, now, bankHolidays)}
          onPress={() => router.push("/stretton-medical-centre")}
        />
        <ListRow
          tile={
            <MaterialCommunityIcons
              name="tooth-outline"
              size={ICON_SIZE}
              color={ICON_COLOUR}
            />
          }
          title="NHS dentists"
          subtitle="Who's taking new patients"
          onPress={() => router.push("/nhs-dentists")}
        />
      </ListGroup>

      <ListGroup title="Out and about">
        <ListRow
          tile={featherIcon("activity")}
          title="Broomfields Leisure Centre"
          subtitle={openingText(BROOMFIELDS_HOURS, now, bankHolidays)}
          onPress={() => router.push("/broomfields-leisure-centre")}
        />
        <ListRow
          tile={featherIcon("mail")}
          title="Post Office"
          subtitle={openingText(POST_OFFICE_HOURS, now, bankHolidays)}
          onPress={() => router.push("/post-office")}
        />
      </ListGroup>
    </ScrollView>
  );
}
