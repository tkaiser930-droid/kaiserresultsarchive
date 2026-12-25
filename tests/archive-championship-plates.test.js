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
  "championshipStandingsPlateRecord"
].map(extractFunction).join("\n");

const context = {
  clean: value => String(value ?? "").trim(),
  norm: value => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, ""),
  esc: value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch])),
  nationalityFlag: () => "",
  historicalTeamBrandConfig: () => ({ number: "#222222", color: "#222222" })
};
vm.createContext(context);
vm.runInContext(`${functions}\nglobalThis.renderPlate = numberPlate;\nglobalThis.standingsPlateRecord = championshipStandingsPlateRecord;`, context);

function assertPlate(record, row, expectedBackground, expectedInk, label, isCurrent = false) {
  const adjusted = context.standingsPlateRecord(record, row, isCurrent);
  const html = context.renderPlate(adjusted);
  assert.match(html, new RegExp(`--number-color:${expectedBackground};--number-ink:${expectedInk}`), label);
  return adjusted;
}

const regular250 = {
  riderNumber: "1", riderName: "Rider", division: "250", riderClass: "250",
  series: "SMX", manufacturer: "Yamaha",
  riderNumberPlateBackgroundAtScoring: "#E60012", riderNumberPlateInkAtScoring: "#FFFFFF",
  riderPointsLeaderAtScoring: true
};
const regular450 = { ...regular250, riderNumber: "2", division: "450", riderClass: "450", manufacturer: "Honda" };

// Archived Supercross and Motocross leaders use red even when their latest
// race snapshot recorded another plate. The other riders revert to class style.
assertPlate(regular250, { series: "Supercross", place: 1 }, "#E60012", "#FFFFFF", "archived Supercross leader gets the red plate");
assertPlate(regular250, { series: "Supercross", place: 2 }, "#000000", "#FFFFFF", "archived Supercross non-leader returns to normal 250 styling");
assertPlate(regular450, { series: "Motocross", place: 1 }, "#E60012", "#FFFFFF", "archived Motocross leader gets the red plate");
assertPlate(regular450, { series: "Motocross", place: 2 }, "#FFFFFF", "#000000", "archived Motocross non-leader returns to normal 450 styling");

const reigningChampion = {
  ...regular250,
  riderNumber: "3",
  riderPointsLeaderAtScoring: false,
  riderSMXChampionAtScoring: true,
  riderNumberPlateBackgroundAtScoring: "#000000",
  riderNumberPlateInkAtScoring: "#FFFFFF"
};
assertPlate(reigningChampion, { series: "Supercross", place: 2 }, "#6B2FB9", "#F2D16B", "reigning SMX champion keeps the purple/gold plate in archived Supercross");
assertPlate(reigningChampion, { series: "Motocross", place: 2 }, "#6B2FB9", "#F2D16B", "reigning SMX champion keeps the purple/gold plate in archived Motocross");
assertPlate(reigningChampion, { series: "Supercross", place: 1 }, "#E60012", "#F2D16B", "combined reigning SMX champion and points leader gets gold numbers on red");
const reigningChampionAndLeader = {
  ...reigningChampion,
  riderPointsLeaderAtScoring: true,
  riderNumberPlateBackgroundAtScoring: "#6B2FB9",
  riderNumberPlateInkAtScoring: "#F2D16B"
};
assertPlate(reigningChampionAndLeader, { series: "Supercross", place: 1 }, "#E60012", "#F2D16B", "reigning SMX champion who leads points gets gold numbers on red even when saved colors differ");
assertPlate(reigningChampionAndLeader, { series: "Motocross", place: 1 }, "#E60012", "#F2D16B", "combined reigning champion and points leader plate also applies in Motocross");

const archivedChampionLeader = context.standingsPlateRecord(reigningChampion, { series: "Supercross", place: 1 }, false);
assert.equal(archivedChampionLeader.riderPointsLeaderAtScoring, true, "archived points leader flag is retained");
assert.equal(archivedChampionLeader.riderSMXChampionAtScoring, true, "archived reigning SMX champion flag is retained when they also lead points");
assert.match(context.renderPlate(archivedChampionLeader), /--number-color:#E60012;--number-ink:#F2D16B/, "archived standings combine reigning champion and points leader plate colors");

// In archived SMX standings, the playoff championship leader is the SMX
// champion. The latest ordinary points-leader snapshot must not override it.
assertPlate(regular450, { series: "SMX", place: 1 }, "#6B2FB9", "#F2D16B", "archived SMX championship leader gets the reigning champion plate");
assertPlate(reigningChampion, { series: "SMX", place: 2 }, "#000000", "#FFFFFF", "archived SMX non-leaders use normal class styling");

// Current-season standings keep the original scoring-time plate snapshot and
// all non-SX/MX/SMX championships are left untouched.
const currentAdjusted = context.standingsPlateRecord(regular250, { series: "Supercross", place: 2 }, true);
assert.equal(currentAdjusted, regular250, "current season uses the exact existing plate record");
const otherSeriesAdjusted = context.standingsPlateRecord(regular250, { series: "MXGP", place: 1 }, false);
assert.equal(otherSeriesAdjusted, regular250, "other championship series are not modified");

assert.match(source, /const plateRecord = championshipStandingsPlateRecord\(record, row, current\)/, "Championship table renders the season-aware plate record");

console.log("Archived Championship Supercross, Motocross and SMX plate-style checks passed.");
