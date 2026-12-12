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
assert.doesNotMatch(js, /<th>[^<]*points?[^<]*<\/th>/i);
assert.doesNotMatch(js, /<span>[^<]*points?[^<]*<\/span>/i);
assert.doesNotMatch(js, /<td[^>]*class="points"/i);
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
  [2025, { keyUpdatedAt: { kaiserFantasyAthletes: 200, kaiserFantasyScores: 300 }, athletes: [
    { id: "r1", name: "Rider One", number: "7", primarySeries: "450", raceTeam: "Team Gamma", manufacturer: "Suzuki" },
    { id: "r4", name: "Profile Only Rider", number: "31", primarySeries: "250", raceTeam: "Team Delta", manufacturer: "Kawasaki" }
  ], scores: [
    { riderId: "r1", riderName: "Rider One", seasonYear: 2025, series: "SMX", division: "450", event: "A", round: 1, manufacturer: "Honda", riderRaceTeam: "Team Alpha", place: 1 },
    { riderId: "r1", riderName: "Rider One", seasonYear: 2025, series: "SMX", division: "450", event: "A", round: 1, scoringPhase: "Moto 2", manufacturer: "Honda", riderRaceTeam: "Team Alpha", place: 2 }
  ] }],
  [2026, { keyUpdatedAt: { kaiserFantasyAthletes: 300, kaiserFantasyScores: 900 }, athletes: [
    { id: "r1", name: "Rider One", number: "7", primarySeries: "450", raceTeam: "", manufacturer: "" }
  ], scores: [
    { riderId: "r1", riderName: "Rider One", seasonYear: 2026, series: "MXGP", division: "MXGP", event: "B", round: 2, manufacturer: "Yamaha", riderRaceTeam: "Team Beta", place: 3 },
    { riderId: "r2", riderName: "Rider Two", seasonYear: 2026, series: "SMX", division: "250", event: "C", round: 3, manufacturer: "GasGas", riderRaceTeam: "Team Alpha", place: 4 }
  ] }]
]);
const history = context.__buildEntityHistory(seasons);
const alpha = history.teams.find(group => group.label === "Team Alpha");
const beta = history.teams.find(group => group.label === "Team Beta");
const gamma = history.teams.find(group => group.label === "Team Gamma");
const delta = history.teams.find(group => group.label === "Team Delta");
assert.ok(alpha && gamma, "Result rows remain represented under the season profile's effective team");
assert.equal(beta, undefined, "An explicitly cleared season-profile team removes the old team from Team History even when the scores collection timestamp is newer");
assert.equal(delta, undefined, "Profile-only associations do not create new Team History rows");
assert.deepEqual(Array.from(alpha.seasons), [2026]);
assert.equal(alpha.entries.length, 1);
assert.equal(alpha.entries[0].name, "Rider Two", "A rider with no saved team field keeps the historical result team");
assert.equal(gamma.entries.length, 1);
assert.equal(gamma.entries[0].name, "Rider One");
assert.deepEqual(Array.from(gamma.entries[0].history[0].associations), ["Suzuki"], "The season profile manufacturer replaces the stale result snapshot even when an unrelated score edit has a newer collection timestamp");
assert.equal(gamma.entries[0].history[0].eventCount, 1);
const honda = history.manufacturers.find(group => group.label === "Honda");
const yamaha = history.manufacturers.find(group => group.label === "Yamaha");
const suzuki = history.manufacturers.find(group => group.label === "Suzuki");
assert.equal(honda, undefined, "A saved season manufacturer overwrite replaces the old result manufacturer");
assert.equal(yamaha, undefined, "An explicitly cleared manufacturer removes the old manufacturer association");
assert.ok(suzuki?.entries.some(entry => entry.name === "Rider One"));
assert.match(js, /const periods = entries\.flatMap/);
assert.match(js, /<th>Season<\/th><th>Series<\/th><th>\$\{associationLabel\}/);
assert.doesNotMatch(js, /Season profile:|Profile only/, "Team History must not show unrequested profile-only decorations");
assert.match(js, /historyAssociationRecord\(/, "Season profile overrides are applied before Team History groups score rows");

console.log("Archive team/manufacturer history UI, multi-season association logic and race-team display checks passed.");
