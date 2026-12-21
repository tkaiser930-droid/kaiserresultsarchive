"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
let client = fs.readFileSync(path.join(root, "archive.js"), "utf8");
client = client.replace(/\nbindEvents\(\);\s*initializeArchive\(\);\s*$/, "");
client += `\nglobalThis.__championshipTieBreakTests = {
  buildRaceChampionshipTotals,
  buildRaceChampionshipTieBreakers,
  buildSupercrossRegionalChampionshipTieBreakers,
  buildSupercrossRegionalChampionshipTotals,
  compareChampionshipTieBreakStats,
  sortChampionshipStandingRows,
  isDisqualifiedPointsRaceResult
};\n`;
const context = vm.createContext({ console });
vm.runInContext(client, context, { filename: "archive.js" });
const api = context.__championshipTieBreakTests;

const makeResult = (riderName, kind, round, phase, place, extras = {}) => ({
  riderName,
  seasonYear: 2024,
  series: "SMX",
  division: "450",
  eventType: kind === "smx" ? "SMX" : kind === "motocross" ? "Motocross" : "Supercross",
  scoringPhase: phase,
  event: `Round ${round}`,
  round,
  eventDate: kind === "motocross"
    ? `2024-06-${String(10 + round).padStart(2, "0")}`
    : kind === "smx"
      ? `2024-09-${String(5 + round - 29).padStart(2, "0")}`
      : `2024-01-${String(10 + round).padStart(2, "0")}`,
  place,
  ...extras
});

// 2024 SMX Finals points: both riders tie at 141 points. Rider Jett has two
// SMX overall wins, while Rider Hunter has one, so Jett must rank ahead even
// though Hunter wins the final event. Seed points are intentionally equal (0).
const smxScores = [];
for (const [round, jettPlace, hunterPlace] of [[29, 1, 2], [30, 1, 2], [31, 2, 1]]) {
  smxScores.push(makeResult("Jett", "smx", round, "Overall", jettPlace));
  smxScores.push(makeResult("Hunter", "smx", round, "Overall", hunterPlace));
}
const smxDatabase = { seasonYear: 2024, athletes: [], schedule: [], scores: smxScores };
const smxSelectedGroup = {
  year: 2024, series: "SMX", division: "450", eventType: "SMX",
  scoringPhase: "Overall", round: 31, eventDate: "2024-09-07",
  records: smxScores.filter(record => record.round === 31)
};
const smxTotals = api.buildRaceChampionshipTotals(smxDatabase, smxSelectedGroup);
const smxTieBreakers = api.buildRaceChampionshipTieBreakers(smxDatabase, smxSelectedGroup);
assert.equal(smxTotals.get("jett"), 141, "Jett and Hunter have equal SMX Finals points");
assert.equal(smxTotals.get("hunter"), 141, "Hunter and Jett have equal SMX Finals points");
assert.equal(smxTieBreakers.get("jett").finishes[1], 2, "Jett has two SMX Finals overall wins");
assert.equal(smxTieBreakers.get("hunter").finishes[1], 1, "Hunter has one SMX Finals overall win");
const smxRanked = api.sortChampionshipStandingRows([
  { key: "hunter", points: 141 },
  { key: "jett", points: 141 }
], smxTieBreakers);
assert.deepEqual(Array.from(smxRanked, row => [row.key, row.place]), [["jett", 1], ["hunter", 2]], "SMX overall wins break the points tie before the last-race finish");

// Supercross: wins mean Main Event / Triple Crown overall victories. Heat
// finishes and qualifying results are not scored and do not enter the count.
const sxScores = [];
for (const [round, aPlace, bPlace] of [[1, 1, 1], [2, 1, 2], [3, 5, 3]]) {
  sxScores.push(makeResult("SX A", "supercross", round, "Main Event", aPlace));
  sxScores.push(makeResult("SX B", "supercross", round, "Main Event", bPlace));
}
sxScores.push(makeResult("SX B", "supercross", 3, "Heat 1", 1));
const sxDatabase = { seasonYear: 2024, athletes: [], schedule: [], scores: sxScores };
const sxSelectedGroup = {
  year: 2024, series: "SMX", division: "450", eventType: "Supercross",
  scoringPhase: "Main Event", round: 3, eventDate: "2024-01-13",
  records: sxScores.filter(record => record.round === 3 && record.scoringPhase === "Main Event")
};
const sxTotals = api.buildRaceChampionshipTotals(sxDatabase, sxSelectedGroup);
const sxTieBreakers = api.buildRaceChampionshipTieBreakers(sxDatabase, sxSelectedGroup);
assert.equal(sxTotals.get("sxa"), 67, "Supercross points remain unchanged");
assert.equal(sxTotals.get("sxb"), 67, "Supercross points tie remains unchanged");
assert.equal(sxTieBreakers.get("sxa").finishes[1], 2, "two Supercross Main Event wins are counted");
assert.equal(sxTieBreakers.get("sxb").finishes[1], 1, "Heat wins are not counted as championship wins");
assert.deepEqual(
  Array.from(api.sortChampionshipStandingRows([{ key: "sxb", points: 67 }, { key: "sxa", points: 67 }], sxTieBreakers), row => row.key),
  ["sxa", "sxb"],
  "Supercross standings apply the win-count tie-breaker"
);

