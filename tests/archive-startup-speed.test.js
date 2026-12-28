"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const zlib = require("node:zlib");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

function staticChecks() {
  const server = read("server.js");
  const mainReaderServer = read("main-reader/server.js");
  const rootBackup = read("github-backup.js");
  const readerBackup = read("main-reader/github-backup.js");
  const client = read("archive.js");

  assert.equal(rootBackup, readerBackup, "archive and vendored reader GitHub clients stay byte-identical");

  assert.match(rootBackup, /const JSON_READ_CACHE_MS = /, "archive GitHub reads keep a short fresh-read cache");
  assert.match(rootBackup, /const jsonReadPromises = new Map\(\)/, "simultaneous archive GitHub JSON reads are coalesced");
  assert.match(rootBackup, /function invalidateJsonReadCache\(dataPath\)/, "archive JSON reads can be invalidated on writes");
  assert.match(rootBackup, /const \{ force: forceOption, refresh: refreshOption, \.\.\.apiRequestOptions \} = requestOptions \|\| \{\};/, "archive GitHub reads accept explicit force/refresh bypass options");

  assert.match(mainReaderServer, /async function ensureIndexLoaded\(force = false\)/, "archive index loading supports an explicit fresh read");
  assert.match(mainReaderServer, /githubBackup\.getJsonFile\(SEASON_INDEX_PATH, force \? \{ force: true \} : \{\}\)/, "archive refresh bypasses the short-lived index read cache");
  assert.match(mainReaderServer, /async function getSeasonIndex\(force = false\) \{\s*await ensureIndexLoaded\(force\);/, "archive season index refresh forwards the force flag");
  assert.match(mainReaderServer, /async function getSeasonRemote\(year, requestOptions = \{\}\)/, "archive season reads forward request options");
  assert.match(mainReaderServer, /async function applySeasonOverlays\(year, database, requestOptions = \{\}\)/, "archive overlay reads forward request options");
  assert.match(mainReaderServer, /const overlayWarmup = Promise\.allSettled\(\[/, "archive startup reads overlays alongside the base season");
  const reloadStart = mainReaderServer.indexOf("async function reloadSeasonFromGithub(");
  const reloadEnd = mainReaderServer.indexOf("async function readBody(", reloadStart);
  assert.ok(reloadStart >= 0 && reloadEnd > reloadStart, "archive reload helper must exist");
  const reloadSource = mainReaderServer.slice(reloadStart, reloadEnd);
  assert.match(reloadSource, /const requestOptions = \{ force: true \};/, "archive refresh forces fresh GitHub reads");
  assert.match(reloadSource, /getSeasonRemote\(target, requestOptions\)/, "archive refresh bypasses the season JSON read cache");
  assert.match(reloadSource, /getLatestLeagueData\(legacyPath, requestOptions\)/, "archive refresh bypasses the legacy active-season read cache");
  assert.match(reloadSource, /applySeasonOverlays\(target, database, requestOptions\)/, "archive refresh bypasses overlay read caches");

  assert.match(server, /requestedYear === null \|\| requestedYear === "" \|\| requestedYear === "default"/, "archive season route defaults to the active year for startup prefetch");
  assert.match(server, /const index = await mainSeasonReader\.getSeasonIndex\(forceRefresh\);/, "archive season route refreshes the index before loading a season");

  assert.match(client, /const indexPromise = apiJson\("\/seasons"\);/, "archive client starts the season index request");
  assert.match(client, /const activeSeasonPromise = hasRequestedProfileYear/, "archive client prefetches the active season alongside the index for normal startup");
  assert.match(client, /apiJson\("\/season\?year=default"\)/, "archive client uses the server-resolved default active-season request");
  assert.match(client, /const ARCHIVE_API_TIMEOUT_MS = 45000;/, "archive API requests have a bounded timeout");
  assert.match(client, /const ARCHIVE_API_MAX_ATTEMPTS = 3;/, "archive API requests retry transient failures");
  assert.match(client, /new AbortController\(\)/, "archive API timeouts abort stalled requests");
  assert.match(client, /archiveApiRetryable\(response\.status\)/, "archive API retries only transient HTTP failures");
}

const compressed = value => zlib.gzipSync(Buffer.from(JSON.stringify(value))).toString("base64");
const plain = value => Buffer.from(JSON.stringify(value)).toString("base64");

async function integrationCheck() {
  staticChecks();
  const port = 20000 + (process.pid % 1000);
  const countsFile = `/tmp/opencode/archive-startup-counts-${process.pid}-${Date.now()}.json`;
  try { fs.unlinkSync(countsFile); } catch {}
  const baseBefore = {
    version: 1, seasonYear: 2027, archived: false, savedAt: 1000,
    keyUpdatedAt: { kaiserFantasyAthletes: 1000, kaiserFantasyTeams: 1000, kaiserFantasyScores: 1000 },
    state: {
      kaiserFantasyAthletes: [{ id: "rider-1", name: "Before Refresh" }],
      kaiserFantasyTeams: [], kaiserFantasyScores: [], kaiserFantasySchedule: []
    }
  };
  const baseAfter = {
    ...baseBefore,
    savedAt: 2000,
    keyUpdatedAt: { kaiserFantasyAthletes: 2000, kaiserFantasyTeams: 2000, kaiserFantasyScores: 2000 },
    state: { ...baseBefore.state, kaiserFantasyAthletes: [{ id: "rider-1", name: "After Refresh" }] }
  };
  const stateOverlayAfter = {
    version: 1, seasonYear: 2027, baseSavedAt: 2000, savedAt: 2500,
    keyUpdatedAt: { kaiserFantasyAthletes: 2500 },
    state: { kaiserFantasyAthletes: [{ id: "rider-1", name: "Overlay After Refresh" }] },
    entityUpserts: {}, entityDeletes: []
  };
  const fixtures = {
    "league-data/season-index.json": plain({ activeYear: 2027, seasons: { "2027": { year: 2027, archived: false } } })
  };
  const mockServer = `
    const fs = require("node:fs");
    const countsFile = ${JSON.stringify(countsFile)};
    const fixtures = ${JSON.stringify(fixtures)};
    const baseBefore = ${JSON.stringify(compressed(baseBefore))};
    const baseAfter = ${JSON.stringify(compressed(baseAfter))};
    const stateOverlayAfter = ${JSON.stringify(compressed(stateOverlayAfter))};
    const counts = new Map();
    function recordCount(repositoryPath) {
      counts.set(repositoryPath, (counts.get(repositoryPath) || 0) + 1);
      fs.writeFileSync(countsFile, JSON.stringify(Object.fromEntries(counts)));
      return counts.get(repositoryPath);
    }
    global.fetch = async input => {
      const url = new URL(input);
      if (url.pathname === '/repos/tkaiser930-droid/LeagueSave') {
        return new Response(JSON.stringify({ default_branch: 'main' }), { status: 200, headers: { 'Content-Type': 'application/vnd.github+json' } });
      }
      if (url.pathname === '/repos/tkaiser930-droid/LeagueSave/git/ref/heads/main') {
        return new Response(JSON.stringify({ ref: 'refs/heads/main' }), { status: 200, headers: { 'Content-Type': 'application/vnd.github+json' } });
      }
      const marker = '/contents/';
      if (url.pathname.includes(marker)) {
        const repositoryPath = decodeURIComponent(url.pathname.slice(url.pathname.indexOf(marker) + marker.length));
        const count = recordCount(repositoryPath);
        let content = null;
        if (repositoryPath === 'league-data/seasons/2027.json.gz') content = count === 1 ? baseBefore : baseAfter;
        else if (repositoryPath === 'league-data/seasons/2027-state-overrides.json.gz') content = count === 1 ? null : stateOverlayAfter;
        else if (Object.prototype.hasOwnProperty.call(fixtures, repositoryPath)) content = fixtures[repositoryPath];
        if (content === null || content === undefined) {
          return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404, headers: { 'Content-Type': 'application/vnd.github+json' } });
        }
        return new Response(JSON.stringify({ type: 'file', path: repositoryPath, sha: 'sha-' + count, encoding: 'base64', content }), { status: 200, headers: { 'Content-Type': 'application/vnd.github+json' } });
      }
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    };
    require(${JSON.stringify(path.join(root, "server.js"))});
  `;
  const child = spawn(process.execPath, ["-e", mockServer], {
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      GITHUB_TOKEN: "test-token",
      GITHUB_REPOSITORY: "tkaiser930-droid/LeagueSave",
      GITHUB_BRANCH: "main",
      ARCHIVE_CACHE_TTL_MS: "300000",
      GITHUB_JSON_READ_CACHE_MS: "5000"
    },
    stdio: ["ignore", "ignore", "pipe"]
  });
  let stderr = "";
  child.stderr.on("data", chunk => { stderr += chunk.toString(); });
  const base = `http://127.0.0.1:${port}`;
  const readCounts = () => {
    try { return JSON.parse(fs.readFileSync(countsFile, "utf8")); }
    catch { return {}; }
  };
  try {
    let ready = false;
    for (let attempt = 0; attempt < 40; attempt++) {
      if (child.exitCode !== null) throw new Error(`Test server exited early: ${stderr}`);
      try {
        // Use a static file for readiness so the health check's own branch/index
        // probe is not counted as part of the browser startup sequence below.
        const response = await fetch(`${base}/`);
        if (response.ok) { ready = true; break; }
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready, `Test server did not start. ${stderr}`);

    const [indexResponse, seasonResponse] = await Promise.all([
      fetch(`${base}/api/archive/seasons`),
      fetch(`${base}/api/archive/season?year=default`)
    ]);
    assert.equal(indexResponse.status, 200, await indexResponse.clone().text());
    assert.equal(seasonResponse.status, 200, await seasonResponse.clone().text());
    const index = await indexResponse.json();
    const season = await seasonResponse.json();
    assert.equal(index.activeYear, 2027);
    assert.equal(season.seasonYear, 2027, "the default season resolves to the index active year");
    assert.equal(season.state.kaiserFantasyAthletes[0].name, "Before Refresh");

    let counts = readCounts();
    assert.equal(counts["league-data/season-index.json"], 1, "concurrent startup index and default-season requests share one in-flight GitHub index read");
    assert.equal(counts["league-data/seasons/2027.json.gz"], 1, "the startup default-season request downloads the active season once");
    assert.equal(counts["league-data/seasons/2027-state-overrides.json.gz"], 1, "startup overlay reads are coalesced as well");

    const cachedResponse = await fetch(`${base}/api/archive/season?year=default`);
    assert.equal(cachedResponse.status, 200);
    assert.equal((await cachedResponse.json()).state.kaiserFantasyAthletes[0].name, "Before Refresh");
    counts = readCounts();
    assert.equal(counts["league-data/season-index.json"], 1, "a normal cached season request does not re-read the index");
    assert.equal(counts["league-data/seasons/2027.json.gz"], 1, "a normal cached season request does not re-read the active season file");
    assert.equal(counts["league-data/seasons/2027-state-overrides.json.gz"], 1, "a normal cached season request does not re-read overlay files");

    const refreshedResponse = await fetch(`${base}/api/archive/season?year=default&refresh=1`);
    assert.equal(refreshedResponse.status, 200, await refreshedResponse.clone().text());
    const refreshed = await refreshedResponse.json();
    assert.equal(refreshed.seasonYear, 2027);
    assert.equal(refreshed.state.kaiserFantasyAthletes[0].name, "Overlay After Refresh", "refresh=1 bypasses both the short-lived JSON read cache and the season/overlay caches");
    counts = readCounts();
    assert.equal(counts["league-data/season-index.json"], 2, "refresh=1 forces a fresh season-index read despite the short JSON cache window");
    assert.equal(counts["league-data/seasons/2027.json.gz"], 2, "refresh=1 forces a fresh base-season read");
    assert.equal(counts["league-data/seasons/2027-state-overrides.json.gz"], 2, "refresh=1 forces a fresh overlay read instead of reusing a cached missing overlay");
  } finally {
    child.kill("SIGTERM");
    try { fs.unlinkSync(countsFile); } catch {}
  }
}

integrationCheck().then(() => {
  console.log("Archive startup speed tests passed: concurrent index/default-season startup shares in-flight reads, warmed requests use server caches, and refresh=1 bypasses both JSON and season/overlay caches.");
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
