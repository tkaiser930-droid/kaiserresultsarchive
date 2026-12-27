"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "archive.js"), "utf8");
const start = source.indexOf("function athleteProfileUsesManufacturerColorTeamLogo(");
const end = source.indexOf("function isPertaminaVR46Team(", start);
assert.ok(start >= 0 && end > start, "athlete profile banner helpers must be present");
const helperSource = source.slice(start, end);

const teams = {
  "Monster Energy Yamaha Star Racing": {
    color: "#003399", image: "assets/logos/race-teams/monster-energy-yamaha-star-racing.webp", fit: "wide"
  },
  "Champion Tool Storage KMR KTM": {
    color: "#FF6600", image: "assets/logos/race-teams/champion-tool-storage-kmr-ktm.png", fit: "square"
  },
  "Bud Racing Kawasaki": {
    color: "#006B3F", image: "assets/logos/race-teams/bud-racing-kawasaki.webp", fit: "wide"
  },
  "Red Bull Racing": {
    color: "#001E62", image: "assets/logos/race-teams/red-bull-racing-2026.svg", fit: "wide"
  },
  "Red Bull KTM Factory Racing": {
    color: "#F36C21", image: "assets/logos/race-teams/red-bull-ktm-factory-racing.svg", fit: "wide"
  }
};
const brands = {
  Yamaha: { color: "#003399", fit: "square", image: "manufacturer-yamaha.svg" },
  KTM: { color: "#FF6600", fit: "square", image: "manufacturer-ktm.svg" },
  Kawasaki: { color: "#006B3F", fit: "square", image: "manufacturer-kawasaki.svg" },
  Honda: { color: "#E60012", fit: "wide", image: "manufacturer-honda.svg" }
};
const context = {
  clean: value => String(value ?? "").trim(),
  norm: value => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, ""),
  esc: value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch])),
  BRAND: brands,
  brandKey: value => Object.keys(brands).find(key => String(value || "").toLowerCase().includes(key.toLowerCase())) || "",
  brandImageSource: value => brands[value]?.image || "",
  mcolor: value => brands[Object.keys(brands).find(key => String(value || "").toLowerCase().includes(key.toLowerCase()))]?.color || "#6B7280",
  raceTeamBrand: value => teams[value] || null,
  isTeamColorSeries: record => [record?.series, record?.division, record?.class].some(value => ["f1", "motogp"].includes(String(value || "").toLowerCase().replace(/[^a-z0-9]/g, ""))),
  isMotoGPKTMFactoryTeam: record => /motogp/i.test(String(record?.series || "")) && /ktm/i.test(String(record?.riderRaceTeam || ""))
};
vm.createContext(context);
vm.runInContext(`${helperSource}\nglobalThis.renderProfileBanner = athleteProfileBrandBanner;`, context);

const smx = context.renderProfileBanner({
  primarySeries: "SMX", class: "250", manufacturer: "Yamaha",
  raceTeam: "Monster Energy Yamaha Star Racing"
});
assert.match(smx, /--athlete-mfr-color:#003399/, "SMX retains Yamaha manufacturer-blue banner colour");
assert.match(smx, /monster-energy-yamaha-star-racing\.webp/, "SMX profile uses the Star Racing team logo");
assert.match(smx, /<strong>Monster Energy Yamaha Star Racing<\/strong>/, "SMX profile prints the race-team name in the open banner space");
assert.match(smx, /athlete-manufacturer-team-banner/);
assert.doesNotMatch(smx, /Yamaha logo/, "SMX banner does not use the manufacturer logo");

const tcs = context.renderProfileBanner({
  primarySeries: "Triple Crown Series", class: "CAN250", manufacturer: "KTM",
  raceTeam: "Champion Tool Storage KMR KTM"
});
assert.match(tcs, /--athlete-mfr-color:#FF6600/, "Triple Crown Series retains KTM manufacturer-orange banner colour");
assert.match(tcs, /champion-tool-storage-kmr-ktm\.png/, "Triple Crown Series uses the team logo");
assert.match(tcs, /<strong>Champion Tool Storage KMR KTM<\/strong>/, "Triple Crown Series prints the race-team name");

const mxgp = context.renderProfileBanner({
  primarySeries: "MXGP", class: "MXGP", manufacturer: "Kawasaki",
  raceTeam: "Bud Racing Kawasaki"
});
assert.match(mxgp, /--athlete-mfr-color:#006B3F/, "MXGP retains Kawasaki manufacturer-green banner colour");
assert.match(mxgp, /bud-racing-kawasaki\.webp/, "MXGP uses the team logo");
assert.match(mxgp, /<strong>Bud Racing Kawasaki<\/strong>/, "MXGP prints the race-team name");

const f1 = context.renderProfileBanner({ primarySeries: "F1", class: "F1", manufacturer: "Honda Engines", raceTeam: "Red Bull Racing" });
assert.match(f1, /--athlete-mfr-color:#001E62/, "F1 keeps its existing race-team-colour banner");
assert.match(f1, /red-bull-racing-2026\.svg/, "F1 keeps the existing Red Bull Racing team logo");
assert.doesNotMatch(f1, /athlete-manufacturer-banner-copy|<strong>Red Bull Racing<\/strong>/, "F1 remains logo-only and unchanged");

const motogp = context.renderProfileBanner({ primarySeries: "MotoGP", class: "MotoGP", manufacturer: "KTM", raceTeam: "Red Bull KTM Factory Racing" });
assert.match(motogp, /--athlete-mfr-color:#F36C21/, "MotoGP keeps its existing team-colour banner");
assert.match(motogp, /manufacturer-ktm\.svg/, "MotoGP KTM factory retains its existing KTM manufacturer logo treatment");
assert.doesNotMatch(motogp, /<strong>Red Bull KTM Factory Racing<\/strong>/, "MotoGP remains unchanged");

const mxon = context.renderProfileBanner({ primarySeries: "MXON MXGP", class: "MXGP", manufacturer: "Honda", raceTeam: "Bud Racing Kawasaki" });
assert.match(mxon, /--athlete-mfr-color:#E60012/, "MXON remains on manufacturer branding");
assert.match(mxon, /manufacturer-honda\.svg/, "MXON retains the manufacturer logo");
assert.doesNotMatch(mxon, /<strong>Bud Racing Kawasaki<\/strong>/, "MXON does not receive the new team-name treatment");

const css = fs.readFileSync(path.join(root, "archive.css"), "utf8");
assert.match(css, /\.athlete-manufacturer-team-banner \.athlete-manufacturer-banner-brand\{width:100%;gap:20px\}/, "team-name copy can occupy the open part of the manufacturer banner");
console.log("Athlete profile banner series-specific manufacturer colours, race-team logos and unaffected F1/MotoGP branding passed.");
