import { ScrollView, View } from "react-native";
import BackHeader from "../components/BackHeader";
import { LocalFuelSection } from "../components/LocalFuelSection";
import { theme } from "./styles/theme";

/** The same prices as Home's, on a page of their own for the Village tab. */
export default function FuelPrices() {
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.neutral200 }}>
      <BackHeader />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      >
        <LocalFuelSection />
      </ScrollView>
    </View>
  );
}
