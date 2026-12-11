"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const js = fs.readFileSync(path.join(root, "archive.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

assert.match(js, /const BRAND\s*=\s*\{/);
assert.match(js, /const RACE_TEAM_BRANDS\s*=\s*\{/);
assert.match(js, /function brandImageSource\(value\)/);
assert.match(js, /function manufacturerBadge\(value\)/);
assert.match(js, /class=\\?"brand-badge archive-manufacturer/);
assert.match(js, /function historicalSelectedBrandHTML\(record\)/);
assert.match(js, /function athleteProfileBrandBanner\(athlete\)/);
assert.match(js, /historicalSelectedBrandHTML\(record\)/);
assert.match(js, /\$\{athleteProfileBrandBanner\(athlete\)\}/);
// Athlete profile branding remains logo-only: preserve the existing logo source and fit classes.
assert.match(js, /class="athlete-manufacturer-logo \${logoClass}"/);
assert.match(js, /logoLabel = "Race team"/);
assert.match(js, /brandImageSource\("KTM"\)/);
assert.match(js, /function numberPlate\(record\)/);
assert.match(js, /function plateColors\(record\)/);
// Keep the original Triumph artwork and square presentation, but serve it locally
// so the archive does not depend on the retired/404 external CDN URL.
assert.match(js, /Triumph:\{color:"#111111",logo:"triumph",image:"assets\/logos\/triumph-logo\.png",fit:"square"\}/);
assert.doesNotMatch(js, /lirp\.cdn-website\.com\/072a18a0\/dms3rep\/multi\/opt\/triumph-logo-640w\.jpg/);
assert.match(js, /referrerpolicy="no-referrer"/);
const triumphAsset = fs.readFileSync(path.join(root, "assets/logos/triumph-logo.png"));
assert.equal(triumphAsset.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", "Triumph asset must be a valid PNG");
assert.match(fs.readFileSync(path.join(root, "styles.css"), "utf8"), /\.athlete-manufacturer-logo\.square\{width:76px;height:76px/);

assert.match(html, /assets\/logo\/kaiser-family-fantasy-smx-mark\.png/);

// Every locally bundled logo referenced by the archive must exist in the deployment package.
const localAssetReferences = new Set();
for (const match of js.matchAll(/"(assets\/[^"]+)"/g)) localAssetReferences.add(match[1]);
for (const asset of localAssetReferences) {
  assert.ok(fs.existsSync(path.join(root, asset)), `Missing bundled logo asset: ${asset}`);
}

for (const asset of [
  "assets/logo/kaiser-family-fantasy-smx-mark.png",
  "assets/logos/jhl-wordmark.svg",
  "assets/logos/williams-w.svg",
  "assets/logos/alpine-pink-a.png",
  "assets/logos/triumph-logo.png",
  "assets/logos/race-teams/aston-martin.svg",
  "assets/logos/race-teams/audi.svg",
  "assets/logos/race-teams/ferrari.svg",
  "assets/logos/race-teams/haas.svg",
  "assets/logos/race-teams/mclaren.svg",
  "assets/logos/race-teams/mercedes-amg-petronas.svg",
  "assets/logos/race-teams/racing-bulls.svg",
  "assets/logos/race-teams/red-bull-racing.svg",
  "assets/logos/race-teams/ducati-lenovo-team.svg",
  "assets/logos/race-teams/aprilia-racing.svg",
  "assets/logos/race-teams/honda-hrc-castrol.svg",
  "assets/logos/race-teams/monster-energy-yamaha-motogp.svg",
  "assets/logos/race-teams/pertamina-enduro-vr46-racing-team.svg",
  "assets/logos/race-teams/prima-pramac-yamaha-motogp.svg",
  "assets/logos/race-teams/red-bull-ktm-tech3.svg",
  "assets/logos/race-teams/red-bull-ktm-factory-racing.svg",
  "assets/logos/race-teams/castrol-honda-lcr-user.png",
  "assets/logos/race-teams/bk8-gresini-racing-motogp-user.png",
  "assets/logos/race-teams/superfile-trackhouse-motogp-user.png"
]) {
  assert.ok(fs.existsSync(path.join(root, asset)), `Missing original-site logo: ${asset}`);
}

console.log(`Archive logo rendering and ${localAssetReferences.size} referenced local logo assets passed.`);
