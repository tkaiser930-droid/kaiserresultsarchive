"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "archive.js"), "utf8");
assert.match(source, /requestedAthleteProfileFromUrl\(location\.search\)/, "archive initialization reads an athlete deep link");
assert.match(source, /resolveRequestedAthleteProfile\(database\.athletes, profileRequest\)/, "archive initialization resolves the athlete in the linked season");
assert.match(source, /await openAthleteProfile\(requestedAthlete, defaultYear\)/, "archive initialization opens the full athlete profile automatically");
assert.match(source, /if \(!profileRequest && !database\.scores\.length\)/, "a deep link does not silently switch to a different season without scores");

const start = source.indexOf("function requestedAthleteProfileFromUrl(");
const end = source.indexOf("async function loadSeason(", start);
assert.ok(start >= 0 && end > start, "deep-link parsing and matching helpers are present");
const helpers = source.slice(start, end);
const context = {
  URLSearchParams,
  clean: value => String(value ?? "").trim(),
  norm: value => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, ""),
  asArray: value => Array.isArray(value) ? value : []
};
vm.runInNewContext(helpers + "\nparsed = requestedAthleteProfileFromUrl('?year=2026&athleteId=id-1&athleteName=Jett%20Lawrence&athleteClass=450'); resolved = resolveRequestedAthleteProfile([{id:'different-id',name:'Jett Lawrence',primarySeries:'250'},{id:'id-1',name:'Jett Lawrence',primarySeries:'450'}], parsed); fallback = resolveRequestedAthleteProfile([{id:'x',name:'Jett Lawrence',primarySeries:'450'}], {athleteId:'missing',athleteName:'Jett Lawrence',athleteClass:'450'}); ambiguous = resolveRequestedAthleteProfile([{id:'x',name:'Jett Lawrence',primarySeries:'250'},{id:'y',name:'Jett Lawrence',primarySeries:'450'}], {athleteName:'Jett Lawrence'});", context);
assert.equal(context.parsed.year, 2026, "the requested season is parsed");
assert.equal(context.parsed.athleteId, "id-1", "the season-specific athlete id is parsed");
assert.equal(context.resolved.id, "id-1", "stable id wins when same-name athletes exist");
assert.equal(context.fallback.id, "x", "name and class safely identify an athlete when the id differs between season files");
assert.equal(context.ambiguous, null, "ambiguous same-name matches are not guessed");

console.log("archive-profile-deep-link.test.js passed");
