"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "archive.js"), "utf8");

function extractFunction(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Missing ${name} function`);
  const next = source.indexOf("\nfunction ", start + 1);
  return source.slice(start, next === -1 ? source.length : next);
}

const functions = [
  "seriesForDivision",
  "plateColors",
  "isMxonRecord",
  "numberPlate",
  "findAthleteScore",
  "athletePlateSnapshotFromRecord",
  "athleteHistoryRaceTeamValue",
  "athleteProfileNumberPlateHTML",
  "athleteHistoryNumberPlateHTML",
  "athleteSeriesList",
  "athleteNumberForClass",
  "athleteClassForDisplay",
  "latestAthleteClassResult",
  "athleteDirectoryNumberPlateHTML",
  "selectedAthleteBanner",
  "raceResultTable"
].map(extractFunction).join("\n");

const context = {
  clean: value => String(value ?? "").trim(),
  norm: value => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, ""),
  esc: value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch])),
  nationalityFlag: code => ({ US: "🇺🇸", NZ: "🇳🇿", GB: "🇬🇧" }[String(code || "").toUpperCase()] || ""),
  historicalTeamBrandConfig: () => ({ color: "#222222" }),
  teamColor: () => "#222222",
  historicalSelectedBrandHTML: () => '<div class="historical-race-selected-brand-logo-wrap"></div>',
  scoreBonusText: () => "—",
  manufacturerBadge: value => `<span>${value}</span>`,
  ordinalPlace: value => `${value}th`
};
vm.createContext(context);
vm.runInContext(`${functions}\nglobalThis.renderProfilePlate = athleteProfileNumberPlateHTML;\nglobalThis.renderHistoryPlate = athleteHistoryNumberPlateHTML;\nglobalThis.historyRaceTeam = athleteHistoryRaceTeamValue;\nglobalThis.renderDirectoryPlate = athleteDirectoryNumberPlateHTML;\nglobalThis.latestClassResult = latestAthleteClassResult;\nglobalThis.renderHistoricalRaceBanner = selectedAthleteBanner;\nglobalThis.renderHistoricalRaceTable = raceResultTable;`, context);

const athlete = {
  id: "rider-1",
  name: "Test Rider",
  number: "18",
  class: "450",
  primarySeries: "SMX",
  manufacturer: "Honda"
};

// The athlete heading keeps its ordinary profile plate. Result-time title styling
// belongs in the athlete-history table, not beside the athlete's name.
const profilePlate = context.renderProfilePlate(athlete);
assert.match(profilePlate, /--number-color:#FFFFFF;--number-ink:#000000/);
assert.match(profilePlate, />18<\/span>/);

assert.equal(context.historyRaceTeam({ raceTeam: "Removed Team" }, { riderRaceTeam: "" }), "", "an explicitly removed historical team stays blank instead of falling back to the current athlete profile");
assert.equal(context.historyRaceTeam({ raceTeam: "Legacy Team" }, {}), "Legacy Team", "legacy history rows without saved team attribution retain the profile fallback");

const pointsLeaderResult = {
  riderNumber: "99",
  riderClass: "450",
  division: "450",
  series: "SMX",
  riderPointsLeaderAtScoring: true,
  riderNumberPlateBackgroundAtScoring: "#E60012",
  riderNumberPlateInkAtScoring: "#FFFFFF"
};
const pointsLeaderHistoryPlate = context.renderHistoryPlate(athlete, pointsLeaderResult);
assert.match(pointsLeaderHistoryPlate, /--number-color:#E60012;--number-ink:#FFFFFF/);
assert.match(pointsLeaderHistoryPlate, />99<\/span>/, "history table shows the number recorded for that result");

const smxChampionPlate = context.renderHistoryPlate(athlete, {
  riderNumber: "99",
  riderClass: "450",
  division: "450",
  series: "SMX",
  riderSMXChampionAtScoring: true,
  riderNumberPlateBackgroundAtScoring: "#6B2FB9",
  riderNumberPlateInkAtScoring: "#F2D16B"
});
assert.match(smxChampionPlate, /--number-color:#6B2FB9;--number-ink:#F2D16B/);
assert.match(smxChampionPlate, />99<\/span>/);

const snapshot = context.athletePlateSnapshotFromRecord(athlete, {
  riderPointsLeaderAtScoring: false,
  riderSMXChampionAtScoring: true,
  riderTripleCrownChampionAtScoring: false,
  riderWorldChampionAtScoring: false,
  riderMXONChampionAtScoring: false,
  riderNumberPlateBackgroundAtScoring: "#6B2FB9",
  riderNumberPlateInkAtScoring: "#F2D16B"
});
assert.equal(snapshot.riderSMXChampionAtScoring, true);
assert.equal(snapshot.riderNumberPlateBackgroundAtScoring, "#6B2FB9");

// The visible athlete-directory badge (the location shown in the user's
// screenshot) adopts the newest scoring-time plate snapshot for the selected
// class while retaining that class's mapped number.
const classFilteredAthlete = {
  id: "class-rider",
  name: "Class Rider",
  number: "19",
  class: "MX2",
  primarySeries: "MX2",
  secondarySeries: ["250"],
  secondaryNumbers: { "250": "109" },
  manufacturer: "KTM"
};
const directoryDatabase = {
  scores: [
    {
      riderId: "class-rider", riderName: "Class Rider", division: "250", riderClass: "250",
      riderNumber: "109", eventDate: "2026-05-01", round: 1,
      riderNumberPlateBackgroundAtScoring: "#000000", riderNumberPlateInkAtScoring: "#FFFFFF"
    },
    {
      riderId: "class-rider", riderName: "Class Rider", division: "250", riderClass: "250",
      riderNumber: "109", eventDate: "2026-08-01", round: 12,
      riderPointsLeaderAtScoring: true,
      riderNumberPlateBackgroundAtScoring: "#E60012", riderNumberPlateInkAtScoring: "#FFFFFF"
    },
    {
      riderId: "class-rider", riderName: "Class Rider", division: "MX2", riderClass: "MX2",
      riderNumber: "19", eventDate: "2026-10-01", round: 18,
      riderSMXChampionAtScoring: true,
      riderNumberPlateBackgroundAtScoring: "#6B2FB9", riderNumberPlateInkAtScoring: "#F2D16B"
    }
  ]
};
const latest250 = context.latestClassResult(directoryDatabase, classFilteredAthlete, "250");
assert.equal(latest250.eventDate, "2026-08-01", "latest result is chosen from the selected class only");
const directory250 = context.renderDirectoryPlate(classFilteredAthlete, "250", directoryDatabase);
assert.match(directory250, /--number-color:#E60012;--number-ink:#FFFFFF/, "athlete directory badge uses selected-class points-leader styling");
assert.match(directory250, />109<\/span>/, "athlete directory badge keeps the filtered class number");
const directoryMx2 = context.renderDirectoryPlate(classFilteredAthlete, "MX2", directoryDatabase);
assert.match(directoryMx2, /--number-color:#6B2FB9;--number-ink:#F2D16B/, "changing class changes the directory badge to that class's latest snapshot");
assert.match(directoryMx2, />19<\/span>/, "primary class badge retains its own number");



// Older historical score records can contain the scoring-time champion flags
// without explicit background/ink fields. They must still render the same
// title plate that was active when that result was recorded (not only PL red).
const historicalSmxChampion = {
  riderNumber: "1", riderName: "Test Rider", series: "SMX", division: "450", riderClass: "450",
  manufacturer: "Honda", riderSMXChampionAtScoring: true
};
const historicalTcsChampion = {
  riderNumber: "2", riderName: "Test Rider", series: "Triple Crown Series", division: "CAN 250", riderClass: "CAN 250",
  manufacturer: "KTM", riderTripleCrownChampionAtScoring: true
};
const historicalWorldChampion = {
  riderNumber: "3", riderName: "Test Rider", series: "MXGP", division: "MXGP", riderClass: "MXGP",
  manufacturer: "Yamaha", riderWorldChampionAtScoring: true
};
const historicalF1WorldChampion = {
  riderNumber: "44", riderName: "Test Driver", series: "F1", division: "F1", riderClass: "F1",
  manufacturer: "Mercedes", riderRaceTeam: "Mercedes AMG Petronas", riderTeamColorAtScoring: "#00D2BE", riderWorldChampionAtScoring: true
};
assert.match(context.numberPlate(historicalSmxChampion), /--number-color:#6B2FB9;--number-ink:#F2D16B/, "historical SMX champion uses purple/gold when explicit saved colors are absent");
assert.match(context.numberPlate(historicalTcsChampion), /--number-color:#6B2FB9;--number-ink:#F2D16B/, "historical Triple Crown champion uses purple/gold when explicit saved colors are absent");
assert.match(context.numberPlate(historicalWorldChampion), /--number-color:#000000;--number-ink:#F2D16B/, "historical MXGP world champion uses black/gold when explicit saved colors are absent");
assert.match(context.numberPlate(historicalF1WorldChampion), /--number-color:#000000;--number-ink:#F2D16B/, "historical F1 world champion overrides the normal team-color plate");
assert.match(context.numberPlate({ ...historicalSmxChampion, riderPointsLeaderAtScoring: true }), /--number-color:#E60012;--number-ink:#FFFFFF/, "points-leader styling retains priority over other championship styling");

// MXON champion plates use the saved scoring-time nationality and their own
// original flag-backed style; the class plate is independent of other titles.
const historicalMxOnChampion = {
  riderNumber: "7", riderName: "Test MXON Rider", series: "MXON", division: "MXON MXGP", riderClass: "MXON MXGP",
  nationality: "NZ", riderMXONChampionAtScoring: true
};
const mxonChampionPlate = context.numberPlate(historicalMxOnChampion);
assert.match(mxonChampionPlate, /race-number-mxon-champion/);
assert.match(mxonChampionPlate, /race-number-mxon-flag/);
assert.match(mxonChampionPlate, /🇳🇿/);
assert.match(mxonChampionPlate, /race-number-mxon-value">7/);

// MXON event score records store the competition division as plain MXGP,
// MX2, or Open. The event's series is the authoritative signal for the
// flag-backed plate and must override ordinary saved class/leader colours.
for (const division of ["MXGP", "MX2", "Open"]) {
  const mxonEventRecord = {
    riderNumber: "25", riderName: "MXON Rider", series: "MXON", division,
    riderClass: division, nationality: "GB",
    riderPointsLeaderAtScoring: true,
    riderNumberPlateBackgroundAtScoring: "#E60012",
    riderNumberPlateInkAtScoring: "#FFFFFF"
  };
  assert.equal(context.isMxonRecord(mxonEventRecord), true, `${division} division is identified as an MXON event`);
  const flagPlate = context.numberPlate(mxonEventRecord);
  assert.match(flagPlate, /race-number-mxon-regular/, `${division} MXON event uses flag plate styling`);
  assert.match(flagPlate, /🇬🇧/, `${division} MXON event uses the scoring-time nationality flag`);
  assert.match(flagPlate, /race-number-mxon-regular-value">25/, `${division} MXON event keeps its saved number`);
  assert.doesNotMatch(flagPlate, /--number-color:#E60012/, `${division} MXON flag style overrides normal saved leader colors`);
}

const mxonOpenChampion = context.numberPlate({
  riderNumber: "7", series: "MXON", division: "Open", nationality: "NZ",
  riderMXONChampionAtScoring: true
});
assert.match(mxonOpenChampion, /race-number-mxon-champion/);
assert.match(mxonOpenChampion, /🇳🇿/);
assert.match(mxonOpenChampion, /race-number-mxon-value">7/);

// Verify both visible parts of the athlete's old-race dropdown use the
// selected historical result record itself, not the athlete's current flags.
const raceDropdownTable = context.renderHistoricalRaceTable([historicalSmxChampion], { id: "rider-1", name: "Test Rider" }, 2024);
assert.match(raceDropdownTable, /--number-color:#6B2FB9;--number-ink:#F2D16B/, "race dropdown classification row uses the historic champion snapshot");
const raceDropdownBanner = context.renderHistoricalRaceBanner(historicalSmxChampion);
assert.match(raceDropdownBanner, /--number-color:#6B2FB9;--number-ink:#F2D16B/, "selected athlete banner uses the historic champion snapshot");

const mxonEventTable = context.renderHistoricalRaceTable([{
  riderNumber: "25", riderName: "MXON Rider", riderId: "mxon-rider",
  series: "MXON", division: "MXGP", riderClass: "MXGP", nationality: "GB", place: 1
}], null, 2026);
assert.match(mxonEventTable, /race-number-mxon-regular/, "historical MXON event classification uses flag-backed number plates");
assert.match(mxonEventTable, /🇬🇧/, "historical MXON event table uses the athlete's country flag");

console.log("Athlete directory, history table, and historical race dropdown preserve scoring-time champion and points-leader number-plate styling, including all MXON event divisions.");
