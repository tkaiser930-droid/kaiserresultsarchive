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
  pointsForRacePlace,
  pointsScheduleForSeason,
  pointsRaceKind,
  isPointsRaceRecord,
  isPointsRaceGroup,
  buildRaceChampionshipTotals,
  sortChampionshipResults,
  pointsRacePointsForRecord,
  buildSmxSeedPoints,
  championshipSeriesLabel,
  championshipDivisionLabels,
  supercrossRecordRegions,
  supercrossEventRegions,
  supercrossRiderPrimaryRegion,
  supercrossRecordIncludesRegion,
  buildSupercrossRiderPrimaryRegions,
  isSupercross250Record,
  buildSupercrossRegionalChampionshipTotals,
  buildSupercrossRiderPrimaryRegions,
  usesCurrentAthleteProfiles,
  enrichScore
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
const oldSupercrossSchedule = [26, 23, 21, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
for (let place = 1; place <= 22; place++) {
  assert.equal(api.supercrossPointsForPlace(place, 2018), oldSupercrossSchedule[place - 1], `2018–2023 Supercross ${place}th place scoring`);
  assert.equal(api.supercrossPointsForPlace(place, 2023), oldSupercrossSchedule[place - 1], `2023 Supercross ${place}th place scoring`);
}
assert.equal(api.supercrossPointsForPlace(1, 2017), null, "historical Supercross scoring begins in 2018");
assert.equal(api.supercrossPointsForPlace(1, 2027), null, "Supercross scoring remains limited to the supported 2018–2026 seasons");
const oldMotocrossSchedule = [25, 22, 20, 18, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
for (let place = 1; place <= 20; place++) {
  assert.equal(api.pointsForRacePlace(place, 2023, "motocross"), oldMotocrossSchedule[place - 1], `2023 Pro Motocross ${place}th place scoring`);
  assert.equal(api.pointsForRacePlace(place, 2018, "motocross"), oldMotocrossSchedule[place - 1], `pre-2024 Pro Motocross ${place}th place scoring`);
}
assert.equal(api.pointsForRacePlace(21, 2023, "motocross"), null, "historical Pro Motocross scoring stops at 20th place");
assert.equal(api.pointsForRacePlace(5, 2024, "motocross"), 17, "2024 Pro Motocross keeps the 2024–2026 position schedule");
assert.equal(api.pointsForRacePlace(5, 2023, "supercross"), 18, "2023 Supercross keeps its separate historical schedule");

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
// Regression coverage for saved 250 Supercross rows whose riderClass was
// incorrectly recorded as MXGP. The eventType and division identify the actual
// discipline/category, so these must use Supercross scoring rather than MXGP.
const misclassifiedSupercrossResults = [
  // 2021: 2018–2023 Supercross schedule (26–1).
  [2021, "Cedric Soubeyras", "Daytona", 16, 7],
  [2021, "Cedric Soubeyras", "Orlando 2", 16, 7],
  [2021, "Cedric Soubeyras", "Arlington 1", 17, 6],
  [2021, "Cedric Soubeyras", "Arlington 2", 18, 5],
  [2021, "Cedric Soubeyras", "Arlington 3", 15, 8],
  [2021, "Cedric Soubeyras", "Atlanta 1", 15, 8],
  [2021, "Cedric Soubeyras", "Atlanta 2", 19, 4],
  [2021, "Cedric Soubeyras", "Atlanta 3", 12, 11],
  [2021, "Enzo Lopes", "Arlington 2", 16, 7],
  [2021, "Enzo Lopes", "Arlington 3", 17, 6],
  [2021, "Enzo Lopes", "Atlanta 1", 18, 5],
  [2021, "Enzo Lopes", "Atlanta 2", 17, 6],
  [2021, "Enzo Lopes", "Atlanta 3", 7, 16],
  [2021, "Enzo Lopes", "Salt Lake City 2", 12, 11],
  // 2022: same historical Supercross schedule.
  [2022, "Dylan Walsh", "Anaheim 1", 17, 6],
  [2022, "Dylan Walsh", "San Diego", 11, 12],
  [2022, "Enzo Lopes", "Minneapolis", 8, 15],
  [2022, "Enzo Lopes", "Arlington", 6, 17],
  [2022, "Enzo Lopes", "Daytona", 5, 18],
  // 2023: same historical Supercross schedule.
  [2023, "Tom Vialle", "Houston", 7, 16],
  [2023, "Tom Vialle", "Tampa", 6, 17],
  // 2024: current 25–1 Supercross schedule.
  [2024, "Tom Vialle", "Detroit", 18, 4],
  [2024, "Guillem Farres", "Detroit", 8, 14]
];
for (const [seasonYear, riderName, event, place, expectedPoints] of misclassifiedSupercrossResults) {
  const record = {
    riderName, seasonYear, series: "SMX", division: "250", riderClass: "MXGP",
    eventType: "Supercross", scoringPhase: "", event, place
  };
  assert.equal(api.pointsRaceKind(record), "supercross", `${seasonYear} ${riderName} ${event} is classified from its Supercross event type`);
  assert.equal(api.isPointsRaceRecord(record), true, `${seasonYear} ${riderName} ${event} remains a valid points record`);
  assert.equal(api.pointsRacePointsForRecord(record), expectedPoints, `${seasonYear} ${riderName} ${event} receives its Supercross points`);
  assert.equal(api.isSupercross250Record(record), true, `${seasonYear} ${riderName} ${event} remains in the 250 division`);
}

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

assert.equal(api.championshipSeriesLabel({ series: "SMX", eventType: "Supercross", division: "250" }), "Supercross", "the Championships Series dropdown separates the Supercross championship from SMX playoffs");
assert.equal(api.championshipSeriesLabel({ series: "SMX", eventType: "Motocross", division: "250" }), "Motocross", "the Championships Series dropdown separates the Motocross championship from SMX playoffs");
assert.equal(api.championshipSeriesLabel({ series: "SMX", eventType: "SMX", division: "250" }), "SMX", "the Championships Series dropdown keeps SMX playoffs as their own option");

assert.equal(api.isSupercrossRaceGroup(selectedGroup), true);
const totals = api.buildSupercrossChampionshipTotals(database, selectedGroup);
assert.equal(totals.get("ridera"), 57, "Rider A includes rounds 1–3: 25 + 20 + 12");
assert.equal(totals.get("riderb"), 47, "Rider B includes round 3, where 22nd earns zero");
assert.equal(totals.get("riderc"), 1, "22nd place scores zero and 21st place scores one");

// 2024 250 East regression: the real archived 2024 schedule stores venue
// state codes in `region` and has stale/inconsistent `eventTypeDetail` coast
// labels on several rounds. The published 2024 250SX schedule is authoritative:
// West = rounds 1–4, 6, 11, 12, 16; East = 5, 7–10, 13, 15; Showdowns = 14, 17.
// This fixture deliberately mirrors the archive's stored metadata instead of
// manufacturing clean `divisionRegion: East` values.
const east2024Rounds = [5, 7, 8, 9, 10, 13, 14, 15, 17];
const tomViallePlaces2024 = [18, 3, 1, 1, 2, 3, 3, 2, 8];
const haidenDeeganPlaces2024 = [16, 1, 4, 9, 3, 1, 6, 3, 1];
const archived2024ScheduleRows = [
  [1, "Anaheim 1", "West", "US-CA"],
  [2, "San Diego", "West", "US-CA"],
  [3, "Anaheim 2", "West", "US-CA"],
  [4, "San Antonio", "West", "US-TX"],
  [5, "Tampa", "East", "US-FL"],
  [6, "Glendale", "East/West", "US-AZ"],
  [7, "Detroit", "East", "US-MI"],
  [8, "Arlington", "West", "US-TX"],
  [9, "Daytona", "East", "US-FL"],
  [10, "Indianapolis", "East", "US-IN"],
  [11, "Seattle", "West", "US-WA"],
  [12, "Foxborough", "East", "US-MA"],
  [13, "Baltimore", "East", "US-MD"],
  [14, "East Rutherford", "East", "US-NJ"],
  [15, "Pittsburgh", "East/West", "US-PA"],
  [16, "Denver", "West", "US-CO"],
  [17, "Salt Lake City", "East/West", "US-UT"]
];
const east2024Schedule = archived2024ScheduleRows.map(([round, name, eventTypeDetail, region]) => ({
  id: `east-2024-${round}`,
  series: "SMX",
  round,
  name,
  eventType: "Supercross",
  eventTypeDetail,
  region,
  date: `2024-0${Math.min(round, 9)}-01`
}));
const east2024Scores = [];
for (let index = 0; index < east2024Rounds.length; index++) {
  const round = east2024Rounds[index];
  east2024Scores.push({
    riderName: "Tom Vialle", seasonYear: 2024, series: "SMX", eventType: "Supercross",
    // The Detroit score is the real-world bad row: its division is 250 but
    // the riderClass field incorrectly says MXGP and its phase is blank.
    riderClass: index === 0 ? "MXGP" : "250",
    scoringPhase: index === 0 ? "" : "Main Event",
    event: index === 0 ? "Detroit" : `Round ${round}`,
    scheduledEventId: `east-2024-${round}`,
    round, place: tomViallePlaces2024[index]
  });
  east2024Scores.push({
    riderName: "Haiden Deegan", seasonYear: 2024, series: "SMX", eventType: "Supercross",
    riderClass: "250", scoringPhase: "Main Event", scheduledEventId: `east-2024-${round}`,
    round, place: haidenDeeganPlaces2024[index]
  });
}
east2024Scores.push({
  riderName: "Guillem Farres", seasonYear: 2024, series: "SMX", division: "250",
  riderClass: "MXGP", eventType: "Supercross", scoringPhase: "", event: "Detroit",
  scheduledEventId: "east-2024-5", round: 5, place: 8
});
const east2024Database = {
  // A real archive season file has seasonYear === the historical year being
  // viewed. Today's profile may have moved both riders to 250 West; that must
  // not overwrite the archived 2024 East championship classification.
  seasonYear: 2024,
  sourceDiagnostics: { activeYear: 2027 },
  athletes: [
    { id: "tom-vialle", name: "Tom Vialle", primarySeries: "250 West" },
    { id: "haiden-deegan", name: "Haiden Deegan", primarySeries: "250 West" }
  ],
  schedule: east2024Schedule,
  scores: east2024Scores
};
assert.equal(api.usesCurrentAthleteProfiles(east2024Database, 2024), false,
  "archived seasons must not use current athlete profile assignments even when the selected database seasonYear matches");
const east2024Regions = api.buildSupercrossRiderPrimaryRegions(east2024Database, 2024);
assert.equal(east2024Regions.get("tomvialle"), "east", "Tom Vialle's archived 2024 East results override his newer profile coast");
assert.equal(east2024Regions.get("haidendeegan"), "east", "Haiden Deegan's archived 2024 East results override his newer profile coast");
const east2024Totals = api.buildSupercrossRegionalChampionshipTotals(east2024Database, 2024, "East");
assert.equal(east2024Totals.get("tomvialle"), 172, "Tom Vialle's 2024 250 East total includes his misclassified Detroit result");
assert.equal(east2024Totals.get("haidendeegan"), 168, "Haiden Deegan's 2024 250 East total is 168 points");
assert.equal(east2024Totals.get("guillemfarres"), 14, "Guillem Farres's misclassified 2024 Detroit result counts toward the 250 East total");

// The mapping must override unreliable coast labels in the stored schedule.
const regionForRound = round => {
  const row = { riderName: "Map Check", seasonYear: 2024, series: "SMX", eventType: "Supercross", riderClass: "250", round, scoringPhase: "Main Event", scheduledEventId: `east-2024-${round}` };
  return api.supercrossEventRegions(api.enrichScore(row, east2024Database));
};
assert.equal(regionForRound(6).join(","), "west", "2024 Round 6 is West even though the saved schedule labels it East/West");
assert.equal(regionForRound(8).join(","), "east", "2024 Round 8 is East even though the saved schedule labels it West");
assert.equal(regionForRound(12).join(","), "west", "2024 Round 12 is West even though the saved schedule labels it East");
assert.equal(regionForRound(14).join(","), "east,west", "2024 Round 14 is a shared Showdown even though the saved schedule labels it East");
assert.equal(regionForRound(15).join(","), "east", "2024 Round 15 is East even though the saved schedule labels it East/West");
for (const round of [1, 2, 3, 4, 6, 11, 12, 16]) {
  const row = { riderName: "West Map Check", seasonYear: 2024, series: "SMX", eventType: "Supercross", riderClass: "250", round, scoringPhase: "Main Event", scheduledEventId: `east-2024-${round}` };
  assert.equal(api.supercrossEventRegions(api.enrichScore(row, east2024Database)).join(","), "west", `2024 250SX Round ${round} is West`);
}
for (const round of [5, 7, 8, 9, 10, 13, 15]) {
  const row = { riderName: "East Map Check", seasonYear: 2024, series: "SMX", eventType: "Supercross", riderClass: "250", round, scoringPhase: "Main Event", scheduledEventId: `east-2024-${round}` };
  assert.equal(api.supercrossEventRegions(api.enrichScore(row, east2024Database)).join(","), "east", `2024 250SX Round ${round} is East`);
}
const fourFiftyRound8 = api.enrichScore({
  riderName: "450 Coast Check", seasonYear: 2024, series: "SMX", eventType: "Supercross",
  riderClass: "450", round: 8, scoringPhase: "Main Event", scheduledEventId: "east-2024-8"
}, east2024Database);
assert.equal(api.supercrossEventRegions(fourFiftyRound8).join(","), "west", "the 2024 250 coast correction does not rewrite 450 event metadata");
const season2025Round8 = api.supercrossEventRegions({
  seasonYear: 2025, series: "SMX", eventType: "Supercross", riderClass: "250", round: 8,
  scheduledEventTypeDetail: "West"
});
assert.equal(season2025Round8.join(","), "west", "the 2024 round map does not affect other seasons");

// A saved 250 score still wins over a conflicting class marker on a linked
// schedule entry; this is separate from the season-specific coast mapping.
const conflictingClassDatabase = {
  seasonYear: 2024,
  schedule: [{ id: "class-conflict", series: "SMX", round: 17, eventType: "Supercross", division: "450" }],
  scores: [], athletes: []
};
assert.equal(api.isSupercross250Record(api.enrichScore({
  riderName: "Class Check", seasonYear: 2024, series: "SMX", eventType: "Supercross",
  riderClass: "250", scheduledEventId: "class-conflict", round: 17, scoringPhase: "Main Event"
}, conflictingClassDatabase)), true,
"a saved 250 result stays 250 even when an ambiguous schedule lookup says 450");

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

// 450 Supercross is one championship across all rounds. Event coast metadata
// must never reset or filter a 450 rider's cumulative points.
const sx450Score = (riderName, round, place, coast) => score(riderName, round, place, {
  division: "450",
  divisionRegion: coast,
  eventName: `${coast} Supercross Round ${round}`
});
const sx450CrossCoastDatabase = {
  seasonYear: 2026, athletes: [], schedule: [], scores: [
    sx450Score("450 Cross-Coast Rider", 1, 1, "East"),
    sx450Score("450 Cross-Coast Rider", 2, 2, "West"),
    sx450Score("450 East Rider", 1, 2, "East"),
    sx450Score("450 East Rider", 2, 3, "West")
  ]
};
const sx450WestRound = {
  ...selectedGroup,
  division: "450",
  round: 2,
  records: [
    sx450Score("450 Cross-Coast Rider", 2, 2, "West"),
    sx450Score("450 East Rider", 2, 3, "West")
  ]
};
const sx450CrossCoastTotals = api.buildRaceChampionshipTotals(sx450CrossCoastDatabase, sx450WestRound);
assert.equal(sx450CrossCoastTotals.get("450crosscoastrider"), 47, "450 points include both East and West rounds in one cumulative championship");
assert.equal(sx450CrossCoastTotals.get("450eastrider"), 42, "450 East points are not reset when the rider also scores at a West round");

// The Championships tab separates 250 East and 250 West by the rider's
// assigned coast. Shared Showdown points go to that rider's own coast only.
const regionalChampionshipScore = (riderName, round, place, divisionRegion, extras = {}) => score(
  riderName, round, place, { divisionRegion, ...extras }
);
const regionalChampionshipDatabase = {
  seasonYear: 2026, athletes: [], schedule: [], scores: [
    regionalChampionshipScore("East Championship Rider", 1, 1, "East"),
    regionalChampionshipScore("East Championship Rider", 2, 2, "East/West"),
    regionalChampionshipScore("West Championship Rider", 1, 2, "West"),
    regionalChampionshipScore("West Championship Rider", 2, 3, "East/West"),
    regionalChampionshipScore("Shared Championship Rider", 2, 4, "East/West"),
    regionalChampionshipScore("450 Rider", 1, 1, "East", { division: "450" }),
    regionalChampionshipScore("Motocross Rider", 1, 1, "East", { eventType: "Motocross" })
  ]
};
const eastRegionalStandings = api.buildSupercrossRegionalChampionshipTotals(regionalChampionshipDatabase, 2026, "East");
const westRegionalStandings = api.buildSupercrossRegionalChampionshipTotals(regionalChampionshipDatabase, 2026, "West");
assert.equal(eastRegionalStandings.get("eastchampionshiprider"), 47, "250 East adds East-only and shared-round points");
assert.equal(eastRegionalStandings.has("westchampionshiprider"), false, "250 East excludes a West rider even when that rider scores in a shared round");
assert.equal(eastRegionalStandings.has("sharedchampionshiprider"), false, "an unassigned rider with only a shared-round result is not duplicated into East");
assert.equal(westRegionalStandings.get("westchampionshiprider"), 42, "250 West adds West-only and shared-round points");
assert.equal(westRegionalStandings.has("eastchampionshiprider"), false, "250 West excludes an East rider even when that rider scores in a shared round");
assert.equal(westRegionalStandings.has("sharedchampionshiprider"), false, "an unassigned rider with only a shared-round result is not duplicated into West");
// Older saved rows may put the regional suffix in riderClass while keeping
// division set to the generic 250 value and omit divisionRegion entirely.
const riderClassRegionalDatabase = {
  seasonYear: 2026, athletes: [], schedule: [], scores: [
    score("Class East Rider", 1, 1, { riderClass: "250 East" }),
    score("Class West Rider", 1, 2, { riderClass: "250 West" }),
    score("Class Shared Rider", 2, 3, { riderClass: "250 East/West" })
  ]
};
const classEastTotals = api.buildSupercrossRegionalChampionshipTotals(riderClassRegionalDatabase, 2026, "East");
const classWestTotals = api.buildSupercrossRegionalChampionshipTotals(riderClassRegionalDatabase, 2026, "West");
assert.equal(classEastTotals.get("classeastrider"), 25);
assert.equal(classEastTotals.has("classwestrider"), false);
assert.equal(classEastTotals.has("classsharedrider"), false, "a generic shared class does not define the rider's primary coast");
assert.equal(classWestTotals.get("classwestrider"), 22);
assert.equal(classWestTotals.has("classsharedrider"), false);
assert.equal(eastRegionalStandings.has("450rider"), false, "regional Supercross standings are limited to the 250 class");
assert.equal(eastRegionalStandings.has("motocrossrider"), false, "regional standings exclude Motocross results");
assert.deepEqual(Array.from(api.championshipDivisionLabels({ series: "SMX", eventType: "Supercross", division: "250", divisionRegion: "East" })), ["250 East"]);
assert.deepEqual(Array.from(api.championshipDivisionLabels({ series: "SMX", eventType: "Supercross", division: "250", divisionRegion: "East/West" })), ["250 East", "250 West"]);
assert.equal(api.isSupercross250Record({ eventType: "Supercross", division: "250" }), true);
assert.equal(api.isSupercross250Record({ eventType: "Supercross", division: "250SX East" }), true);
assert.equal(api.isSupercross250Record({ eventType: "Supercross", division: "250 West Coast" }), true);
assert.equal(api.isSupercross250Record({ eventType: "Supercross", division: "250 West Supercross" }), true);
assert.equal(api.isSupercross250Record({ eventType: "Supercross", division: "Supercross 250 East" }), true);
assert.equal(api.isSupercross250Record({ eventType: "Motocross", division: "250" }), false);
assert.equal(api.supercrossRecordIncludesRegion({ divisionRegion: "East/West" }, "East"), false, "an unassigned rider cannot be duplicated by a shared event tag");
assert.equal(api.supercrossRecordIncludesRegion({ divisionRegion: "East/West", athleteDivisionRegion: "West", athletePrimarySeries: "250 West" }, "East"), false);
assert.equal(api.supercrossRecordIncludesRegion({ divisionRegion: "East/West", athleteDivisionRegion: "West", athletePrimarySeries: "250 West" }, "West"), true, "a shared round contributes to the rider's assigned coast");
assert.deepEqual(Array.from(api.supercrossRecordRegions({ session: "East/West Main Event" })), ["east", "west"]);
// Region metadata can be stored on riderClass while division remains generic.
assert.deepEqual(Array.from(api.supercrossRecordRegions({ division: "250", riderClass: "250SX East" })), ["east"]);
assert.deepEqual(Array.from(api.supercrossRecordRegions({ divisionRegion: "250 West Coast" })), ["west"]);
assert.deepEqual(Array.from(api.supercrossRecordRegions({ session: "250 East/West Showdown Main" })), ["east", "west"]);
assert.deepEqual(Array.from(api.supercrossRecordRegions({ scheduledDivisionRegion: "East", scheduledSession: "Main Event" })), ["east"]);
assert.deepEqual(Array.from(api.supercrossRecordRegions({ scheduledDivision: "250 West", scheduledEventName: "Round 1" })), ["west"]);
assert.equal(api.supercrossRecordIncludesRegion({ division: "250", riderClass: "250 West" }, "West"), true);
assert.equal(api.supercrossRecordIncludesRegion({ division: "250", riderClass: "250 West" }, "East"), false);
const enrichedProfileRegion = api.enrichScore(
  { riderId: "profile-east", riderName: "Profile East Rider", division: "250", series: "SMX", eventType: "Supercross" },
  { seasonYear: 2026, athletes: [{ id: "profile-east", name: "Profile East Rider", primarySeries: "250 East" }], schedule: [], scores: [] }
);
assert.equal(api.supercrossRecordIncludesRegion(enrichedProfileRegion, "East"), true, "regional class metadata on the athlete profile is used when absent from the saved score row");
assert.equal(api.supercrossRecordIncludesRegion(enrichedProfileRegion, "West"), false, "profile region prevents cross-listing");

// 2026 example: Haiden Deegan's profile marks him as 250 West. His Showdown
// points are added to West only and cannot place him in the East standings.
const eastWestProfileDatabase = {
  seasonYear: 2026,
  sourceDiagnostics: { activeYear: 2026 },
  athletes: [
    { id: "haiden", name: "Haiden Deegan", primarySeries: "250 West" },
    { id: "east-rider", name: "East Region Rider", primarySeries: "250 East" }
  ],
  schedule: [{
    id: "shared-showdown", series: "SMX", round: 5, name: "East/West Showdown",
    eventType: "Supercross", division: "250", divisionRegion: "East/West", date: "2026-02-07"
  }],
  scores: [
    score("Haiden Deegan", 1, 1, { riderId: "haiden", divisionRegion: "West" }),
    score("Haiden Deegan", 5, 4, { riderId: "haiden", scheduledEventId: "shared-showdown", divisionRegion: undefined }),
    score("East Region Rider", 2, 2, { riderId: "east-rider", divisionRegion: "East" }),
    score("East Region Rider", 5, 3, { riderId: "east-rider", scheduledEventId: "shared-showdown", divisionRegion: undefined })
  ]
};
const deeganEast = api.buildSupercrossRegionalChampionshipTotals(eastWestProfileDatabase, 2026, "East");
const deeganWest = api.buildSupercrossRegionalChampionshipTotals(eastWestProfileDatabase, 2026, "West");
assert.equal(deeganEast.has("haidendeegan"), false, "Haiden Deegan stays out of 250 East because his 2026 assignment is West");
assert.equal(deeganWest.get("haidendeegan"), 43, "Haiden Deegan's West round plus shared Showdown points count in West");
assert.equal(deeganEast.get("eastregionrider"), 42, "East rider's East round and shared Showdown points count in East");
assert.equal(deeganWest.has("eastregionrider"), false, "East rider does not appear in 250 West");

// A rider can race 450 on one coast while contesting the opposite 250 coast.
// Their generic athlete divisionRegion belongs to the 450 entry and must not
// override the region found in their 250 Supercross results.
const crossCoastDatabase = {
  seasonYear: 2026,
  sourceDiagnostics: { activeYear: 2026 },
  athletes: [
    { id: "cross-coast", name: "Cross Coast Rider", primarySeries: "450", divisionRegion: "East", secondarySeries: ["250"] },
    { id: "secondary-west", name: "Secondary West Rider", primarySeries: "450", divisionRegion: "East", secondarySeries: ["250 West"] },
    { id: "primary-250-cross", name: "Primary 250 Cross Coast Rider", primarySeries: "250", divisionRegion: "East", secondarySeries: ["450"] }
  ],
  schedule: [],
  scores: [
    score("Cross Coast Rider", 1, 3, { riderId: "cross-coast", divisionRegion: "West" }),
    score("Cross Coast Rider", 2, 4, { riderId: "cross-coast", divisionRegion: "East/West" }),
    score("Cross Coast Rider", 1, 1, { riderId: "cross-coast", division: "450", divisionRegion: "East" }),
    score("Secondary West Rider", 2, 5, { riderId: "secondary-west", divisionRegion: "East/West" }),
    score("Secondary West Rider", 1, 1, { riderId: "secondary-west", division: "450", divisionRegion: "East" }),
    score("Primary 250 Cross Coast Rider", 1, 1, { riderId: "primary-250-cross", divisionRegion: "West" }),
    score("Primary 250 Cross Coast Rider", 2, 2, { riderId: "primary-250-cross", divisionRegion: "East/West" }),
    score("Primary 250 Cross Coast Rider", 1, 1, { riderId: "primary-250-cross", division: "450", divisionRegion: "East" })
  ]
};
const crossCoastRegions = api.buildSupercrossRiderPrimaryRegions(crossCoastDatabase, 2026);
assert.equal(crossCoastRegions.get("crosscoastrider"), "west", "250 West results determine the 250 coast even when the athlete profile records 450 East");
assert.equal(crossCoastRegions.get("secondarywestrider"), "west", "an explicitly tagged 250 West secondary class is respected over the generic 450 East region");
assert.equal(crossCoastRegions.get("primary250crosscoastrider"), "west", "250 West result data takes precedence over a generic profile coast even when 250 is the primary class");
assert.equal(api.isSupercross250Record(api.enrichScore(crossCoastDatabase.scores[2], crossCoastDatabase)), false, "a 450 East result is not treated as a 250 result when the athlete profile's primary class is 250");
const crossCoastEast = api.buildSupercrossRegionalChampionshipTotals(crossCoastDatabase, 2026, "East");
const crossCoastWest = api.buildSupercrossRegionalChampionshipTotals(crossCoastDatabase, 2026, "West");
assert.equal(crossCoastEast.has("crosscoastrider"), false, "a rider racing 250 West is not listed in 250 East because of 450 East participation");
assert.equal(crossCoastWest.get("crosscoastrider"), 38, "250 West-only and shared Showdown points both count in the 250 West championship");
assert.equal(crossCoastEast.has("secondarywestrider"), false, "a 250 West secondary class is not misclassified by the 450 East profile region");
assert.equal(crossCoastWest.get("secondarywestrider"), 17, "a rider with only a shared round uses their explicit 250 West secondary-class assignment");
assert.equal(crossCoastWest.get("primary250crosscoastrider"), 47, "250 result coast wins over an opposite-coast 450 profile snapshot");
assert.equal(crossCoastEast.has("primary250crosscoastrider"), false, "the same rider is not pulled into East by their 450 East result");
// Historical seasons use saved season result metadata instead of allowing a
// current athlete profile to rewrite a rider's old East/West assignment.
const historicalRegionDatabase = {
  seasonYear: 2026,
  athletes: [{ id: "historical-rider", name: "Historical East Rider", primarySeries: "250 West" }],
  schedule: [],
  scores: [score("Historical East Rider", 1, 2, { riderId: "historical-rider", seasonYear: 2025, divisionRegion: "East" })]
};
assert.equal(api.buildSupercrossRegionalChampionshipTotals(historicalRegionDatabase, 2025, "East").get("historicaleastrider"), 22, "historical championship region comes from that season's result data");
assert.equal(api.buildSupercrossRegionalChampionshipTotals(historicalRegionDatabase, 2025, "West").has("historicaleastrider"), false, "current profile coast does not overwrite a historical season's coast");

// Riders with only a shared Showdown appearance still go to their profile's
// coast, rather than being duplicated across both championship tables.
const sharedShowdownDatabase = {
  seasonYear: 2026,
  sourceDiagnostics: { activeYear: 2026 },
  athletes: [
    { id: "showdown-east-profile", name: "Showdown Only East Profile", primarySeries: "250 East", divisionRegion: "East" },
    { id: "showdown-west-profile", name: "Showdown Only West Profile", primarySeries: "250 West", divisionRegion: "West" }
  ],
  schedule: [{
    id: "east-west-showdown", series: "SMX", round: 5, name: "East/West Showdown",
    eventType: "Supercross", division: "250", divisionRegion: "East/West", date: "2026-02-07"
  }],
  scores: [
    score("Showdown Only East Profile", 5, 4, { riderId: "showdown-east-profile", scheduledEventId: "east-west-showdown", divisionRegion: undefined }),
    score("Showdown Only West Profile", 5, 7, { riderId: "showdown-west-profile", scheduledEventId: "east-west-showdown", divisionRegion: undefined })
  ]
};
const sharedEastTotals = api.buildSupercrossRegionalChampionshipTotals(sharedShowdownDatabase, 2026, "East");
const sharedWestTotals = api.buildSupercrossRegionalChampionshipTotals(sharedShowdownDatabase, 2026, "West");
assert.equal(sharedEastTotals.get("showdownonlyeastprofile"), 18, "East-profile rider with only a shared-round result appears in 250 East");
assert.equal(sharedWestTotals.has("showdownonlyeastprofile"), false, "East-profile rider does not appear in 250 West");
assert.equal(sharedEastTotals.has("showdownonlywestprofile"), false, "West-profile rider does not appear in 250 East");
assert.equal(sharedWestTotals.get("showdownonlywestprofile"), 15, "West-profile rider with only a shared-round result appears in 250 West");
const enrichedSharedEastProfile = api.enrichScore(sharedShowdownDatabase.scores[0], sharedShowdownDatabase);
assert.deepEqual(Array.from(api.supercrossRecordRegions(enrichedSharedEastProfile)), ["east", "west"], "scheduled shared-round metadata remains available for event labels");
assert.deepEqual(Array.from(api.championshipDivisionLabels(enrichedSharedEastProfile)), ["250 East", "250 West"], "shared event metadata keeps both regional championship filters available");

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
assert.equal(moto1Totals.get("motoridera"), 62, "Pro Motocross starts from zero after Supercross and includes both prior motos plus current Moto 1 (25 + 20 + 17)");
assert.equal(moto1Totals.get("motoriderb"), 72, "Moto 1 totals include only prior-round motos and the current Moto 1");
const selectedMoto2 = { ...selectedMoto1, scoringPhase: "Moto 2", records: [mxScore("Moto Rider A", 2, "Moto 2", 2), mxScore("Moto Rider B", 2, "Moto 2", 1)] };
const moto2Totals = api.buildRaceChampionshipTotals(motocrossDatabase, selectedMoto2);
assert.equal(moto2Totals.get("motoridera"), 84, "Moto 2 totals add both current-round motos without carrying Supercross points");
assert.equal(moto2Totals.get("motoriderb"), 97, "Moto 2 totals add both current-round motos");
const motoTable = api.raceResultTable(selectedMoto2.records, null, 2026, moto2Totals, "motocross");
assert.match(motoTable, /<th>Points Scored<\/th><th>Championship Points<\/th>/);
assert.match(motoTable, /<td class="archive-supercross-points-cell">22<\/td>/, "the selected Moto 2 uses the same place-points schedule");
assert.doesNotMatch(api.raceResultTable(selectedMoto2.records, null, 2026), /Championship Points/, "athlete-history result tables remain unchanged");



// MotoGP scores Saturday Sprints and Sunday Grand Prix races separately, but
// both sessions contribute to one season championship total.
const motogpGrandPrixSchedule = [25, 20, 16, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
const motogpSprintSchedule = [12, 9, 7, 6, 5, 4, 3, 2, 1];
for (let place = 1; place <= 15; place++) {
  assert.equal(api.pointsForRacePlace(place, 2026, "motogp"), motogpGrandPrixSchedule[place - 1], `MotoGP Sunday Grand Prix ${place}th place scoring`);
}
assert.equal(api.pointsForRacePlace(16, 2026, "motogp"), null, "MotoGP Sunday Grand Prix awards points only to the top 15");
for (let place = 1; place <= 9; place++) {
  assert.equal(api.pointsForRacePlace(place, 2026, "motogpSprint"), motogpSprintSchedule[place - 1], `MotoGP Saturday Sprint ${place}th place scoring`);
}
assert.equal(api.pointsForRacePlace(10, 2026, "motogpSprint"), null, "MotoGP Sprint awards points only to the top 9");
assert.equal(api.pointsForRacePlace(1, 2023, "motogp"), 25, "MotoGP scoring is available for all archived MotoGP seasons");
assert.equal(api.pointsRaceKind({ series: "MotoGP", eventType: "MotoGP", scoringPhase: "Sprint" }), "motogpSprint");
assert.equal(api.pointsRaceKind({ series: "MotoGP", eventType: "MotoGP", scoringPhase: "Grand Prix" }), "motogp");
assert.equal(api.pointsRaceKind({ series: "MotoGP", eventType: "Sprint", scoringPhase: "" }), "motogpSprint", "MotoGP Sprint event types are identified from the series and event type");

const motogpScore = (riderName, round, phase, place, extras = {}) => ({
  riderName, seasonYear: 2026, series: "MotoGP", division: "MotoGP",
  eventType: "MotoGP", scoringPhase: phase, event: `Grand Prix ${round}`, round,
  eventDate: phase === "Sprint" ? `2026-03-${String(round * 7).padStart(2, "0")}` : `2026-03-${String(round * 7 + 1).padStart(2, "0")}`,
  place, ...extras
});
const motogpDatabase = {
  seasonYear: 2026, athletes: [], schedule: [], scores: [
    motogpScore("MotoGP Rider A", 1, "Sprint", 1),
    motogpScore("MotoGP Rider A", 1, "Grand Prix", 2),
    motogpScore("MotoGP Rider A", 2, "Sprint", 3),
    motogpScore("MotoGP Rider A", 2, "Grand Prix", 1),
    motogpScore("MotoGP Rider B", 1, "Sprint", 2),
    motogpScore("MotoGP Rider B", 1, "Grand Prix", 1),
    motogpScore("MotoGP Rider B", 2, "Sprint", 1),
    motogpScore("MotoGP Rider B", 2, "Grand Prix", 3),
    motogpScore("MotoGP Rider A", 2, "Qualifying 2", 1),
    motogpScore("MotoGP Rider A", 3, "Sprint", 1) // Later event must not count yet.
  ]
};
const selectedMotoGPSprint = {
  year: 2026, series: "MotoGP", division: "MotoGP", eventType: "MotoGP",
  scoringPhase: "Sprint", round: 2, eventDate: "2026-03-14",
  records: [motogpScore("MotoGP Rider A", 2, "Sprint", 3), motogpScore("MotoGP Rider B", 2, "Sprint", 1)]
};
assert.equal(api.pointsRaceKind(selectedMotoGPSprint), "motogpSprint");
assert.equal(api.isPointsRaceGroup(selectedMotoGPSprint), true);
assert.equal(api.isPointsRaceRecord(motogpScore("MotoGP Rider A", 2, "Qualifying 2", 1)), false, "MotoGP qualifying does not score championship points");
const motoGPSprintTotals = api.buildRaceChampionshipTotals(motogpDatabase, selectedMotoGPSprint);
assert.equal(motoGPSprintTotals.get("motogpridera"), 39, "Sprint selected-session totals include the previous round's Sprint and Grand Prix plus the current Sprint");
assert.equal(motoGPSprintTotals.get("motogpriderb"), 46, "Sprint selected-session totals include previous full weekend points plus current Sprint points");
const selectedMotoGPRace = {
  ...selectedMotoGPSprint, scoringPhase: "Grand Prix", eventDate: "2026-03-15",
  records: [motogpScore("MotoGP Rider A", 2, "Grand Prix", 1), motogpScore("MotoGP Rider B", 2, "Grand Prix", 3)]
};
assert.equal(api.pointsRaceKind(selectedMotoGPRace), "motogp");
const motoGPRaceTotals = api.buildRaceChampionshipTotals(motogpDatabase, selectedMotoGPRace);
assert.equal(motoGPRaceTotals.get("motogpridera"), 64, "Sunday Grand Prix totals include the current weekend's Sprint and Grand Prix points");
assert.equal(motoGPRaceTotals.get("motogpriderb"), 62, "Sunday Grand Prix totals include the current weekend's Sprint and Grand Prix points");
assert.deepEqual(
  api.sortChampionshipResults(selectedMotoGPSprint.records, "championship", motoGPSprintTotals).map(record => record.riderName),
  ["MotoGP Rider B", "MotoGP Rider A"],
  "MotoGP results support the existing cumulative Championship Points sort"
);
const motoGPSprintTable = api.raceResultTable(selectedMotoGPSprint.records, null, 2026, motoGPSprintTotals, "motogpSprint");
assert.match(motoGPSprintTable, /<td class="archive-supercross-points-cell">7<\/td>/, "Sprint Points Scored uses the Sprint schedule");
const motoGPRaceTable = api.raceResultTable(selectedMotoGPRace.records, null, 2026, motoGPRaceTotals, "motogp");
assert.match(motoGPRaceTable, /<td class="archive-supercross-points-cell">25<\/td>/, "Sunday Points Scored uses the Grand Prix schedule");

// Historical Supercross (2018–2023) uses the 26–1 schedule and keeps a
// separate championship total that does not include Pro Motocross results.
const oldSxScore = (riderName, round, place, extras = {}) => ({
  riderName, seasonYear: 2023, series: "SMX", division: "250",
  eventType: "Supercross", scoringPhase: "Main Event",
  event: `SX Round ${round}`, round,
  eventDate: `2023-01-${String(round + 1).padStart(2, "0")}`,
  place, ...extras
});
const historicSxDatabase = {
  seasonYear: 2023, athletes: [], schedule: [], scores: [
    oldSxScore("Historic SX Rider", 1, 1),
    oldSxScore("Historic SX Rider", 2, 2),
    oldSxScore("Historic SX Rider", 3, 22),
    oldSxScore("Historic SX Rider", 1, 1, { eventType: "Motocross", scoringPhase: "Moto 1" }),
    oldSxScore("Historic SX Rider", 2, 1, { scoringPhase: "Heat 1" })
  ]
};
const historicSxGroup = {
  year: 2023, series: "SMX", division: "250", eventType: "Supercross",
  scoringPhase: "Main Event", round: 2, eventDate: "2023-01-03",
  records: [oldSxScore("Historic SX Rider", 2, 2)]
};
const historicSxTotals = api.buildRaceChampionshipTotals(historicSxDatabase, historicSxGroup);
assert.equal(api.pointsRacePointsForRecord(historicSxGroup.records[0], "supercross"), 23, "2023 Supercross 2nd place earns 23 points");
assert.equal(historicSxTotals.get("historicsxrider"), 49, "2023 Supercross cumulative points use 26 + 23 and exclude Pro Motocross");
const historicSxTable = api.raceResultTable(historicSxGroup.records, null, 2023, historicSxTotals, "supercross");
assert.match(historicSxTable, /<td class="archive-supercross-points-cell">23<\/td><td class="archive-supercross-points-cell archive-supercross-championship-points">49<\/td>/);

// Historical Pro Motocross (2023 and earlier) awards its 25–1 schedule to
// each moto independently, accumulates only Motocross points and has no SX carry.
const oldMxScore = (riderName, round, phase, place, extras = {}) => ({
  riderName, seasonYear: 2023, series: "SMX", division: "450",
  eventType: "Motocross", scoringPhase: phase,
  event: `National ${round}`, round,
  eventDate: `2023-05-${String(round + 1).padStart(2, "0")}`,
  place, ...extras
});
const historicMxDatabase = {
  seasonYear: 2023, athletes: [], schedule: [], scores: [
    oldMxScore("Historic MX Rider", 1, "Moto 1", 1),
    oldMxScore("Historic MX Rider", 1, "Moto 2", 2),
    oldMxScore("Historic MX Rider", 2, "Moto 1", 5),
    oldMxScore("Historic MX Rider", 2, "Moto 2", 20),
    oldMxScore("Historic MX Rider", 3, "Moto 1", 1), // Later round must not count.
    oldMxScore("Historic MX Rider", 1, "Moto 1", 1, { eventType: "Supercross" })
  ]
};
const historicMxGroup = {
  year: 2023, series: "SMX", division: "450", eventType: "Motocross",
  scoringPhase: "Moto 2", round: 2, eventDate: "2023-05-03",
  records: [oldMxScore("Historic MX Rider", 2, "Moto 2", 20)]
};
const historicMxTotals = api.buildRaceChampionshipTotals(historicMxDatabase, historicMxGroup);
assert.equal(api.pointsRacePointsForRecord(historicMxGroup.records[0], "motocross"), 1, "2023 Pro Motocross 20th place earns one point per moto");
assert.equal(historicMxTotals.get("historicmxrider"), 64, "2023 Pro Motocross cumulative points add prior and current motos only (25 + 22 + 16 + 1), excluding Supercross");
const historicMxTable = api.raceResultTable(historicMxGroup.records, null, 2023, historicMxTotals, "motocross");
assert.match(historicMxTable, /<td class="archive-supercross-points-cell">1<\/td><td class="archive-supercross-points-cell archive-supercross-championship-points">64<\/td>/);

// SMX 2023 follows the same playoff format as 2024–2026: use the 25–0
// playoff schedule, seed from combined historical SX + Pro MX regular-season
// points (using each series' own 2023 schedule), then double/triple rounds 30/31.
const historicSmxScore = (riderName, eventType, round, phase, place) => ({
  riderName, seasonYear: 2023, series: "SMX", division: "250",
  eventType, scoringPhase: phase, event: `${eventType} ${round}`, round,
  eventDate: eventType === "Supercross" ? `2023-01-${String(round).padStart(2, "0")}`
    : eventType === "Motocross" ? `2023-06-${String(round - 17).padStart(2, "0")}`
      : `2023-09-${String(round - 20).padStart(2, "0")}`,
  place
});
const historicSmxDatabase = {
  seasonYear: 2023, athletes: [], schedule: [], scores: [
    historicSmxScore("Historic SMX A", "Supercross", 1, "Main Event", 1),
    historicSmxScore("Historic SMX A", "Motocross", 18, "Moto 1", 1),
    historicSmxScore("Historic SMX A", "Motocross", 18, "Moto 2", 1),
    historicSmxScore("Historic SMX A", "SMX", 29, "Main Event", 1),
    historicSmxScore("Historic SMX A", "SMX", 30, "Main Event", 2),
    historicSmxScore("Historic SMX A", "SMX", 31, "Main Event", 3),
    historicSmxScore("Historic SMX B", "Supercross", 1, "Main Event", 2),
    historicSmxScore("Historic SMX B", "Motocross", 18, "Moto 1", 2),
    historicSmxScore("Historic SMX B", "Motocross", 18, "Moto 2", 2),
    historicSmxScore("Historic SMX B", "SMX", 29, "Main Event", 2),
    historicSmxScore("Historic SMX B", "SMX", 30, "Main Event", 1),
    historicSmxScore("Historic SMX B", "SMX", 31, "Main Event", 2)
  ]
};
const historicSelectedSmx30 = {
  year: 2023, series: "SMX", division: "250", eventType: "SMX",
  scoringPhase: "Main Event", round: 30, eventDate: "2023-09-10",
  records: [
    historicSmxScore("Historic SMX A", "SMX", 30, "Main Event", 2),
    historicSmxScore("Historic SMX B", "SMX", 30, "Main Event", 1)
  ]
};
assert.equal(api.pointsForRacePlace(1, 2023, "smx"), 25, "2023 SMX uses the 25–0 playoff schedule rather than historical SX or MX scoring");
assert.equal(api.pointsForRacePlace(22, 2023, "smx"), 0, "2023 SMX awards zero points for 22nd place");
assert.equal(api.isPointsRaceGroup(historicSelectedSmx30), true, "2023 SMX playoff results display points columns");
assert.equal(api.pointsRacePointsForRecord(historicSelectedSmx30.records[0], "smx"), 44, "2023 SMX round 30 doubles the 22 points for second place");
const historicSmx30Totals = api.buildRaceChampionshipTotals(historicSmxDatabase, historicSelectedSmx30);
assert.equal(historicSmx30Totals.get("historicsmxa"), 94, "2023 SMX seeds the combined SX + MX leader with 25, then adds round 29 and double round 30 points");
assert.equal(historicSmx30Totals.get("historicsmxb"), 94, "2023 SMX applies the 22-point second seed before playoff results");
const historicSmx31Group = {
  ...historicSelectedSmx30, round: 31, eventDate: "2023-09-17",
  records: [
    historicSmxScore("Historic SMX A", "SMX", 31, "Main Event", 3),
    historicSmxScore("Historic SMX B", "SMX", 31, "Main Event", 2)
  ]
};
const historicSmx31Totals = api.buildRaceChampionshipTotals(historicSmxDatabase, historicSmx31Group);
assert.equal(api.pointsRacePointsForRecord(historicSmx31Group.records[0], "smx"), 60, "2023 SMX round 31 triples third-place points");
assert.equal(historicSmx31Totals.get("historicsmxa"), 154, "2023 SMX championship total carries seed points and rounds 29–31 including the triple-point final");
const historicSmxTable = api.raceResultTable(historicSmx31Group.records, null, 2023, historicSmx31Totals, "smx");
assert.match(historicSmxTable, /<td class="archive-supercross-points-cell">60<\/td>/);
assert.match(historicSmxTable, /<td class="archive-supercross-points-cell archive-supercross-championship-points">154<\/td>/);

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
assert.equal(smx30Totals.get("playoffridera"), 94, "SMX total starts with a combined SX + Pro Motocross seed allocation, then adds round 29 and round-30 double points");
const selectedSmx31 = {
  ...selectedSmx30, round: 31, eventDate: "2026-09-11",
  records: [smxScore("Playoff Rider A", 31, 3), smxScore("Playoff Rider B", 31, 2)]
};
const smx31Totals = api.buildRaceChampionshipTotals(smxDatabase, selectedSmx31);
assert.equal(api.pointsRacePointsForRecord(selectedSmx31.records[0], "smx"), 60, "SMX round 31 triples 20 points for third place");
assert.equal(smx31Totals.get("playoffridera"), 154, "SMX keeps its combined SX + Pro Motocross seed allocation, then adds rounds 29–31 with the double/triple multipliers");
const smxTable = api.raceResultTable(selectedSmx31.records, null, 2026, smx31Totals, "smx");
assert.match(smxTable, /<td class="archive-supercross-points-cell">60<\/td>/);
assert.match(smxTable, /<td class="archive-supercross-points-cell archive-supercross-championship-points">154<\/td>/);

// SMX seed rankings use combined Supercross + Pro Motocross regular-season
// points, independently for each class. SX points remain separate from the
// Pro MX championship total but are included when the SMX seeds are calculated.
const seedScore = (riderName, eventType, round, phase, place, division = "250") => ({
  riderName, seasonYear: 2026, series: "SMX", division, eventType,
  scoringPhase: phase, event: `${eventType} ${round}`, round,
  eventDate: eventType === "Supercross" ? `2026-01-${String(round).padStart(2, "0")}` : `2026-06-${String(round - 17).padStart(2, "0")}`,
  place
});
const seedScores = [];
for (let rank = 1; rank <= 21; rank++) {
  const riderName = `Seed Rider ${rank}`;
  // Rider 21 wins Supercross, then finishes 20th in each Pro MX moto.
  // That combined total moves them into the top 20 SMX seeds even though
  // they are outside the top 20 in the Pro MX standings alone.
  seedScores.push(seedScore(riderName, "Supercross", 1, "Main Event", rank === 21 ? 1 : 22));
  const mxPlace = rank === 21 ? 20 : rank;
  seedScores.push(seedScore(riderName, "Motocross", 18, "Moto 1", mxPlace));
  seedScores.push(seedScore(riderName, "Motocross", 18, "Moto 2", mxPlace));
}
// Add a separate 450 field so the two classes cannot affect one another.
for (let rank = 1; rank <= 2; rank++) {
  seedScores.push(seedScore(`450 Seed Rider ${rank}`, "Motocross", 18, "Moto 1", rank, "450"));
  seedScores.push(seedScore(`450 Seed Rider ${rank}`, "Motocross", 18, "Moto 2", rank, "450"));
}
const seedDatabase = { seasonYear: 2026, athletes: [], schedule: [], scores: seedScores };
const smx250Group = { year: 2026, series: "SMX", division: "250", eventType: "SMX", round: 29, scoringPhase: "Main Event", records: [] };
const smx450Group = { ...smx250Group, division: "450" };
const seed250 = api.buildSmxSeedPoints(seedDatabase, smx250Group);
const seed450 = api.buildSmxSeedPoints(seedDatabase, smx450Group);
assert.equal(seed250.get("seedrider1"), 25, "250 Pro MX leader remains the top combined-points seed");
assert.equal(seed250.get("seedrider2"), 22, "second in combined 250 regular-season points receives 22 SMX seed points");
assert.equal(seed250.get("seedrider21"), 14, "Supercross points combine with Pro MX points to move Rider 21 into the eighth SMX seed");
assert.equal(seed250.has("seedrider20"), false, "the rider in 20th on combined points falls outside the top 20 after Rider 21's Supercross points are included");
assert.equal(seed450.get("450seedrider1"), 25, "450 class is seeded independently from its own combined regular-season standings");
assert.equal(seed450.get("450seedrider2"), 22, "second in 450 combined points receives 22 SMX seed points");
assert.equal(seed450.has("seedrider1"), false, "250 riders do not enter the 450 seed standings");

assert.equal(api.isPointsRaceGroup({ ...selectedGroup, year: 2023 }), true, "2018–2023 Supercross race results display historical points");
assert.equal(api.isPointsRaceGroup({ ...selectedGroup, year: 2017 }), false, "Supercross points are not displayed before 2018");
assert.equal(api.isPointsRaceGroup({ ...selectedMoto1, year: 2023 }), true, "2023 Pro Motocross race results display historical moto points");
assert.equal(api.isPointsRaceGroup({ ...selectedMoto1, year: 2018 }), true, "Pro Motocross historical points are available for older seasons");
assert.equal(api.isPointsRaceGroup({ ...selectedSmx30, year: 2023 }), true, "2023 SMX uses the same playoff scoring and championship-points behavior as 2024–2026");
assert.equal(api.isPointsRaceGroup({ ...selectedSmx30, year: 2022 }), false, "SMX scoring remains limited to the 2023–2026 seasons");
assert.equal(api.isPointsRaceRecord({ ...mxScore("Out of range", 1, "Moto 1", 1), seasonYear: 2027 }), false);
assert.deepEqual(
  api.sortChampionshipResults(selectedSmx31.records, "championship", vm.runInContext('new Map([["playoffridera", 201], ["playoffriderb", 250]])', context)).map(record => record.riderName),
  ["Playoff Rider B", "Playoff Rider A"],
  "Championship Points sorting works for Motocross, SMX and MotoGP"
);

console.log("Archive Supercross, Pro Motocross, SMX and MotoGP championship-points checks passed.");
