import type { SQLiteDatabase } from "expo-sqlite";
import { escapeLike, normalizeText } from "@/lib/search";

export type Book = {
  id: number;
  slug: string;
  title: string;
  author: string;
  language: string;
  kalam_count: number;
};

export type Kalam = {
  id: number;
  book_id: number;
  position: number;
  slug: string;
  title_urdu: string;
  title_roman: string;
  url: string;
  urdu: string;
  transliteration: string;
};

export type SearchResult = Kalam & {
  book_slug: string;
  book_title: string;
};

export function getBooks(db: SQLiteDatabase): Promise<Book[]> {
  return db.getAllAsync<Book>("SELECT * FROM books ORDER BY id");
}

export function getBookBySlug(db: SQLiteDatabase, slug: string): Promise<Book | null> {
  return db.getFirstAsync<Book>("SELECT * FROM books WHERE slug = ?", [slug]);
}

export function getKalams(db: SQLiteDatabase, bookId: number): Promise<Kalam[]> {
  return db.getAllAsync<Kalam>(
    "SELECT * FROM kalams WHERE book_id = ? ORDER BY position",
    [bookId],
  );
}

export function getKalam(db: SQLiteDatabase, kalamId: number): Promise<Kalam | null> {
  return db.getFirstAsync<Kalam>("SELECT * FROM kalams WHERE id = ?", [kalamId]);
}

export type Adjacent = {
  prevId: number | null;
  nextId: number | null;
};

export async function getAdjacent(
  db: SQLiteDatabase,
  bookId: number,
  position: number,
): Promise<Adjacent> {
  const prev = await db.getFirstAsync<{ id: number }>(
    "SELECT id FROM kalams WHERE book_id = ? AND position < ? ORDER BY position DESC LIMIT 1",
    [bookId, position],
  );
  const next = await db.getFirstAsync<{ id: number }>(
    "SELECT id FROM kalams WHERE book_id = ? AND position > ? ORDER BY position ASC LIMIT 1",
    [bookId, position],
  );
  return { prevId: prev?.id ?? null, nextId: next?.id ?? null };
}

export type KalamHit = {
  id: number;
  title_urdu: string;
  title_roman: string;
  position: number;
  book_id: number;
  book_slug: string;
  book_title: string;
  matched_verses: number;
};

export type VerseHit = {
  doc_id: number;
  verse_id: number;
  kalam_id: number;
  kalam_position: number;
  position: number;
  stanza: number;
  urdu: string;
  roman: string;
  title_urdu: string;
  title_roman: string;
  book_id: number;
  book_slug: string;
  book_title: string;
};

export type SearchResults = {
  kalams: KalamHit[];
  verses: VerseHit[];
};

type SearchRow = {
  id: number;
  kind: "kalam" | "verse";
  kalam_id: number;
  verse_id: number | null;
  position: number;
  stanza: number | null;
  urdu: string | null;
  roman: string | null;
  title_urdu: string;
  title_roman: string;
  kalam_position: number;
  book_id: number;
  book_slug: string;
  book_title: string;
};

let ftsAvailable = true;

