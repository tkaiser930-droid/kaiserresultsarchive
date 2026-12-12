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
assert.match(server, /SEASON_INDEX_PATH/);
assert.match(server, /SEASON_DIRECTORY/);
assert.match(server, /\.json\.gz/);
assert.match(server, /gunzipSync/);
assert.match(server, /legacy-data|LEGACY_DATA_PATH/);
assert.match(server, /GITHUB_TOKEN/);
assert.match(server, /req\.method !== "GET" && req\.method !== "HEAD"/);
assert.match(server, /This archive is read-only/);
assert.match(server, /\/api\/archive\/seasons/);
assert.match(server, /\/api\/archive\/season/);
assert.match(server, /seasonOverlayPath/);
assert.match(server, /\$\{Number\(year\)\}-\$\{kind\}-overrides\.json\.gz/);
assert.match(server, /baseSavedAt/);
assert.match(server, /scoreUpserts/);
assert.match(server, /scoreDeletes/);
assert.match(server, /entityUpserts/);
assert.match(server, /entityDeletes/);
assert.match(server, /GITHUB_DATA_PATH/);
assert.match(server, /default_branch/);
assert.match(server, /options\.force/);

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
assert.match(client, /&refresh=1/);
assert.match(client, /forceReloadAll/);
assert.match(client, /refreshed from the latest LeagueSave base and overrides/);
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
assert.doesNotMatch(html, /Season Points|race team or manufacturer/i);
assert.match(css, /archive-race-table/);

for (const required of [
  "styles.css", "archive.css", "archive.js", "server.js",
  "assets/site-background.webp", "assets/logo/kaiser-family-fantasy-smx-mark.png"
]) {
  assert.ok(fs.existsSync(path.join(root, required)), `Missing required archive file: ${required}`);
}

const compressed = value => zlib.gzipSync(Buffer.from(JSON.stringify(value))).toString("base64");
const plain = value => Buffer.from(JSON.stringify(value)).toString("base64");

