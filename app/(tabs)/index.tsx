import Feather from "@expo/vector-icons/Feather";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  GreetingCard,
  WeatherApiResponse,
} from "../../components/GreetingCard";
import HelpLinks from "../../components/HelpLinks";
import HomeBinsCard from "../../components/HomeBinsCard";
import HomeBridgeCard from "../../components/HomeBridgeCard";
import HomeOffersCard from "../../components/HomeOffersCard";
import { LocalFuelSection } from "../../components/LocalFuelSection";
import SponsorCard from "../../components/SponsorCard";
import ZapDigitalCard from "../../components/ZapDigitalCard";
import { useUserName } from "../../hooks/useUserName";
import { theme } from "../styles/theme";

export default function Index() {
  const { firstName } = useUserName();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<WeatherApiResponse | null>(null);

  // The backend reads OpenWeather every ten minutes and every phone shares
  // that one reading, so opening the app costs no call on the account. The
  // weather is a line in the greeting card; if it can't be had, the card
  // shows a friendly line instead, so there is no error to show.
  useEffect(() => {
    let isMounted = true;

    async function fetchWeather() {
      try {
        const backendUrl = process.env.EXPO_PUBLIC_BACKEND_URL;
        if (!backendUrl) throw new Error("EXPO_PUBLIC_BACKEND_URL is not set");

        const response = await fetch(`${backendUrl}/weather`);
        if (!response.ok) throw new Error(`${response.status}`);

        const json = (await response.json()) as { data: WeatherApiResponse };
        if (isMounted) {
          setData(json.data);
        }
      } catch (err) {
        console.error("Weather request failed:", err);
      }
    }

    fetchWeather();

    return () => {
      isMounted = false;
    };
  }, []);

  const scrollY = useRef(new Animated.Value(0)).current;
  // How much of the page shows at once, for counting the offers seen on it.
  const [pageHeight, setPageHeight] = useState(0);
  const imageTranslateY = scrollY.interpolate({
    inputRange: [-1, 0, 250],
    outputRange: [0, 0, -250],
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const imageOpacity = scrollY.interpolate({
    inputRange: [0, 250],
    outputRange: [1, 0],
    extrapolate: "clamp",
  });

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.neutral200 }}>
      <Animated.View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 250,
          opacity: imageOpacity,
          transform: [{ translateY: imageTranslateY }],
        }}
      >
        <Image
          source={require("../../assets/images/stockton-heath-photo.jpg")}
          style={{ width: "100%", height: 250 }}
          contentFit="cover"
        />
      </Animated.View>
      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        style={{ flex: 1, backgroundColor: "transparent" }}
        contentContainerStyle={{
          paddingTop: 250,
          paddingHorizontal: 20,
          gap: 16,
          paddingBottom: 32,
        }}
        onLayout={(event) => setPageHeight(event.nativeEvent.layout.height)}
        scrollEventThrottle={16}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          { useNativeDriver: true },
        )}
      >
        {/* Inside the scroll view, so it moves away with the photo. */}
        <Pressable
          onPress={() => router.push("/settings")}
          accessibilityRole="button"
          accessibilityLabel="Settings"
          hitSlop={8}
          style={({ pressed }) => [
            styles.gear,
            { top: insets.top + 8 },
            pressed && styles.gearPressed,
          ]}
        >
          <Feather name="settings" size={20} color={theme.colors.primary} />
        </Pressable>
        {/* The cards sit 16 pt apart (Matt, 21 December 2026) and the sections
            with a heading 32. Local offers brings its own extra space, so with
            no offers the bins card closes up to the bridge card. Bins went
            below the offers on 29 December 2026 (Matt). */}
        <GreetingCard data={data} firstName={firstName} />
        <ZapDigitalCard />
        <HomeBridgeCard />
        <HomeOffersCard scrollY={scrollY} pageHeight={pageHeight} />
        <HomeBinsCard />
        <View style={styles.section}>
          <LocalFuelSection />
        </View>
        <View style={styles.section}>
          <SponsorCard />
        </View>
        {/* In Settings too. Matt wanted them back here (29 December 2026). */}
        <View style={styles.section}>
          <HelpLinks />
        </View>
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: 16,
  },
  gear: {
    position: "absolute",
    right: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.92)",
  },
  gearPressed: {
    backgroundColor: theme.colors.green100,
  },
});
