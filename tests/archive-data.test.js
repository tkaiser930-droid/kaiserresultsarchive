"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const zlib = require("node:zlib");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

const html = read("index.html");
const server = read("server.js");
const client = read("archive.js");
const css = read("archive.css");

assert.match(html, /<title>Kaiser Motorsports Results Archive<\/title>/);
assert.match(html, /id="raceResults"/);
assert.match(html, /id="athleteDetailDialog"/);
assert.doesNotMatch(html, /href="https:\/\/github\.com\/tkaiser930-droid\/LeagueSave"/);

assert.match(server, /DEFAULT_REPOSITORY = "tkaiser930-droid\/LeagueSave"/);
assert.match(server, /SEASON_INDEX_PATH = "league-data\/season-index\.json"/);
assert.match(server, /SEASON_DIRECTORY = "league-data\/seasons"/);
assert.match(server, /\$\{year\}\.json\.gz/);
assert.match(server, /gunzipSync/);
assert.match(server, /legacyPath/);
assert.match(server, /GITHUB_TOKEN/);
assert.match(server, /req\.method !== "GET" && req\.method !== "HEAD"/);
assert.match(server, /This archive is read-only/);
assert.match(server, /\/api\/archive\/seasons/);
assert.match(server, /\/api\/archive\/season/);
assert.match(server, /\/api\/archive\/assets\/triumph-logo\.jpg/);
assert.match(server, /TRIUMPH_LOGO_SOURCE/);
assert.match(client, /image:"\/api\/archive\/assets\/triumph-logo\.jpg"/);

