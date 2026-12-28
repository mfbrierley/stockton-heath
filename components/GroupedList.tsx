import { theme } from "@/app/styles/theme";
import Feather from "@expo/vector-icons/Feather";
import { Children, ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

/** A white card of rows with a line between each, under a small heading. */
export function ListGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle} accessibilityRole="header">
        {title}
      </Text>
      <View style={styles.list}>
        {Children.toArray(children).map((child, i) => (
          <View key={i} style={i > 0 && styles.divided}>
            {child}
          </View>
        ))}
      </View>
    </View>
  );
}

/** One row of a ListGroup: an icon, a name, a line about it and an arrow. */
export function ListRow({
  icon,
  title,
  subtitle,
  urgent = false,
  onPress,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  /** Something happening now: the line goes red and bold. */
  urgent?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.tile}>{icon}</View>
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        <Text style={[styles.subtitle, urgent && styles.urgent]}>
          {subtitle}
        </Text>
      </View>
      <Feather name="chevron-right" size={20} color={theme.colors.neutral500} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: {
    gap: 8,
  },
  groupTitle: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 15,
    lineHeight: 20,
    color: theme.colors.neutral800,
    marginLeft: 4,
  },
  list: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    overflow: "hidden",
  },
  divided: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.neutral300,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  pressed: {
    backgroundColor: theme.colors.neutral100,
  },
  tile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: theme.colors.green100,
    alignItems: "center",
    justifyContent: "center",
  },
  text: {
    flex: 1,
  },
  title: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 16,
    lineHeight: 22,
    color: theme.colors.primary,
  },
  subtitle: {
    fontFamily: theme.fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.neutral700,
    marginTop: 1,
  },
  urgent: {
    fontFamily: theme.fonts.bodyBold,
    color: theme.colors.statusRed,
  },
});
