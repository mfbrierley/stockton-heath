import Feather from "@expo/vector-icons/Feather";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, View } from "react-native";
import {
  GreetingCard,
  WeatherApiResponse,
} from "../../components/GreetingCard";
import HomeBinsCard from "../../components/HomeBinsCard";
import HomeBridgeCard from "../../components/HomeBridgeCard";
import { LocalFuelSection } from "../../components/LocalFuelSection";
import QuickLinkCard from "../../components/QuickLinkCard";
import SponsorCard from "../../components/SponsorCard";
import ZapDigitalCard from "../../components/ZapDigitalCard";
import { useUserName } from "../../hooks/useUserName";
import { globalStyles } from "../styles/globalStyles";
import { theme } from "../styles/theme";

export default function Index() {
  const { firstName } = useUserName();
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
          gap: 32,
          paddingBottom: 32,
        }}
        scrollEventThrottle={16}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          { useNativeDriver: true },
        )}
      >
        {/* The cards at the top sit 16 pt apart, closer than the sections
            below (Matt, 21 December 2026). The bins and bridge cards give
            your bins and the bridges at a glance, each with its
            notifications one tap away; they replaced the two sign-up cards
            that sat at the bottom of Home. */}
        <View style={{ gap: 16 }}>
          <GreetingCard data={data} firstName={firstName} />
          <ZapDigitalCard />
          <HomeBinsCard />
          <HomeBridgeCard />
        </View>
        <LocalFuelSection />
        <SponsorCard />
        <View style={globalStyles.divider} />
        <View style={{ gap: 16 }}>
          <QuickLinkCard
            icon={
              <Feather name="info" size={20} color={theme.colors.green700} />
            }
            title="About this app"
            backgroundColor={theme.colors.white}
            onPress={() => router.push("/about")}
          />
          <QuickLinkCard
            icon={
              <Feather
                name="help-circle"
                size={20}
                color={theme.colors.green700}
              />
            }
            title="Help"
            backgroundColor={theme.colors.white}
            onPress={() => router.push("/help")}
          />
          <QuickLinkCard
            icon={
              <Feather name="user" size={20} color={theme.colors.green700} />
            }
            title="Change my name"
            backgroundColor={theme.colors.white}
            onPress={() => router.push("/change-name" as never)}
          />
        </View>
      </Animated.ScrollView>
    </View>
  );
}
