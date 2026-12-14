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
assert.match(js, /Race Team: \$\{esc\(athlete\.raceTeam/);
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
const end = js.indexOf("function entityHistoryConfig(kind)", start);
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
vm.runInContext(`${helperSource}\nglobalThis.__buildEntityHistory = buildEntityHistory;`, context);
const seasons = new Map([
  [2026, { keyUpdatedAt: { kaiserFantasyAthletes: 900, kaiserFantasyScores: 300 }, athletes: [
    { id: "r1", name: "Rider One", number: "7", primarySeries: "450", raceTeam: "Stale Profile Team", manufacturer: "Stale Brand" },
    { id: "r2", name: "Rider Two", number: "9", primarySeries: "250", raceTeam: "Team Removed", manufacturer: "Brand Removed" },
    { id: "r3", name: "Profile Only Rider", number: "31", primarySeries: "250", raceTeam: "Profile Only Team", manufacturer: "Profile Only Brand" },
    { id: "r4", name: "Legacy Rider", number: "12", primarySeries: "450", raceTeam: "Legacy Fallback Team", manufacturer: "Honda" }
  ], scores: [
    // This is how the main site's historical correction tool stores an overwrite.
    { id: "corrected", riderId: "r1", riderName: "Rider One", seasonYear: 2026, series: "SMX", division: "450", event: "A", round: 1, manufacturer: "Kawasaki", riderRaceTeam: "Team Corrected", place: 1 },
    // An explicit blank is a removal, not a missing value. It must not fall back to the profile.
    { id: "removed", riderId: "r2", riderName: "Rider Two", seasonYear: 2026, series: "SMX", division: "250", event: "B", round: 2, manufacturer: "", riderRaceTeam: "", raceTeam: "", place: 2 },
    // Legacy rows with no saved attribution fields still use profile data as a fallback.
    { id: "legacy", riderId: "r4", riderName: "Legacy Rider", seasonYear: 2026, series: "SMX", division: "450", event: "C", round: 3, place: 3 }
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
assert.match(js, /Object\.prototype\.hasOwnProperty\.call\(record \|\| \{\}, "riderRaceTeam"\)/, "explicit historical team values are read from each score row");
assert.doesNotMatch(js, /Season profile:|Profile only/, "Team History does not show unrequested profile-only decorations");
assert.match(js, /historyAssociationRecord\(/, "historical attribution is normalized before Team History groups score rows");

console.log("Archive team/manufacturer history UI, multi-season association logic and race-team display checks passed.");
