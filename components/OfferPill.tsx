import Feather from "@expo/vector-icons/Feather";
import { StyleSheet, Text, View } from "react-native";
import { theme } from "../app/styles/theme";

// The green pill that marks a business with an offer. The only thing that
// tells a card with an offer from one without - otherwise they look the same.
//
// An offer can run to 120 characters, so the pill wraps rather than running
// off the side of the card.
export default function OfferPill({
  text,
  size = "small",
}: {
  text: string;
  size?: "small" | "large";
}) {
  return (
    <View style={styles.pill}>
      <Feather
        name="tag"
        size={size === "large" ? 14 : 13}
        color={theme.colors.green800}
        style={styles.icon}
      />
      <Text style={[styles.text, size === "large" && styles.textLarge]}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "flex-start",
    alignSelf: "flex-start",
    gap: 6,
    backgroundColor: theme.colors.green100,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: "100%",
  },
  icon: {
    marginTop: 2,
  },
  text: {
    flexShrink: 1,
    fontFamily: theme.fonts.bodyBold,
    fontSize: 13.5,
    lineHeight: 18,
    color: theme.colors.green800,
  },
  textLarge: {
    fontSize: 14.5,
    lineHeight: 19,
  },
});
