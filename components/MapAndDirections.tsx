import Feather from "@expo/vector-icons/Feather";
import { Linking, Platform } from "react-native";
import { theme } from "../app/styles/theme";
import Button from "./Button";
import PlaceMap from "./PlaceMap";

/**
 * Driving directions in the phone's own maps app: Apple Maps on iPhone,
 * Google Maps on Android. Both links open the app when it is installed and
 * the website when it isn't.
 */
export function directionsUrl(latitude: number, longitude: number): string {
  const destination = `${latitude},${longitude}`;
  return Platform.OS === "ios"
    ? `https://maps.apple.com/?daddr=${destination}&dirflg=d`
    : `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving`;
}

/** A map of one place with a "Get directions" button under it. */
export default function MapAndDirections({
  latitude,
  longitude,
}: {
  latitude: number;
  longitude: number;
}) {
  return (
    <>
      <PlaceMap latitude={latitude} longitude={longitude} />
      <Button
        variant="primary"
        width="full"
        icon={
          <Feather name="navigation" size={16} color={theme.colors.white} />
        }
        onPress={() =>
          void Linking.openURL(directionsUrl(latitude, longitude)).catch(
            () => {},
          )
        }
      >
        Get directions
      </Button>
    </>
  );
}
