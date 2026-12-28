"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "archive.js"), "utf8");
function extractFunction(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Missing ${name} function`);
  const next = source.indexOf("\nfunction ", start + 1);
  return source.slice(start, next === -1 ? source.length : next);
}

const context = {
  clean: value => String(value ?? "").trim(),
  norm: value => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "")
};
vm.createContext(context);
const helpers = [
  "athleteSeriesList",
  "athleteNumberForClass",
  "athleteClassForDisplay",
  "athleteClassScoreIndex",
  "athleteSeasonClassScore"
].map(extractFunction).join("\n");
vm.runInContext(`${helpers}\nglobalThis.getNumber = athleteNumberForClass;\nglobalThis.getDisplayClass = athleteClassForDisplay;\nglobalThis.buildClassScores = athleteClassScoreIndex;\nglobalThis.getClassScore = athleteSeasonClassScore;`, context);

const sacha = {
  id: "sacha",
  name: "Sacha Coenen",
  number: "19",
  class: "MX2",
  primarySeries: "MX2",
  secondarySeries: ["250"],
  secondaryNumbers: { "250": "109" }
};
assert.equal(context.getDisplayClass(sacha, "250"), "250");
assert.equal(context.getNumber(sacha, "MX2"), "19", "primary class retains the primary number");
assert.equal(context.getNumber(sacha, "250"), "109", "filtered 250 class displays its saved secondary number");

const scores = [
  { riderId: "sacha", riderName: "Sacha Coenen", division: "MX2", points: 75 },
  { riderId: "sacha", riderName: "Sacha Coenen", division: "250", points: 160 },
  { riderId: "other", riderName: "Other Rider", division: "250", points: 120 },
  { riderId: "other", riderName: "Other Rider", division: "450", points: 500 }
];
const other = { id: "other", name: "Other Rider", number: "12", class: "250", primarySeries: "250", secondarySeries: ["450"], secondaryNumbers: { "450": "112" } };
const index = context.buildClassScores(scores, [sacha, other]);
assert.equal(context.getClassScore(sacha, "250", index), 160, "250 filter totals only 250 results");
assert.equal(context.getClassScore(sacha, "MX2", index), 75, "MX2 filter totals only MX2 results");
assert.equal(context.getClassScore(other, "250", index), 120, "other-class points do not inflate the 250 total");
assert.equal(context.getClassScore(other, "450", index), 500, "a selected secondary class uses only its own score total");
assert.equal(context.getClassScore(sacha, "", index), 75, "All classes sorts each athlete by their primary class total");

const ranked250 = [sacha, other].slice().sort((a, b) => context.getClassScore(b, "250", index) - context.getClassScore(a, "250", index));
assert.deepEqual(ranked250.map(athlete => athlete.name), ["Sacha Coenen", "Other Rider"]);

const mxon = {
  id: "mxon",
  name: "MXON Rider",
  number: "5",
  class: "MXGP",
  primarySeries: "MXGP",
  secondarySeries: ["MXON MXGP", "MXON MX2", "MXON Open"],
  secondaryNumbers: { "MXON MXGP": "5", "MXON MX2": "84", "MXON Open": "7" }
};
assert.equal(context.getNumber(mxon, "MXON MX2"), "84", "MXON class-specific number remains aligned with original site's secondary-number rules");

console.log("Athlete directory class filter tests passed: class-specific number display and class-only season-point sorting.");
