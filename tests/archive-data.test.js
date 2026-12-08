"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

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
assert.match(server, /GITHUB_TOKEN/);
assert.match(server, /req\.method !== "GET" && req\.method !== "HEAD"/);
assert.match(server, /This archive is read-only/);
assert.match(server, /\/api\/archive\/seasons/);
assert.match(server, /\/api\/archive\/season/);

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
  const mockServer = `
    global.fetch = async (input) => {
      const url = new URL(input);
      if (url.pathname.endsWith('/season-index.json')) {
        return new Response(JSON.stringify({ activeYear: 2027, seasons: { '2026': { year: 2026, archived: true }, '2027': { year: 2027, archived: false } } }), { status: 200 });
      }
      if (url.pathname.endsWith('/seasons/2026.json')) {
        return new Response(JSON.stringify({ version: 1, seasonYear: 2026, archived: true, state: { kaiserFantasyAthletes: [{ id: 'r1', name: 'Test Rider' }], kaiserFantasyScores: [{ id: 's1', resultGroupId: 'g1', riderId: 'r1', riderName: 'Test Rider', seasonYear: 2026, place: 1, points: 25 }], kaiserFantasySchedule: [] } }), { status: 200 });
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

    const seasonResponse = await fetch(`${base}/api/archive/season?year=2026`);
    assert.equal(seasonResponse.status, 200);
    const season = await seasonResponse.json();
    assert.equal(season.seasonYear, 2026);
    assert.equal(season.state.kaiserFantasyScores[0].riderName, "Test Rider");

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
