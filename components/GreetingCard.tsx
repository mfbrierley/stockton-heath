import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, View } from "react-native";
import { globalStyles } from "../app/styles/globalStyles";
import { theme } from "../app/styles/theme";

// The parts of the backend's GET /weather (OpenWeather One Call, cached) that
// Home reads. The backend sends more; wind and sunset went from Home in
// December 2026 with the weather tiles.
export type WeatherApiResponse = {
  current: {
    temp: number;
    weather: {
      id: number;
      description: string;
      icon: string;
    }[];
  };
  hourly: {
    pop: number; // probability of precipitation, 0–1
  }[];
};

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

const isEvening = () => {
  const hour = new Date().getHours();
  return hour < 5 || hour >= 20;
};

type GreetingCardProps = {
  data: WeatherApiResponse | null;
  firstName?: string | null;
};

// The green card at the top of Home: the greeting, then the weather in two
// lines - "7°C, broken clouds." and "20% chance of rain." - in place of the
// four weather tiles Home had until December 2026. Until the weather
// arrives, or if it can't be had, the card keeps a friendly line instead of
// an error.
export function GreetingCard({ data, firstName }: GreetingCardProps) {
  const greeting = firstName ? `${getGreeting()}, ${firstName}` : getGreeting();

  const conditions = data?.current.weather?.[0];
  const temp =
    typeof data?.current.temp === "number"
      ? `${Math.round(data.current.temp)}°C`
      : null;
  // OpenWeather's own wording ("broken clouds", "light rain"), which reads
  // as the rest of the sentence after the temperature.
  const description = conditions?.description?.trim().toLowerCase() ?? "";
  // The chance of rain in the coming hour, as the tile showed it.
  const pop = data?.hourly?.[0]?.pop;
  const rain =
    typeof pop === "number"
      ? `${Math.round(pop * 100)}% chance of rain.`
      : null;

  return (
    <View style={{ marginTop: -64 }}>
      <LinearGradient
        colors={[theme.colors.primary, theme.colors.green800]}
        start={{ x: 1, y: 1 }}
        end={{ x: 0, y: 0 }}
        style={[globalStyles.card, { paddingTop: 24 }]}
      >
        <Text
          style={[
            globalStyles.heading,
            globalStyles.headingLarge,
            globalStyles.headingBold,
            globalStyles.headingWhite,
          ]}
        >
          {greeting}
        </Text>
        {temp ? (
          <View style={styles.weatherRow}>
            {conditions?.icon ? (
              <Image
                source={{
                  uri: `https://openweathermap.org/img/wn/${conditions.icon}@2x.png`,
                }}
                style={styles.icon}
                contentFit="cover"
                accessibilityIgnoresInvertColors
              />
            ) : null}
            {/* Two lines rather than one sentence left to wrap, which
                broke "20%" from "chance of rain" on a phone's width. */}
            <View style={styles.weatherLines}>
              <Text
                style={[
                  globalStyles.body,
                  styles.weatherText,
                  styles.weatherLead,
                ]}
              >
                {description ? `${temp}, ${description}.` : `${temp}.`}
              </Text>
              {rain ? (
                <Text style={[globalStyles.body, styles.weatherText]}>
                  {rain}
                </Text>
              ) : null}
            </View>
          </View>
        ) : (
          <Text style={[globalStyles.body, styles.weatherText, styles.line]}>
            {isEvening()
              ? "Hope you had a good day!"
              : "Have a great day in the village."}
          </Text>
        )}
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  weatherRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 8,
  },
  // OpenWeather's icons carry their own padding, so the picture sits at the
  // text's left edge and centre rather than in a box of air.
  icon: {
    width: 46,
    height: 46,
    marginLeft: -9,
    marginVertical: -9,
  },
  weatherLines: {
    flex: 1,
  },
  // 16 pt, the app's body size (18 until Matt found it too big, 21
  // December 2026), with 22 pt lines so the two don't look squashed.
  weatherText: {
    color: theme.colors.green300,
    fontSize: 16,
    lineHeight: 22,
  },
  weatherLead: {
    fontFamily: theme.fonts.bodyBold,
    color: theme.colors.white,
  },
  line: {
    marginTop: 4,
  },
});
