"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const css = fs.readFileSync(path.join(root, "archive.css"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

assert.match(html, /href="styles\.css"[\s\S]*href="archive\.css"/, "Archive overrides must load after the source stylesheet");
assert.match(
  css,
  /\.archive-manufacturer img,[\s\S]*?\.archive-manufacturer-mark,[\s\S]*?\.athlete-manufacturer-logo,[\s\S]*?\.historical-race-selected-brand-logo-wrap\s*\{\s*background-color:\s*#777777\s*;?\s*\}/,
  "Manufacturer badges, team/manufacturer banners, and historical race logo tiles must all use #777777 backplates"
);

console.log("Archive manufacturer and race-team logo backgrounds use #777777.");
