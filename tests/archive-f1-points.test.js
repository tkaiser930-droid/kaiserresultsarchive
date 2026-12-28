"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
let client = fs.readFileSync(path.join(root, "archive.js"), "utf8");
client = client.replace(/\nbindEvents\(\);\s*initializeArchive\(\);\s*$/, "");
client += `\nglobalThis.__f1Tests = {
  pointsForRacePlace,
  pointsScheduleForSeason,
  pointsRaceKind,
  isPointsRaceRecord,
  isPointsRaceGroup,
  pointsRacePointsForRecord,
  buildRaceChampionshipTotals,
  sortChampionshipResults,
  raceResultTable
};\n`;
const context = vm.createContext({ console });
vm.runInContext(client, context, { filename: "archive.js" });
const api = context.__f1Tests;

const grandPrixSchedule = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1, 0, 0];
for (let place = 1; place <= 12; place++) {
  assert.equal(api.pointsForRacePlace(place, 2010, "f1"), grandPrixSchedule[place - 1], `F1 Grand Prix ${place}th place points`);
  assert.equal(api.pointsForRacePlace(place, 2026, "f1"), grandPrixSchedule[place - 1], `F1 Grand Prix 2026 ${place}th place points`);
}
assert.equal(api.pointsForRacePlace(1, 2009, "f1"), null, "F1 championship points are enabled from 2010 onward");

const sprintSchedule2021 = [3, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0];
for (let place = 1; place <= 12; place++) {
  assert.equal(api.pointsForRacePlace(place, 2021, "f1Sprint"), sprintSchedule2021[place - 1], `F1 2021 Sprint ${place}th place points`);
}
assert.equal(api.pointsForRacePlace(1, 2020, "f1Sprint"), null, "F1 Sprint championship points were not awarded before the Sprint format began in 2021");
const sprintSchedule2022 = [8, 7, 6, 5, 4, 3, 2, 1, 0, 0, 0, 0];
for (let place = 1; place <= 12; place++) {
  assert.equal(api.pointsForRacePlace(place, 2022, "f1Sprint"), sprintSchedule2022[place - 1], `F1 2022 Sprint ${place}th place points`);
  assert.equal(api.pointsForRacePlace(place, 2026, "f1Sprint"), sprintSchedule2022[place - 1], `F1 2026 Sprint ${place}th place points`);
}


assert.equal(api.pointsRaceKind({ series: "F1", eventType: "F1", scoringPhase: "Grand Prix" }), "f1");
assert.equal(api.pointsRaceKind({ series: "F1", eventType: "F1", scoringPhase: "Sprint" }), "f1Sprint");
assert.equal(api.pointsRaceKind({ series: "F1", eventType: "F1 Sprint Weekend", scoringPhase: "Grand Prix" }), "f1", "A Grand Prix keeps Grand Prix scoring even when the weekend event type mentions Sprint");
assert.equal(api.pointsRaceKind({ series: "F1", eventType: "F1 Sprint Weekend", scoringPhase: "Sprint" }), "f1Sprint", "The Sprint session on that weekend uses the separate Sprint schedule");
assert.equal(api.pointsRaceKind({ series: "Formula One", eventType: "Race", scoringPhase: "Grand Prix" }), "f1");
assert.equal(api.pointsRaceKind({ series: "F1 Academy", eventType: "F1 Academy", scoringPhase: "Race" }), "", "F1 Academy must not inherit Formula 1 championship scoring");

const result = (riderName, year, round, phase, place, extras = {}) => ({
  riderName,
  seasonYear: year,
  series: "F1",
  division: "F1",
  eventType: "F1",
  scoringPhase: phase,
  event: `Grand Prix ${round}`,
  round,
  eventDate: `${year}-03-${String(round * 7).padStart(2, "0")}`,
  place,
  ...extras
});

