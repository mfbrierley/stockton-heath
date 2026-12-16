import { Image } from "expo-image";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { theme } from "../app/styles/theme";

// A premium listing's photos, one screen-width at a time, with dots to say
// how many there are. A single photo is just the photo.
export default function PhotoGallery({ photos }: { photos: string[] }) {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);

  if (photos.length === 1) {
    return (
      <Image
        source={{ uri: photos[0] }}
        style={styles.photo}
        contentFit="cover"
        transition={200}
      />
    );
  }

  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={(event) => {
          if (width === 0) return;
          setIndex(Math.round(event.nativeEvent.contentOffset.x / width));
        }}
        scrollEventThrottle={32}
        style={styles.scroller}
      >
        {photos.map((uri) => (
          <Image
            key={uri}
            source={{ uri }}
            style={[styles.photo, { width }]}
            contentFit="cover"
            transition={200}
          />
        ))}
      </ScrollView>
      <View style={styles.dots}>
        {photos.map((uri, i) => (
          <View key={uri} style={[styles.dot, i === index && styles.dotOn]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scroller: {
    borderRadius: 16,
  },
  photo: {
    width: "100%",
    height: 220,
    borderRadius: 16,
  },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
    marginTop: 10,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: theme.colors.neutral300,
  },
  dotOn: {
    backgroundColor: theme.colors.green800,
  },
});
