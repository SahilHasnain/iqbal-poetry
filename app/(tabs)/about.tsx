import { useState } from "react";
import { Alert, Linking, Platform, Pressable, ScrollView, Share, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.iqbal";

export default function AboutScreen() {
  const [sharing, setSharing] = useState(false);

  const shareApp = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      await Share.share({
        title: "Allama Iqbal Poetry",
        message: `Explore Allama Iqbal's poetry in Urdu and Roman Urdu with this app: ${PLAY_STORE_URL}`,
      });
    } catch {
      Alert.alert("Unable to share", "Please try again later.");
    } finally {
      setSharing(false);
    }
  };

  const rateApp = async () => {
    const url = Platform.OS === "ios"
      ? "https://apps.apple.com/search?term=Allama%20Iqbal%20Poetry"
      : PLAY_STORE_URL;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert("Unable to open store", "Please try again later.");
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <ScrollView contentContainerClassName="gap-4 px-5 pb-10 pt-6">
        <View className="mb-2">
          <Text className="text-3xl font-bold text-ink">About Us</Text>
          <Text className="mt-1 text-sm text-ink-muted">Allama Iqbal Poetry</Text>
        </View>

        <View className="rounded-2xl border border-border bg-surface p-5">
          <Text className="text-lg font-bold text-accent">Allama Muhammad Iqbal</Text>
          <Text className="mt-3 text-sm leading-6 text-ink">
            Allama Muhammad Iqbal (1877–1938) was a celebrated poet, philosopher, and thinker of the
            Indian subcontinent. Born in Sialkot, he wrote influential poetry in Urdu and Persian,
            inspiring generations with themes of selfhood, faith, and human potential. He is widely
            remembered as one of South Asia’s most influential poets.
          </Text>
        </View>

        <View className="rounded-2xl border border-border bg-surface p-5">
          <Text className="text-lg font-bold text-accent">About this app</Text>
          <Text className="mt-3 text-sm leading-6 text-ink">
            This app brings Iqbal’s poetry together in one place, with Urdu and Roman Urdu text.
            Browse collections, search for a poem, switch languages, and save favorites for later.
          </Text>
        </View>

        <View className="mt-2 gap-3">
          <Pressable
            onPress={() => void shareApp()}
            disabled={sharing}
            accessibilityRole="button"
            className="min-h-12 flex-row items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3"
          >
            <Text className="text-base font-semibold text-background">↗</Text>
            <Text className="font-semibold text-background">Share app</Text>
          </Pressable>
          <Pressable
            onPress={() => void rateApp()}
            accessibilityRole="link"
            className="min-h-12 flex-row items-center justify-center gap-2 rounded-xl border border-accent px-4 py-3"
          >
            <Text className="text-base text-accent">★</Text>
            <Text className="font-semibold text-accent">Rate us</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
