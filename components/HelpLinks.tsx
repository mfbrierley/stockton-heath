import { router } from "expo-router";
import { Linking } from "react-native";
import { ListGroup, ListRow } from "./GroupedList";

/** Help, About and Contact us: at the bottom of Home and of Settings. */
export default function HelpLinks() {
  return (
    <ListGroup>
      <ListRow
        icon="help-circle"
        title="Help"
        onPress={() => router.push("/help")}
      />
      <ListRow
        icon="info"
        title="About this app"
        onPress={() => router.push("/about")}
      />
      <ListRow
        icon="mail"
        title="Contact us"
        onPress={() =>
          void Linking.openURL("mailto:info@stocktonheathapp.com").catch(
            () => {},
          )
        }
      />
    </ListGroup>
  );
}
