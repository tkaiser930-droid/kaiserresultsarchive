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
  "numberPlate",
  "findAthleteScore",
  "athletePlateSnapshotFromRecord",
  "athleteProfileNumberPlateHTML",
  "athleteHistoryNumberPlateHTML",
  "athleteSeriesList",
  "athleteNumberForClass",
  "athleteClassForDisplay",
  "latestAthleteClassResult",
  "athleteDirectoryNumberPlateHTML"
].map(extractFunction).join("\n");

const context = {
  clean: value => String(value ?? "").trim(),
  norm: value => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, ""),
  esc: value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch])),
  nationalityFlag: () => "",
  historicalTeamBrandConfig: () => ({ color: "#222222" })
};
vm.createContext(context);
vm.runInContext(`${functions}\nglobalThis.renderProfilePlate = athleteProfileNumberPlateHTML;\nglobalThis.renderHistoryPlate = athleteHistoryNumberPlateHTML;\nglobalThis.renderDirectoryPlate = athleteDirectoryNumberPlateHTML;\nglobalThis.latestClassResult = latestAthleteClassResult;`, context);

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

console.log("Athlete directory and history table use class-specific scoring-time number-plate styling; class numbers and profile heading remain unchanged.");