assert.match(client, /resultGroupId/);
assert.match(client, /makeCareerHistory/);
assert.match(client, /renderHistoryRaceDetail/);
assert.match(client, /Most Recent Scored Results/);
assert.match(client, /function athletePlateSnapshotFromRecord\(athlete, record\)/);
assert.match(client, /function athleteProfileNumberPlateHTML\(athlete\)/);
assert.match(client, /function athleteHistoryNumberPlateHTML\(athlete, result\)/);
assert.match(client, /function historyRow\(record, athlete\)/);
assert.match(client, /recent\.map\(record => historyRow\(record, athlete\)\)/);
assert.match(client, /older\.map\(record => historyRow\(record, athlete\)\)/);
assert.doesNotMatch(client, /profileNumber\.innerHTML/);
assert.match(client, /Career rounds/);
assert.match(client, /Career results by series and class/);
assert.match(client, /loadSeason\(year/);
assert.match(client, /state\.activeYear/);
// Public-facing archive tables and profile cards must not expose scoring points.
assert.match(client, /seasonScoreFor\(b\) - seasonScoreFor\(a\)/);
assert.match(client, /athleteClassScoreIndex\(state\.database\.scores, state\.database\.athletes\)/);
assert.match(client, /athleteSeasonClassScore\(athlete, selectedSeries, classScoreIndex\)/);
assert.match(client, /athleteNumberForClass\(athlete, displayClass\)/);
assert.doesNotMatch(client, /<th>[^<]*points?[^<]*<\/th>/i);
assert.doesNotMatch(client, /<span>[^<]*points?[^<]*<\/span>/i);
assert.doesNotMatch(client, /<h[1-6][^>]*>[^<]*points?[^<]*<\/h[1-6]>/i);
assert.doesNotMatch(client, /<td[^>]*class="points"/i);
assert.doesNotMatch(client, /<th>Team at Scoring<\/th>/i);
assert.doesNotMatch(client, /athlete\.raceTeam \|\| "Race team not listed"/);
assert.doesNotMatch(html, /Season Points|Race Team|race team or manufacturer/i);

assert.match(css, /archive-race-table/);

for (const required of [
  "styles.css",
  "archive.css",
  "archive.js",
  "assets/site-background.webp",
  "assets/logo/kaiser-family-fantasy-smx-mark.png"
]) {
  assert.ok(fs.existsSync(path.join(root, required)), `Missing required archive file: ${required}`);
}

async function integrationCheck() {
  const port = 19000 + (process.pid % 1000);
  const compressedSeason = {
    version: 1,
    seasonYear: 2026,
    archived: true,
    state: {
      kaiserFantasyAthletes: [{ id: "r1", name: "Compressed Rider" }],
      kaiserFantasyScores: [{ id: "s1", resultGroupId: "g1", riderId: "r1", riderName: "Compressed Rider", seasonYear: 2026, place: 1, points: 25 }],
      kaiserFantasySchedule: []
    }
  };
  const legacySeason = {
    version: 1,
    seasonYear: 2025,
    archived: true,
    state: {
      kaiserFantasyAthletes: [{ id: "r2", name: "Legacy Rider" }],
      kaiserFantasyScores: [{ id: "s2", resultGroupId: "g2", riderId: "r2", riderName: "Legacy Rider", seasonYear: 2025, place: 2, points: 22 }],
      kaiserFantasySchedule: []
    }
  };
  const compressedBase64 = zlib.gzipSync(Buffer.from(JSON.stringify(compressedSeason))).toString("base64");
  const legacyJson = JSON.stringify(legacySeason);
  const originalTriumphJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9]);
  const mockServer = `
    const requestedPaths = [];
    global.fetch = async (input, options = {}) => {
      const url = new URL(input);
      requestedPaths.push(url.pathname);
      if (url.hostname === 'lirp.cdn-website.com') {
        if (options.headers?.Referer !== 'https://kaiserleague.onrender.com/') throw new Error('Original main-site referrer was not supplied to the asset source');
        return new Response(Buffer.from(${JSON.stringify(originalTriumphJpeg.toString('base64'))}, 'base64'), { status: 200, headers: { 'Content-Type': 'image/jpeg' } });
      }
      if (url.pathname.endsWith('/season-index.json')) {
        return new Response(JSON.stringify({ activeYear: 2027, seasons: { '2025': { year: 2025, archived: true }, '2026': { year: 2026, archived: true }, '2027': { year: 2027, archived: false } } }), { status: 200 });
      }
      if (url.pathname.endsWith('/seasons/2026.json.gz')) {
        return new Response(Buffer.from(${JSON.stringify(compressedBase64)}, 'base64'), { status: 200, headers: { 'Content-Type': 'application/gzip' } });
      }
      if (url.pathname.endsWith('/seasons/2025.json.gz')) {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      }
      if (url.pathname.endsWith('/seasons/2025.json')) {
        return new Response(${JSON.stringify(legacyJson)}, { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    };
    require(${JSON.stringify(path.join(root, "server.js"))});
  `;
  const child = spawn(process.execPath, ["-e", mockServer], {
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", GITHUB_TOKEN: "test-token" },
    stdio: ["ignore", "ignore", "pipe"]
  });
  let stderr = "";
  child.stderr.on("data", chunk => { stderr += chunk.toString(); });
  const base = `http://127.0.0.1:${port}`;
  try {
    let ready = false;
    for (let attempt = 0; attempt < 40; attempt++) {
      if (child.exitCode !== null) throw new Error(`Test server exited early: ${stderr}`);
      try {
        const response = await fetch(`${base}/api/archive/health`);
        if (response.ok) { ready = true; break; }
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready, `Test server did not start. ${stderr}`);

    const health = await (await fetch(`${base}/api/archive/health`)).json();
    assert.equal(health.ok, true);
    assert.equal(health.configured, true);
    assert.equal(health.repository, "tkaiser930-droid/LeagueSave");

    const indexResponse = await fetch(`${base}/api/archive/seasons`);
    assert.equal(indexResponse.status, 200);
    const index = await indexResponse.json();
    assert.equal(index.activeYear, 2027);
    assert.ok(index.seasons["2026"]);

    const triumphLogoResponse = await fetch(`${base}/api/archive/assets/triumph-logo.jpg`);
    assert.equal(triumphLogoResponse.status, 200);
    assert.equal(triumphLogoResponse.headers.get("content-type"), "image/jpeg");
    assert.deepEqual(Buffer.from(await triumphLogoResponse.arrayBuffer()), originalTriumphJpeg, "Triumph proxy serves the original source image bytes without altering the artwork");
    const triumphHeadResponse = await fetch(`${base}/api/archive/assets/triumph-logo.jpg`, { method: "HEAD" });
    assert.equal(triumphHeadResponse.status, 200);
    assert.equal(triumphHeadResponse.headers.get("content-type"), "image/jpeg");

    const compressedResponse = await fetch(`${base}/api/archive/season?year=2026`);
    assert.equal(compressedResponse.status, 200);
    const compressedResult = await compressedResponse.json();
    assert.equal(compressedResult.seasonYear, 2026);
    assert.equal(compressedResult.state.kaiserFantasyScores[0].riderName, "Compressed Rider", "the archive decompresses the new gzip-compressed season save");

    const legacyResponse = await fetch(`${base}/api/archive/season?year=2025`);
    assert.equal(legacyResponse.status, 200);
    const legacyResult = await legacyResponse.json();
    assert.equal(legacyResult.seasonYear, 2025);
    assert.equal(legacyResult.state.kaiserFantasyScores[0].riderName, "Legacy Rider", "the archive still falls back to historical plain JSON files");

    const invalidYear = await fetch(`${base}/api/archive/season?year=2009`);
    assert.equal(invalidYear.status, 400);

    const writeAttempt = await fetch(`${base}/api/archive/season?year=2026`, { method: "POST" });
    assert.equal(writeAttempt.status, 405);
    assert.match((await writeAttempt.json()).error, /read-only/i);
  } finally {
    child.kill("SIGTERM");
  }
}
integrationCheck().then(() => {
  console.log("Archive structure and repository API integration checks passed.");
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
