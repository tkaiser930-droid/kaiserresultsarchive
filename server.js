"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");
const zlib = require("node:zlib");
const { createGithubBackup } = require("./github-backup");

const ROOT = __dirname;

function loadDotEnv() {
  try {
    const contents = fs.readFileSync(path.join(ROOT, ".env"), "utf8");
    for (const line of contents.split(/\r?\n/)) {
      const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (!match || Object.prototype.hasOwnProperty.call(process.env, match[1])) continue;
      let value = match[2];
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
      else value = value.replace(/\s+#.*$/, "");
      process.env[match[1]] = value.replace(/\\n/g, "\n");
    }
  } catch (error) {
    if (error.code !== "ENOENT") console.warn("Could not read .env:", error.message);
  }
}
loadDotEnv();
const githubBackup = createGithubBackup(ROOT);

const PORT = Number(process.env.PORT || 10000);
const HOST = process.env.HOST || "0.0.0.0";
const DEFAULT_REPOSITORY = "tkaiser930-droid/LeagueSave";
const REPOSITORY = String(process.env.GITHUB_REPOSITORY || DEFAULT_REPOSITORY).trim();
const REPOSITORY_PARTS = REPOSITORY.split("/");
const BRANCH_OVERRIDE = String(process.env.GITHUB_BRANCH || "").trim();
const TOKEN = String(process.env.GITHUB_TOKEN || "").trim();
const SEASON_INDEX_PATH = String(process.env.GITHUB_SEASON_INDEX_PATH || "league-data/season-index.json").trim();
const SEASON_DIRECTORY = String(process.env.GITHUB_SEASON_DIRECTORY || "league-data/seasons").trim();
const LEGACY_DATA_PATH = String(process.env.GITHUB_DATA_PATH || "league-data/league-data.json").trim();
const RESPONSE_TIMEOUT_MS = Math.max(5000, Math.min(60000, Number(process.env.GITHUB_API_TIMEOUT_MS || 20000)));
const API_MAX_ATTEMPTS = Math.max(1, Math.min(5, Number(process.env.GITHUB_API_MAX_ATTEMPTS || 4)));
const MAX_JSON_BYTES = 64 * 1024 * 1024;
const STATE_KEYS = [
  "kaiserFantasyAthletes", "kaiserFantasyTeams", "kaiserFantasyScores",
  "kaiserFantasyTrades", "kaiserFantasyDraftState", "kaiserFantasyDraftSettings",
  "kaiserFantasySchedule"
];
const STATE_KEY_SET = new Set(STATE_KEYS);
const fileMetadata = new Map();
const seasonBaseSavedAt = new Map();
const seasonCache = new Map();
const seasonLoadPromises = new Map();
const seasonOverlayCache = new Map();
const seasonOverlayLoadPromises = new Map();
const seasonOverlayRemoteVersions = new Map();
let resolvedBranch = "";
let resolvedBranchAt = 0;
let resolvedBranchPromise = null;

function send(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders
  });
  res.end(JSON.stringify(payload));
}

function validConfig() {
  return githubBackup.configured();
}

function rememberRemoteMetadata(remote, repositoryPath) {
  if (!remote) return;
  const branch = String(remote.branch || resolvedBranch || BRANCH_OVERRIDE || "");
  if (branch) {
    resolvedBranch = branch;
    resolvedBranchAt = Date.now();
  }
  if (remote.path || repositoryPath) {
    const path = String(remote.path || repositoryPath);
    const key = `${REPOSITORY}|${branch}|${path}`;
    fileMetadata.set(key, {
      repositoryPath: path,
      branch,
      sha: String(remote.sha || ""),
      size: 0,
      gzip: path.endsWith(".gz"),
      loadedAt: Date.now()
    });
  }
}

async function resolveBranch(force = false) {
  if (!force && resolvedBranch && Date.now() - resolvedBranchAt < 5 * 60 * 1000) return resolvedBranch;
  if (!force && resolvedBranchPromise) return resolvedBranchPromise;
  const task = (async () => {
    const remote = await githubBackup.getJsonFile(SEASON_INDEX_PATH, { timeoutMs: RESPONSE_TIMEOUT_MS, maxAttempts: API_MAX_ATTEMPTS });
    if (!remote.configured) {
      const error = new Error("The archive server is missing its GitHub connection settings. Set GITHUB_TOKEN and GITHUB_REPOSITORY on the hosting service.");
      error.status = 503;
      throw error;
    }
    rememberRemoteMetadata(remote, SEASON_INDEX_PATH);
    return remote.branch || resolvedBranch || BRANCH_OVERRIDE || "unknown";
  })();
  resolvedBranchPromise = task;
  try { return await task; }
  finally { if (resolvedBranchPromise === task) resolvedBranchPromise = null; }
}