// 2021 used three Sprint Qualifying events with 3–2–1 points, not the
// expanded 8–1 system used from 2022 onward. All other classified positions
// in the 2021 Sprint score zero rather than being treated as missing results.
const historicalSprintDatabase = {
  seasonYear: 2021,
  athletes: [],
  schedule: [],
  scores: [
    result("Driver 2021", 2021, 10, "Sprint", 1),
    result("Driver 2021", 2021, 14, "Sprint", 2),
    result("Driver 2021", 2021, 19, "Sprint", 3),
    result("Driver 2022", 2022, 1, "Sprint", 1)
  ]
};
const selected2021Sprint = {
  year: 2021, series: "F1", division: "F1", eventType: "F1",
  scoringPhase: "Sprint", round: 19, eventDate: "2021-11-13",
  records: [result("Driver 2021", 2021, 19, "Sprint", 3)]
};
const historicalSprintTotals = api.buildRaceChampionshipTotals(historicalSprintDatabase, selected2021Sprint);
assert.equal(historicalSprintTotals.get("driver2021"), 6, "2021 Sprint championship total uses 3 + 2 + 1 across the three Sprint events");
assert.equal(api.pointsRacePointsForRecord(result("2021 Sprint P4", 2021, 10, "Sprint", 4)), 0, "2021 Sprint finishers outside the top three earn zero rather than an undefined score");


// Fastest-lap bonus adds one point to eligible top-10 Grand Prix finishers
// from 2019 through 2024. It never applies to Sprints or outside that period.
assert.equal(api.pointsRacePointsForRecord(result("Fastest Lap 2019", 2019, 1, "Grand Prix", 1, { bonuses: ["Fastest Lap"] })), 26);
assert.equal(api.pointsRacePointsForRecord(result("Fastest Lap 2024", 2024, 1, "Grand Prix", 4, { bonuses: [{ label: "Fastest Lap", points: 1 }] })), 13);
assert.equal(api.pointsRacePointsForRecord(result("No Fastest Lap 2018", 2018, 1, "Grand Prix", 1, { bonuses: ["Fastest Lap"] })), 25);
assert.equal(api.pointsRacePointsForRecord(result("No Fastest Lap 2025", 2025, 1, "Grand Prix", 1, { bonuses: ["Fastest Lap"] })), 25);
assert.equal(api.pointsRacePointsForRecord(result("Outside Top 10", 2024, 1, "Grand Prix", 11, { bonuses: ["Fastest Lap"] })), 0);
assert.equal(api.pointsRacePointsForRecord(result("Sprint Fastest Lap", 2024, 1, "Sprint", 1, { bonuses: ["Fastest Lap"] }), "f1Sprint"), 8);
assert.equal(api.pointsRacePointsForRecord(result("Direct Flag", 2020, 1, "Grand Prix", 3, { fastestLap: true })), 16);

// 2021 Belgian GP awarded half of the Grand Prix schedule and no fastest-lap point.
const belgianWinner = result("Belgian Winner", 2021, 12, "Grand Prix", 1, { event: "Belgian Grand Prix", bonuses: ["Fastest Lap"] });
assert.equal(api.pointsRacePointsForRecord(belgianWinner), 12.5);
assert.equal(api.pointsRacePointsForRecord({ ...belgianWinner, place: 2 }), 9);
assert.equal(api.pointsRacePointsForRecord({ ...belgianWinner, place: 10 }), 0.5);
const belgianNoName = { ...belgianWinner, event: "", bonuses: [] };
assert.equal(api.pointsRacePointsForRecord(belgianNoName), 12.5, "2021 Round 12 fallback recognizes the Belgian GP when historical event names are absent");

assert.equal(api.isPointsRaceGroup({ year: 2010, series: "F1", division: "F1", eventType: "F1", scoringPhase: "Grand Prix" }), true);
assert.equal(api.isPointsRaceGroup({ year: 2009, series: "F1", division: "F1", eventType: "F1", scoringPhase: "Grand Prix" }), false);
assert.equal(api.isPointsRaceRecord(result("F1 Qualifier", 2024, 1, "Qualifying", 1)), false);
assert.equal(api.isPointsRaceRecord(result("F1 Sprint Qualifier", 2024, 1, "Sprint Qualifying", 1)), false);

