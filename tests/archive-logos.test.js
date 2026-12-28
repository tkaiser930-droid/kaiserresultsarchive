"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const js = fs.readFileSync(path.join(root, "archive.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

assert.match(js, /const BRAND\s*=\s*\{/);
assert.match(js, /const RACE_TEAM_BRANDS\s*=\s*\{/);
assert.match(js, /"Bud Racing Kawasaki":\{"color":"#006B3F","accent":"#006B3F","number":"#006B3F","image":"assets\/logos\/race-teams\/bud-racing-kawasaki\.webp","fit":"wide"\}/, "Bud Racing Kawasaki must use its supplied local team logo");
const budRacingAsset = fs.readFileSync(path.join(root, "assets/logos/race-teams/bud-racing-kawasaki.webp"));
assert.equal(budRacingAsset.subarray(0, 4).toString("ascii"), "RIFF", "Bud Racing Kawasaki asset must be a valid WebP");
assert.equal(budRacingAsset.subarray(8, 12).toString("ascii"), "WEBP", "Bud Racing Kawasaki asset must use WebP format");
assert.equal(budRacingAsset.length, 16250, "Bud Racing Kawasaki asset must be bundled without modification");
assert.match(js, /"Monster Energy Yamaha Star Racing":\{"color":"#003399","accent":"#003399","number":"#003399","image":"assets\/logos\/race-teams\/monster-energy-yamaha-star-racing\.webp","fit":"wide"\}/, "Monster Energy Yamaha Star Racing must use its supplied local team logo");
assert.match(js, /starRacingYamaha:"Monster Energy Yamaha Star Racing"/);
assert.match(js, /monsterEnergyStarRacingYamaha:"Monster Energy Yamaha Star Racing"/);
const starRacingAsset = fs.readFileSync(path.join(root, "assets/logos/race-teams/monster-energy-yamaha-star-racing.webp"));
assert.equal(starRacingAsset.subarray(0, 4).toString("ascii"), "RIFF", "Star Racing asset must be a valid WebP");
assert.equal(starRacingAsset.subarray(8, 12).toString("ascii"), "WEBP", "Star Racing asset must use WebP format");
assert.equal(starRacingAsset.length, 22358, "Star Racing logo must be bundled without modification");
assert.match(js, /function brandImageSource\(value\)/);
// Alpine uses the exact user-supplied BWT Alpine logo asset for both the
// manufacturer and race-team identity, retaining the original wide fit.
assert.match(js, /Alpine:\{color:"#F08ACB",logo:"alpine",image:"assets\/logos\/alpine-bwt-2025\.webp",fit:"wide"\}/);
assert.match(js, /"Alpine":\{"color":"#F08ACB","accent":"#F08ACB","number":"#F08ACB","image":"assets\/logos\/alpine-bwt-2025\.webp","fit":"wide"\}/);
const alpineAsset = fs.readFileSync(path.join(root, "assets/logos/alpine-bwt-2025.webp"));
assert.equal(alpineAsset.subarray(0, 4).toString("ascii"), "RIFF", "Alpine logo must be a valid WebP asset");
assert.equal(alpineAsset.subarray(8, 12).toString("ascii"), "WEBP", "Alpine logo must use WebP format");
assert.doesNotMatch(js, /alpine-pink-a\.png/, "Old Alpine asset must not be referenced");

// Mercedes-AMG Petronas uses the exact user-supplied team lockup, bundled locally.
assert.match(js, /"Mercedes AMG Petronas":\{"color":"#00A19B","accent":"#00A19B","number":"#00A19B","image":"assets\/logos\/race-teams\/mercedes-amg-petronas-user\.webp","fit":"square"\}/);
assert.match(js, /Mercedes:\{color:"#00A19B",logo:"mercedes",image:"https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/9\/98\/Mercedes-Benz_Star/);
const mercedesTeamAsset = fs.readFileSync(path.join(root, "assets/logos/race-teams/mercedes-amg-petronas-user.webp"));
assert.equal(mercedesTeamAsset.subarray(0, 4).toString("ascii"), "RIFF", "Mercedes-AMG Petronas team asset must be a valid WebP asset");
assert.equal(mercedesTeamAsset.subarray(8, 12).toString("ascii"), "WEBP", "Mercedes-AMG Petronas team asset must use WebP format");

// Renault's supplied 2019 F1 team lockup is used only for the Renault race team.
assert.match(js, /Renault:\{color:"#F6D500",image:"assets\/logos\/race-teams\/renault\.svg",fit:"square"\}/);
assert.match(js, /"Renault":\{"color":"#F6D500","accent":"#F6D500","number":"#F6D500","image":"assets\/logos\/race-teams\/renault-f1-team-2019\.svg","fit":"wide"\}/);
const renaultTeamAsset = fs.readFileSync(path.join(root, "assets/logos/race-teams/renault-f1-team-2019.svg"), "utf8");
assert.match(renaultTeamAsset, /^<\?xml[\s\S]*?<svg\b/);
assert.match(renaultTeamAsset, /viewBox="0 0 548 180"/);

// Red Bull Racing uses the exact user-supplied 2026 race-team SVG; the Red Bull
// manufacturer mark remains independently mapped in BRAND above.
assert.match(js, /"Red Bull Racing":\{"color":"#001E62","accent":"#001E62","number":"#001E62","image":"assets\/logos\/race-teams\/red-bull-racing-2026\.svg","fit":"wide"\}/);
assert.match(js, /"Red Bull Racing":\{color:"#001E62",logo:"redbull",image:"https:\/\/cdn\.simpleicons\.org\/redbull\/001E62"\}/);
const redBullRacingAsset = fs.readFileSync(path.join(root, "assets/logos/race-teams/red-bull-racing-2026.svg"), "utf8");
assert.match(redBullRacingAsset, /^<\?xml[\s\S]*?<svg\b/);
assert.match(redBullRacingAsset, /viewBox="0 0 1000 465\.39"/);
assert.equal(Buffer.byteLength(redBullRacingAsset), 26753, "Red Bull Racing user asset must be bundled without modification");

// Cadillac's supplied 2025 F1 team lockup is used only for the Cadillac race team.
// The Cadillac manufacturer icon remains its independent Simple Icons asset.
assert.match(js, /"Cadillac":\{"color":"#C7A96B","accent":"#C7A96B","number":"#C7A96B","image":"assets\/logos\/race-teams\/cadillac-f1-team-2025\.svg","fit":"wide"\}/);
assert.match(js, /Cadillac:\{color:"#C7A96B",logo:"cadillac",image:"https:\/\/cdn\.simpleicons\.org\/cadillac\/C7A96B",fit:"square"\}/);
const cadillacTeamAsset = fs.readFileSync(path.join(root, "assets/logos/race-teams/cadillac-f1-team-2025.svg"), "utf8");
assert.match(cadillacTeamAsset, /^<svg\b/);
assert.match(cadillacTeamAsset, /viewBox="0\.0 0\.0 2659\.8916 1365\.0884"/);
assert.match(cadillacTeamAsset, /fill: #fff/);
assert.doesNotMatch(js, /"Cadillac":\{"color":"#C7A96B","accent":"#C7A96B","number":"#C7A96B","image":"https:\/\/cdn\.simpleicons\.org\/cadillac\/C7A96B"/, "Cadillac team must use the supplied local lockup rather than the manufacturer icon");

// AlphaTauri uses the exact user-supplied Scuderia AlphaTauri SVG asset.
// BWT Racing Point uses the exact user-supplied WebP race-team lockup; manufacturer mapping remains independent.
assert.match(js, /"Racing Point":\{"color":"#E5007D","accent":"#E5007D","number":"#E5007D","image":"assets\/logos\/race-teams\/bwt-racing-point-user\.webp","fit":"wide"\}/);
const racingPointAsset = fs.readFileSync(path.join(root, "assets/logos/race-teams/bwt-racing-point-user.webp"));
assert.equal(racingPointAsset.subarray(0, 4).toString("ascii"), "RIFF", "BWT Racing Point asset must be a valid WebP");
assert.equal(racingPointAsset.subarray(8, 12).toString("ascii"), "WEBP", "BWT Racing Point asset must use WebP format");
assert.equal(racingPointAsset.length, 31242, "BWT Racing Point user asset must be bundled without modification");

assert.match(js, /"AlphaTauri":\{"color":"#737B84","accent":"#737B84","number":"#737B84","image":"assets\/logos\/race-teams\/scuderia-alphatauri-user\.svg","fit":"square"\}/);
const alphaTauriAsset = fs.readFileSync(path.join(root, "assets/logos/race-teams/scuderia-alphatauri-user.svg"), "utf8");
assert.match(alphaTauriAsset, /^<svg\b/);
assert.match(alphaTauriAsset, /viewBox="0 0 59\.79 51\.234"/);
assert.match(alphaTauriAsset, /fill="#011321"/);
assert.equal(Buffer.byteLength(alphaTauriAsset), 12000, "AlphaTauri must use the exact uploaded SVG asset without modification");
assert.doesNotMatch(js, /assets\/logos\/race-teams\/alphatauri\.svg/, "The old cached AlphaTauri logo path must no longer be referenced");

assert.match(js, /function manufacturerBadge\(value\)/);
assert.match(js, /class=\\?"brand-badge archive-manufacturer/);
assert.match(js, /function historicalSelectedBrandHTML\(record\)/);
assert.match(js, /function athleteProfileBrandBanner\(athlete\)/);
assert.match(js, /historicalSelectedBrandHTML\(record\)/);
assert.match(js, /\$\{athleteProfileBrandBanner\(profileAthlete\)\}/);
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
  "assets/logos/alpine-bwt-2025.webp",
  "assets/logos/triumph-logo.png",
  "assets/logos/race-teams/monster-energy-yamaha-star-racing.webp",
  "assets/logos/race-teams/aston-martin.svg",
  "assets/logos/race-teams/scuderia-alphatauri-user.svg",
  "assets/logos/race-teams/cadillac-f1-team-2025.svg",
  "assets/logos/race-teams/renault-f1-team-2019.svg",
  "assets/logos/race-teams/bwt-racing-point-user.webp",
  "assets/logos/race-teams/audi.svg",
  "assets/logos/race-teams/ferrari.svg",
  "assets/logos/race-teams/haas.svg",
  "assets/logos/race-teams/mclaren.svg",
  "assets/logos/race-teams/mercedes-amg-petronas.svg",
  "assets/logos/race-teams/mercedes-amg-petronas-user.webp",
  "assets/logos/race-teams/racing-bulls.svg",
  "assets/logos/race-teams/red-bull-racing.svg",
  "assets/logos/race-teams/red-bull-racing-2026.svg",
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
