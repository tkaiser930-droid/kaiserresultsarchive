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
  raceResultTable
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

console.log("Archive Supercross points checks passed.");
