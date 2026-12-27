"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const js = fs.readFileSync(path.join(root, "archive.js"), "utf8");
const css = fs.readFileSync(path.join(root, "archive.css"), "utf8");

for (const id of ["team-history", "manufacturer-history", "teamHistoryEntity", "manufacturerHistoryEntity", "teamHistoryMenu", "manufacturerHistoryMenu", "teamHistoryRiders", "manufacturerHistoryRiders"]) {
  assert.match(html, new RegExp(`id="${id}"`), `Missing archive history UI element ${id}`);
}
assert.match(html, /data-view-link="teams"/);
assert.match(html, /data-view-link="manufacturers"/);
assert.match(js, /function buildEntityHistory\(seasons\)/);
assert.match(js, /riderRaceTeam/);
assert.match(js, /function historyEntityBannerHTML\(group, kind/);
assert.match(js, /const knownRaceTeam = isTeam \? raceTeamBrand\(group\.label\) : null/);
assert.match(js, /if \(knownRaceTeam\) \{[\s\S]*?config = knownRaceTeam/);
assert.match(js, /function renderEntityHistory\(kind\)/);
assert.match(js, /ensureEntityHistory\(\)/);
assert.match(js, /loadAllSeasonsForProfile/);
assert.match(js, /Race Team: \$\{esc\(profileAthlete\.raceTeam/);
assert.match(js, /<th>Race Team<\/th>/);
assert.match(js, /<th>Manufacturer<\/th>/);
assert.match(css, /archive-view \.directory-choice/);
assert.match(css, /archive-directory-filter-grid/);
// These history pages are about associations only. They must not expose points.
assert.doesNotMatch(html, /Season Points|Total Points/);
const historyRenderSource = js.slice(js.indexOf("function historyEntityBannerHTML"), js.indexOf("function switchView"));
assert.doesNotMatch(historyRenderSource, /<th>[^<]*points?[^<]*<\/th>/i);
assert.doesNotMatch(historyRenderSource, /<span>[^<]*points?[^<]*<\/span>/i);
assert.doesNotMatch(historyRenderSource, /<td[^>]*class="archive-supercross-points-cell"/i);
// Exercise the real historical association aggregator with profile overwrites/removals.
const start = js.indexOf("const HISTORY_SERIES_ORDER =");
const end = js.indexOf("function populateEntityHistoryFilters(kind)", start);
assert.ok(start >= 0 && end > start, "History aggregation functions must be present");
const helperSource = js.slice(start, end);
const context = {
  clean: value => String(value ?? "").trim(),
  norm: value => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, ""),
  asArray: value => Array.isArray(value) ? value : [],
  brandKey: value => ({ GasGas: "GasGas", GASGAS: "GasGas" }[String(value || "")] || String(value || "")),
  athleteHistorySeriesKey: record => String(record.series || "").toLowerCase(),
  seriesForDivision: division => ({ "250": "SMX", "450": "SMX", "MXGP": "MXGP", "MX2": "MXGP", "MXON MXGP": "MXON", "MXON MX2": "MXON", F1: "F1", MotoGP: "MotoGP" }[String(division || "")] || String(division || "")),
  athleteNumberForClass: athlete => String(athlete.number || ""),
  enrichScore: (record, database) => {
    const athlete = (database.athletes || []).find(item => String(item.id) === String(record.riderId)) || {};
    return { ...record, riderName: record.riderName || athlete.name || "Unknown athlete", manufacturer: record.manufacturer || athlete.manufacturer || "", riderRaceTeam: record.riderRaceTeam || athlete.raceTeam || "" };
  },
  Map, Set, Date, Number, String, Math, Object
};
vm.createContext(context);
vm.runInContext(`${helperSource}\nglobalThis.__buildEntityHistory = buildEntityHistory; globalThis.__teamHistoryRowModel = teamHistoryRowModel; globalThis.__compareTeamHistoryRiders = compareTeamHistoryRiders; globalThis.__teamHistoryRiderNumberForSort = teamHistoryRiderNumberForSort;`, context);
const seasons = new Map([
  [2026, { keyUpdatedAt: { kaiserFantasyAthletes: 900, kaiserFantasyScores: 300 }, athletes: [
    { id: "r1", name: "Rider One", number: "7", primarySeries: "450", raceTeam: "Stale Profile Team", manufacturer: "Stale Brand" },
    { id: "r2", name: "Rider Two", number: "9", primarySeries: "250", raceTeam: "Team Removed", manufacturer: "Brand Removed" },
    { id: "r3", name: "Profile Only Rider", number: "31", primarySeries: "250", raceTeam: "Profile Only Team", manufacturer: "Profile Only Brand" },
    { id: "r4", name: "Legacy Rider", number: "12", primarySeries: "450", raceTeam: "Legacy Fallback Team", manufacturer: "Honda" },
    { id: "r5", name: "Multi-season Rider", number: "16", primarySeries: "450", raceTeam: "Team Multi Season", manufacturer: "Yamaha" }
  ], scores: [
    // This is how the main site's historical correction tool stores an overwrite.
    { id: "corrected", riderId: "r1", riderName: "Rider One", seasonYear: 2026, series: "SMX", division: "450", event: "A", round: 1, manufacturer: "Kawasaki", riderRaceTeam: "Team Corrected", place: 1 },
    // An explicit blank is a removal, not a missing value. It must not fall back to the profile.
    { id: "removed", riderId: "r2", riderName: "Rider Two", seasonYear: 2026, series: "SMX", division: "250", event: "B", round: 2, manufacturer: "", riderRaceTeam: "", raceTeam: "", place: 2 },
    // Legacy rows with no saved attribution fields still use profile data as a fallback.
    { id: "legacy", riderId: "r4", riderName: "Legacy Rider", seasonYear: 2026, series: "SMX", division: "450", event: "C", round: 3, place: 3 },
    { id: "multi-2026", riderId: "r5", riderName: "Multi-season Rider", riderNumber: "16", seasonYear: 2026, eventDate: "2026-06-01", series: "SMX", division: "450", event: "D", round: 3, manufacturer: "Yamaha", riderRaceTeam: "Team Multi Season", place: 5 },
    // Historical imports can assign a fresh riderId each season and slightly
    // vary name punctuation/diacritics. These records still describe one rider.
    { id: "id-switch-2026", riderId: "season-2026-rider-88", riderName: "Rider ID Switch", riderNumber: "9", seasonYear: 2026, eventDate: "2026-06-08", series: "SMX", division: "450", event: "G", round: 4, manufacturer: "Yamaha", riderRaceTeam: "Team ID Switch", place: 5 }
  ] }],
  [2025, { athletes: [{ id: "r5", name: "Multi-season Rider", number: "27", raceTeam: "Team Multi Season", manufacturer: "Yamaha" }], scores: [
    { id: "multi-2025", riderId: "r5", riderName: "Multi-season Rider", riderNumber: "27", seasonYear: 2025, eventDate: "2025-06-01", series: "SMX", division: "450", event: "E", round: 2, manufacturer: "Yamaha", riderRaceTeam: "Team Multi Season", place: 6 },
    { id: "id-switch-2025", riderId: "season-2025-rider-41", riderName: "Rider-ID Switch", riderNumber: "7", seasonYear: 2025, eventDate: "2025-06-08", series: "SMX", division: "450", event: "H", round: 4, manufacturer: "Yamaha", riderRaceTeam: "Team ID Switch", place: 6 }
  ] }],
  [2024, { athletes: [{ id: "r5", name: "Multi-season Rider", number: "30", raceTeam: "Team Multi Season", manufacturer: "Yamaha" }], scores: [
    { id: "multi-2024", riderId: "r5", riderName: "Multi-season Rider", riderNumber: "30", seasonYear: 2024, eventDate: "2024-06-01", recordedAt: "2099-01-01", series: "SMX", division: "450", event: "F", round: 1, manufacturer: "Yamaha", riderRaceTeam: "Team Multi Season", place: 7 },
    { id: "id-switch-2024", riderId: "season-2024-rider-13", riderName: "Ríder ID Switch", riderNumber: "30", seasonYear: 2024, eventDate: "2024-06-08", series: "SMX", division: "450", event: "I", round: 4, manufacturer: "Yamaha", riderRaceTeam: "Team ID Switch", place: 7 }
  ] }]
]);
const history = context.__buildEntityHistory(seasons);
const corrected = history.teams.find(group => group.label === "Team Corrected");
const stale = history.teams.find(group => group.label === "Stale Profile Team");
const removed = history.teams.find(group => group.label === "Team Removed");
const profileOnly = history.teams.find(group => group.label === "Profile Only Team");
const fallback = history.teams.find(group => group.label === "Legacy Fallback Team");
assert.ok(corrected, "a corrected scoring-row team is represented in Team History");
assert.equal(corrected.entries.length, 1);
assert.equal(corrected.entries[0].name, "Rider One");
assert.equal(stale, undefined, "the current profile cannot overwrite a saved historical score attribution");
assert.equal(removed, undefined, "an explicitly cleared historical race-team attribution does not fall back to the rider profile");
assert.equal(profileOnly, undefined, "profile-only associations do not create Team History rows");
assert.ok(fallback, "legacy score rows with missing attribution fields still fall back to the rider profile");
const staleBrand = history.manufacturers.find(group => group.label === "Stale Brand");
const brandRemoved = history.manufacturers.find(group => group.label === "Brand Removed");
const onlyBrand = history.manufacturers.find(group => group.label === "Profile Only Brand");
const kawasaki = history.manufacturers.find(group => group.label === "Kawasaki");
assert.equal(staleBrand, undefined, "the saved scoring-row manufacturer wins over the current profile");
assert.equal(brandRemoved, undefined, "an explicitly empty historical manufacturer does not fall back to the profile");
assert.equal(onlyBrand, undefined, "profile-only manufacturers do not create manufacturer history rows");
assert.ok(kawasaki?.entries.some(entry => entry.name === "Rider One"));
const multiSeasonTeam = history.teams.find(group => group.label === "Team Multi Season");
assert.ok(multiSeasonTeam, "multi-season team attribution is grouped into one team history entry");
assert.equal(multiSeasonTeam.entries.length, 1, "each rider is represented once within a race team");
const multiSeasonEntry = multiSeasonTeam.entries[0];
assert.equal(multiSeasonEntry.latestNumberRecord.riderNumber, "16", "the plate comes from the most recent season recorded for that team");
assert.equal(multiSeasonEntry.latestNumberRecord.seasonYear, 2026, "historical import timestamps cannot overtake a newer season");
const teamRow = context.__teamHistoryRowModel(multiSeasonEntry, "", "");
assert.equal(teamRow.seasonLabel, "2024–2026", "the team-history season column is condensed into a year range");
assert.equal(teamRow.eventCount, 3, "recorded event counts are combined across the rider's team tenure");
const filteredTeamRow = context.__teamHistoryRowModel(multiSeasonEntry, "", "2025");
assert.equal(filteredTeamRow.seasonLabel, "2025", "season filters continue to restrict the displayed tenure");
assert.equal(filteredTeamRow.latestNumberRecord.riderNumber, "27", "a season filter displays that season's most recent team number plate");
assert.equal(filteredTeamRow.eventCount, 1);
const numberedTeamRiders = [
  { entry: { name: "Rider Ten", number: "10" }, model: { latestNumberRecord: { riderNumber: "10" } } },
  { entry: { name: "Rider One W", number: "1W" }, model: { latestNumberRecord: { riderNumber: "1W" } } },
  { entry: { name: "Rider Two", number: "2" }, model: { latestNumberRecord: { riderNumber: "2" } } },
  { entry: { name: "Rider Without Number", number: "" }, model: { latestNumberRecord: null } },
  { entry: { name: "Rider Seven", number: "7" }, model: { latestNumberRecord: { riderNumber: "7" } } }
].sort(context.__compareTeamHistoryRiders);
assert.deepEqual(numberedTeamRiders.map(item => item.entry.name), [
  "Rider One W", "Rider Two", "Rider Seven", "Rider Ten", "Rider Without Number"
], "Team History sorts riders by numeric plate value and places unnumbered riders last");
const filteredNumberedRiders = [
  { entry: { name: "Rider Thirty", number: "30" }, model: { latestNumberRecord: { riderNumber: "30" } } },
  { entry: { name: "Rider Twenty Seven", number: "27" }, model: { latestNumberRecord: { riderNumber: "27" } } }
].sort(context.__compareTeamHistoryRiders);
assert.deepEqual(filteredNumberedRiders.map(item => item.entry.name), ["Rider Twenty Seven", "Rider Thirty"], "season-filtered team plates are sorted using their filtered-season number");
assert.match(js, /Object\.prototype\.hasOwnProperty\.call\(record \|\| \{\}, "riderRaceTeam"\)/, "explicit historical team values are read from each score row");
assert.match(js, /entry\.latestNumberRecord = latestHistoryRecord/, "the newest number plate is tracked independently from the latest score row");
assert.match(js, /if \(kind === "teams"\) \{[\s\S]*?Each athlete is listed once\./, "Team History renders one row per rider with a season range");
assert.match(js, /\.sort\(compareTeamHistoryRiders\)/, "Team History sorts each roster by displayed number plate");
assert.doesNotMatch(js, /Season profile:|Profile only/, "Team History does not show unrequested profile-only decorations");
assert.match(js, /historyAssociationRecord\(/, "historical attribution is normalized before Team History groups score rows");

console.log("Archive team/manufacturer history UI, multi-season association logic and race-team display checks passed.");