const base2024 = {
  version: 1, seasonYear: 2024, archived: true, savedAt: 1000,
  keyUpdatedAt: { kaiserFantasyAthletes: 100, kaiserFantasyTeams: 100, kaiserFantasyScores: 100 },
  state: {
    kaiserFantasyAthletes: [
      { id: "r1", name: "Base Name", number: "7", raceTeam: "Old Profile Team" },
      { id: "r2", name: "Removed Rider", number: "9" },
      { id: "r4", name: "Team Removed Rider", number: "12", raceTeam: "Old Profile Team" }
    ],
    kaiserFantasyTeams: [{ id: "t1", name: "Old Team" }],
    kaiserFantasyScores: [
      { id: "s1", riderId: "r1", riderName: "Base Name", event: "A", place: 2, riderRaceTeam: "Old Profile Team" },
      { id: "s2", riderId: "r2", riderName: "Removed Rider", event: "B", place: 3 },
      { id: "s4", riderId: "r4", riderName: "Team Removed Rider", event: "D", place: 4, riderRaceTeam: "Old Profile Team" }
    ],
    kaiserFantasySchedule: []
  }
};
const stateOverlay2024 = {
  version: 1, seasonYear: 2024, baseSavedAt: 1000, savedAt: 1200,
  keyUpdatedAt: { kaiserFantasyAthletes: 200, kaiserFantasyTeams: 200 },
  state: {},
  entityUpserts: {
    "kaiserFantasyAthletes::r1": { key: "kaiserFantasyAthletes", id: "r1", value: { id: "r1", name: "Updated Rider", number: "8", raceTeam: "Updated Team" } },
    "kaiserFantasyAthletes::r3": { key: "kaiserFantasyAthletes", id: "r3", value: { id: "r3", name: "Overlay Rider", number: "3" } },
    "kaiserFantasyAthletes::r4": { key: "kaiserFantasyAthletes", id: "r4", value: { id: "r4", name: "Team Removed Rider", number: "12", raceTeam: "" } },
    "kaiserFantasyTeams::t1": { key: "kaiserFantasyTeams", id: "t1", value: { id: "t1", name: "Updated Team" } }
  },
  entityDeletes: [{ key: "kaiserFantasyAthletes", id: "r2" }]
};
const scoresOverlay2024 = {
  version: 1, seasonYear: 2024, baseSavedAt: 1000, savedAt: 1300,
  keyUpdatedAt: { kaiserFantasyScores: 300 },
  scoreUpserts: {
    "id:s1": { id: "s1", riderId: "r1", riderName: "Updated Rider", event: "A", place: 1, riderRaceTeam: "Updated Team" },
    "id:s3": { id: "s3", riderId: "r3", riderName: "Overlay Rider", event: "C", place: 1 },
    "id:s4": { id: "s4", riderId: "r4", riderName: "Team Removed Rider", event: "D", place: 4, riderRaceTeam: "", raceTeam: "" }
  },
  scoreDeletes: ["id:s2"]
};
const base2025 = {
  version: 1, seasonYear: 2025, archived: true, savedAt: 500,
  keyUpdatedAt: { kaiserFantasyAthletes: 50, kaiserFantasyScores: 50 },
  state: { kaiserFantasyAthletes: [{ id: "r5", name: "Legacy Rider" }], kaiserFantasyScores: [{ id: "s5", riderName: "Legacy Rider" }] }
};
const staleStateOverlay2025 = {
  version: 1, seasonYear: 2025, baseSavedAt: 499, savedAt: 900,
  keyUpdatedAt: { kaiserFantasyAthletes: 900 },
  entityUpserts: { "kaiserFantasyAthletes::r5": { key: "kaiserFantasyAthletes", id: "r5", value: { id: "r5", name: "Stale Overlay Must Not Apply" } } }
};
const base2026First = {
  version: 1, seasonYear: 2026, savedAt: 600, keyUpdatedAt: { kaiserFantasyAthletes: 600, kaiserFantasyScores: 600 },
  state: { kaiserFantasyAthletes: [{ id: "r6", name: "Before Refresh" }], kaiserFantasyScores: [{ id: "s6", riderName: "Before Refresh" }] }
};
const base2026Fresh = {
  version: 1, seasonYear: 2026, savedAt: 700, keyUpdatedAt: { kaiserFantasyAthletes: 700, kaiserFantasyScores: 700 },
  state: { kaiserFantasyAthletes: [{ id: "r6", name: "After Refresh" }], kaiserFantasyScores: [{ id: "s6", riderName: "After Refresh" }] }
};
const legacyActive2027 = {
  version: 1, seasonYear: 2027, savedAt: 800,
  state: { kaiserFantasyAthletes: [{ id: "r7", name: "Active Legacy Save" }], kaiserFantasyScores: [{ id: "s7", riderName: "Active Legacy Save" }] }
};