async function populateSearchIndex(db: SQLiteDatabase): Promise<void> {
  const kalams = await db.getAllAsync<{
    id: number;
    title_urdu: string;
    title_roman: string;
    urdu: string;
    transliteration: string;
  }>("SELECT id, title_urdu, title_roman, urdu, transliteration FROM kalams ORDER BY id");

  await db.withTransactionAsync(async () => {
    let docId = 0;
    for (const kalam of kalams) {
      const urduLines = kalam.urdu.split("\n");
      const romanLines = kalam.transliteration.split("\n");
      const lineCount = Math.max(urduLines.length, romanLines.length);
      let stanza = 0;

      for (let index = 0; index < lineCount; index += 1) {
        const urdu = (urduLines[index] ?? "").trim();
        const roman = (romanLines[index] ?? "").trim();
        if (!urdu && !roman) {
          stanza += 1;
          continue;
        }
        const urduNorm = normalizeText(urdu);
        const romanNorm = normalizeText(roman);
        const inserted = await db.runAsync(
          `INSERT INTO verses (kalam_id, position, stanza, urdu, roman, urdu_norm, roman_norm)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [kalam.id, index + 1, stanza, urdu, roman, urduNorm, romanNorm],
        );
        docId += 1;
        await db.runAsync(
          `INSERT INTO search_docs
             (id, kind, kalam_id, verse_id, position, urdu_norm, roman_norm)
           VALUES (?, 'verse', ?, ?, ?, ?, ?)`,
          [docId, kalam.id, Number(inserted.lastInsertRowId), index + 1, urduNorm, romanNorm],
        );
        if (ftsAvailable) {
          await db.runAsync("INSERT INTO search_fts (rowid, urdu_norm, roman_norm) VALUES (?, ?, ?)", [
            docId,
            urduNorm,
            romanNorm,
          ]);
        }
      }

      const titleUrduNorm = normalizeText(kalam.title_urdu);
      const titleRomanNorm = normalizeText(kalam.title_roman);
      docId += 1;
      await db.runAsync(
        `INSERT INTO search_docs
           (id, kind, kalam_id, verse_id, position, urdu_norm, roman_norm)
         VALUES (?, 'kalam', ?, NULL, 0, ?, ?)`,
        [docId, kalam.id, titleUrduNorm, titleRomanNorm],
      );
      if (ftsAvailable) {
        await db.runAsync("INSERT INTO search_fts (rowid, urdu_norm, roman_norm) VALUES (?, ?, ?)", [
          docId,
          titleUrduNorm,
          titleRomanNorm,
        ]);
      }
    }
  });
}

export async function ensureSearchSchema(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS verses (
      id INTEGER PRIMARY KEY,
      kalam_id INTEGER NOT NULL REFERENCES kalams(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      stanza INTEGER NOT NULL DEFAULT 0,
      urdu TEXT NOT NULL,
      roman TEXT NOT NULL,
      urdu_norm TEXT NOT NULL,
      roman_norm TEXT NOT NULL,
      UNIQUE (kalam_id, position)
    );
    CREATE TABLE IF NOT EXISTS search_docs (
      id INTEGER PRIMARY KEY,
      kind TEXT NOT NULL CHECK (kind IN ('kalam', 'verse')),
      kalam_id INTEGER NOT NULL REFERENCES kalams(id) ON DELETE CASCADE,
      verse_id INTEGER REFERENCES verses(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      urdu_norm TEXT NOT NULL,
      roman_norm TEXT NOT NULL
    );
  `);

  try {
    await db.execAsync(
      "CREATE VIRTUAL TABLE IF NOT EXISTS search_fts USING fts5(urdu_norm, roman_norm, tokenize='trigram');",
    );
  } catch {
    ftsAvailable = false;
  }

  const existing = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM search_docs");
  if (existing && existing.n > 0) return;
  await populateSearchIndex(db);
}

export async function ensureDatabase(db: SQLiteDatabase): Promise<void> {
  await ensureFavoritesTable(db);
  await ensureSearchSchema(db);
}

function scoreMatch(text: string, normalizedQuery: string): number {
  const normalized = normalizeText(text);
  if (!normalized) return 0;
  if (normalized === normalizedQuery) return 1000;
  if (normalized.startsWith(normalizedQuery)) return 800;
  if (normalized.includes(normalizedQuery)) return 600;
  return 100;
}

const SEARCH_COLUMNS = `
  d.id, d.kind, d.kalam_id, d.verse_id, d.position,
  v.stanza, v.urdu, v.roman,
  k.title_urdu, k.title_roman, k.position AS kalam_position,
  k.book_id, b.slug AS book_slug, b.title AS book_title
`;

const SEARCH_JOINS = `
  FROM search_docs d
  JOIN kalams k ON k.id = d.kalam_id
  JOIN books b ON b.id = k.book_id
  LEFT JOIN verses v ON v.id = d.verse_id
`;

export async function searchPoetry(
  db: SQLiteDatabase,
  query: string,
  limit = 240,
): Promise<SearchResults> {
  const normalized = normalizeText(query);
  if (!normalized) return { kalams: [], verses: [] };
  const terms = normalized.split(" ").filter(Boolean);
  let rows: SearchRow[];

  if (ftsAvailable && Array.from(normalized).length >= 3) {
    const match = terms.map((term) => `"${term.replace(/"/g, '""')}"`).join(" ");
    rows = await db.getAllAsync<SearchRow>(
      `SELECT ${SEARCH_COLUMNS}, bm25(search_fts) AS rank
       FROM search_fts f
       JOIN search_docs d ON d.id = f.rowid
       JOIN kalams k ON k.id = d.kalam_id
       JOIN books b ON b.id = k.book_id
       LEFT JOIN verses v ON v.id = d.verse_id
       WHERE search_fts MATCH ?
       ORDER BY rank
       LIMIT ?`,
      [match, limit],
    );
  } else {
    const clauses = terms
      .map(() => "(d.urdu_norm LIKE ? ESCAPE '\\' OR d.roman_norm LIKE ? ESCAPE '\\')")
      .join(" AND ");
    const params = terms.flatMap((term) => {
      const pattern = `%${escapeLike(term)}%`;
      return [pattern, pattern];
    });
    rows = await db.getAllAsync<SearchRow>(
      `SELECT ${SEARCH_COLUMNS}
       ${SEARCH_JOINS}
       WHERE ${clauses}
       ORDER BY b.id, k.position, d.position
       LIMIT ?`,
      [...params, limit],
    );
  }

  const verseCounts = new Map<number, number>();
  for (const row of rows) {
    if (row.kind !== "verse") continue;
    verseCounts.set(row.kalam_id, (verseCounts.get(row.kalam_id) ?? 0) + 1);
  }

  const kalamHits: KalamHit[] = rows
    .filter((row) => row.kind === "kalam")
    .map((row) => ({
      id: row.kalam_id,
      book_id: row.book_id,
      title_urdu: row.title_urdu,
      title_roman: row.title_roman,
      position: row.kalam_position,
      book_slug: row.book_slug,
      book_title: row.book_title,
      matched_verses: verseCounts.get(row.kalam_id) ?? 0,
    }));

  const verseHits: VerseHit[] = rows
    .filter((row) => row.kind === "verse" && row.verse_id !== null)
    .map((row) => ({
      doc_id: row.id,
      verse_id: Number(row.verse_id),
      kalam_id: row.kalam_id,
      kalam_position: row.kalam_position,
      position: row.position,
      stanza: row.stanza ?? 0,
      urdu: row.urdu ?? "",
      roman: row.roman ?? "",
      title_urdu: row.title_urdu,
      title_roman: row.title_roman,
      book_id: row.book_id,
      book_slug: row.book_slug,
      book_title: row.book_title,
    }));

  const scoreKalam = (hit: KalamHit) =>
    Math.max(scoreMatch(hit.title_urdu, normalized), scoreMatch(hit.title_roman, normalized));
  const scoreVerse = (hit: VerseHit) =>
    Math.max(scoreMatch(hit.urdu, normalized), scoreMatch(hit.roman, normalized));

  kalamHits.sort(
    (a, b) =>
      scoreKalam(b) - scoreKalam(a) ||
      a.book_id - b.book_id ||
      a.position - b.position,
  );
  verseHits.sort(
    (a, b) =>
      scoreVerse(b) - scoreVerse(a) ||
      a.book_id - b.book_id ||
      a.kalam_position - b.kalam_position ||
      a.position - b.position,
  );

  return { kalams: kalamHits.slice(0, 20), verses: verseHits.slice(0, 50) };
}

export type Favorite = Kalam & {
  book_slug: string;
  book_title: string;
};

export async function ensureFavoritesTable(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(
    "CREATE TABLE IF NOT EXISTS favorites (kalam_id INTEGER PRIMARY KEY NOT NULL);",
  );
}

export function getFavorites(db: SQLiteDatabase): Promise<Favorite[]> {
  return db.getAllAsync<Favorite>(
    `SELECT k.*, b.slug AS book_slug, b.title AS book_title
     FROM favorites f
     JOIN kalams k ON k.id = f.kalam_id
     JOIN books b ON b.id = k.book_id
     ORDER BY f.rowid DESC, k.id DESC`,
  );
}

export function isFavorite(db: SQLiteDatabase, kalamId: number): Promise<boolean> {
  return db
    .getFirstAsync<{ n: number }>(
      "SELECT 1 AS n FROM favorites WHERE kalam_id = ? LIMIT 1",
      [kalamId],
    )
    .then((row) => row !== null);
}

export async function toggleFavorite(
  db: SQLiteDatabase,
  kalamId: number,
): Promise<boolean> {
  const exists = await isFavorite(db, kalamId);
  if (exists) {
    await db.runAsync("DELETE FROM favorites WHERE kalam_id = ?", [kalamId]);
  } else {
    await db.runAsync("INSERT INTO favorites (kalam_id) VALUES (?)", [kalamId]);
  }
  return !exists;
}