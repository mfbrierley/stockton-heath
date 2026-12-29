import Feather from "@expo/vector-icons/Feather";
import { StyleSheet, Text, View } from "react-native";
import { theme } from "../app/styles/theme";
import { BusinessListing } from "../app/types/businessListing";
import { categoryIcon, metaLine } from "./BusinessCard";

// A free listing: the business's name, what it does and its phone number,
// one row in the A-Z list under the cards. No photo, no words and no page of
// its own - those are what a premium listing adds.
//
// The number is plain text, not a Call button: someone copies it (press and
// hold) and dials it themselves. Being one tap away is part of Premium. A
// business with no number to give can have an email address there instead.
export default function FreeListingRow({
  listing,
  last,
}: {
  listing: BusinessListing;
  last: boolean;
}) {
  const phone = listing.phone?.trim() ?? "";
  return (
    <View style={[styles.row, !last && styles.divider]}>
      <View style={styles.icon}>
        <Feather
          name={categoryIcon(listing.category)}
          size={16}
          color={theme.colors.green700}
        />
      </View>
      <View style={styles.text}>
        <Text style={styles.name} numberOfLines={1}>
          {listing.businessName}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {metaLine(listing)}
        </Text>
        {phone.length > 0 && (
          <Text
            style={styles.phone}
            selectable
            dataDetectorType="none"
            accessibilityLabel={`${phone.includes("@") ? "Email" : "Phone"} ${phone}`}
          >
            {phone}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  divider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.neutral300,
  },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.green100,
  },
  text: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 15,
    lineHeight: 20,
    color: theme.colors.green1000,
  },
  meta: {
    fontFamily: theme.fonts.body,
    fontSize: 13,
    lineHeight: 17,
    color: theme.colors.neutral800,
  },
  phone: {
    fontFamily: theme.fonts.body,
    fontSize: 13,
    lineHeight: 17,
    marginTop: 1,
    color: theme.colors.neutral900,
  },
});
