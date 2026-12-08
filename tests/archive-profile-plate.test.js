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
  "athletePlateSnapshotFromRecord",
  "athleteProfileNumberPlateHTML",
  "athleteHistoryNumberPlateHTML"
].map(extractFunction).join("\n");

const context = {
  clean: value => String(value ?? "").trim(),
  norm: value => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, ""),
  esc: value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch])),
  nationalityFlag: () => "",
  historicalTeamBrandConfig: () => ({ color: "#222222" })
};
vm.createContext(context);
vm.runInContext(`${functions}\nglobalThis.renderProfilePlate = athleteProfileNumberPlateHTML;\nglobalThis.renderHistoryPlate = athleteHistoryNumberPlateHTML;`, context);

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

console.log("Athlete history rows use each scored result's champion/leader plate snapshot; profile heading remains unchanged.");
