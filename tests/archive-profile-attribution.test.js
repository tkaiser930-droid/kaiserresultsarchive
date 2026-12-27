"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "archive.js"), "utf8");
const start = source.indexOf("function athleteProfileDisplayAttribution(");
const end = source.indexOf("async function loadAllSeasonsForProfile(", start);
assert.ok(start >= 0 && end > start, "athlete profile attribution helper must be present");
const helperSource = source.slice(start, end);

const context = {
  clean: value => String(value ?? "").trim(),
  norm: value => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, ""),
  findAthleteScore: (database, athlete) => (database?.scores || []).filter(record =>
    String(record.riderId || "") === String(athlete.id || "")
    || String(record.riderName || "").trim().toLowerCase() === String(athlete.name || "").trim().toLowerCase()
  ),
  Date,
  Number,
  Object,
  String
};
vm.createContext(context);
vm.runInContext(`${helperSource}\nglobalThis.resolveProfileAttribution = athleteProfileDisplayAttribution;`, context);

const sacha = {
  id: "9f5f8721-2164-400e-8e55-405a9509b1b5",
  name: "Sacha Coenen",
  primarySeries: "MX2",
  class: "MX2",
  manufacturer: "KTM",
  raceTeam: "Belgium",
  nationality: "BE"
};
const database = { scores: [
  { riderId: sacha.id, riderName: sacha.name, series: "MXGP", division: "MX2", eventType: "Grand Prix", eventDate: "2026-09-20", round: 19, manufacturer: "KTM", riderRaceTeam: "Red Bull KTM Factory Racing" },
  // MXON is a national-team event and must not replace regular race-team attribution.
  { riderId: sacha.id, riderName: sacha.name, series: "MXON", division: "MXON", eventType: "MXON", eventDate: "2026-10-04", round: 1, manufacturer: "KTM", riderRaceTeam: "Team Belgium" }
] };

const display = context.resolveProfileAttribution(sacha, database);
assert.equal(display.raceTeam, "Red Bull KTM Factory Racing", "profile should use the actual non-MXON race-team attribution, not the stale profile label");
assert.equal(display.manufacturer, "KTM", "manufacturer remains sourced from scored race history when available");
assert.equal(sacha.raceTeam, "Belgium", "display correction must not mutate the read-only source athlete data");

const explicitRemoval = context.resolveProfileAttribution({ ...sacha, raceTeam: "Old Team" }, { scores: [
  { riderId: sacha.id, riderName: sacha.name, series: "MXGP", eventType: "Grand Prix", eventDate: "2026-09-20", riderRaceTeam: "" }
] });
assert.equal(explicitRemoval.raceTeam, "", "an explicit blank on a non-MXON scored row remains an intentional team removal");

const noScoredAttribution = context.resolveProfileAttribution({ ...sacha, raceTeam: "Profile Team" }, { scores: [
  { riderId: sacha.id, riderName: sacha.name, series: "MXON", eventType: "MXON", riderRaceTeam: "Team Belgium" }
] });
assert.equal(noScoredAttribution.raceTeam, "Profile Team", "MXON-only history must not replace the athlete profile fallback");

assert.match(source, /const profileAthlete = athleteProfileDisplayAttribution\(athlete, currentDatabase\)/, "athlete profile header must use normalized scored attribution");
assert.match(source, /athleteProfileBrandBanner\(profileAthlete\)/, "profile banner must use the corrected race team");
console.log("Athlete profile race-team attribution ignores MXON national-team labels and preserves explicit removals.");
