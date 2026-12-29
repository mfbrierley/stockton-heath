import { theme } from "@/app/styles/theme";
import Feather from "@expo/vector-icons/Feather";
import { Children, ComponentProps, ReactNode } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";

/** A white card of rows with a line between each, under a small heading if
 *  the rows need one. */
export function ListGroup({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.group}>
      {title && (
        <Text style={styles.groupTitle} accessibilityRole="header">
          {title}
        </Text>
      )}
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

/**
 * One row of a ListGroup that opens something: a name and an arrow, with a
 * line under the name or a value at the right, and an icon on a green tile
 * (`tile`) or a plain one.
 */
export function ListRow({
  tile,
  icon,
  title,
  subtitle,
  value,
  urgent = false,
  onPress,
}: {
  tile?: ReactNode;
  icon?: ComponentProps<typeof Feather>["name"];
  title: string;
  subtitle?: string;
  /** What it's set to now. */
  value?: string;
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
      {tile && <View style={styles.tile}>{tile}</View>}
      {icon && <Feather name={icon} size={20} color={theme.colors.green800} />}
      <View style={value === undefined ? styles.text : styles.textBeforeValue}>
        <Text style={styles.title}>{title}</Text>
        {subtitle && (
          <Text style={[styles.subtitle, urgent && styles.urgent]}>
            {subtitle}
          </Text>
        )}
      </View>
      {value !== undefined && (
        <Text style={styles.value} numberOfLines={1}>
          {value}
        </Text>
      )}
      <Feather
        name="chevron-right"
        size={20}
        color={theme.colors.neutral500}
        style={styles.arrow}
      />
    </Pressable>
  );
}

/** One row of a ListGroup that turns something on or off. */
export function ListSwitchRow({
  title,
  subtitle,
  value,
  disabled = false,
  onChange,
}: {
  title: string;
  subtitle: string;
  value: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
      </View>
      <Switch
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        accessibilityLabel={title}
        accessibilityHint={subtitle}
        trackColor={{
          false: theme.colors.neutral300,
          true: theme.colors.green800,
        }}
        thumbColor={theme.colors.white}
        ios_backgroundColor={theme.colors.neutral300}
      />
    </View>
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
  // The icon has blank space either side of the arrow. Taking it back lets
  // "Stockton Heath Medical Centre" fit on one line on most phones.
  arrow: {
    marginLeft: -8,
    marginRight: -6,
  },
  // Beside a value, the name keeps its width and the value is cut short.
  textBeforeValue: {
    flexShrink: 0,
  },
  value: {
    flex: 1,
    textAlign: "right",
    fontFamily: theme.fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.neutral700,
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
