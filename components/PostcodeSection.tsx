import BlackBin from "@/assets/images/bins/black-bin.svg";
import BlueBin from "@/assets/images/bins/blue-bin.svg";
import FoodBin from "@/assets/images/bins/foodwaste-bin.svg";
import GreenBin from "@/assets/images/bins/green-bin.svg";
import { Feather, Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { globalStyles } from "../app/styles/globalStyles";
import { theme } from "../app/styles/theme";
import { AddressesResponse, UserAddress } from "../app/types/binCollections";
import Button from "./Button";
import { homeCardStyles } from "./HomeBinsCard";

interface PostcodeSectionProps {
  onPostcodeSearch: (postcode: string) => void;
  addresses: AddressesResponse;
  userAddress: UserAddress | null;
  /** Saves the address tapped in the list. One tap, no confirm step. */
  onPickAddress: (address: UserAddress) => void;
  /** Drops the address list, so the postcode can be typed again. */
  onClearResults: () => void;
  onFetchCollectionSchedule: () => void;
  onReset: () => void;
  loading: boolean;
  error: string | null;
  /** The error is about the postcode itself, so its box is outlined. */
  postcodeWrong: boolean;
}

// The council's labels end with the same town and postcode for every
// address on a postcode ("2 Walton Road, Stockton Heath, Warrington,
// WA4 6NL"), so the list leaves off the parts they all share and each row
// fits on one line. A part that would leave only a house number ("2") stays.
const shortLabels = (labels: string[]) => {
  const parts = labels.map((label) => label.split(",").map((p) => p.trim()));
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  let shared = 0;
  if (labels.length > 1) {
    const shortest = Math.min(...parts.map((p) => p.length));
    while (
      shared < shortest - 1 &&
      parts.every((p) =>
        same(p[p.length - 1 - shared], parts[0][parts[0].length - 1 - shared]),
      )
    ) {
      shared++;
    }
    while (
      shared > 0 &&
      parts.some((p) => p.slice(0, p.length - shared).join(", ").length <= 5)
    ) {
      shared--;
    }
  }
  return parts.map((p) => p.slice(0, p.length - shared).join(", "));
};

// The bin pictures are 69 x 91: wheelie bins 46 pt tall, the caddy 36.
const binSize = (height: number) => ({
  width: Math.round((height * 69) / 91),
  height,
});

/**
 * The top of the Services tab. With an address saved, it's one line with an
 * Edit button. Without one, a card asks for the postcode ("Find my address"),
 * then lists every address on it to scroll through and tap: no drop-down and
 * no separate "Set address" step (Matt, 28 December 2026).
 */
export default function PostcodeSection({
  onFetchCollectionSchedule,
  onReset,
  onClearResults,
  ...props
}: PostcodeSectionProps) {
  const [postcode, setPostcode] = useState("");

  useEffect(() => {
    if (!props.userAddress) return;

    onFetchCollectionSchedule();
  }, [onFetchCollectionSchedule, props.userAddress]);

  if (props.userAddress) {
    return (
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Ionicons name="home" size={18} color={theme.colors.primary} />
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[
            globalStyles.body,
            globalStyles.bodyBold,
            { flex: 1, marginHorizontal: 8 },
          ]}
        >
          {props.userAddress.address}
        </Text>
        <Button
          size="small"
          variant="neutral"
          style={{ marginLeft: "auto" }}
          icon={<Feather name="edit" size={16} color={theme.colors.primary} />}
          onPress={() => {
            setPostcode("");
            onReset();
          }}
        >
          Edit
        </Button>
      </View>
    );
  }

  const picking = props.addresses.length > 0;
  const rowLabels = shortLabels(
    props.addresses.map((entry) => Object.keys(entry)[0]),
  );
  const search = () => {
    if (postcode.trim()) props.onPostcodeSearch(postcode);
  };

  return (
    <View style={styles.card}>
      {picking ? (
        <Text style={styles.title}>Which is your address?</Text>
      ) : (
        <>
          <View style={styles.bins}>
            <BlackBin {...binSize(46)} />
            <BlueBin {...binSize(46)} />
            <GreenBin {...binSize(46)} />
            <FoodBin {...binSize(36)} />
          </View>
          <Text style={[styles.title, { marginTop: 14 }]}>
            When are your bins collected?
          </Text>
          <Text style={styles.body}>
            Add your address once and your bin days will always be here.
          </Text>
        </>
      )}

      <View style={[styles.field, props.postcodeWrong && styles.fieldError]}>
        <Feather
          name="map-pin"
          size={18}
          color={picking ? theme.colors.green800 : theme.colors.neutral500}
        />
        <TextInput
          placeholder="Your postcode"
          placeholderTextColor={theme.colors.neutral600}
          value={postcode}
          onChangeText={(value) => {
            setPostcode(value);
            // A new postcode means the list below is for the old one.
            if (picking) onClearResults();
          }}
          onSubmitEditing={search}
          returnKeyType="search"
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="postal-code"
          textContentType="postalCode"
          accessibilityLabel="Your postcode"
          style={[styles.input, picking && styles.inputFilled]}
        />
        {postcode.length > 0 && (
          <Pressable
            onPress={() => {
              setPostcode("");
              onClearResults();
            }}
            accessibilityRole="button"
            accessibilityLabel="Clear the postcode"
            hitSlop={10}
          >
            <Feather
              name="x-circle"
              size={18}
              color={theme.colors.neutral500}
            />
          </Pressable>
        )}
      </View>
      {props.error && <Text style={styles.error}>{props.error}</Text>}

      {picking ? (
        <>
          <View style={styles.list}>
            {props.addresses.map((entry, index) => {
              const label = Object.keys(entry)[0];
              const uprn = entry[label];
              const short = rowLabels[index];
              return (
                <Pressable
                  key={uprn}
                  onPress={() => props.onPickAddress({ address: label, uprn })}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  style={({ pressed }) => [
                    styles.row,
                    index === 0 && styles.rowFirst,
                    pressed && styles.rowPressed,
                  ]}
                >
                  <Text style={styles.rowText}>{short}</Text>
                  <Feather
                    name="chevron-right"
                    size={18}
                    color={theme.colors.neutral500}
                  />
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.note}>
            Not listed? New homes can take a while to reach the council&apos;s
            list.
          </Text>
        </>
      ) : (
        <Button
          variant="primary"
          width="full"
          icon={<Feather name="search" size={18} color={theme.colors.white} />}
          onPress={search}
          loading={props.loading}
          style={{ marginTop: 10 }}
        >
          Find my address
        </Button>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: homeCardStyles.card,
  title: homeCardStyles.title,
  body: { ...homeCardStyles.body, fontSize: 15, lineHeight: 21 },
  bins: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
  },
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 14,
    minHeight: 52,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: theme.colors.neutral200,
    backgroundColor: theme.colors.neutral200,
  },
  fieldError: {
    borderColor: theme.colors.statusRed,
  },
  input: {
    flex: 1,
    paddingVertical: 12,
    fontFamily: theme.fonts.body,
    fontSize: theme.fontSizes.body,
    color: theme.colors.primary,
  },
  inputFilled: {
    fontFamily: theme.fonts.bodyBold,
  },
  error: {
    fontFamily: theme.fonts.body,
    fontSize: 15,
    lineHeight: 21,
    color: theme.colors.statusRed,
    marginTop: 8,
  },
  list: {
    marginTop: 8,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 13,
    paddingHorizontal: 2,
    borderTopWidth: 1,
    borderTopColor: "#F0E9E1",
  },
  rowFirst: {
    borderTopWidth: 0,
  },
  rowPressed: {
    backgroundColor: theme.colors.green100,
  },
  rowText: {
    flex: 1,
    fontFamily: theme.fonts.body,
    fontSize: theme.fontSizes.body,
    lineHeight: 22,
    color: theme.colors.primary,
  },
  note: {
    fontFamily: theme.fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.neutral700,
    marginTop: 4,
  },
});
