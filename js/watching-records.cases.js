"use strict";

var assert = require("assert");
var wr = require("./watching-records.js");

function run() {
  // 1. Timezone-safe calendar date parsing
  var d1 = wr.parseCalendarDate("2027-01-01");
  assert.deepStrictEqual(d1, { year: 2027, month: 1, day: 1, raw: "2027-01-01" });
  var d2 = wr.parseCalendarDate("2026-12-31");
  assert.deepStrictEqual(d2, { year: 2026, month: 12, day: 31, raw: "2026-12-31" });
  assert.strictEqual(wr.parseCalendarDate("2027-13-01"), null);
  assert.strictEqual(wr.parseCalendarDate("2027/01/01"), null);
  assert.strictEqual(wr.parseCalendarDate(null), null);

  // 2. Invalid payload vs empty payload
  assert.strictEqual(wr.normalizeViewingDocument(null).ok, false);
  assert.strictEqual(wr.normalizeViewingDocument({}).ok, false);
  var emptyDoc = wr.normalizeViewingDocument({ schemaVersion: 1, updatedAt: "2027-01-01T00:00:00Z", titles: [], records: [] });
  assert.strictEqual(emptyDoc.ok, true);
  assert.strictEqual(emptyDoc.items.length, 0);

  // 3. Normalization, titleId linking, re-watches, film omitting season/episode
  var sample = {
    schemaVersion: 1,
    updatedAt: "2027-02-10T00:00:00Z",
    titles: [
      { id: "t-film", title: "ブレードランナー", originalTitle: "Blade Runner", category: "film", year: 1982 },
      { id: "t-drama", title: "とても長いタイトルの海外ドラマシリーズ完全版ディレクターズカット", originalTitle: null, category: "drama", year: 2024 },
      { id: "t-anime", title: "最小限のアニメ作品", originalTitle: null, category: "anime", year: null }
    ],
    records: [
      { id: "r-1", titleId: "t-film", watchedOn: "2027-01-05", season: "ignored", episode: "ignored" },
      { id: "r-2", titleId: "t-film", watchedOn: "2027-02-01", season: null, episode: null },
      { id: "r-3", titleId: "t-drama", watchedOn: "2027-02-03", season: "シーズン2", episode: "第4話" },
      { id: "r-4", titleId: "t-anime", watchedOn: "2026-12-20", season: null, episode: null },
      { id: "r-orphan", titleId: "t-missing", watchedOn: "2027-01-10", season: null, episode: null }
    ]
  };

  var norm = wr.normalizeViewingDocument(sample);
  assert.strictEqual(norm.ok, true);
  assert.strictEqual(norm.items.length, 4, "orphan record skipped; re-watch kept as separate record");
  assert.strictEqual(norm.items[0].id, "r-3", "newest date first");
  assert.strictEqual(norm.items[1].id, "r-2");
  assert.strictEqual(norm.items[2].id, "r-1");
  assert.strictEqual(norm.items[2].season, null, "film omits season");
  assert.strictEqual(norm.items[2].episode, null, "film omits episode");
  assert.strictEqual(norm.items[3].id, "r-4");

  // 4. Meta parts without empty separators
  assert.deepStrictEqual(wr.buildMetaParts(norm.items[0]), ["2024年", "シーズン2", "第4話"]);
  assert.deepStrictEqual(wr.buildMetaParts(norm.items[1]), ["1982年", "Blade Runner"]);
  assert.deepStrictEqual(wr.buildMetaParts(norm.items[3]), []);

  // 5. Years & query
  var years = wr.extractAvailableYears(norm.items);
  assert.deepStrictEqual(years, [2027, 2026]);
  assert.strictEqual(wr.readInitialYearFromQuery("", years), 2027);
  assert.strictEqual(wr.readInitialYearFromQuery("?year=2026", years), 2026);
  assert.strictEqual(wr.readInitialYearFromQuery("?year=1999", years), 2027);

  // 6. Month grouping & category filter
  var groupsAll = wr.groupRecordsByMonth(norm.items, 2027, "all");
  assert.strictEqual(groupsAll.length, 2);
  assert.strictEqual(groupsAll[0].month, 2);
  assert.strictEqual(groupsAll[0].records.length, 2);
  assert.strictEqual(groupsAll[1].month, 1);
  assert.strictEqual(groupsAll[1].records.length, 1);

  var groupsFilm = wr.groupRecordsByMonth(norm.items, 2027, "film");
  assert.strictEqual(groupsFilm.length, 2);
  assert.strictEqual(groupsFilm[0].records[0].id, "r-2");
  assert.strictEqual(groupsFilm[1].records[0].id, "r-1");

  var groupsAnime2027 = wr.groupRecordsByMonth(norm.items, 2027, "anime");
  assert.strictEqual(groupsAnime2027.length, 0);

  // 7. Count label (re-watches count separately)
  assert.strictEqual(wr.countGroupedRecords(groupsAll), 3);
  assert.strictEqual(wr.formatCountLabel("all", 3), "全3件");
  assert.strictEqual(wr.countGroupedRecords(groupsFilm), 2, "re-watch counted as separate records");
  assert.strictEqual(wr.formatCountLabel("film", 2), "映画2件");
  assert.strictEqual(wr.formatCountLabel("drama", 1), "ドラマ1件");
  assert.strictEqual(wr.formatCountLabel("anime", wr.countGroupedRecords(groupsAnime2027)), "アニメ0件");

  console.log("watching-records.cases.js: all passed");
}

run();
