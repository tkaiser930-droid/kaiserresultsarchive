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
  brandKey: value => ({ GasGas: "GasGas", GASGAS: "GasGas" }[String(value || "")] || String(value || "")),
  athleteHistorySeriesKey: record => String(record.series || "").toLowerCase(),
  enrichScore: (record, database) => {
    const athlete = (database.athletes || []).find(item => String(item.id) === String(record.riderId)) || {};
    return { ...record, riderName: record.riderName || athlete.name || "Unknown athlete", manufacturer: record.manufacturer || athlete.manufacturer || "", riderRaceTeam: record.riderRaceTeam || athlete.raceTeam || "" };
  },
  Map, Set, Date, Number, String, Math
};
vm.createContext(context);
vm.runInContext(`${helperSource}\nglobalThis.__buildEntityHistory = buildEntityHistory;`, context);
const seasons = new Map([
  [2025, { athletes: [{ id: "r1", name: "Rider One" }], scores: [
    { riderId: "r1", riderName: "Rider One", seasonYear: 2025, series: "SMX", division: "450", event: "A", round: 1, manufacturer: "Honda", riderRaceTeam: "Team Alpha", place: 1 },
    { riderId: "r1", riderName: "Rider One", seasonYear: 2025, series: "SMX", division: "450", event: "A", round: 1, scoringPhase: "Moto 2", manufacturer: "Honda", riderRaceTeam: "Team Alpha", place: 2 }
  ] }],
  [2026, { athletes: [{ id: "r1", name: "Rider One" }], scores: [
    { riderId: "r1", riderName: "Rider One", seasonYear: 2026, series: "MXGP", division: "MXGP", event: "B", round: 2, manufacturer: "Yamaha", riderRaceTeam: "Team Beta", place: 3 },
    { riderId: "r2", riderName: "Rider Two", seasonYear: 2026, series: "SMX", division: "250", event: "C", round: 3, manufacturer: "GasGas", riderRaceTeam: "Team Alpha", place: 4 }
  ] }]
]);
const history = context.__buildEntityHistory(seasons);
const alpha = history.teams.find(group => group.label === "Team Alpha");
const beta = history.teams.find(group => group.label === "Team Beta");
assert.ok(alpha && beta, "Each historical team association should be retained");
assert.deepEqual(Array.from(alpha.seasons), [2026, 2025]);
assert.equal(alpha.entries.length, 2);
assert.deepEqual(Array.from(alpha.entries.find(entry => entry.name === "Rider One").seasons), [2025]);
assert.deepEqual(Array.from(alpha.entries.find(entry => entry.name === "Rider One").history[0].associations), ["Honda"]);
assert.deepEqual(Array.from(beta.entries.find(entry => entry.name === "Rider One").associations), ["Yamaha"]);
assert.match(js, /const periods = entries\.flatMap/);
assert.match(js, /<th>Season<\/th><th>Series<\/th><th>\$\{associationLabel\}/);
const honda = history.manufacturers.find(group => group.label === "Honda");
assert.ok(honda && honda.entries.some(entry => entry.name === "Rider One"));
assert.ok(history.manufacturers.some(group => group.label === "GasGas"));

console.log("Archive team/manufacturer history UI, multi-season association logic and race-team display checks passed.");
