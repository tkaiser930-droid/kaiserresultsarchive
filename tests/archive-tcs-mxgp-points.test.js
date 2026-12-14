"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
let client = fs.readFileSync(path.join(root, "archive.js"), "utf8");
client = client.replace(/\nbindEvents\(\);\s*initializeArchive\(\);\s*$/, "");
client += `\nglobalThis.__tcsMxgpTests = {
  pointsForRacePlace,
  pointsScheduleForSeason,
  pointsRaceKind,
  isPointsRaceRecord,
  isPointsRaceGroup,
  pointsRacePointsForRecord,
  pointsRaceSessionKey,
  pointsRaceRecordIsThroughSelectedSession,
  buildRaceChampionshipTotals,
  sortChampionshipResults,
  raceResultTable
};\n`;
const context = vm.createContext({ console });
vm.runInContext(client, context, { filename: "archive.js" });
const api = context.__tcsMxgpTests;

const expected = [25, 22, 20, 18, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
for (let place = 1; place <= 20; place++) {
  assert.equal(api.pointsForRacePlace(place, 2026, "tripleCrownSeries"), expected[place - 1], `Triple Crown Series ${place}th place`);
  assert.equal(api.pointsForRacePlace(place, 2024, "mxgp"), expected[place - 1], `MXGP ${place}th place`);
  assert.equal(api.pointsForRacePlace(place, 2018, "mxgp"), expected[place - 1], `historical MXGP ${place}th place`);
}
assert.equal(api.pointsForRacePlace(21, 2026, "tripleCrownSeries"), null, "Triple Crown scoring stops at 20th");
assert.equal(api.pointsForRacePlace(21, 2024, "mxgp"), null, "MXGP moto scoring stops at 20th");

assert.equal(api.pointsRaceKind({ series: "Triple Crown Series", division: "CAN250", eventType: "Race", scoringPhase: "Moto 1" }), "tripleCrownSeries");
assert.equal(api.pointsRaceKind({ series: "TCS", division: "CAN450", eventType: "Triple Crown Series", scoringPhase: "Race 2" }), "tripleCrownSeries");
assert.equal(api.pointsRaceKind({ series: "MXGP", division: "MXGP", eventType: "MXGP", scoringPhase: "Moto 1" }), "mxgp");
assert.equal(api.pointsRaceKind({ series: "MXGP", division: "MX2", eventType: "Race", scoringPhase: "Moto 2" }), "mxgp");
assert.equal(api.pointsRaceKind({ series: "MXGP", division: "MXGP", eventType: "MXGP", scoringPhase: "Qualifying Race" }), "mxgpQualifyingRace");
assert.equal(api.pointsRaceKind({ series: "MXGP", division: "MX2", eventType: "Qualifying Race", scoringPhase: "Qualifying Race" }), "mxgpQualifyingRace");
assert.equal(api.pointsRaceKind({ series: "MXON", division: "MXON MXGP", eventType: "MXGP", scoringPhase: "Qualifying Race" }), "", "MXON results must not inherit MXGP championship scoring");
for (let place = 1; place <= 10; place++) {
  assert.equal(api.pointsForRacePlace(place, 2023, "mxgpQualifyingRace"), 11 - place, `MXGP qualifying race ${place}th place`);
  assert.equal(api.pointsForRacePlace(place, 2022, "mxgpQualifyingRace"), null, "MXGP qualifying race points begin in 2023");
}
assert.equal(api.pointsForRacePlace(11, 2025, "mxgpQualifyingRace"), null, "MXGP qualifying race scoring stops after 10th");

const tcsScore = (riderName, round, phase, place, extras = {}) => ({
  riderName,
  seasonYear: 2026,
  series: "Triple Crown Series",
  division: "CAN250",
  eventType: "Race",
  scoringPhase: phase,
  event: `TCS Round ${round}`,
  round,
  eventDate: `2026-04-${String(round + 1).padStart(2, "0")}`,
  place,
  ...extras
});
const tcsDatabase = {
  seasonYear: 2026,
  athletes: [],
  schedule: [],
  scores: [
    tcsScore("TCS Rider A", 1, "Moto 1", 1),
    tcsScore("TCS Rider A", 1, "Moto 2", 2),
    tcsScore("TCS Rider A", 2, "Moto 1", 3),
    tcsScore("TCS Rider A", 2, "Moto 2", 4),
    tcsScore("TCS Rider B", 1, "Moto 1", 2),
    tcsScore("TCS Rider B", 1, "Moto 2", 1),
    tcsScore("TCS Rider B", 2, "Moto 1", 1),
    tcsScore("TCS Rider B", 2, "Moto 2", 3),
    tcsScore("TCS Rider A", 3, "Moto 1", 1) // Future round must not count.
  ]
};
const selectedTcsMoto1 = {
  year: 2026,
  series: "Triple Crown Series",
  division: "CAN250",
  eventType: "Race",
  scoringPhase: "Moto 1",
  round: 2,
  eventDate: "2026-04-03",
  records: [tcsScore("TCS Rider A", 2, "Moto 1", 3), tcsScore("TCS Rider B", 2, "Moto 1", 1)]
};
assert.equal(api.isPointsRaceGroup(selectedTcsMoto1), true);
assert.equal(api.isPointsRaceRecord(tcsScore("TCS Rider A", 1, "Moto 1", 1)), true);
assert.equal(api.isPointsRaceRecord(tcsScore("TCS Rider A", 1, "Moto 2", 1)), true);
assert.equal(api.isPointsRaceRecord(tcsScore("TCS Qualifier", 1, "Qualifying Race", 1)), false, "MX qualifying races are not points-scored motos");
assert.equal(api.isPointsRaceGroup({ ...selectedTcsMoto1, scoringPhase: "Overall" }), false, "only individual motos are scored");
const tcsMoto1Totals = api.buildRaceChampionshipTotals(tcsDatabase, selectedTcsMoto1);
assert.equal(tcsMoto1Totals.get("tc ridera"), undefined);
assert.equal(tcsMoto1Totals.get("tcsridera"), 67, "TCS Moto 1 totals include prior-round Moto 1 + Moto 2 and current Moto 1 (25 + 22 + 20)");
assert.equal(tcsMoto1Totals.get("tcsriderb"), 72, "TCS Moto 1 totals include prior-round Moto 1 + Moto 2 and current Moto 1 (22 + 25 + 25)");
const selectedTcsMoto2 = {
  ...selectedTcsMoto1,
  scoringPhase: "Moto 2",
  records: [tcsScore("TCS Rider A", 2, "Moto 2", 4), tcsScore("TCS Rider B", 2, "Moto 2", 3)]
};
const tcsMoto2Totals = api.buildRaceChampionshipTotals(tcsDatabase, selectedTcsMoto2);
assert.equal(tcsMoto2Totals.get("tcsridera"), 85, "TCS Moto 2 total also includes the current round's Moto 1");
assert.equal(tcsMoto2Totals.get("tcsriderb"), 92, "TCS Moto 2 total also includes the current round's Moto 1");
assert.equal(api.pointsRaceSessionKey(tcsScore("TCS Rider A", 1, "Race 1", 1), "tripleCrownSeries"), api.pointsRaceSessionKey(tcsScore("TCS Rider A", 1, "Moto 1", 1), "tripleCrownSeries"), "Race 1 and Moto 1 aliases resolve to the same scoring session");
const tcsTable = api.raceResultTable(selectedTcsMoto2.records, null, 2026, tcsMoto2Totals, "tripleCrownSeries");
assert.match(tcsTable, /<th>Points Scored<\/th><th>Championship Points<\/th>/);
assert.match(tcsTable, /<td class="archive-supercross-points-cell">18<\/td>/, "TCS Moto 2 points use the 25–1 per-moto schedule");
assert.match(tcsTable, /<td class="archive-supercross-points-cell archive-supercross-championship-points">85<\/td>/);

const mxgpScore = (riderName, round, phase, place, division = "MXGP", extras = {}) => ({
  riderName,
  seasonYear: 2025,
  series: "MXGP",
  division,
  eventType: "MXGP",
  scoringPhase: phase,
  event: `MXGP Round ${round}`,
  round,
  eventDate: `2025-05-${String(round + 1).padStart(2, "0")}`,
  place,
  ...extras
});
const mxgpDatabase = {
  seasonYear: 2025,
  athletes: [],
  schedule: [],
  scores: [
    mxgpScore("MXGP Rider A", 1, "Moto 1", 1),
    mxgpScore("MXGP Rider A", 1, "Moto 2", 5),
    mxgpScore("MXGP Rider A", 1, "Qualifying Race", 1),
    mxgpScore("MXGP Rider A", 2, "Qualifying Race", 2),
    mxgpScore("MXGP Rider A", 2, "Moto 1", 10),
    mxgpScore("MXGP Rider A", 2, "Moto 2", 20),
    mxgpScore("MXGP Rider A", 3, "Moto 1", 1), // Future round must not count.
    mxgpScore("MXGP Rider A", 1, "Moto 1", 1, "MX2") // Different class must not count.
  ]
};
const selectedMxgpMoto1 = {
  year: 2025,
  series: "MXGP",
  division: "MXGP",
  eventType: "MXGP",
  scoringPhase: "Moto 1",
  round: 2,
  eventDate: "2025-05-03",
  records: [mxgpScore("MXGP Rider A", 2, "Moto 1", 10)]
};
const mxgpMoto1Totals = api.buildRaceChampionshipTotals(mxgpDatabase, selectedMxgpMoto1);
assert.equal(mxgpMoto1Totals.get("mxgpridera"), 71, "MXGP Moto 1 total includes prior-round qualifying race + two motos and current-round qualifying race + Moto 1 (10 + 25 + 16 + 9 + 11)");
const selectedMxgpMoto2 = { ...selectedMxgpMoto1, scoringPhase: "Moto 2", records: [mxgpScore("MXGP Rider A", 2, "Moto 2", 20)] };
const mxgpMoto2Totals = api.buildRaceChampionshipTotals(mxgpDatabase, selectedMxgpMoto2);
assert.equal(mxgpMoto2Totals.get("mxgpridera"), 72, "MXGP Moto 2 includes qualifying race, Moto 1 and awards 1 point for 20th");
const selectedMxgpQualifying = { ...selectedMxgpMoto1, eventType: "Qualifying Race", scoringPhase: "Qualifying Race", records: [mxgpScore("MXGP Rider A", 2, "Qualifying Race", 2)] };
assert.equal(api.isPointsRaceGroup(selectedMxgpQualifying), true, "MXGP qualifying race is a scored session from 2023 onward");
assert.equal(api.isPointsRaceRecord(mxgpScore("MXGP Rider A", 1, "Qualifying Race", 1)), true, "MXGP qualifying race records score from 2023 onward");
const mxgpQualifyingTotals = api.buildRaceChampionshipTotals(mxgpDatabase, selectedMxgpQualifying);
assert.equal(mxgpQualifyingTotals.get("mxgpridera"), 60, "selected qualifying race total includes prior round's qualifying race and both motos, then current qualifying race only");
assert.equal(api.pointsRacePointsForRecord(mxgpScore("Outside top 10", 1, "Qualifying Race", 11)), null);
assert.equal(api.pointsRacePointsForRecord({ ...mxgpScore("2023 qualifier", 1, "Qualifying Race", 1), seasonYear: 2023 }), 10, "MXGP qualifying race scoring is active in 2023");
assert.equal(api.isPointsRaceRecord({ ...mxgpScore("2023 qualifier", 1, "Qualifying Race", 1), seasonYear: 2023 }), true, "2023 MXGP qualifying race is a scored record");
assert.equal(api.pointsRacePointsForRecord({ ...mxgpScore("Historical qualifier", 1, "Qualifying Race", 1), seasonYear: 2022 }), null, "MXGP qualifying race is not scored before 2023");
assert.equal(api.isPointsRaceRecord({ ...mxgpScore("Historical qualifier", 1, "Qualifying Race", 1), seasonYear: 2022 }), false, "pre-2023 MXGP qualifying races are excluded from scoring");
assert.equal(api.isPointsRaceRecord({ ...mxgpScore("MXON qualifier", 1, "Qualifying Race", 1), series: "MXON", division: "MXON MXGP" }), false, "MXON qualifying races do not inherit MXGP qualifying points");
assert.equal(api.pointsRaceSessionKey(mxgpScore("MXGP Rider A", 1, "Qualifying Race", 1), "mxgpQualifyingRace") === api.pointsRaceSessionKey(mxgpScore("MXGP Rider A", 1, "Moto 1", 1), "mxgp"), false, "qualifying race and Moto 1 are separate scoring sessions");
const mxgpQualifyingTable = api.raceResultTable(selectedMxgpQualifying.records, null, 2025, mxgpQualifyingTotals, "mxgpQualifyingRace");
assert.match(mxgpQualifyingTable, /<td class="archive-supercross-points-cell">9<\/td>/, "MXGP qualifying race Points Scored uses 10–1 schedule");
assert.match(mxgpQualifyingTable, /<td class="archive-supercross-points-cell archive-supercross-championship-points">60<\/td>/, "MXGP qualifying race table shows cumulative championship points");
assert.equal(api.pointsRacePointsForRecord(mxgpScore("Outside top 20", 1, "Moto 1", 21)), null);

const sorted = api.sortChampionshipResults(selectedTcsMoto2.records, "championship", tcsMoto2Totals);
assert.deepEqual(sorted.map(record => record.riderName), ["TCS Rider B", "TCS Rider A"], "TCS results can be sorted by cumulative championship points");

console.log("Archive Triple Crown Series and MXGP qualifying race + Moto 1/Moto 2 scoring, cumulative totals, filtering, aliases and result-table checks passed.");
