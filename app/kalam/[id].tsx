import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import LanguageToggle from "@/components/LanguageToggle";
import ScreenHeader from "@/components/ScreenHeader";
import { getAdjacent, getKalam, isFavorite, toggleFavorite, type Adjacent, type Kalam } from "@/lib/db";
import {
  bodyDirection,
  kalamBody,
  kalamTitle,
  langFont,
  langFontBold,
  useLang,
} from "@/lib/lang";

export default function KalamScreen() {
  const { id, line, lines } = useLocalSearchParams<{ id: string; line?: string; lines?: string }>();
  const db = useSQLiteContext();
  const router = useRouter();
  const { lang, isUrdu } = useLang();
  const insets = useSafeAreaInsets();
  const [kalam, setKalam] = useState<Kalam | null>(null);
  const [adjacent, setAdjacent] = useState<Adjacent>({ prevId: null, nextId: null });
  const [favorite, setFavorite] = useState(false);
  const activeLine = line ? Number(line) : null;
  const scrollRef = useRef<ScrollView>(null);
  const containerY = useRef(0);
  const lineOffsets = useRef<Record<number, number>>({});

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      async function load() {
        const kalamId = Number(id);
        const found = await getKalam(db, kalamId);
        if (cancelled) return;
        setKalam(found);
        if (found) {
          const [around, fav] = await Promise.all([
            getAdjacent(db, found.book_id, found.position),
            isFavorite(db, kalamId),
          ]);
          if (!cancelled) {
            setAdjacent(around);
            setFavorite(fav);
          }
        }
      }
      load();
      return () => {
        cancelled = true;
      };
    }, [db, id]),
  );

  const bodyLines = useMemo(() => {
    if (!kalam) return [];
    return kalamBody(kalam, lang).split("\n");
  }, [kalam, lang]);

  const matchedLines = useMemo(
    () =>
      lines
        ? lines
            .split(",")
            .map(Number)
            .filter((value) => Number.isFinite(value) && value > 0)
        : [],
    [lines],
  );

  useEffect(() => {
    if (activeLine === null || !kalam) return;
    const timer = setTimeout(() => {
      const y = containerY.current + (lineOffsets.current[activeLine] ?? 0) - 80;
      scrollRef.current?.scrollTo({ y: Math.max(0, y), animated: true });
    }, 150);
    return () => clearTimeout(timer);
  }, [activeLine, kalam, lang]);

  const direction = bodyDirection(lang);

  const stepMatch = (delta: number) => {
    if (matchedLines.length === 0) return;
    const current = matchedLines.indexOf(activeLine ?? -1);
    const next = (current + delta + matchedLines.length) % matchedLines.length;
    router.setParams({ line: String(matchedLines[next]) });
  };

  const goTo = (targetId: number) => {
    router.replace({ pathname: "/kalam/[id]", params: { id: String(targetId) } });
  };

  const onToggleFavorite = async () => {
    if (!kalam) return;
    const next = await toggleFavorite(db, kalam.id);
    setFavorite(next);
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["bottom"]}>
      <ScreenHeader
        style={{ paddingTop: insets.top + 8 }}
        right={
          <View className="flex-row items-center gap-2">
            <Pressable
              onPress={onToggleFavorite}
              disabled={!kalam}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={favorite ? "Remove from favorites" : "Add to favorites"}
              className="h-9 w-9 items-center justify-center rounded-full active:bg-surface-muted"
            >
              <Text className={`text-xl leading-none ${favorite ? "text-accent" : "text-ink-soft"}`}>
                ♥
              </Text>
            </Pressable>
            <View className="w-36">
              <LanguageToggle />
            </View>
          </View>
        }
      />
      {kalam ? (
        <>
          <ScrollView ref={scrollRef} className="flex-1" contentContainerStyle={{ padding: 24 }}>
            <Text
              className={`text-xl font-bold leading-8 text-ink ${isUrdu ? "text-right" : "text-left"}`}
               style={{ writingDirection: direction, ...langFontBold(lang, 44) }}
            >
              {kalamTitle(kalam, lang)}
            </Text>

            <View
              className="mt-6"
              onLayout={(event) => {
                containerY.current = event.nativeEvent.layout.y;
              }}
            >
              {bodyLines.map((bodyLine, index) =>
                bodyLine.trim() === "" ? (
                  <View key={index} className="h-5" />
                ) : (
                  <View
                    key={index}
                    onLayout={(event) => {
                      lineOffsets.current[index] = event.nativeEvent.layout.y;
                    }}
                    className={`rounded-lg px-2 ${
                      activeLine === index + 1 ? "bg-primary-muted" : ""
                    }`}
                  >
                    <Text
                      className={`text-lg leading-9 text-ink ${
                        isUrdu ? "text-right" : "text-left"
                      }`}
                      style={{ writingDirection: direction, ...langFont(lang, 44) }}
                    >
                      {bodyLine}
                    </Text>
                  </View>
                ),
              )}
            </View>
          </ScrollView>

          {matchedLines.length > 1 ? (
            <View className="flex-row items-center justify-center gap-4 border-t border-border bg-surface px-4 py-2">
              <Pressable onPress={() => stepMatch(-1)} hitSlop={8} accessibilityRole="button">
                <Text className="text-sm text-ink-muted">‹ Match</Text>
              </Pressable>
              <Text className="text-xs text-ink-soft">
                {Math.max(1, matchedLines.indexOf(activeLine ?? -1) + 1)} / {matchedLines.length}
              </Text>
              <Pressable onPress={() => stepMatch(1)} hitSlop={8} accessibilityRole="button">
                <Text className="text-sm text-ink-muted">Match ›</Text>
              </Pressable>
            </View>
          ) : null}

          <View className="flex-row items-center justify-between border-t border-border bg-surface px-4 py-3">
            <Pressable
              onPress={() => adjacent.prevId && goTo(adjacent.prevId)}
              disabled={!adjacent.prevId}
              accessibilityRole="button"
              className={`rounded-full border border-border px-4 py-2 ${
                adjacent.prevId ? "active:bg-surface-muted" : "opacity-40"
              }`}
            >
              <Text className="text-base text-ink">‹ Previous</Text>
            </Pressable>
            <Text className="text-xs text-ink-soft">
              {kalam.position}
            </Text>
            <Pressable
              onPress={() => adjacent.nextId && goTo(adjacent.nextId)}
              disabled={!adjacent.nextId}
              accessibilityRole="button"
              className={`rounded-full border border-border px-4 py-2 ${
                adjacent.nextId ? "active:bg-surface-muted" : "opacity-40"
              }`}
            >
              <Text className="text-base text-ink">Next ›</Text>
            </Pressable>
          </View>
        </>
      ) : null}
    </SafeAreaView>
  );
}