async function githubJsonRemote(repositoryPath, options = {}) {
  const remote = await githubBackup.getJsonFile(repositoryPath, {
    timeoutMs: options.timeoutMs || RESPONSE_TIMEOUT_MS,
    maxAttempts: options.maxAttempts || API_MAX_ATTEMPTS
  });
  if (!remote.configured) {
    const error = new Error("The archive server is missing its GitHub connection settings. Set GITHUB_TOKEN and GITHUB_REPOSITORY on the hosting service.");
    error.status = 503;
    throw error;
  }
  rememberRemoteMetadata(remote, repositoryPath);
  return remote;
}

async function githubLatestLeagueData(repositoryPath, options = {}) {
  const remote = await githubBackup.getLatestLeagueData(repositoryPath, {
    timeoutMs: options.timeoutMs || RESPONSE_TIMEOUT_MS,
    maxAttempts: options.maxAttempts || API_MAX_ATTEMPTS
  });
  if (!remote.configured) {
    const error = new Error("The archive server is missing its GitHub connection settings. Set GITHUB_TOKEN and GITHUB_REPOSITORY on the hosting service.");
    error.status = 503;
    throw error;
  }
  rememberRemoteMetadata(remote, repositoryPath);
  return remote;
}

async function githubJsonFile(repositoryPath, options = {}) {
  const remote = await githubJsonRemote(repositoryPath, options);
  if (!remote.found) {
    const error = new Error(`GitHub file was not found: ${repositoryPath}`);
    error.status = 404;
    throw error;
  }
  return remote.data;
}

async function optionalGithubJsonFile(repositoryPath, options = {}) {
  const remote = await githubJsonRemote(repositoryPath, options);
  return remote.found ? remote.data : null;
}

