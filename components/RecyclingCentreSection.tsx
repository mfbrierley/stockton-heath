import { FontAwesome, Ionicons } from "@expo/vector-icons";
import { Href, router } from "expo-router";
import { Text, View } from "react-native";
import { globalStyles } from "../app/styles/globalStyles";
import { WARRINGTON_BINS_URL } from "../utils/dataSources";
import { theme } from "../app/styles/theme";
import {
  formatHour,
  RecyclingCentre,
  useRecyclingCentreHours,
} from "../hooks/useRecyclingCentreHours";
import Button from "./Button";
import SourceNote from "./SourceNote";

type TipCardProps = {
  centre: RecyclingCentre;
  title: string;
  route: Href;
  /** The green card at the top of the section, or a grey one below it. */
  primary: boolean;
  /** A line under the status badge, such as a closure notice. */
  notice?: string;
};

function TipCard({ centre, title, route, primary, notice }: TipCardProps) {
  const { todayHours, tomorrowHours, statusConfig, isPostClose, closedForGood } =
    useRecyclingCentreHours(centre);
  const { label, color, bg, icon } = statusConfig;

  const textColor = primary ? theme.colors.white : theme.colors.neutral1000;
  const ruleColor = primary
    ? "rgba(255, 255, 255, 0.3)"
    : theme.colors.neutral400;
  const bodyText = [globalStyles.body, { color: textColor }];
  const boldText = [globalStyles.body, globalStyles.bodyBold, { color: textColor }];

  const hoursText = (hours: { open: number; close: number } | null) =>
    hours ? `${formatHour(hours.open)} – ${formatHour(hours.close)}` : "Closed";

  return (
    <View
      style={[
        globalStyles.card,
        primary
          ? globalStyles.cardTertiary
          : { backgroundColor: theme.colors.neutral300, padding: 32 },
        { overflow: "hidden", position: "relative" },
      ]}
    >
      <FontAwesome
        name="recycle"
        size={124}
        color={primary ? theme.colors.white : theme.colors.black}
        style={{
          position: "absolute",
          top: -16,
          right: -16,
          opacity: primary ? 0.1 : 0.05,
        }}
      />
      <Text style={[...boldText, { fontSize: 18, marginBottom: 16 }]}>
        {title}
      </Text>
      <View style={{ alignSelf: "flex-start" }}>
        <View style={{ backgroundColor: bg, ...globalStyles.statusBadge }}>
          <Ionicons name={icon as any} size={14} color={color} />
          <Text
            style={[globalStyles.body, globalStyles.statusBadgeText, { color }]}
          >
            {label}
          </Text>
        </View>
      </View>
      {notice && <Text style={[...bodyText, { marginTop: 12 }]}>{notice}</Text>}
      {closedForGood ? (
        <View style={{ height: 16 }} />
      ) : (
        <View
          style={{
            paddingVertical: 16,
            marginVertical: 16,
            borderTopWidth: 1,
            borderTopColor: ruleColor,
            borderBottomWidth: 1,
            borderBottomColor: ruleColor,
            gap: 8,
          }}
        >
          <View style={globalStyles.rowSpaceBetween}>
            <Text style={bodyText}>Today&apos;s hours</Text>
            <Text style={boldText}>{hoursText(todayHours)}</Text>
          </View>
          {isPostClose && (
            <View style={globalStyles.rowSpaceBetween}>
              <Text style={bodyText}>Tomorrow&apos;s hours</Text>
              <Text style={boldText}>{hoursText(tomorrowHours)}</Text>
            </View>
          )}
        </View>
      )}
      <Button
        variant={primary ? "white" : "primary"}
        width="full"
        onPress={() => router.push(route)}
      >
        Find out more
      </Button>
    </View>
  );
}

const SANDY_LANE_CLOSING =
  "Closing for good on 31 January 2027, the council says. Woolston and Gatewarth stay open.";
const SANDY_LANE_CLOSED =
  "Closed for good on 31 January 2027. Use Woolston or Gatewarth instead.";

export default function RecyclingCentreSection() {
  // Read through the hook so the order flips on 1 February without a restart.
  const { closedForGood: sandyLaneClosed } =
    useRecyclingCentreHours("stocktonHeath");

  const sandyLane = (
    <TipCard
      key="sandy-lane"
      centre="stocktonHeath"
      title="Sandy Lane Tip"
      route="/recycling-centre"
      primary={!sandyLaneClosed}
      notice={sandyLaneClosed ? SANDY_LANE_CLOSED : SANDY_LANE_CLOSING}
    />
  );
  const woolston = (
    <TipCard
      key="woolston"
      centre="woolston"
      title="Woolston Tip"
      route="/woolston-recycling-centre"
      primary={sandyLaneClosed}
    />
  );
  const gatewarth = (
    <TipCard
      key="gatewarth"
      centre="gatewarth"
      title="Gatewarth Tip"
      route="/gatewarth-recycling-centre"
      primary={false}
    />
  );

  return (
    <View style={{ gap: 16 }}>
      <Text style={[globalStyles.heading]}>Recycling Centres</Text>
      {/* Hidden on iPhone. Google Play wants government information credited
          where it is shown, so Android keeps one short line; each tip's own
          page carries the full "copied by hand" note. */}
      <SourceNote
        label="Opening hours from Warrington Borough Council. Source:"
        url={WARRINGTON_BINS_URL}
        androidOnly
      />
      {sandyLaneClosed
        ? [woolston, gatewarth, sandyLane]
        : [sandyLane, woolston, gatewarth]}
    </View>
  );
}
