import { Ionicons } from "@expo/vector-icons";
import { Linking, ScrollView, Text, View } from "react-native";
import BackHeader from "../components/BackHeader";
import MapAndDirections from "../components/MapAndDirections";
import SourceNote from "../components/SourceNote";
import Button from "../components/Button";
import { isStocktonHeathClosedForGood } from "../hooks/useRecyclingCentreHours";
import { MANUAL_SOURCE_LABEL, SANDY_LANE_CRC_URL } from "../utils/dataSources";
import { globalStyles } from "./styles/globalStyles";
import { theme } from "./styles/theme";

// The site itself, where Google Maps puts it. The WA4 2AY postcode's own
// point is about 150m away, so don't swap this for the postcode.
const LOCATION = { latitude: 53.36822, longitude: -2.57868 };

const ACCEPTED_ITEMS = [
  "Aluminium foil",
  "Batteries – car, leisure and household",
  "Bicycles",
  "Bric-a-brac",
  "Books",
  "Cans – aluminium and steel",
  "Cardboard",
  "CDs, DVDs and videotapes",
  "Cooking oil",
  "Ferrous metal",
  "Fluorescent tubes",
  "Glass – amber, clear, green",
  "Grass / garden waste",
  "Ink cartridges",
  "Mattresses",
  "Mobile phones",
  "Non-ferrous metal",
  "Other white goods",
  "Paint",
  "Paper – normal and shredded",
  "PC and associated hardware",
  "Plastic bags",
  "Plastic bottles – mixed",
  "Polystyrene",
  "Rigid plastic",
  "Sofas",
  "Shoes",
  "Small electrical items – such as radios, DVD and video players, toasters, vacuum cleaners, etc",
  "Spectacles",
  "Textiles",
  "TVs and PC monitors",
  "Wood / timber",
];

const NOT_ACCEPTED_ITEMS = [
  "Car tyres / wheels and other vehicle parts",
  "Fire extinguishers",
  "Fridges and freezers",
  "Gas bottles including butane, propane, camping gas and oxygen cylinders",
  "Hardcore / rubble",
  "Mineral oil",
  "Plasterboard",
  "Hazardous or inflammable liquids and chemicals",
  "Pallets",
];

const PERMIT_ITEMS = [
  "Rubble, bricks, paving stones, wall and floor tiles, roof tiles",
  "Fencing, sheds, decking, concrete posts and panels",
  "Plaster / plasterboard",
  "Cement",
  "Asbestos",
  "Kitchen units",
  "Bathroom suites",
  "Doors and window frames",
  "Fireplaces, radiators and central heating boilers",
  "Gutters, downpipes, fascias",
  "Loft insulation",
];

type SectionConfig = {
  title: string;
  items: string[];
  icon: "checkmark-circle" | "close-circle" | "alert-circle";
  iconColor: string;
  iconBg: string;
  cardBg: string;
  headerBg: string;
  headerText: string;
};

const SECTIONS: SectionConfig[] = [
  {
    title: "Accepted items",
    items: ACCEPTED_ITEMS,
    icon: "checkmark-circle",
    iconColor: theme.colors.statusGreen,
    iconBg: "#DCFCE7",
    cardBg: theme.colors.white,
    headerBg: "#DCFCE7",
    headerText: theme.colors.statusGreen,
  },
  {
    title: "Prohibited items",
    items: NOT_ACCEPTED_ITEMS,
    icon: "close-circle",
    iconColor: theme.colors.statusRed,
    iconBg: "#FEE2E2",
    cardBg: theme.colors.white,
    headerBg: "#FEE2E2",
    headerText: theme.colors.statusRed,
  },
  {
    title: "Items you may need a permit for",
    items: PERMIT_ITEMS,
    icon: "alert-circle",
    iconColor: theme.colors.statusAmber,
    iconBg: "#FEF3C7",
    cardBg: theme.colors.white,
    headerBg: "#FEF3C7",
    headerText: theme.colors.statusAmber,
  },
];

function ItemRow({
  label,
  icon,
  iconColor,
}: {
  label: string;
  icon: SectionConfig["icon"];
  iconColor: string;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 10,
        paddingVertical: 8,
      }}
    >
      <Ionicons
        name={icon}
        size={18}
        color={iconColor}
        style={{ marginTop: 2 }}
      />
      <Text style={[globalStyles.body, { flex: 1 }]}>{label}</Text>
    </View>
  );
}

