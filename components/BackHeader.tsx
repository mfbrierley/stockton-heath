import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { globalStyles } from "../app/styles/globalStyles";
import { theme } from "../app/styles/theme";

export default function BackHeader({
  label = "Back",
  title,
}: {
  label?: string;
  /** The page's name, for a page that doesn't open with its own heading. */
  title?: string;
}) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
      <Pressable onPress={() => router.back()} style={globalStyles.backButton}>
        <Ionicons name="chevron-back" size={18} color={theme.colors.green800} />
        <Text
          style={[
            globalStyles.body,
            globalStyles.bodyBold,
            globalStyles.bodyLink,
          ]}
        >
          {label}
        </Text>
      </Pressable>
      {title && (
        <Text
          style={[globalStyles.heading, globalStyles.headingBold, styles.title]}
          accessibilityRole="header"
        >
          {title}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: theme.colors.neutral100,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  title: {
    fontSize: 28,
    lineHeight: 38,
    color: theme.colors.primary,
    marginTop: 4,
    marginBottom: 6,
  },
});
