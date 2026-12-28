import AsyncStorage from "@react-native-async-storage/async-storage";
import { useIsFocused } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Keyboard, ScrollView, StyleSheet, View } from "react-native";
import BinNotificationSection from "../../components/BinNotificationSection";
import BinSponsorAdvert, {
  BIN_ADVERT,
} from "../../components/BinSponsorAdvert";
import LocalPlacesSection from "../../components/LocalPlacesSection";
import PostcodeSection from "../../components/PostcodeSection";
import RecyclingCentreSection from "../../components/RecyclingCentreSection";
import SourceNote from "../../components/SourceNote";
import WasteCollectionSection from "../../components/WasteCollectionSection";
import { hasJobs } from "../../utils/binSchedule";
import { WARRINGTON_BINS_URL } from "../../utils/dataSources";
import { halfOnScreen, noteAdvertShown } from "../../utils/usageStats";
import { theme } from "../styles/theme";
import { AddressesResponse, UserAddress } from "../types/binCollections";

const NOT_FOUND =
  "No Warrington addresses for that postcode. Check it and try again.";
const SEARCH_DOWN =
  "The council's address search isn't working at the moment. Please try again later.";

export default function Services() {
  const [loading, setLoading] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [addresses, setAddresses] = useState<AddressesResponse>([]);
  const [userAddress, setUserAddress] = useState<UserAddress | null>(null);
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

  const handlePickAddress = (address: UserAddress) => {
    setUserAddress(address);
    setAddresses([]);
    // So the last address's bin days can't show under this one.
    setBinCollections(null);
    AsyncStorage.setItem("userAddress", JSON.stringify(address));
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
          const data = cached ? JSON.parse(cached) : null;
          if (hasJobs(data)) setBinCollections(data);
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
    Keyboard.dismiss();
    setLoading(true);
    setSearchError(null);
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { Referer: "https://www.warrington.gov.uk/" },
      });
    } catch {
      setSearchError(
        "Couldn't reach the council's website. Check your connection and try again.",
      );
      setLoading(false);
      return;
    }
    // A 500 is the council's systems, not the postcode: on 28 December 2026
    // every postcode got one ("Unexpected API error occurred").
    if (response.status >= 500) {
      setSearchError(SEARCH_DOWN);
      setLoading(false);
      return;
    }
    try {
      const data: AddressesResponse = response.ok ? await response.json() : [];
      if (!Array.isArray(data) || data.length === 0) {
        setSearchError(NOT_FOUND);
        setAddresses([]);
      } else {
        setAddresses(data);
      }
    } catch {
      // Not a list of addresses at all, such as a maintenance page.
      setSearchError(SEARCH_DOWN);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleReset = useCallback(() => {
    setAddresses([]);
    setSearchError(null);
    setUserAddress(null);
  }, []);

  const clearResults = useCallback(() => {
    setAddresses([]);
    setSearchError(null);
  }, []);

  const fetchCollectionSchedule = useCallback(async () => {
    if (!userAddress) return;
    const today = new Date().toISOString().slice(0, 10);
    const cacheKey = `binCollections_${userAddress.uprn}_${today}`;
    try {
      const cached = await AsyncStorage.getItem(cacheKey);
      const data = cached ? JSON.parse(cached) : null;
      if (hasJobs(data)) {
        setBinCollections(data);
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
      if (!response.ok) throw new Error(`Bin API ${response.status}`);
      const data = await response.json();
      if (!hasJobs(data)) return;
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
        onPickAddress={handlePickAddress}
        onClearResults={clearResults}
        onFetchCollectionSchedule={fetchCollectionSchedule}
        onReset={handleReset}
        loading={loading}
        error={searchError}
        postcodeWrong={searchError === NOT_FOUND}
      />
      {/* Until there's an address, the card above stands in for the bin
          tiles, which would only show dashes. */}
      {userAddress && (
        <View style={styles.wasteSection}>
          <WasteCollectionSection
            binCollectionsData={binCollections}
            isLoading={loading}
            isAddressSet
          />
          <SourceNote
            label="Collection days from Warrington Borough Council. Unofficial app. Source:"
            url={WARRINGTON_BINS_URL}
            androidOnly
          />
        </View>
      )}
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
