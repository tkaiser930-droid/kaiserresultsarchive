"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const css = fs.readFileSync(path.join(root, "archive.css"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const server = fs.readFileSync(path.join(root, "server.js"), "utf8");
const renderer = fs.readFileSync(path.join(root, "archive.js"), "utf8");

assert.match(html, /href="styles\.css"[\s\S]*href="archive\.css\?v=20261212-main-reader-team-history-authoritative-2"/, "The cache-busted archive stylesheet must load after the source stylesheet");
assert.match(
  css,
  /\.archive-wrap \.archive-manufacturer img,[\s\S]*?\.archive-wrap \.archive-manufacturer-mark,[\s\S]*?\.archive-wrap \.athlete-manufacturer-logo,[\s\S]*?\.archive-wrap \.historical-race-selected-brand-logo-wrap\s*\{\s*background:\s*#777777\s*!important;\s*background-color:\s*#777777\s*!important;/,
  "Manufacturer badges, athlete banners, team/manufacturer history cards, and historical result logo tiles must all use visible #777777 backplates"
);
assert.match(css, /\.archive-wrap \.historical-race-selected-brand-logo\s*\{\s*background:\s*transparent\s*!important;/, "Historical logo artwork itself must remain unchanged over its gray wrapper");
assert.match(server, /filePath\.endsWith\("\.html"\)\s*\|\|\s*filePath\.endsWith\("\.js"\)\s*\|\|\s*filePath\.endsWith\("\.css"\)\s*\?\s*"no-cache"/, "The archive server must revalidate CSS so stale white logo backplates cannot remain cached for an hour");
assert.match(renderer, /archive-manufacturer/, "Manufacturer badge renderer must emit the archive manufacturer class");
assert.match(renderer, /athlete-manufacturer-logo/, "Athlete and history banner renderer must emit the logo class");
assert.match(renderer, /historical-race-selected-brand-logo-wrap/, "Historical result renderer must emit the logo backplate class");

console.log("Archive manufacturer and race-team logo backplates use cache-busted #777777 styling.");