function validYear(value) {
  const year = Number(value);
  return Number.isInteger(year) && year >= 2010 && year <= 2099;
}
function timestampMs(value) {
  if (typeof value === "string") return Date.parse(value) || 0;
  const number = Number(value || 0);
  return Number.isFinite(number) && number > 0 ? number : 0;
}
function maxKeyTimestamp(keyUpdatedAt) {
  return Math.max(0, ...Object.values(keyUpdatedAt || {}).map(value => Number(value) || 0));
}
function emptyState() {
  return {
    kaiserFantasyAthletes: [], kaiserFantasyTeams: [], kaiserFantasyScores: [],
    kaiserFantasyTrades: [], kaiserFantasyDraftState: { picks: [] },
    kaiserFantasyDraftSettings: {}, kaiserFantasySchedule: []
  };
}
function onlyKnownState(input) {
  const out = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return out;
  for (const key of STATE_KEYS) if (Object.prototype.hasOwnProperty.call(input, key)) out[key] = input[key];
  return out;
}
function normalizeSeasonDatabase(input, year, activeYear, fallbackTimestamp = 0) {
  const keyUpdatedAt = input?.keyUpdatedAt && typeof input.keyUpdatedAt === "object" && !Array.isArray(input.keyUpdatedAt) ? input.keyUpdatedAt : {};
  const savedAt = timestampMs(input?.savedAt) || maxKeyTimestamp(keyUpdatedAt) || Number(fallbackTimestamp) || 0;
  const state = { ...emptyState(), ...onlyKnownState(input?.state) };
  return {
    version: 1,
    seasonYear: Number(year),
    archived: Number(year) < Number(activeYear) || !!input?.archived,
    archivedAt: input?.archivedAt || "",
    state,
    keyUpdatedAt: { ...keyUpdatedAt },
    savedAt
  };
}
function seasonOverlayPath(year, kind) {
  return `${SEASON_DIRECTORY}/${Number(year)}-${kind}-overrides.json.gz`;
}
function seasonEntityId(key, value) {
  if (key !== "kaiserFantasyTeams") return String(value?.id ?? "");
  const raw = String(value?.key ?? value?.id ?? "");
  return raw || String(value?.name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}
function scoreOverlayRecordKey(record, index = 0) {
  const id = String(record?.id || "").trim();
  if (id) return `id:${id}`;
  const parts = [record?.resultGroupId, record?.riderId || record?.riderName || record?.athleteName,
    record?.series, record?.division || record?.riderClass, record?.scoringPhase, record?.event, record?.round, record?.place];
  const identity = parts.map(value => String(value ?? "").trim()).join("|");
  return `legacy:${identity || `row-${index}`}`;
}
function seasonOverlayCacheKey(year, kind) { return `${Number(year)}::${kind}`; }

async function loadSeasonOverlay(year, kind = "state", requestOptions = {}) {
  const target = Number(year), cacheKey = seasonOverlayCacheKey(target, kind);
  if (seasonOverlayCache.has(cacheKey)) return seasonOverlayCache.get(cacheKey);
  if (seasonOverlayLoadPromises.has(cacheKey)) return seasonOverlayLoadPromises.get(cacheKey);
  const task = (async () => {
    const repositoryPath = seasonOverlayPath(target, kind);
    const remote = await githubLatestLeagueData(repositoryPath, requestOptions);
    seasonOverlayRemoteVersions.set(repositoryPath, {
      path: repositoryPath,
      sha: remote.path === repositoryPath ? (remote.sha || "") : "",
      branch: remote.branch || "",
      branchExists: !!remote.branchExists
    });
    const overlay = remote.found ? remote.data : {
      version: 1, seasonYear: target, baseSavedAt: Number(seasonBaseSavedAt.get(target) || 0),
      savedAt: 0, keyUpdatedAt: {}, state: {}, scoreUpserts: {}, scoreDeletes: [], entityUpserts: {}, entityDeletes: []
    };
    if (!overlay.state || typeof overlay.state !== "object" || Array.isArray(overlay.state)) overlay.state = {};
    if (!overlay.keyUpdatedAt || typeof overlay.keyUpdatedAt !== "object" || Array.isArray(overlay.keyUpdatedAt)) overlay.keyUpdatedAt = {};
    if (!overlay.scoreUpserts || typeof overlay.scoreUpserts !== "object" || Array.isArray(overlay.scoreUpserts)) overlay.scoreUpserts = {};
    if (!Array.isArray(overlay.scoreDeletes)) overlay.scoreDeletes = [];
    if (!overlay.entityUpserts || typeof overlay.entityUpserts !== "object" || Array.isArray(overlay.entityUpserts)) overlay.entityUpserts = {};
    if (!Array.isArray(overlay.entityDeletes)) overlay.entityDeletes = [];
    overlay._archiveFound = !!remote.found;
    seasonOverlayCache.set(cacheKey, overlay);
    return overlay;
  })();
  seasonOverlayLoadPromises.set(cacheKey, task);
  try { return await task; }
  finally { seasonOverlayLoadPromises.delete(cacheKey); }
}

function applySeasonOverlay(database, overlay, kind, baseSavedAt) {
  const keyUpdatedAt = overlay?.keyUpdatedAt && typeof overlay.keyUpdatedAt === "object" ? overlay.keyUpdatedAt : {};
  const found = !!overlay?._archiveFound;
  const result = {
    kind, found,
    baseSavedAt: Number(overlay?.baseSavedAt || 0),
    expectedBaseSavedAt: Number(baseSavedAt || 0),
    baseMatches: found && Number(overlay?.baseSavedAt || 0) === Number(baseSavedAt || 0),
    applied: false, stateCollectionsApplied: [], entityUpsertsApplied: 0, entityDeletesApplied: 0,
    scoreUpsertsApplied: 0, scoreDeletesApplied: 0, reason: ""
  };
  if (!found) { result.reason = "override-file-not-found"; return result; }
  if (!result.baseMatches) { result.reason = "base-snapshot-mismatch"; return result; }

  for (const [key, value] of Object.entries(overlay.state || {})) {
    if (!STATE_KEY_SET.has(key)) continue;
    const overlayStamp = Number(keyUpdatedAt[key] || 0);
    if (overlayStamp > Number(database.keyUpdatedAt?.[key] || 0)) {
      database.state[key] = value;
      database.keyUpdatedAt[key] = overlayStamp;
      database.savedAt = Math.max(Number(database.savedAt || 0), overlayStamp, Number(overlay.savedAt || 0));
      result.stateCollectionsApplied.push(key);
    }
  }

  if (kind === "state") {
    const entityPatches = [
      ...(Array.isArray(overlay.entityDeletes) ? overlay.entityDeletes.map(item => ({ ...item, deleted: true })) : []),
      ...Object.values(overlay.entityUpserts || {}).map(item => ({ ...item, deleted: false }))
    ];
    const eligibleCollections = new Set(["kaiserFantasyAthletes", "kaiserFantasyTeams"].filter(key => Number(keyUpdatedAt[key] || 0) > Number(database.keyUpdatedAt?.[key] || 0)));
    for (const patch of entityPatches) {
      const key = patch?.key, entityId = String(patch?.id ?? "");
      if (!eligibleCollections.has(key) || !entityId) continue;
      const rows = Array.isArray(database.state[key]) ? database.state[key] : [];
      const index = rows.findIndex(item => seasonEntityId(key, item) === entityId);
      if (patch.deleted) {
        if (index >= 0) { rows.splice(index, 1); result.entityDeletesApplied++; }
      } else if (patch.value && typeof patch.value === "object" && !Array.isArray(patch.value)) {
        if (index >= 0) rows[index] = patch.value;
        else rows.push(patch.value);
        result.entityUpsertsApplied++;
      }
      database.state[key] = rows;
    }
    for (const key of eligibleCollections) {
      database.keyUpdatedAt[key] = Number(keyUpdatedAt[key] || 0);
      database.savedAt = Math.max(Number(database.savedAt || 0), Number(keyUpdatedAt[key] || 0), Number(overlay.savedAt || 0));
      if (!result.stateCollectionsApplied.includes(key)) result.stateCollectionsApplied.push(key);
    }
  }

  if (kind === "scores" && Number(keyUpdatedAt.kaiserFantasyScores || 0) > Number(database.keyUpdatedAt?.kaiserFantasyScores || 0)) {
    const records = Array.isArray(database.state.kaiserFantasyScores) ? database.state.kaiserFantasyScores : [];
    const byKey = new Map(records.map((record, index) => [scoreOverlayRecordKey(record, index), record]));
    for (const key of overlay.scoreDeletes || []) if (byKey.delete(String(key))) result.scoreDeletesApplied++;
    for (const [key, record] of Object.entries(overlay.scoreUpserts || {})) {
      byKey.set(key, record);
      result.scoreUpsertsApplied++;
    }
    database.state.kaiserFantasyScores = [...byKey.values()];
    database.keyUpdatedAt.kaiserFantasyScores = Number(keyUpdatedAt.kaiserFantasyScores || 0);
    database.savedAt = Math.max(Number(database.savedAt || 0), database.keyUpdatedAt.kaiserFantasyScores, Number(overlay.savedAt || 0));
  }

  result.applied = result.stateCollectionsApplied.length > 0 || result.entityUpsertsApplied > 0 || result.entityDeletesApplied > 0 || result.scoreUpsertsApplied > 0 || result.scoreDeletesApplied > 0;
  result.reason = result.applied ? "applied" : "matched-base-no-newer-updates";
  return result;
}

async function getSeasonRemote(year, requestOptions = {}) {
  const compressedPath = `${SEASON_DIRECTORY}/${Number(year)}.json.gz`;
  const compressed = await githubLatestLeagueData(compressedPath, requestOptions);
  if (compressed.found) return compressed;
  const legacy = await githubLatestLeagueData(`${SEASON_DIRECTORY}/${Number(year)}.json`, requestOptions);
  return legacy.found ? legacy : compressed;
}

async function applySeasonOverlays(year, database, baseSavedAt) {
  const target = Number(year);
  const [stateOverlay, scoresOverlay] = await Promise.all([
    loadSeasonOverlay(target, "state"), loadSeasonOverlay(target, "scores")
  ]);
  const stateResult = applySeasonOverlay(database, stateOverlay, "state", baseSavedAt);
  const scoresResult = applySeasonOverlay(database, scoresOverlay, "scores", baseSavedAt);
  return { stateResult, scoresResult, stateOverlay, scoresOverlay };
}

async function loadSeasonDatabaseFromGithub(year, activeYear, options = {}) {
  const target = Number(year);
  const force = options.force === true;
  if (force) {
    for (const kind of ["state", "scores"]) {
      seasonOverlayCache.delete(seasonOverlayCacheKey(target, kind));
      seasonOverlayRemoteVersions.delete(seasonOverlayPath(target, kind));
    }
  }
  const requestOptions = force ? { timeoutMs: RESPONSE_TIMEOUT_MS, maxAttempts: API_MAX_ATTEMPTS } : {};
  let remote = await getSeasonRemote(target, requestOptions);
  rememberRemoteMetadata(remote, remote.path || `${SEASON_DIRECTORY}/${target}.json.gz`);
  if (!remote.found && target === Number(activeYear)) {
    const legacyPath = LEGACY_DATA_PATH;
    const legacy = await githubLatestLeagueData(legacyPath, requestOptions);
    if (legacy.found) remote = legacy;
  }
  if (!remote.found) {
    const paths = [`${SEASON_DIRECTORY}/${target}.json.gz`, `${SEASON_DIRECTORY}/${target}.json`];
    const error = new Error(`No saved season file was found for ${target}. Checked ${paths.join(" and ")}${target === Number(activeYear) ? ` and ${LEGACY_DATA_PATH}` : ""}.`);
    error.status = 404;
    throw error;
  }

  const database = normalizeSeasonDatabase(remote.data, target, activeYear, remote.savedAt);
  const baseSavedAt = Number(remote.savedAt || database.savedAt || 0);
  seasonBaseSavedAt.set(target, baseSavedAt);
  const { stateResult, scoresResult, stateOverlay, scoresOverlay } = await applySeasonOverlays(target, database, baseSavedAt);
  const basePath = remote.path || `${SEASON_DIRECTORY}/${target}.json.gz`;
  const statePath = seasonOverlayPath(target, "state");
  const scoresPath = seasonOverlayPath(target, "scores");
  const metaFor = repositoryPath => fileMetadata.get(`${REPOSITORY}|${resolvedBranch}|${repositoryPath}`) || null;
  const baseMeta = metaFor(basePath), stateMeta = metaFor(statePath), scoresMeta = metaFor(scoresPath);
  database.sourcePath = basePath;
  database.overlaysApplied = { state: stateResult.applied, scores: scoresResult.applied };
  database.sourceDiagnostics = {
    repository: REPOSITORY,
    branch: remote.branch || resolvedBranch || BRANCH_OVERRIDE || "unknown",
    base: {
      path: basePath, sha: remote.sha || baseMeta?.sha || "", savedAt: baseSavedAt,
      size: baseMeta?.size || 0, gzip: basePath.endsWith(".gz"),
      keyUpdatedAt: {
        athletes: Number(database.keyUpdatedAt?.kaiserFantasyAthletes || 0),
        teams: Number(database.keyUpdatedAt?.kaiserFantasyTeams || 0),
        scores: Number(database.keyUpdatedAt?.kaiserFantasyScores || 0)
      }
    },
    overlays: {
      state: { ...stateResult, path: statePath, sha: stateMeta?.sha || "", size: stateMeta?.size || 0, savedAt: Number(stateOverlay?.savedAt || 0), keyUpdatedAt: stateOverlay?.keyUpdatedAt || {}, entityUpserts: Object.keys(stateOverlay?.entityUpserts || {}).length, entityDeletes: (stateOverlay?.entityDeletes || []).length },
      scores: { ...scoresResult, path: scoresPath, sha: scoresMeta?.sha || "", size: scoresMeta?.size || 0, savedAt: Number(scoresOverlay?.savedAt || 0), keyUpdatedAt: scoresOverlay?.keyUpdatedAt || {}, scoreUpserts: Object.keys(scoresOverlay?.scoreUpserts || {}).length, scoreDeletes: (scoresOverlay?.scoreDeletes || []).length }
    },
    effective: {
      athletes: database.state.kaiserFantasyAthletes.length,
      teams: database.state.kaiserFantasyTeams.length,
      scores: database.state.kaiserFantasyScores.length,
      athletesWithTeam: database.state.kaiserFantasyAthletes.filter(item => String(item.raceTeam || "").trim()).length,
      athletesWithManufacturer: database.state.kaiserFantasyAthletes.filter(item => String(item.manufacturer || "").trim()).length
    }
  };
  return database;
}


async function loadSeasonDatabase(year, activeYear, options = {}) {
  const target = Number(year);
  const force = options.force === true;
  if (force) {
    seasonCache.delete(target);
    seasonLoadPromises.delete(target);
    for (const kind of ["state", "scores"]) seasonOverlayCache.delete(seasonOverlayCacheKey(target, kind));
  }
  if (!force && seasonCache.has(target)) return seasonCache.get(target);
  if (!force && seasonLoadPromises.has(target)) return seasonLoadPromises.get(target);
  const task = loadSeasonDatabaseFromGithub(target, activeYear, options);
  seasonLoadPromises.set(target, task);
  try {
    const database = await task;
    seasonCache.set(target, database);
    return database;
  } finally {
    if (seasonLoadPromises.get(target) === task) seasonLoadPromises.delete(target);
  }
}

function contentType(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  return ({
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".txt": "text/plain; charset=utf-8",
    ".ico": "image/x-icon"
  })[extension] || "application/octet-stream";
}

function serveStatic(req, res, pathname) {
  const requested = pathname === "/" ? "/index.html" : pathname;
  let decoded;
  try { decoded = decodeURIComponent(requested); }
  catch { res.writeHead(400); res.end("Bad request"); return; }
  const filePath = path.resolve(ROOT, `.${decoded}`);
  if (!filePath.startsWith(`${ROOT}${path.sep}`) && filePath !== path.join(ROOT, "index.html")) {
    res.writeHead(403); res.end("Forbidden"); return;
  }
  fs.stat(filePath, (statError, stat) => {
    if (statError || !stat.isFile()) { res.writeHead(404); res.end("Not found"); return; }
    res.writeHead(200, {
      "Content-Type": contentType(filePath),
      "Cache-Control": filePath.endsWith(".html") || filePath.endsWith(".js") || filePath.endsWith(".css") ? "no-cache" : "public, max-age=3600",
      "X-Content-Type-Options": "nosniff"
    });
    if (req.method === "HEAD") { res.end(); return; }
    fs.createReadStream(filePath).pipe(res);
  });
}

async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "This archive is read-only." }, { Allow: "GET, HEAD" });
  const forceRefresh = url.searchParams.get("refresh") === "1";

  if (url.pathname === "/api/archive/health") {
    let branch = BRANCH_OVERRIDE || "not resolved";
    if (validConfig()) {
      try { branch = await resolveBranch(forceRefresh); }
      catch (error) { return send(res, Number(error.status || 502), { ok: false, configured: true, repository: REPOSITORY, branch, error: error.message }); }
    }
    return send(res, 200, { ok: true, configured: validConfig(), repository: REPOSITORY, branch, configuredBranchOverride: BRANCH_OVERRIDE || "(repository default)", seasonIndexPath: SEASON_INDEX_PATH, seasonDirectory: SEASON_DIRECTORY, supportsSplitSaveOverlays: true, diagnosticsPath: "/api/archive/diagnostics?year=2020" });
  }

  if (url.pathname === "/api/archive/seasons") {
    const index = await githubJsonFile(SEASON_INDEX_PATH, { force: forceRefresh, forceBranch: forceRefresh });
    return send(res, 200, {
      activeYear: Number(index.activeYear || 2027),
      seasons: index.seasons && typeof index.seasons === "object" ? index.seasons : {}
    });
  }

  if (url.pathname === "/api/archive/diagnostics") {
    const year = Number(url.searchParams.get("year"));
    if (!validYear(year)) return send(res, 400, { error: "A season year from 2010 through 2099 is required." });
    const index = await githubJsonFile(SEASON_INDEX_PATH, { force: forceRefresh, forceBranch: forceRefresh });
    const database = await loadSeasonDatabase(year, Number(index.activeYear || 2027), { force: forceRefresh });
    return send(res, 200, { ok: true, seasonYear: year, sourceDiagnostics: database.sourceDiagnostics || null });
  }

  if (url.pathname === "/api/archive/season") {
    const year = Number(url.searchParams.get("year"));
    if (!validYear(year)) return send(res, 400, { error: "A season year from 2010 through 2099 is required." });
    const index = await githubJsonFile(SEASON_INDEX_PATH, { force: forceRefresh, forceBranch: forceRefresh });
    const activeYear = Number(index.activeYear || 2027);
    const database = await loadSeasonDatabase(year, activeYear, { force: forceRefresh });
    return send(res, 200, database);
  }

  serveStatic(req, res, url.pathname);
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(error => {
    const status = Number(error.status || 500);
    if (!res.headersSent) send(res, status, { error: error.message || "The archive request failed." });
    else res.destroy(error);
  });
});

server.listen(PORT, HOST, () => {
  const branchMessage = BRANCH_OVERRIDE || "repository default branch";
  console.log(`Kaiser Motorsports Results Archive listening on ${HOST}:${PORT}`);
  console.log(`GitHub source: ${REPOSITORY} (${branchMessage})`);
  if (!TOKEN) console.warn("GITHUB_TOKEN is not configured. The website will load, but GitHub data requests will return an error until it is set.");
});
