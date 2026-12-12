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
// Exercise the real historical association aggregator with records from multiple seasons.
const start = js.indexOf("const HISTORY_SERIES_ORDER =");
const end = js.indexOf("function entityHistoryConfig(kind)", start);
assert.ok(start >= 0 && end > start, "History aggregation functions must be present");
const helperSource = js.slice(start, end);
const context = {
  clean: value => String(value ?? "").trim(),
  norm: value => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, ""),
  asArray: value => Array.isArray(value) ? value : [],
  resolveScheduledEvent: () => null,
  brandKey: value => ({ GasGas: "GasGas", GASGAS: "GasGas" }[String(value || "")] || String(value || "")),
  athleteHistorySeriesKey: record => String(record.series || "").toLowerCase(),
  seriesForDivision: division => ({ "250": "SMX", "450": "SMX", "MXGP": "MXGP", "MX2": "MXGP", "MXON MXGP": "MXON", "MXON MX2": "MXON", F1: "F1", MotoGP: "MotoGP" }[String(division || "")] || String(division || "")),
  athleteNumberForClass: athlete => String(athlete.number || ""),
  Map, Set, Date, Number, String, Math
};
const enrichStart = js.indexOf("function enrichScore(record, database)");
const enrichEnd = js.indexOf("\nfunction groupScores(database)", enrichStart);
assert.ok(enrichStart >= 0 && enrichEnd > enrichStart, "the archive score enrichment helper must be present");
vm.createContext(context);
vm.runInContext(`${js.slice(enrichStart, enrichEnd)}\nglobalThis.__enrichScore = enrichScore;`, context);
context.enrichScore = context.__enrichScore;
vm.runInContext(`${helperSource}\nglobalThis.__buildEntityHistory = buildEntityHistory;`, context);

// A blank team value in a saved score is an explicit removal. It must not be
// repopulated from a stale athlete profile; older rows with no team field may
// still use the profile as a compatibility fallback.
const staleProfile = { athletes: [{ id: "removed-rider", name: "Removed Rider", raceTeam: "Old Team" }], schedule: [] };
assert.equal(context.__enrichScore({ riderId: "removed-rider", riderName: "Removed Rider", riderRaceTeam: "" }, staleProfile).riderRaceTeam, "");
assert.equal(context.__enrichScore({ riderId: "removed-rider", riderName: "Removed Rider" }, staleProfile).riderRaceTeam, "Old Team");
assert.equal(context.__enrichScore({ riderId: "removed-rider", riderName: "Removed Rider", raceTeam: "" }, staleProfile).riderRaceTeam, "");
const removedAssociationHistory = context.__buildEntityHistory(new Map([[2027, {
  athletes: [{ id: "removed-rider", name: "Removed Rider", primarySeries: "450", raceTeam: "", manufacturer: "Honda" }],
  scores: [{ id: "removed-score", riderId: "removed-rider", riderName: "Removed Rider", seasonYear: 2027, series: "SMX", division: "450", event: "Removal Test", round: 1, riderRaceTeam: "", manufacturer: "Honda" }]
}]]));
assert.equal(removedAssociationHistory.teams.length, 0, "an explicit race-team removal does not recreate a Team History association when the saved season profile is also cleared");
const seasons = new Map([
  [2025, { athletes: [{ id: "r1", name: "Rider One" }], scores: [
    { riderId: "r1", riderName: "Rider One", seasonYear: 2025, series: "SMX", division: "450", event: "A", round: 1, manufacturer: "Honda", riderRaceTeam: "Team Alpha", place: 1 },
    { riderId: "r1", riderName: "Rider One", seasonYear: 2025, series: "SMX", division: "450", event: "A", round: 1, scoringPhase: "Moto 2", manufacturer: "Honda", riderRaceTeam: "Team Alpha", place: 2 }
  ] }],
  [2026, { athletes: [
    { id: "r1", name: "Rider One", number: "7", primarySeries: "450", raceTeam: "Team Gamma", manufacturer: "Suzuki" },
    { id: "r3", name: "Profile Only Rider", number: "31", primarySeries: "250", raceTeam: "Team Delta", manufacturer: "Kawasaki" }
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
assert.ok(alpha && beta && gamma && delta, "Scoring snapshots and saved season-profile team associations should all be retained");
assert.deepEqual(Array.from(alpha.seasons), [2026, 2025]);
assert.equal(alpha.entries.length, 2);
assert.deepEqual(Array.from(alpha.entries.find(entry => entry.name === "Rider One").seasons), [2025]);
assert.deepEqual(Array.from(alpha.entries.find(entry => entry.name === "Rider One").history[0].associations), ["Honda"]);
assert.deepEqual(Array.from(beta.entries.find(entry => entry.name === "Rider One").associations), ["Yamaha"]);
const gammaRider = gamma.entries.find(entry => entry.name === "Rider One");
assert.ok(gammaRider, "The saved 2026 rider profile should be listed under the updated Team Gamma association");
assert.deepEqual(Array.from(gammaRider.history[0].profileAssociations), ["Suzuki"]);
assert.equal(gammaRider.history[0].eventCount, 0, "Profile-only association rows must not invent recorded events");
assert.ok(delta.entries.some(entry => entry.name === "Profile Only Rider"), "Riders with a saved team/manufacturer profile but no score row are still represented in history");
assert.match(js, /const periods = entries\.flatMap/);
assert.match(js, /<th>Season<\/th><th>Series<\/th><th>\$\{associationLabel\}/);
const honda = history.manufacturers.find(group => group.label === "Honda");
assert.ok(honda && honda.entries.some(entry => entry.name === "Rider One"));
assert.ok(history.manufacturers.some(group => group.label === "GasGas"));
const suzuki = history.manufacturers.find(group => group.label === "Suzuki");
const kawasaki = history.manufacturers.find(group => group.label === "Kawasaki");
assert.ok(suzuki?.entries.some(entry => entry.name === "Rider One"), "Updated saved rider manufacturer appears in Manufacturer History");
assert.ok(kawasaki?.entries.some(entry => entry.name === "Profile Only Rider"), "Profile-only manufacturer associations are included");
assert.match(js, /Season profile:/);

console.log("Archive team/manufacturer history UI, multi-season association logic and race-team display checks passed.");