// Sprint and Grand Prix results are separate sessions but contribute to one
// F1 season championship. The Sunday total includes the same weekend's Sprint.
const database = {
  seasonYear: 2024,
  athletes: [],
  schedule: [],
  scores: [
    result("Driver A", 2024, 1, "Sprint", 1),
    result("Driver A", 2024, 1, "Grand Prix", 2),
    result("Driver A", 2024, 2, "Sprint", 3),
    result("Driver A", 2024, 2, "Grand Prix", 1, { bonuses: ["Fastest Lap"] }),
    result("Driver B", 2024, 1, "Sprint", 2),
    result("Driver B", 2024, 1, "Grand Prix", 1),
    result("Driver B", 2024, 2, "Sprint", 1),
    result("Driver B", 2024, 2, "Grand Prix", 3),
    result("Driver A", 2024, 2, "Sprint Qualifying", 1),
    result("Driver A", 2024, 3, "Sprint", 1) // Later weekend is not counted yet.
  ]
};
const selectedSprint = {
  year: 2024, series: "F1", division: "F1", eventType: "F1",
  scoringPhase: "Sprint", round: 2, eventDate: "2024-03-14",
  records: [result("Driver A", 2024, 2, "Sprint", 3), result("Driver B", 2024, 2, "Sprint", 1)]
};
assert.equal(api.pointsRaceKind(selectedSprint), "f1Sprint");
assert.equal(api.isPointsRaceGroup(selectedSprint), true);
const sprintTotals = api.buildRaceChampionshipTotals(database, selectedSprint);
assert.equal(sprintTotals.get("drivera"), 32, "F1 Sprint view includes prior Sprint + GP and the current Sprint");
assert.equal(sprintTotals.get("driverb"), 40, "F1 Sprint championship totals include both earlier sessions");
const selectedGrandPrix = {
  ...selectedSprint,
  scoringPhase: "Grand Prix",
  eventDate: "2024-03-15",
  records: [result("Driver A", 2024, 2, "Grand Prix", 1, { bonuses: ["Fastest Lap"] }), result("Driver B", 2024, 2, "Grand Prix", 3)]
};
const grandPrixTotals = api.buildRaceChampionshipTotals(database, selectedGrandPrix);
assert.equal(grandPrixTotals.get("drivera"), 58, "F1 Sunday total includes the current Sprint, Grand Prix and fastest-lap point");
assert.equal(grandPrixTotals.get("driverb"), 55, "F1 Sunday total includes current Sprint and Grand Prix results");
assert.deepEqual(
  api.sortChampionshipResults(selectedGrandPrix.records, "championship", grandPrixTotals).map(record => record.riderName),
  ["Driver A", "Driver B"],
  "F1 results sort by cumulative Sprint + Grand Prix championship points"
);
const table = api.raceResultTable(selectedGrandPrix.records, null, 2024, grandPrixTotals, "f1");
assert.match(table, /<td class="archive-supercross-points-cell">26<\/td>/, "F1 Grand Prix Points Scored includes the fastest-lap point");
assert.match(table, /<td class="archive-supercross-points-cell archive-supercross-championship-points">58<\/td>/, "F1 Championship Points includes both sessions and fastest lap");
const sprintTable = api.raceResultTable(selectedSprint.records, null, 2024, sprintTotals, "f1Sprint");
assert.match(sprintTable, /<td class="archive-supercross-points-cell">6<\/td>/, "F1 Sprint Points Scored uses the Sprint schedule");

// On a Sprint weekend, the weekend event label may mention Sprint for both
// sessions. The individual scoring phase must decide which schedule applies.
const sprintWeekendDatabase = {
  seasonYear: 2024,
  athletes: [],
  schedule: [],
  scores: [
    { ...result("Driver C", 2024, 4, "Sprint", 1), eventType: "F1 Sprint Weekend" },
    { ...result("Driver C", 2024, 4, "Grand Prix", 1), eventType: "F1 Sprint Weekend" }
  ]
};
const sprintWeekendGrandPrix = {
  year: 2024, series: "F1", division: "F1", eventType: "F1 Sprint Weekend",
  scoringPhase: "Grand Prix", round: 4, eventDate: "2024-03-22",
  records: [{ ...result("Driver C", 2024, 4, "Grand Prix", 1), eventType: "F1 Sprint Weekend" }]
};
assert.equal(api.pointsRaceKind(sprintWeekendGrandPrix), "f1", "Sprint weekend Grand Prix session is classified as Grand Prix");
assert.equal(api.pointsRacePointsForRecord(sprintWeekendGrandPrix.records[0]), 25, "Sprint weekend Grand Prix winner still earns 25 points");
const sprintWeekendTotals = api.buildRaceChampionshipTotals(sprintWeekendDatabase, sprintWeekendGrandPrix);
assert.equal(sprintWeekendTotals.get("driverc"), 33, "Sprint weekend Grand Prix total includes 8 Sprint points plus 25 Grand Prix points");

console.log("Archive F1 Grand Prix, historical 2021 Sprint, 2022+ Sprint, Sprint-weekend session classification, fastest-lap, 2021 Belgian GP half-points and championship-total checks passed.");