function Section({ config }: { config: SectionConfig }) {
  return (
    <View
      style={[globalStyles.card, globalStyles.cardWhite, globalStyles.cardList]}
    >
      <View
        style={{
          backgroundColor: config.headerBg,
          paddingHorizontal: 24,
          paddingVertical: 14,
        }}
      >
        <Text
          style={[
            globalStyles.body,
            globalStyles.bodyBold,
            { color: config.headerText, fontSize: 15 },
          ]}
        >
          {config.title}
        </Text>
      </View>
      <View style={{ paddingHorizontal: 24, paddingVertical: 8 }}>
        {config.items.map((item, index) => (
          <View key={item}>
            <ItemRow
              label={item}
              icon={config.icon}
              iconColor={config.iconColor}
            />
            {index < config.items.length - 1 && (
              <View style={[globalStyles.divider, { marginLeft: 28 }]} />
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

function Notice({ text }: { text: string }) {
  return (
    <View
      style={[
        globalStyles.card,
        {
          backgroundColor: "#FEF3C7",
          padding: 20,
          flexDirection: "row",
          gap: 12,
          alignItems: "flex-start",
        },
      ]}
    >
      <Ionicons
        name="information-circle"
        size={20}
        color={theme.colors.statusAmber}
        style={{ marginTop: 1 }}
      />
      <Text style={[globalStyles.body, { flex: 1, fontSize: 14 }]}>
        {text}
      </Text>
    </View>
  );
}

export default function RecyclingCentre() {
  const closedForGood = isStocktonHeathClosedForGood();
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.neutral200 }}>
      <BackHeader />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: 16,
          gap: 16,
          paddingBottom: 40,
        }}
      >
        <View>
          <Text style={[globalStyles.heading, globalStyles.headingBold]}>
            Stockton Heath{"\n"}Community Recycling Centre
          </Text>
          <Text
            style={[
              globalStyles.body,
              globalStyles.bodyMuted,
              { marginTop: 6 },
            ]}
          >
            Sandy Lane, Stockton Heath, WA4 2AY
          </Text>
        </View>

        <View
          style={[
            globalStyles.card,
            {
              backgroundColor: "#FEE2E2",
              padding: 20,
              flexDirection: "row",
              gap: 12,
              alignItems: "flex-start",
            },
          ]}
        >
          <Ionicons
            name="alert-circle"
            size={20}
            color={theme.colors.statusRed}
            style={{ marginTop: 1 }}
          />
          <Text style={[globalStyles.body, { flex: 1, fontSize: 14 }]}>
            {closedForGood
              ? "This recycling centre closed for good on 31 January 2027. Woolston and Gatewarth recycling centres are still open."
              : "Warrington Borough Council is closing this recycling centre for good on 31 January 2027, after a Cabinet decision in September 2026. Woolston and Gatewarth recycling centres stay open."}
          </Text>
        </View>

        {/* No directions to a tip that has shut. */}
        {!closedForGood && <MapAndDirections {...LOCATION} />}

        <View
          style={[
            globalStyles.card,
            globalStyles.cardWhite,
            globalStyles.cardList,
          ]}
        >
          <View style={globalStyles.cardListHeader}>
            <Text
              style={[
                globalStyles.body,
                globalStyles.bodyBold,
                globalStyles.cardListHeaderText,
              ]}
            >
              Opening hours
            </Text>
          </View>
          <View style={{ paddingHorizontal: 24, paddingVertical: 12, gap: 8 }}>
            {[
              { label: "Monday – Friday", hours: "10am – 4pm" },
              { label: "Sat & Sun (Apr – Sep)", hours: "10am – 6pm" },
              { label: "Sat & Sun (Oct – Mar)", hours: "10am – 4pm" },
            ].map(({ label, hours }, i, arr) => (
              <View key={label}>
                <View
                  style={[globalStyles.rowSpaceBetween, { paddingVertical: 6 }]}
                >
                  <Text style={globalStyles.body}>{label}</Text>
                  <Text style={[globalStyles.body, globalStyles.bodyBold]}>
                    {hours}
                  </Text>
                </View>
                {i < arr.length - 1 && <View style={globalStyles.divider} />}
              </View>
            ))}
          </View>
          <View
            style={{
              flexDirection: "row",
              gap: 10,
              alignItems: "flex-start",
              backgroundColor: "#FEF3C7",
              paddingHorizontal: 24,
              paddingVertical: 14,
            }}
          >
            <Ionicons
              name="information-circle"
              size={16}
              color={theme.colors.statusAmber}
              style={{ marginTop: 1 }}
            />
            <Text style={[globalStyles.body, { flex: 1, fontSize: 13 }]}>
              Closed on Christmas Day, Boxing Day and New Year&apos;s Day. Bank
              holidays in April–September close at 6pm.
            </Text>
          </View>
        </View>

        {SECTIONS.map((section) => (
          <Section key={section.title} config={section} />
        ))}

        <Notice text="Items in the permit section are not considered household waste, so there are limits on how much you can bring to the recycling centre." />

        <Notice text="Cars towing small trailers can use this centre, but there isn't room for vans, larger trailers or bigger vehicles. Go to Woolston or Gatewarth instead - you may need a permit first." />

        <SourceNote label={MANUAL_SOURCE_LABEL} url={SANDY_LANE_CRC_URL} />

        <Button
          variant="primary"
          width="full"
          onPress={() => Linking.openURL(SANDY_LANE_CRC_URL)}
        >
          More info on warrington.gov.uk
        </Button>
      </ScrollView>
    </View>
  );
}