async function integrationCheck() {
  const renderConfig = fs.readFileSync(path.join(root, "render.yaml"), "utf8");
  assert.match(renderConfig, /key: GITHUB_BRANCH\s+value: ["']{2}/, "the archive Render service follows the LeagueSave default branch like the main site");
  assert.match(renderConfig, /key: GITHUB_REPOSITORY\s+value: tkaiser930-droid\/LeagueSave/);
  assert.match(renderConfig, /key: GITHUB_SEASON_DIRECTORY\s+value: league-data\/seasons/);
  assert.match(renderConfig, /key: GITHUB_SEASON_INDEX_PATH\s+value: league-data\/season-index\.json/);

  const port = 19000 + (process.pid % 1000);
  const fixtures = {
    "league-data/season-index.json": plain({ activeYear: 2027, seasons: {
      "2024": { year: 2024, archived: true }, "2025": { year: 2025, archived: true },
      "2026": { year: 2026, archived: true }, "2027": { year: 2027, archived: false }
    } }),
    "league-data/seasons/2024.json.gz": compressed(base2024),
    "league-data/seasons/2024-state-overrides.json.gz": compressed(stateOverlay2024),
    "league-data/seasons/2024-scores-overrides.json.gz": compressed(scoresOverlay2024),
    "league-data/seasons/2025.json": plain(base2025),
    "league-data/seasons/2025-state-overrides.json.gz": compressed(staleStateOverlay2025),
    "league-data/seasons/2027.json.gz": null,
    "league-data/seasons/2027.json": null,
    "league-data/league-data.json": plain(legacyActive2027)
  };
  const mockServer = `
    const fixtures = ${JSON.stringify(fixtures)};
    const fresh2026 = ${JSON.stringify(compressed(base2026Fresh))};
    const first2026 = ${JSON.stringify(compressed(base2026First))};
    const counts = new Map();
    global.fetch = async input => {
      const url = new URL(input);
      if (url.pathname === '/repos/tkaiser930-droid/LeagueSave') {
        return new Response(JSON.stringify({ default_branch: 'release' }), { status: 200, headers: { 'Content-Type': 'application/vnd.github+json' } });
      }
      if (url.pathname === '/repos/tkaiser930-droid/LeagueSave/git/ref/heads/missing-branch') {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404, headers: { 'Content-Type': 'application/vnd.github+json' } });
      }
      if (url.pathname === '/repos/tkaiser930-droid/LeagueSave/git/ref/heads/release') {
        return new Response(JSON.stringify({ ref: 'refs/heads/release' }), { status: 200, headers: { 'Content-Type': 'application/vnd.github+json' } });
      }
      // A valid but stale main branch must not override the repository's
      // declared default branch when the configured override is missing.
      if (url.pathname === '/repos/tkaiser930-droid/LeagueSave/git/ref/heads/main') {
        return new Response(JSON.stringify({ ref: 'refs/heads/main' }), { status: 200, headers: { 'Content-Type': 'application/vnd.github+json' } });
      }
      const marker = '/contents/';
      if (url.pathname.includes(marker)) {
        const repositoryPath = decodeURIComponent(url.pathname.slice(url.pathname.indexOf(marker) + marker.length));
        if (repositoryPath === 'league-data/seasons/2026.json.gz') {
          const count = counts.get(repositoryPath) || 0;
          counts.set(repositoryPath, count + 1);
          const content = count === 0 ? first2026 : fresh2026;
          return new Response(JSON.stringify({ type: 'file', path: repositoryPath, sha: 'sha-2026-' + count, encoding: 'base64', content }), { status: 200, headers: { 'Content-Type': 'application/vnd.github+json' } });
        }
        if (!Object.prototype.hasOwnProperty.call(fixtures, repositoryPath) || fixtures[repositoryPath] === null) {
          return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404, headers: { 'Content-Type': 'application/vnd.github+json' } });
        }
        return new Response(JSON.stringify({ type: 'file', path: repositoryPath, sha: 'sha-' + repositoryPath.replace(/[^a-z0-9]/gi, '-'), encoding: 'base64', content: fixtures[repositoryPath] }), { status: 200, headers: { 'Content-Type': 'application/vnd.github+json' } });
      }
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    };
    require(${JSON.stringify(path.join(root, "server.js"))});
  `;
  const child = spawn(process.execPath, ["-e", mockServer], {
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", GITHUB_TOKEN: "test-token", GITHUB_REPOSITORY: "tkaiser930-droid/LeagueSave", GITHUB_BRANCH: "missing-branch", ARCHIVE_CACHE_TTL_MS: "300000" },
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
    assert.equal(health.branch, "release", "the archive falls back to the repository default even when a stale main branch still exists");
    assert.equal(health.configuredBranchOverride, "missing-branch");
    assert.equal(health.supportsSplitSaveOverlays, true);
    assert.equal(health.diagnosticsPath, "/api/archive/diagnostics?year=2020");

    const indexResponse = await fetch(`${base}/api/archive/seasons`);
    assert.equal(indexResponse.status, 200);
    const index = await indexResponse.json();
    assert.equal(index.activeYear, 2027);
    assert.ok(index.seasons["2026"]);

    const splitResponse = await fetch(`${base}/api/archive/season?year=2024`);
    assert.equal(splitResponse.status, 200);
    const split = await splitResponse.json();
    assert.equal(split.state.kaiserFantasyAthletes.find(item => item.id === "r1").name, "Updated Rider", "the state overlay updates the athlete profile");
    assert.equal(split.state.kaiserFantasyAthletes.find(item => item.id === "r1").raceTeam, "Updated Team", "the state overlay overwrites the saved rider-team assignment");
    assert.equal(split.state.kaiserFantasyAthletes.find(item => item.id === "r4").raceTeam, "", "an explicitly removed profile team remains cleared after the overlay merge");
    assert.equal(split.state.kaiserFantasyAthletes.some(item => item.id === "r2"), false, "the state overlay removes deleted athletes");
    assert.equal(split.state.kaiserFantasyAthletes.find(item => item.id === "r3").name, "Overlay Rider", "the state overlay inserts new athletes");
    assert.equal(split.state.kaiserFantasyTeams[0].name, "Updated Team", "the state overlay updates race-team records");
    assert.equal(split.state.kaiserFantasyScores.length, 3, "score overlay deletes and upserts are merged");
    assert.equal(split.state.kaiserFantasyScores.find(item => item.id === "s1").place, 1);
    assert.equal(split.state.kaiserFantasyScores.find(item => item.id === "s1").riderRaceTeam, "Updated Team", "the score overlay applies a changed historical race-team attribution");
    assert.equal(split.state.kaiserFantasyScores.find(item => item.id === "s4").riderRaceTeam, "", "the score overlay preserves an explicitly removed historical race-team attribution");
    assert.equal(split.state.kaiserFantasyScores.some(item => item.id === "s2"), false);
    assert.equal(split.state.kaiserFantasyScores.some(item => item.id === "s3"), true);
    assert.deepEqual(split.overlaysApplied, { state: true, scores: true });
    assert.equal(split.sourceDiagnostics.base.savedAt, 1000);
    assert.equal(split.sourceDiagnostics.overlays.state.baseMatches, true);
    assert.equal(split.sourceDiagnostics.overlays.state.entityUpsertsApplied, 4);
    assert.equal(split.sourceDiagnostics.overlays.scores.scoreUpsertsApplied, 3);
    assert.equal(split.sourceDiagnostics.overlays.scores.scoreDeletesApplied, 1);
    const diagnosticsResponse = await fetch(`${base}/api/archive/diagnostics?year=2024`);
    assert.equal(diagnosticsResponse.status, 200);
    const diagnostics = await diagnosticsResponse.json();
    assert.equal(diagnostics.sourceDiagnostics.overlays.scores.applied, true);

    const legacyResponse = await fetch(`${base}/api/archive/season?year=2025`);
    assert.equal(legacyResponse.status, 200);
    const legacy = await legacyResponse.json();
    assert.equal(legacy.seasonYear, 2025);
    assert.equal(legacy.state.kaiserFantasyAthletes[0].name, "Legacy Rider", "the archive still reads old plain season JSON");
    assert.equal(legacy.state.kaiserFantasyAthletes[0].name === "Stale Overlay Must Not Apply", false, "overlays for a different baseSavedAt are ignored");
    assert.equal(legacy.sourceDiagnostics.overlays.state.baseMatches, false, "stale base mismatch is exposed for diagnosis");

    const activeLegacyResponse = await fetch(`${base}/api/archive/season?year=2027`);
    assert.equal(activeLegacyResponse.status, 200);
    const activeLegacy = await activeLegacyResponse.json();
    assert.equal(activeLegacy.state.kaiserFantasyAthletes[0].name, "Active Legacy Save", "the archive can read the main site's legacy active-season source if the season file has not yet been migrated");

    const first2026Response = await fetch(`${base}/api/archive/season?year=2026`);
    assert.equal(first2026Response.status, 200);
    assert.equal((await first2026Response.json()).state.kaiserFantasyAthletes[0].name, "Before Refresh");
    const cached2026Response = await fetch(`${base}/api/archive/season?year=2026`);
    assert.equal((await cached2026Response.json()).state.kaiserFantasyAthletes[0].name, "Before Refresh", "normal requests use the server cache");
    const refreshed2026Response = await fetch(`${base}/api/archive/season?year=2026&refresh=1`);
    assert.equal(refreshed2026Response.status, 200);
    assert.equal((await refreshed2026Response.json()).state.kaiserFantasyAthletes[0].name, "After Refresh", "refresh=1 bypasses the GitHub file cache");

    const refreshedIndex = await fetch(`${base}/api/archive/seasons?refresh=1`);
    assert.equal(refreshedIndex.status, 200);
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
  console.log("Archive base-save, split-overlay, legacy, branch, refresh and read-only integration checks passed.");
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
