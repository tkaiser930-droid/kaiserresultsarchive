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
  raceResultTable,
  historyRow,
  historyManufacturerCellHTML,
  athleteHistoryCurrentAttribution,
  groupScores,
  databaseScoresForYearDivision,
  fillSelect
};\n`;
class MockOption {
  constructor(text, value) { this.text = String(text); this.label = this.text; this.value = String(value); }
}
const context = vm.createContext({ console, Option: MockOption });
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
const joshAthleteHistoryRow = api.historyRow({ ...josh, seasonYear: 2023, event: "Los Angeles", round: 3, eventDate: "2023-09-23" }, { raceTeam: "Old Yamaha Team" });
assert.match(joshAthleteHistoryRow, /--historic-team-color:#FF6600/, "Athlete History uses the corrected KTM stripe instead of the stale Yamaha-blue snapshot");
assert.match(joshAthleteHistoryRow, /<span class="brand-label">KTM<\/span>/, "Athlete History displays the corrected manufacturer badge");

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
const removedHistoryRow = api.historyRow({ ...removedByPrimaryField, seasonYear: 2026, event: "Test GP", round: 1, eventDate: "2026-01-01" }, { raceTeam: "Team That Was Removed", manufacturer: "Honda" });
assert.match(removedHistoryRow, /<td>—<\/td>/, "Athlete History displays an explicitly removed race team as an em dash");
assert.doesNotMatch(removedHistoryRow, /Team That Was Removed/, "Athlete History does not resurrect a removed team from the current profile");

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

const directoryAthlete = { id: "josh", name: "Josh Hill", number: "751", class: "450", primarySeries: "SMX", manufacturer: "Yamaha", raceTeam: "Old Yamaha Team" };
const directoryDatabase = {
  schedule: [],
  athletes: [directoryAthlete],
  scores: [{
    id: "josh-corrected-latest", riderId: "josh", riderName: "Josh Hill", riderNumber: "751",
    manufacturer: "KTM", riderRaceTeam: "", series: "SMX", division: "450", event: "Latest Event",
    round: 5, eventDate: "2026-06-01", place: 8, riderManufacturerColorAtScoring: "#003399"
  }]
};
const athleteHistoryAttribution = api.athleteHistoryCurrentAttribution(directoryAthlete, "450", directoryDatabase);
assert.equal(athleteHistoryAttribution.manufacturer, "KTM", "Athlete History uses the latest class-specific corrected manufacturer");
assert.equal(athleteHistoryAttribution.riderRaceTeam, "", "Athlete History respects a removed latest race-team association");
const athleteHistoryBrandCell = api.historyManufacturerCellHTML(athleteHistoryAttribution);
assert.match(athleteHistoryBrandCell, /--historic-team-color:#FF6600/, "Athlete History directory uses KTM orange for the current class attribution");
assert.match(athleteHistoryBrandCell, /<span class="brand-label">KTM<\/span>/, "Athlete History directory labels the corrected manufacturer");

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


// Indexed season lookups preserve enrichment results while caching the work
// needed to render large championship/result tables.
const indexedSchedule = [{ id: "event-1", series: "SMX", round: 1, name: "Anaheim 1", date: "2026-01-10", eventType: "Supercross" }];
const indexedAthlete = { id: "rider-1", name: "Alex Rider", number: "17", manufacturer: "Yamaha", raceTeam: "Star Racing Yamaha" };
const indexedScore = { id: "score-1", riderId: "rider-1", riderName: "Alex Rider", series: "SMX", division: "250", round: 1, seasonYear: 2026, scoringPhase: "Main Event", place: 1 };
const indexedDatabase = { seasonYear: 2026, schedule: indexedSchedule, athletes: [indexedAthlete], scores: [indexedScore] };
const indexedEnriched = api.enrichScore(indexedScore, indexedDatabase);
assert.equal(indexedEnriched.event, "Anaheim 1", "indexed schedule lookup supplies a missing event name");
assert.equal(indexedEnriched.eventDate, "2026-01-10", "indexed schedule lookup supplies the event date");
assert.equal(indexedEnriched.manufacturer, "Yamaha", "indexed athlete lookup supplies profile details");
assert.strictEqual(api.enrichScore(indexedScore, indexedDatabase), indexedEnriched, "enriched score rows are memoized within a season");
assert.strictEqual(api.groupScores(indexedDatabase), api.groupScores(indexedDatabase), "grouped results are cached for repeated view renders");
assert.equal(api.databaseScoresForYearDivision(indexedDatabase, 2026, "250").length, 1, "championship calculations can retrieve just the selected season/class rows");

const sortedSelect = {
  options: [], value: "",
  replaceChildren() { this.options = []; this.value = ""; },
  add(option) { this.options.push(option); if (this.options.length === 1) this.value = option.value; }
};
api.fillSelect(sortedSelect, [
  { value: "yamaha", label: "Yamaha" },
  { value: "aprilia", label: "Aprilia" },
  { value: "honda", label: "Honda" }
], "All manufacturers");
assert.deepEqual(sortedSelect.options.slice(1).map(option => option.label), ["Aprilia", "Honda", "Yamaha"], "filter dropdowns default to alphabetical order");
api.fillSelect(sortedSelect, [
  { value: "2027", label: "2027" },
  { value: "2026", label: "2026" }
], "", "", false);
assert.deepEqual(sortedSelect.options.map(option => option.label), ["2027", "2026"], "season selectors retain newest-first chronological order");

console.log("Archive race-result manufacturer colors, explicit team removals and legacy attribution fallbacks passed.");
