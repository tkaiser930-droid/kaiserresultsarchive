"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
let client = fs.readFileSync(path.join(root, "archive.js"), "utf8");
client = client.replace(/\nbindEvents\(\);\s*initializeArchive\(\);\s*$/, "");
client += `\nglobalThis.__supercrossTests = {
  supercrossPointsForPlace,
  buildSupercrossChampionshipTotals,
  isSupercrossRaceGroup,
  sortSupercrossResults,
  raceResultTable,
  pointsForPlace,
  pointsRaceKind,
  isPointsRaceRecord,
  isPointsRaceGroup,
  buildRaceChampionshipTotals,
  sortChampionshipResults,
  pointsRacePointsForRecord
};\n`;
const context = vm.createContext({ console });
vm.runInContext(client, context, { filename: "archive.js" });
const api = context.__supercrossTests;

const placeSchedule = [25, 22, 20, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
for (let place = 1; place <= 22; place++) {
  assert.equal(api.supercrossPointsForPlace(place), placeSchedule[place - 1], `${place}th place scoring`);
}
assert.equal(api.supercrossPointsForPlace(0), null);
assert.equal(api.supercrossPointsForPlace(23), null);

const score = (riderName, round, place, extras = {}) => ({
  riderName,
  seasonYear: 2026,
  series: "SMX",
  division: "250",
  eventType: "Supercross",
  scoringPhase: "Main Event",
  event: `Round ${round}`,
  round,
  eventDate: `2026-01-${String(round + 3).padStart(2, "0")}`,
  place,
  ...extras
});
const database = {
  seasonYear: 2026,
  athletes: [],
  schedule: [],
  scores: [
    score("Rider A", 1, 1),
    score("Rider A", 2, 3),
    score("Rider A", 3, 10),
    score("Rider B", 1, 2),
    score("Rider B", 2, 1),
    score("Rider B", 3, 22),
    score("Rider C", 1, 22),
    score("Rider C", 2, 21),
    score("Rider C", 3, 22),
    // These must not affect the 250 Supercross championship totals.
    score("Rider A", 4, 1),
    score("Rider A", 1, 1, { division: "450" }),
    score("Rider A", 1, 1, { seasonYear: 2025 }),
    score("Rider A", 3, 1, { eventType: "Motocross" }),
    score("Rider A", 3, 1, { scoringPhase: "Heat 1" }),
    score("Rider A", 3, 1, { scoringPhase: "Qualifying" })
  ]
};
const selectedGroup = {
  year: 2026,
  series: "SMX",
  division: "250",
  eventType: "Supercross",
  scoringPhase: "Main Event",
  round: 3,
  eventDate: "2026-01-06",
  records: [score("Rider A", 3, 10), score("Rider B", 3, 22), score("Rider C", 3, 22)]
};

assert.equal(api.isSupercrossRaceGroup(selectedGroup), true);
const totals = api.buildSupercrossChampionshipTotals(database, selectedGroup);
assert.equal(totals.get("ridera"), 57, "Rider A includes rounds 1–3: 25 + 20 + 12");
assert.equal(totals.get("riderb"), 47, "Rider B includes round 3, where 22nd earns zero");
assert.equal(totals.get("riderc"), 1, "22nd place scores zero and 21st place scores one");


// When a result stores regional tags, East and West riders retain separate
// championship totals even when their showdown classification shares a class.
const regionalDatabase = {
  seasonYear: 2026, athletes: [], schedule: [], scores: [
    score("East Rider", 1, 1, { divisionRegion: "East" }),
    score("East Rider", 2, 2, { divisionRegion: "East" }),
    score("West Rider", 1, 3, { divisionRegion: "West" }),
    score("West Rider", 2, 1, { divisionRegion: "West" }),
    score("East Rider", 3, 22, { divisionRegion: "East" }),
    score("West Rider", 3, 22, { divisionRegion: "West" })
  ]
};
const regionalGroup = {
  ...selectedGroup,
  records: [
    score("East Rider", 3, 22, { divisionRegion: "East" }),
    score("West Rider", 3, 22, { divisionRegion: "West" })
  ]
};
const regionalTotals = api.buildSupercrossChampionshipTotals(regionalDatabase, regionalGroup);
assert.equal(regionalTotals.get("eastrider"), 47);
assert.equal(regionalTotals.get("westrider"), 45);

const noPointsGroup = { ...selectedGroup, eventType: "Motocross" };
assert.equal(api.buildSupercrossChampionshipTotals(database, noPointsGroup), null);
assert.equal(api.buildSupercrossChampionshipTotals(database, { ...selectedGroup, year: 2027 }), null);

const html = api.raceResultTable(selectedGroup.records, null, 2026, totals);
assert.match(html, /<th>Points Scored<\/th><th>Championship Points<\/th>/);
assert.match(html, /<td class="archive-supercross-points-cell">12<\/td><td class="archive-supercross-points-cell archive-supercross-championship-points">57<\/td>/);
assert.doesNotMatch(api.raceResultTable(selectedGroup.records, null, 2026), /Championship Points/);



// The Race Results page can switch between current-round finish order and
// accumulated championship order without changing the source records.
const sortingRecords = [
  score("Rider C", 3, 1),
  score("Rider B", 3, 3),
  score("Rider A", 3, 2)
];
const sortingTotals = vm.runInContext('new Map([["ridera", 60], ["riderb", 45], ["riderc", 40]])', context);
assert.deepEqual(
  api.sortSupercrossResults(sortingRecords, "race", sortingTotals).map(record => record.riderName),
  ["Rider C", "Rider A", "Rider B"],
  "Race Result sort uses the selected round finishing position"
);
assert.deepEqual(
  api.sortSupercrossResults(sortingRecords, "championship", sortingTotals).map(record => record.riderName),
  ["Rider A", "Rider B", "Rider C"],
  "Championship Points sort puts the highest cumulative total first"
);
assert.deepEqual(
  api.sortSupercrossResults(sortingRecords, "championship", vm.runInContext('new Map([["ridera", 50], ["riderb", 50], ["riderc", 20]])', context)).map(record => record.riderName),
  ["Rider A", "Rider B", "Rider C"],
  "Championship ties are broken by current-round race position"
);
assert.deepEqual(
  sortingRecords.map(record => record.riderName),
  ["Rider C", "Rider B", "Rider A"],
  "Sorting leaves the original source array untouched"
);



// Motocross awards the same schedule independently for Moto 1 and Moto 2.
const mxScore = (riderName, round, phase, place, extras = {}) => ({
  riderName, seasonYear: 2026, series: "SMX", division: "450",
  eventType: "Motocross", scoringPhase: phase,
  event: `National ${round}`, round,
  eventDate: `2026-05-${String(round + 1).padStart(2, "0")}`,
  place, ...extras
});
const motocrossDatabase = {
  seasonYear: 2026, athletes: [], schedule: [], scores: [
    mxScore("Moto Rider A", 1, "Moto 1", 1),
    mxScore("Moto Rider A", 1, "Moto 2", 3),
    mxScore("Moto Rider A", 2, "Moto 1", 5),
    mxScore("Moto Rider A", 2, "Moto 2", 2),
    mxScore("Moto Rider B", 1, "Moto 1", 2),
    mxScore("Moto Rider B", 1, "Moto 2", 1),
    mxScore("Moto Rider B", 2, "Moto 1", 1),
    mxScore("Moto Rider B", 2, "Moto 2", 1),
    mxScore("Moto Rider A", 3, "Moto 1", 1), // Later round must not count yet.
    mxScore("Moto Rider A", 2, "Qualifying", 1), // Qualifying is not championship scoring.
    mxScore("Moto Rider A", 1, "Moto 1", 1, { eventType: "Supercross" })
  ]
};
const selectedMoto1 = {
  year: 2026, series: "SMX", division: "450", eventType: "Motocross",
  scoringPhase: "Moto 1", round: 2, eventDate: "2026-05-03",
  records: [mxScore("Moto Rider A", 2, "Moto 1", 5), mxScore("Moto Rider B", 2, "Moto 1", 1)]
};
assert.equal(api.pointsRaceKind("Motocross"), "motocross");
assert.equal(api.isPointsRaceGroup(selectedMoto1), true);
const moto1Totals = api.buildRaceChampionshipTotals(motocrossDatabase, selectedMoto1);
assert.equal(moto1Totals.get("motoridera"), 87, "Moto 1 total includes the earlier Supercross result plus both prior motos and current Moto 1 (25 + 25 + 20 + 17)");
assert.equal(moto1Totals.get("motoriderb"), 72, "Moto 1 totals include only prior-round motos and the current Moto 1");
const selectedMoto2 = { ...selectedMoto1, scoringPhase: "Moto 2", records: [mxScore("Moto Rider A", 2, "Moto 2", 2), mxScore("Moto Rider B", 2, "Moto 2", 1)] };
const moto2Totals = api.buildRaceChampionshipTotals(motocrossDatabase, selectedMoto2);
assert.equal(moto2Totals.get("motoridera"), 109, "Moto 2 totals add the earlier Supercross result and both current-round motos");
assert.equal(moto2Totals.get("motoriderb"), 97, "Moto 2 totals add both current-round motos");
const motoTable = api.raceResultTable(selectedMoto2.records, null, 2026, moto2Totals, "motocross");
assert.match(motoTable, /<th>Points Scored<\/th><th>Championship Points<\/th>/);
assert.match(motoTable, /<td class="archive-supercross-points-cell">22<\/td>/, "the selected Moto 2 uses the same place-points schedule");
assert.doesNotMatch(api.raceResultTable(selectedMoto2.records, null, 2026), /Championship Points/, "athlete-history result tables remain unchanged");

// SMX playoff rounds 30 and 31 double and triple the standard position award.
const smxScore = (riderName, round, place, extras = {}) => ({
  riderName, seasonYear: 2026, series: "SMX", division: "250",
  eventType: "SMX", scoringPhase: "Main Event", event: `SMX Round ${round}`,
  round, eventDate: `2026-09-${String(round - 20).padStart(2, "0")}`, place, ...extras
});
const smxDatabase = {
  seasonYear: 2026, athletes: [], schedule: [], scores: [
    { ...smxScore("Playoff Rider A", 1, 1), eventType: "Supercross", scoringPhase: "Main Event" },
    { ...smxScore("Playoff Rider A", 28, 1), eventType: "Motocross", scoringPhase: "Moto 1" },
    { ...smxScore("Playoff Rider A", 28, 2), eventType: "Motocross", scoringPhase: "Moto 2" },
    smxScore("Playoff Rider A", 29, 1),
    smxScore("Playoff Rider A", 30, 2),
    smxScore("Playoff Rider A", 31, 3),
    smxScore("Playoff Rider A", 32, 1), // Later session must not count.
    smxScore("Playoff Rider B", 29, 2),
    smxScore("Playoff Rider B", 30, 1),
    smxScore("Playoff Rider B", 31, 2)
  ]
};
const selectedSmx30 = {
  year: 2026, series: "SMX", division: "250", eventType: "SMX",
  scoringPhase: "Main Event", round: 30, eventDate: "2026-09-10",
  records: [smxScore("Playoff Rider A", 30, 2), smxScore("Playoff Rider B", 30, 1)]
};
assert.equal(api.pointsRaceKind("SMX"), "smx");
assert.equal(api.isPointsRaceGroup(selectedSmx30), true);
const smx30Totals = api.buildRaceChampionshipTotals(smxDatabase, selectedSmx30);
assert.equal(api.pointsRacePointsForRecord(selectedSmx30.records[0], "smx"), 44, "SMX round 30 doubles 22 points for second place");
assert.equal(smx30Totals.get("playoffridera"), 141, "SMX championship total carries forward Supercross, both Motocross motos and round-30 double points");
const selectedSmx31 = {
  ...selectedSmx30, round: 31, eventDate: "2026-09-11",
  records: [smxScore("Playoff Rider A", 31, 3), smxScore("Playoff Rider B", 31, 2)]
};
const smx31Totals = api.buildRaceChampionshipTotals(smxDatabase, selectedSmx31);
assert.equal(api.pointsRacePointsForRecord(selectedSmx31.records[0], "smx"), 60, "SMX round 31 triples 20 points for third place");
assert.equal(smx31Totals.get("playoffridera"), 201, "SMX championship total carries forward earlier disciplines, round-30 double points and round-31 triple points");
const smxTable = api.raceResultTable(selectedSmx31.records, null, 2026, smx31Totals, "smx");
assert.match(smxTable, /<td class="archive-supercross-points-cell">60<\/td>/);
assert.match(smxTable, /<td class="archive-supercross-points-cell archive-supercross-championship-points">201<\/td>/);

assert.equal(api.isPointsRaceGroup({ ...selectedMoto1, year: 2023 }), false, "points display is limited to 2024–2026");
assert.equal(api.isPointsRaceRecord({ ...mxScore("Out of range", 1, "Moto 1", 1), seasonYear: 2027 }), false);
assert.deepEqual(
  api.sortChampionshipResults(selectedSmx31.records, "championship", vm.runInContext('new Map([["playoffridera", 201], ["playoffriderb", 250]])', context)).map(record => record.riderName),
  ["Playoff Rider B", "Playoff Rider A"],
  "Championship Points sorting also works for Motocross and SMX"
);

console.log("Archive 2024–2026 Supercross, Motocross and SMX championship-points checks passed.");
