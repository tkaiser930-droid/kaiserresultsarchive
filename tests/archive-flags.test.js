"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const js = fs.readFileSync(path.join(root, "archive.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "archive.css"), "utf8");

function extract(name) {
  const start = js.indexOf("function " + name + "(");
  assert.notEqual(start, -1, "Missing " + name);
  const next = js.indexOf("\nfunction ", start + 1);
  return js.slice(start, next < 0 ? js.length : next);
}

const names = [
  "archiveCountryCode",
  "archiveFlagEmoji",
  "archiveSubdivisionFlagCode",
  "archiveSubdivisionFlagHTML",
  "athleteFlagPairHTML"
];
const defs = names.map(extract).join("\n");
const context = {
  clean: value => String(value ?? "").trim(),
  norm: value => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, ""),
  esc: value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch])),
  ARCHIVE_COUNTRIES: [["US", "United States"], ["CA", "Canada"], ["NZ", "New Zealand"], ["TR", "Türkiye"], ["IT", "Italy"], ["MC", "Monaco"]],
  ARCHIVE_COUNTRY_CODE_BY_NAME: new Map([
    ["unitedstates", "US"], ["canada", "CA"], ["newzealand", "NZ"],
    ["turkiye", "TR"], ["italy", "IT"], ["monaco", "MC"]
  ]),
  ARCHIVE_SUBDIVISION_FLAG_ALIASES: {
    "AR-BA": "AR-B", "AR-CABA": "AR-C", "AR-RNE": "AR-R", "AZ-BAK": "AZ-BA", "HU-01": "HU-BU"
  },
  ARCHIVE_SUBDIVISION_FLAG_IMAGE_URLS: {
    "US-FL": "https://commons.wikimedia.org/wiki/Special:FilePath/Flag_of_Florida.svg",
    "NZ-HKB": "assets/flags/nz-hkb-gold-hawk.svg",
    "TR-03": "assets/flags/tr-03-afyonkarahisar-governorate.svg",
    "TR-07": "assets/flags/tr-07-antalya-governorate.svg",
    "IT-EMR": "https://upload.wikimedia.org/wikipedia/commons/7/77/Flag_of_Emilia-Romagna_%28de_facto%29.svg"
  },
  ARCHIVE_SUBDIVISION_FLAG_LABEL_OVERRIDES: {
    "NZ-HKB": "Hawke's Bay black-and-white flag with gold hawk (stylized regional design)",
    "TR-03": "Afyonkarahisar provincial flag with Governorate emblem"
  },
  ARCHIVE_SUBDIVISION_FLAGS_UNAVAILABLE: new Set(["MC-MC", "QA-ZA", "SG-01"])
};

vm.createContext(context);
vm.runInContext(defs + "\nglobalThis.renderFlags = athleteFlagPairHTML;", context);

const us = context.renderFlags("US", "US-CA");
assert.match(us, /🇺🇸/);
assert.match(us, /fi-us-ca/);
assert.match(us, /data-subdivision-code="US-CA"/);

const hawkesBay = context.renderFlags("NZ", "NZ-HKB");
assert.match(hawkesBay, /🇳🇿/);
assert.match(hawkesBay, /assets\/flags\/nz-hkb-gold-hawk\.svg/);

const turkiye = context.renderFlags("TR", "TR-03");
assert.match(turkiye, /assets\/flags\/tr-03-afyonkarahisar-governorate\.svg/);

const italian = context.renderFlags("IT", "IT-EMR");
assert.match(italian, /Flag_of_Emilia-Romagna/);

const unavailable = context.renderFlags("MC", "MC-MC");
assert.match(unavailable, /🇲🇨/);
assert.doesNotMatch(unavailable, /subdivision-flag/);

assert.match(js, /athleteFlagPairHTML\(athlete\.nationality, athlete\.nationalityRegion\)/);
assert.match(css, /archive-athlete-link \.athlete-flag-pair/);
assert.match(css, /athlete-profile-title \.subdivision-flag/);
assert.doesNotMatch(html, /href="https:\/\/github\.com\/tkaiser930-droid\/LeagueSave"/);

for (const file of [
  "assets/flags/nz-hkb-gold-hawk.svg",
  "assets/flags/tr-03-afyonkarahisar-governorate.svg",
  "assets/flags/tr-07-antalya-governorate.svg"
]) {
  assert.ok(fs.existsSync(path.join(root, file)), "Missing original flag asset: " + file);
}

console.log("Original country and regional flags render on athlete list/profile; repository navigation link removed.");