// Motocross: each moto is a separate finish for the tie-break count.
const mxScores = [];
const mxFinishesA = [[1, "Moto 1", 1], [1, "Moto 2", 1], [2, "Moto 1", 5]];
const mxFinishesB = [[1, "Moto 1", 1], [1, "Moto 2", 2], [2, "Moto 1", 3]];
for (const [round, phase, place] of mxFinishesA) mxScores.push(makeResult("MX A", "motocross", round, phase, place));
for (const [round, phase, place] of mxFinishesB) mxScores.push(makeResult("MX B", "motocross", round, phase, place));
const mxDatabase = { seasonYear: 2024, athletes: [], schedule: [], scores: mxScores };
const mxSelectedGroup = {
  year: 2024, series: "SMX", division: "450", eventType: "Motocross",
  scoringPhase: "Moto 1", round: 2, eventDate: "2024-06-12",
  records: mxScores.filter(record => record.round === 2 && record.scoringPhase === "Moto 1")
};
const mxTotals = api.buildRaceChampionshipTotals(mxDatabase, mxSelectedGroup);
const mxTieBreakers = api.buildRaceChampionshipTieBreakers(mxDatabase, mxSelectedGroup);
assert.equal(mxTotals.get("mxa"), 67, "Motocross points remain unchanged");
assert.equal(mxTotals.get("mxb"), 67, "Motocross points tie remains unchanged");
assert.equal(mxTieBreakers.get("mxa").finishes[1], 2, "two Motocross moto wins are counted");
assert.equal(mxTieBreakers.get("mxb").finishes[1], 1, "one Motocross moto win is counted");
assert.deepEqual(
  Array.from(api.sortChampionshipStandingRows([{ key: "mxb", points: 67 }, { key: "mxa", points: 67 }], mxTieBreakers), row => row.key),
  ["mxa", "mxb"],
  "Motocross standings apply the moto-win tie-breaker"
);

// After equal win counts, most second-place finishes decide; if every finish
// count matches, the better finish in the latest scoring race decides.
const secondPlaceLeader = { finishes: [0, 1, 2], lastRacePlace: 3 };
const secondPlaceFollower = { finishes: [0, 1, 1], lastRacePlace: 1 };
assert.equal(api.compareChampionshipTieBreakStats(secondPlaceLeader, secondPlaceFollower), -1, "more second-place finishes beat a better last-race result");
const finalRaceLeader = { finishes: [0, 1, 1, 1], lastRacePlace: 2 };
const finalRaceFollower = { finishes: [0, 1, 1, 1], lastRacePlace: 3 };
assert.equal(api.compareChampionshipTieBreakStats(finalRaceLeader, finalRaceFollower), -1, "the better finish in the final race decides a remaining tie");

// Disqualified finishes do not contribute to any of the finish-position
// counts, even if a numeric place is retained in the imported score row.
assert.equal(api.isDisqualifiedPointsRaceResult({ status: "DQ" }), true);
assert.equal(api.isDisqualifiedPointsRaceResult({ resultStatus: "Disqualified" }), true);
assert.equal(api.isDisqualifiedPointsRaceResult({ dq: true }), true);
assert.equal(api.isDisqualifiedPointsRaceResult({ status: "DNF" }), false);
const dqDatabase = {
  seasonYear: 2024, athletes: [], schedule: [],
  scores: [makeResult("DQ Rider", "supercross", 1, "Main Event", 1, { status: "DSQ" })]
};
const dqGroup = {
  ...sxSelectedGroup,
  round: 1,
  records: dqDatabase.scores
};
const dqTieBreakers = api.buildRaceChampionshipTieBreakers(dqDatabase, dqGroup);
assert.equal(dqTieBreakers.has("dqrider"), false, "disqualified riders do not receive tie-break finish credit");

// The 250 regional tiebreak remains coast-specific and includes Showdowns
// only for the rider's assigned coast.
const regionalScores = [
  makeResult("East Rider", "supercross", 1, "Main Event", 1, { division: "250", divisionRegion: "East" }),
  makeResult("East Rider", "supercross", 2, "Main Event", 1, { division: "250", divisionRegion: "East/West" }),
  makeResult("West Rider", "supercross", 1, "Main Event", 2, { division: "250", divisionRegion: "West" }),
  makeResult("West Rider", "supercross", 2, "Main Event", 2, { division: "250", divisionRegion: "East/West" })
];
const regionalDatabase = { seasonYear: 2024, athletes: [], schedule: [], scores: regionalScores };
const regionalEast = api.buildSupercrossRegionalChampionshipTieBreakers(regionalDatabase, 2024, "East");
const regionalWest = api.buildSupercrossRegionalChampionshipTieBreakers(regionalDatabase, 2024, "West");
assert.equal(regionalEast.get("eastrider").finishes[1], 2, "East Showdown finish contributes to the East rider's tie-break stats");
assert.equal(regionalEast.has("westrider"), false, "West rider does not enter East tie-break stats");
assert.equal(regionalWest.get("westrider").finishes[2], 2, "West Showdown finish contributes to the West rider's tie-break stats");
assert.equal(regionalWest.has("eastrider"), false, "East rider does not enter West tie-break stats");

console.log("Archive Supercross, Motocross, SMX and 250 regional championship tie-break checks passed.");
