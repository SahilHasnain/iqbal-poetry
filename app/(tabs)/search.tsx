import { useFocusEffect, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type TextStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import LanguageToggle from "@/components/LanguageToggle";
import ScreenHeader from "@/components/ScreenHeader";
import { colors } from "@/lib/theme";
import {
  searchPoetry,
  type KalamHit,
  type SearchResults,
  type VerseHit,
} from "@/lib/db";
import { bodyDirection, bookTitle, kalamTitle, langFont, langFontBold, useLang } from "@/lib/lang";
import { highlightMatch, type TextSegment } from "@/lib/search";

type Scope = "all" | "kalams" | "verses";

const SCOPES: { key: Scope; label: string }[] = [
  { key: "all", label: "All" },
  { key: "kalams", label: "Kalams" },
  { key: "verses", label: "Verses" },
];

const EMPTY: SearchResults = { kalams: [], verses: [] };

function directionOf(text: string, fallback: "rtl" | "ltr"): "rtl" | "ltr" {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text) ? "rtl" : fallback;
}

export default function SearchScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { lang } = useLang();
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>("all");
  const [results, setResults] = useState<SearchResults>(EMPTY);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<TextInput>(null);

  useFocusEffect(
    useCallback(() => {
      const timer = setTimeout(() => inputRef.current?.focus(), 100);
      return () => clearTimeout(timer);
    }, []),
  );

  useEffect(() => {
    const q = query.trim();
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!q) {
        setResults(EMPTY);
        setSearched(false);
        setLoading(false);
        return;
      }
      searchPoetry(db, q)
        .then((rows) => {
          if (!cancelled) {
            setResults(rows);
            setSearched(true);
            setLoading(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setResults(EMPTY);
            setSearched(true);
            setLoading(false);
          }
        });
    }, q ? 250 : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [db, query]);

  const showKalams = scope !== "verses";
  const showVerses = scope !== "kalams";
  const hasResults =
    (showKalams && results.kalams.length > 0) || (showVerses && results.verses.length > 0);

  const matchedLines = useMemo(() => {
    const map = new Map<number, number[]>();
    for (const hit of results.verses) {
      const lines = map.get(hit.kalam_id) ?? [];
      if (lines.length < 12) lines.push(hit.position);
      map.set(hit.kalam_id, lines);
    }
    return map;
  }, [results.verses]);

  const openKalam = (kalamId: number, line?: number) => {
    const params: { id: string; line?: string; lines?: string } = { id: String(kalamId) };
    if (line !== undefined) {
      params.line = String(line);
      const lines = matchedLines.get(kalamId) ?? [];
      if (lines.length > 1) params.lines = lines.join(",");
    }
    router.push({ pathname: "/kalam/[id]", params });
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <ScreenHeader
        title="Search"
        hideBack
        right={
          <View className="w-32">
            <LanguageToggle />
          </View>
        }
      />
      <View className="px-5 pt-3">
        <View className="flex-row items-center rounded-2xl border border-border bg-surface px-4">
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={(text) => {
              setQuery(text);
              setLoading(Boolean(text.trim()));
            }}
            autoFocus
            autoCorrect={false}
            placeholder="Search in Urdu or Roman"
            placeholderTextColor={colors["ink-soft"]}
            className="flex-1 py-3 text-base text-ink"
          />
          {loading ? <ActivityIndicator color={colors.primary} size="small" /> : null}
          {query.length > 0 && !loading ? (
            <Pressable onPress={() => setQuery("")} hitSlop={8} accessibilityRole="button">
              <Text className="px-1 text-base text-ink-soft">✕</Text>
            </Pressable>
          ) : null}
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="mt-3"
          contentContainerStyle={{ gap: 8 }}
        >
          {SCOPES.map((item) => {
            const active = scope === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => setScope(item.key)}
                accessibilityRole="button"
                className={`rounded-full border px-4 py-1.5 ${
                  active ? "border-primary bg-primary-muted" : "border-border bg-surface"
                }`}
              >
                <Text className={`text-xs font-semibold ${active ? "text-primary" : "text-ink-muted"}`}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {searched && !hasResults ? (
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-center text-ink-muted">
            No results for “{query.trim()}” in Urdu or Roman.
          </Text>
        </View>
      ) : (
        <ScrollView
          className="flex-1"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32, paddingTop: 12 }}
        >
          {showKalams && results.kalams.length > 0 ? (
            <View className="mb-4">
              <Text className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">
                Kalams · {results.kalams.length}
              </Text>
              <View className="gap-2">
                {results.kalams.map((hit) => (
                  <KalamResultCard key={hit.id} hit={hit} lang={lang} onPress={openKalam} />
                ))}
              </View>
            </View>
          ) : null}

          {showVerses && results.verses.length > 0 ? (
            <View>
              <Text className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">
                Verses · {results.verses.length}
              </Text>
              <View className="gap-2">
                {results.verses.map((hit) => (
                  <VerseResultCard
                    key={hit.doc_id}
                    hit={hit}
                    query={query}
                    lang={lang}
                    onPress={openKalam}
                  />
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function KalamResultCard({
  hit,
  lang,
  onPress,
}: {
  hit: KalamHit;
  lang: "urdu" | "roman";
  onPress: (kalamId: number) => void;
}) {
  return (
    <Pressable
      onPress={() => onPress(hit.id)}
      accessibilityRole="button"
      className="rounded-xl border border-border bg-surface px-4 py-3 active:bg-surface-muted"
    >
      <Text
        className="text-base font-medium text-ink"
        style={{ writingDirection: bodyDirection(lang), ...langFontBold(lang, 32) }}
        numberOfLines={1}
      >
        {kalamTitle(hit, lang)}
      </Text>
      <View className="mt-0.5 flex-row items-center justify-between gap-2">
        <Text
          className="flex-1 text-xs text-ink-muted"
          style={{ writingDirection: bodyDirection(lang), ...langFont(lang, 28) }}
          numberOfLines={1}
        >
          {bookTitle({ title: hit.book_title, slug: hit.book_slug }, lang)}
        </Text>
        <Text className="text-[11px] text-primary">
          {hit.matched_verses} {hit.matched_verses === 1 ? "verse" : "verses"}
        </Text>
      </View>
    </Pressable>
  );
}

function VerseResultCard({
  hit,
  query,
  lang,
  onPress,
}: {
  hit: VerseHit;
  query: string;
  lang: "urdu" | "roman";
  onPress: (kalamId: number, line: number) => void;
}) {
  const primary = lang === "urdu" ? hit.urdu || hit.roman : hit.roman || hit.urdu;
  const secondary = lang === "urdu" ? hit.roman : hit.urdu;
  const direction = directionOf(primary, bodyDirection(lang));
  const segments: TextSegment[] = highlightMatch(primary, query);

  return (
    <Pressable
      onPress={() => onPress(hit.kalam_id, hit.position)}
      accessibilityRole="button"
      className="rounded-xl border border-border bg-surface px-4 py-3 active:bg-surface-muted"
    >
      <Text
        className="text-base leading-7 text-ink"
        style={{ writingDirection: direction, ...langFont(lang, 30) }}
      >
        {segments.map((segment, index) =>
          segment.match ? (
            <Text
              key={index}
              className="font-bold text-primary"
              style={langFontBold(lang, 30) as TextStyle}
            >
              {segment.text}
            </Text>
          ) : (
            <Text key={index}>{segment.text}</Text>
          ),
        )}
      </Text>
      {secondary ? (
        <Text
          className="mt-1 text-xs text-ink-soft"
          style={{ writingDirection: directionOf(secondary, bodyDirection(lang)), ...langFont(lang, 26) }}
          numberOfLines={2}
        >
          {secondary}
        </Text>
      ) : null}
      <Text
        className="mt-2 text-[11px] text-ink-muted"
        style={{ writingDirection: bodyDirection(lang), ...langFont(lang, 24) }}
        numberOfLines={1}
      >
        {kalamTitle({ title_urdu: hit.title_urdu, title_roman: hit.title_roman }, lang)} ·{" "}
        {bookTitle({ title: hit.book_title, slug: hit.book_slug }, lang)}
      </Text>
    </Pressable>
  );
}
