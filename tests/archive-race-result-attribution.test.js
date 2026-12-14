"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
let client = fs.readFileSync(path.join(root, "archive.js"), "utf8");
client = client.replace(/\nbindEvents\(\);\s*initializeArchive\(\);\s*$/, "");
client += `\nglobalThis.__raceResultAttributionTests = {
  enrichScore,
  teamColor,
  raceResultTable
};\n`;
const context = vm.createContext({ console });
vm.runInContext(client, context, { filename: "archive.js" });
const api = context.__raceResultAttributionTests;

const database = {
  schedule: [],
  athletes: [
    { id: "josh", name: "Josh Hill", number: "751", manufacturer: "KTM", raceTeam: "Team Tedder Monster Energy Mountain Motorsports" },
    { id: "removed", name: "Removed Team Rider", number: "10", manufacturer: "Honda", raceTeam: "Team That Was Removed" },
    { id: "legacy", name: "Legacy Team Rider", number: "11", manufacturer: "Yamaha", raceTeam: "Legacy Team" }
  ]
};

// A corrected manufacturer must drive the manufacturer stripe even if the
// scoring row still contains the old manufacturer's saved color snapshot.
const josh = api.enrichScore({
  id: "josh-result",
  riderId: "josh",
  riderName: "Josh Hill",
  riderNumber: "751",
  manufacturer: "KTM",
  riderRaceTeam: "Team Tedder Monster Energy Mountain Motorsports",
  riderTeamColorAtScoring: "#003399",
  riderManufacturerColorAtScoring: "#003399",
  series: "SMX",
  division: "450",
  eventType: "SMX",
  place: 15
}, database);
assert.equal(api.teamColor(josh), "#FF6600", "a corrected KTM manufacturer uses KTM orange instead of a stale Yamaha-blue snapshot");
const joshTable = api.raceResultTable([josh]);
assert.match(joshTable, /--historic-team-color:#FF6600/, "the rendered race-result stripe uses the corrected manufacturer color");
assert.match(joshTable, /<span class="brand-label">KTM<\/span>/, "the manufacturer badge continues to show the corrected manufacturer");

// An explicitly empty current or legacy score-row team value is a removal.
// It must not fall back to the other alias or to the rider's current profile.
const removedByPrimaryField = api.enrichScore({
  id: "removed-primary",
  riderId: "removed",
  riderName: "Removed Team Rider",
  manufacturer: "Honda",
  riderRaceTeam: "",
  raceTeam: "Team That Was Removed",
  series: "MotoGP",
  division: "MotoGP",
  eventType: "Race",
  riderTeamColorAtScoring: "#003399",
  place: 4
}, database);
assert.equal(removedByPrimaryField.riderRaceTeam, "", "an explicitly cleared riderRaceTeam is retained as empty");
assert.equal(api.teamColor(removedByPrimaryField), "#E60012", "a removed MotoGP team falls back to the current Honda manufacturer color, not the old team stripe");
const removedTable = api.raceResultTable([removedByPrimaryField]);
assert.match(removedTable, /<td>—<\/td>/, "a removed race team displays as an em dash in the results table");
assert.doesNotMatch(removedTable, /Team That Was Removed/, "a removed race team is not resurrected in the results table");

const removedByLegacyField = api.enrichScore({
  id: "removed-legacy",
  riderId: "removed",
  riderName: "Removed Team Rider",
  manufacturer: "Honda",
  raceTeam: "",
  series: "SMX",
  division: "450",
  eventType: "SMX",
  place: 5
}, database);
assert.equal(removedByLegacyField.riderRaceTeam, "", "an explicitly cleared legacy raceTeam is retained as empty");

// Legacy rows with no saved attribution keys still use the rider profile as
// a compatibility fallback, and configured F1/MotoGP team colors stay intact.
const legacy = api.enrichScore({
  id: "legacy-result",
  riderId: "legacy",
  riderName: "Legacy Team Rider",
  manufacturer: "Yamaha",
  series: "MotoGP",
  division: "MotoGP",
  eventType: "Race",
  place: 8
}, database);
assert.equal(legacy.riderRaceTeam, "Legacy Team", "legacy results without a stored team still use the profile fallback");

const mercedes = api.enrichScore({
  riderName: "Driver",
  manufacturer: "Mercedes",
  riderRaceTeam: "Mercedes AMG Petronas",
  riderTeamColorAtScoring: "#003399",
  series: "F1",
  division: "F1",
  eventType: "Race",
  place: 1
}, { schedule: [], athletes: [] });
assert.equal(api.teamColor(mercedes), "#003399", "F1/MotoGP team-color series preserve their saved scoring-time team color");

const unknownHistoricalTeam = api.enrichScore({
  riderName: "Historic Driver",
  manufacturer: "Unknown Manufacturer",
  riderRaceTeam: "Unmapped Historic Team",
  riderTeamColorAtScoring: "#123456",
  series: "F1",
  division: "F1",
  eventType: "Race",
  place: 1
}, { schedule: [], athletes: [] });
assert.equal(api.teamColor(unknownHistoricalTeam), "#123456", "unknown historical teams retain their saved color when no mapping exists");

console.log("Archive race-result manufacturer colors, explicit team removals and legacy attribution fallbacks passed.");
