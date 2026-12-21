import AsyncStorage from "@react-native-async-storage/async-storage";
import { useIsFocused } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, ScrollView, StyleSheet, View } from "react-native";
import BinNotificationSection from "../../components/BinNotificationSection";
import BinSponsorAdvert, {
  BIN_ADVERT,
} from "../../components/BinSponsorAdvert";
import LocalPlacesSection from "../../components/LocalPlacesSection";
import PostcodeSection from "../../components/PostcodeSection";
import RecyclingCentreSection from "../../components/RecyclingCentreSection";
import SourceNote from "../../components/SourceNote";
import WasteCollectionSection from "../../components/WasteCollectionSection";
import { WARRINGTON_BINS_URL } from "../../utils/dataSources";
import { halfOnScreen, noteAdvertShown } from "../../utils/usageStats";
import { theme } from "../styles/theme";
import { AddressesResponse, UPRN } from "../types/binCollections";

export default function Services() {
  const [loading, setLoading] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [addresses, setAddresses] = useState<AddressesResponse>([]);
  const [userAddress, setUserAddress] = useState<{
    address: string;
    uprn: UPRN;
  } | null>(null);
  const [selectedAddress, setSelectedAddress] = useState<{
    address: string;
    uprn: UPRN;
  } | null>(null);
  const [binCollections, setBinCollections] = useState<any>(null);

  // Counts the bin collections advert as seen, once a visit, when at least
  // half of it is on screen - for the sponsor's monthly report
  // (utils/usageStats.ts). The same rule as a listing on Shop Local.
  const isFocused = useIsFocused();
  const viewport = useRef({ top: 0, height: 0 });
  const advert = useRef({ top: 0, height: 0 });
  const countAdvertSeen = useCallback(() => {
    if (!isFocused) return;
    const { top, height } = viewport.current;
    if (halfOnScreen(advert.current.top, advert.current.height, top, height)) {
      noteAdvertShown(BIN_ADVERT);
    }
  }, [isFocused]);

  useEffect(() => {
    countAdvertSeen();
  }, [countAdvertSeen]);

  // Back from the background is a new visit, and the advert, if it is on
  // screen, is seen again in it. Left a moment for the visit to start.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") setTimeout(countAdvertSeen, 500);
    });
    return () => subscription.remove();
  }, [countAdvertSeen]);

  const handleSetAddress = () => {
    if (!selectedAddress) return;
    setUserAddress(selectedAddress);
    AsyncStorage.setItem("userAddress", JSON.stringify(selectedAddress));
  };

  useEffect(() => {
    const loadStoredAddress = async () => {
      try {
        const stored = await AsyncStorage.getItem("userAddress");
        if (stored) {
          const address = JSON.parse(stored);
          setUserAddress(address);
          const today = new Date().toISOString().slice(0, 10);
          const cacheKey = `binCollections_${address.uprn}_${today}`;
          const cached = await AsyncStorage.getItem(cacheKey);
          if (cached) setBinCollections(JSON.parse(cached));
        }
      } catch (error) {
        console.error("Failed to load stored address:", error);
      }
    };
    loadStoredAddress();
  }, []);

  const postcodeSearch = useCallback(async (postcode: string) => {
    const formatted = postcode.trim().toLowerCase().replace(/\s+/g, "");
    const url = `https://www.warrington.gov.uk/bin-collections/get-addresses/uprn/${formatted}`;
    setLoading(true);
    setSearchError(null);
    try {
      const response = await fetch(url, {
        headers: { Referer: "https://www.warrington.gov.uk/" },
      });
      if (!response.ok)
        throw new Error("Could not find addresses for that postcode.");
      const data: AddressesResponse = await response.json();
      setAddresses(data);
      setSelectedAddress(null);
    } catch (err) {
      setSearchError(
        err instanceof Error ? err.message : "Something went wrong.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const handleReset = useCallback(() => {
    setAddresses([]);
    setSelectedAddress(null);
    setUserAddress(null);
  }, []);

  const fetchCollectionSchedule = useCallback(async () => {
    if (!userAddress) return;
    const today = new Date().toISOString().slice(0, 10);
    const cacheKey = `binCollections_${userAddress.uprn}_${today}`;
    try {
      const cached = await AsyncStorage.getItem(cacheKey);
      if (cached) {
        setBinCollections(JSON.parse(cached));
        return;
      }
    } catch {
      // ignore cache read errors and fall through to network
    }
    const url = `https://www.warrington.gov.uk/bin-collections/get-jobs/${userAddress.uprn}`;
    setLoading(true);
    try {
      const response = await fetch(url, {
        headers: { Referer: "https://www.warrington.gov.uk/" },
      });
      const data = await response.json();
      setBinCollections(data);
      await AsyncStorage.setItem(cacheKey, JSON.stringify(data));
    } catch (error) {
      console.error("Failed to fetch collection schedule:", error);
    } finally {
      setLoading(false);
    }
  }, [userAddress]);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      onLayout={(event) => {
        viewport.current.height = event.nativeEvent.layout.height;
        countAdvertSeen();
      }}
      onScroll={(event) => {
        viewport.current.top = event.nativeEvent.contentOffset.y;
        countAdvertSeen();
      }}
      scrollEventThrottle={200}
      contentContainerStyle={{
        paddingTop: 16,
        paddingHorizontal: 20,
        paddingBottom: 32,
        gap: 32,
      }}
      style={{ backgroundColor: theme.colors.neutral200, flex: 1 }}
    >
      <PostcodeSection
        onPostcodeSearch={postcodeSearch}
        addresses={addresses}
        userAddress={userAddress}
        selectedAddress={selectedAddress}
        onSelectAddress={setSelectedAddress}
        onFetchCollectionSchedule={fetchCollectionSchedule}
        onSetAddress={handleSetAddress}
        onReset={handleReset}
        loading={loading}
        error={searchError}
      />
      <View style={styles.wasteSection}>
        <WasteCollectionSection
          binCollectionsData={binCollections}
          isLoading={loading}
          isAddressSet={!!userAddress}
        />
        <SourceNote
          label="Collection days from Warrington Borough Council. Unofficial app. Source:"
          url={WARRINGTON_BINS_URL}
          androidOnly
        />
      </View>
      {/* The bin collections sponsor. Rowswood Timber's strip stays on the
          Bridge tab. */}
      <View
        style={styles.sponsorSpacer}
        onLayout={(event) => {
          const { y, height } = event.nativeEvent.layout;
          advert.current = { top: y, height };
          countAdvertSeen();
        }}
      >
        <BinSponsorAdvert />
      </View>
      {userAddress && <BinNotificationSection uprn={userAddress.uprn} />}
      <RecyclingCentreSection />
      <LocalPlacesSection />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wasteSection: {
    gap: 12,
  },
  sponsorSpacer: {
    alignSelf: "stretch",
    marginVertical: -10,
  },
});
