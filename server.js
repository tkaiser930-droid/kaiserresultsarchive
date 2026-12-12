"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");
const zlib = require("node:zlib");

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
const CACHE_TTL_MS = Math.max(5000, Math.min(300000, Number(process.env.ARCHIVE_CACHE_TTL_MS || 30000)));
const RESPONSE_TIMEOUT_MS = Math.max(5000, Math.min(60000, Number(process.env.GITHUB_API_TIMEOUT_MS || 20000)));
const API_MAX_ATTEMPTS = Math.max(1, Math.min(5, Number(process.env.GITHUB_API_MAX_ATTEMPTS || 4)));
const MAX_JSON_BYTES = 64 * 1024 * 1024;
const STATE_KEYS = [
  "kaiserFantasyAthletes", "kaiserFantasyTeams", "kaiserFantasyScores",
  "kaiserFantasyTrades", "kaiserFantasyDraftState", "kaiserFantasyDraftSettings",
  "kaiserFantasySchedule"
];
const STATE_KEY_SET = new Set(STATE_KEYS);
const cache = new Map();
const fileMetadata = new Map();
const inFlight = new Map();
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
  return Boolean(TOKEN) && REPOSITORY_PARTS.length === 2 && REPOSITORY_PARTS.every(part => /^[A-Za-z0-9_.-]+$/.test(part));
}

function encodedRepoPath(value) {
  return String(value).split("/").map(encodeURIComponent).join("/");
}
function repoApiPath(suffix = "") {
  return `https://api.github.com/repos/${encodeURIComponent(REPOSITORY_PARTS[0])}/${encodeURIComponent(REPOSITORY_PARTS[1])}${suffix}`;
}
function delay(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function isTransientStatus(status, headers) {
  return [408, 429, 500, 502, 503, 504].includes(Number(status))
    || (Number(status) === 403 && (headers?.get?.("retry-after") || headers?.get?.("x-ratelimit-remaining") === "0"));
}
function retryDelay(response, attempt) {
  const retryAfter = Number(response?.headers?.get?.("retry-after") || 0);
  return retryAfter > 0 ? Math.min(10000, retryAfter * 1000) : Math.min(5000, 250 * (2 ** Math.max(0, attempt - 1)));
}

async function githubApiJson(url, label, options = {}) {
  let lastError = null;
  const maxAttempts = options.maxAttempts || API_MAX_ATTEMPTS;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let response;
    try {
      response = await fetch(url, {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${TOKEN}`,
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "Kaiser-Motorsports-Results-Archive"
        },
        signal: AbortSignal.timeout(options.timeoutMs || RESPONSE_TIMEOUT_MS)
      });
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts) { await delay(Math.min(5000, 250 * (2 ** (attempt - 1)))); continue; }
      const wrapped = new Error(`Could not reach GitHub while reading ${label}: ${error.message || "network error"}`);
      wrapped.status = 502;
      throw wrapped;
    }

    const body = await response.text().catch(() => "");
    if (!response.ok) {
      let detail = "";
      try { detail = JSON.parse(body)?.message || ""; } catch { detail = body.slice(0, 220); }
      if (isTransientStatus(response.status, response.headers) && attempt < maxAttempts) {
        await delay(retryDelay(response, attempt));
        continue;
      }
      let message = `GitHub returned HTTP ${response.status} while reading ${label}.`;
      if (detail) message += ` ${detail}`;
      if (response.status === 401) message += " Check that GITHUB_TOKEN is valid and has not expired.";
      if (response.status === 403) message += ` The token needs Contents: Read access to ${REPOSITORY}.`;
      if (response.status === 404) message += ` Check the repository, branch and file path in ${REPOSITORY}.`;
      const error = new Error(message);
      error.status = response.status === 404 ? 404 : response.status >= 500 ? 502 : response.status;
      throw error;
    }
    try { return body ? JSON.parse(body) : {}; }
    catch (error) {
      const wrapped = new Error(`GitHub returned invalid JSON while reading ${label}: ${error.message}`);
      wrapped.status = 502;
      throw wrapped;
    }
  }
  const wrapped = new Error(`Could not reach GitHub while reading ${label}: ${lastError?.message || "network error"}`);
  wrapped.status = 502;
  throw wrapped;
}

async function resolveBranch(force = false) {
  if (!force && resolvedBranch && Date.now() - resolvedBranchAt < 5 * 60 * 1000) return resolvedBranch;
  if (!force && resolvedBranchPromise) return resolvedBranchPromise;
  const task = (async () => {
    const repository = await githubApiJson(repoApiPath(""), "LeagueSave repository settings");
    const defaultBranch = String(repository.default_branch || "main").trim() || "main";
    const preferredBranch = BRANCH_OVERRIDE || defaultBranch;
    const readBranch = async branch => {
      await githubApiJson(repoApiPath(`/git/ref/heads/${encodedRepoPath(branch)}`), `LeagueSave branch ${branch}`);
      return branch;
    };
    let branch = preferredBranch;
    try {
      branch = await readBranch(preferredBranch);
    } catch (error) {
      if (Number(error.status) !== 404 || preferredBranch === defaultBranch) throw error;
      // Match the main site's GitHub connector: a stale GITHUB_BRANCH override
      // falls back to the repository's current default branch.
      branch = await readBranch(defaultBranch);
      console.warn(`Configured GitHub branch "${preferredBranch}" was not found; using repository default branch "${defaultBranch}".`);
    }
    resolvedBranch = branch;
    resolvedBranchAt = Date.now();
    return branch;
  })();
  resolvedBranchPromise = task;
  try { return await task; }
  finally { if (resolvedBranchPromise === task) resolvedBranchPromise = null; }
}

function parseStoredJson(storedBytes, repositoryPath) {
  try {
    let bytes = Buffer.from(storedBytes);
    if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
      bytes = zlib.gunzipSync(bytes, { maxOutputLength: MAX_JSON_BYTES });
    }
    const data = JSON.parse(bytes.toString("utf8"));
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Expected a JSON object.");
    return data;
  } catch (decodeError) {
    const error = new Error(`GitHub returned an unreadable JSON file at ${repositoryPath}: ${decodeError.message || "invalid JSON"}`);
    error.status = 502;
    throw error;
  }
}

async function githubJsonFile(repositoryPath, options = {}) {
  if (!validConfig()) {
    const error = new Error("The archive server is missing its GitHub connection settings. Set GITHUB_TOKEN and GITHUB_REPOSITORY on the hosting service.");
    error.status = 503;
    throw error;
  }
  const branch = options.branch || await resolveBranch(options.forceBranch);
  const cacheKey = `${REPOSITORY}|${branch}|${repositoryPath}`;
  const force = options.force === true;
  const cached = cache.get(cacheKey);
  if (force) { cache.delete(cacheKey); fileMetadata.delete(cacheKey); }
  if (!force && cached && Date.now() - cached.loadedAt < CACHE_TTL_MS) return cached.data;
  if (!force && inFlight.has(cacheKey)) return inFlight.get(cacheKey);

  const requestKey = force ? `${cacheKey}|force|${Date.now()}|${Math.random()}` : cacheKey;
  const promise = (async () => {
    const contentsUrl = `${repoApiPath(`/contents/${encodedRepoPath(repositoryPath)}`)}?ref=${encodeURIComponent(branch)}`;
    const file = await githubApiJson(contentsUrl, repositoryPath);
    if (!file || file.type !== "file") {
      const receivedType = Array.isArray(file) ? "directory listing" : (file?.type || typeof file);
      const error = new Error(`GitHub did not return a file for ${repositoryPath} (received ${receivedType}).`);
      error.status = 502;
      throw error;
    }

    // Match the main site: small files arrive inline as base64/UTF-8; if GitHub
    // omits inline content for a larger file, fetch the immutable blob by SHA.
    let storedBytes = null;
    if (file.encoding === "base64" && typeof file.content === "string") {
      storedBytes = Buffer.from(file.content.replace(/\s/g, ""), "base64");
    } else if (file.encoding === "utf-8" && typeof file.content === "string") {
      storedBytes = Buffer.from(file.content, "utf8");
    } else if (file.sha) {
      const blob = await githubApiJson(repoApiPath(`/git/blobs/${encodeURIComponent(file.sha)}`), `${repositoryPath} Git blob`);
      if (blob?.encoding === "base64" && typeof blob.content === "string") storedBytes = Buffer.from(blob.content.replace(/\s/g, ""), "base64");
      else if (blob?.encoding === "utf-8" && typeof blob.content === "string") storedBytes = Buffer.from(blob.content, "utf8");
      else {
        const error = new Error(`GitHub returned an unsupported blob format for ${repositoryPath} (encoding: ${blob?.encoding || "missing"}).`);
        error.status = 502;
        throw error;
      }
    } else {
      const error = new Error(`GitHub returned no inline content or blob SHA for ${repositoryPath}.`);
      error.status = 502;
      throw error;
    }

    const data = parseStoredJson(storedBytes, repositoryPath);
    const loadedAt = Date.now();
    cache.set(cacheKey, { data, loadedAt });
    fileMetadata.set(cacheKey, {
      repositoryPath, branch, sha: String(file.sha || ""),
      size: Number(file.size || storedBytes.length || 0),
      encoding: String(file.encoding || "blob"),
      gzip: storedBytes.length >= 2 && storedBytes[0] === 0x1f && storedBytes[1] === 0x8b,
      loadedAt
    });
    return data;
  })();
  inFlight.set(requestKey, promise);
  try { return await promise; }
  finally { inFlight.delete(requestKey); }
}

async function optionalGithubJsonFile(repositoryPath, options = {}) {
  try { return await githubJsonFile(repositoryPath, options); }
  catch (error) { if (Number(error.status) === 404) return null; throw error; }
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
function normalizeSeasonDatabase(input, year, activeYear) {
  const keyUpdatedAt = input?.keyUpdatedAt && typeof input.keyUpdatedAt === "object" && !Array.isArray(input.keyUpdatedAt) ? { ...input.keyUpdatedAt } : {};
  const savedAt = timestampMs(input?.savedAt) || maxKeyTimestamp(keyUpdatedAt);
  let incomingState = input?.state;
  // Compatibility with the oldest single-file saves where collections were at
  // the document root instead of nested under `state`.
  if (!incomingState || typeof incomingState !== "object" || Array.isArray(incomingState)) incomingState = input;
  return {
    version: 1,
    seasonYear: Number(year),
    archived: Number(year) < Number(activeYear) || !!input?.archived,
    archivedAt: input?.archivedAt || "",
    state: { ...emptyState(), ...onlyKnownState(incomingState) },
    keyUpdatedAt,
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
function applySeasonOverlay(database, overlay, kind, baseSavedAt) {
  const keyUpdatedAt = overlay?.keyUpdatedAt && typeof overlay.keyUpdatedAt === "object" ? overlay.keyUpdatedAt : {};
  const result = {
    kind, found: !!overlay,
    baseSavedAt: Number(overlay?.baseSavedAt || 0),
    expectedBaseSavedAt: Number(baseSavedAt || 0),
    baseMatches: !!overlay && Number(overlay.baseSavedAt || 0) === Number(baseSavedAt || 0),
    applied: false, stateCollectionsApplied: [], entityUpsertsApplied: 0, entityDeletesApplied: 0,
    scoreUpsertsApplied: 0, scoreDeletesApplied: 0, reason: ""
  };
  if (!overlay) { result.reason = "override-file-not-found"; return result; }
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
    // Keep this identical to the main site's merge contract: individual
    // patches only apply when that collection's overlay timestamp advances it.
    const eligibleCollections = new Set(["kaiserFantasyAthletes", "kaiserFantasyTeams"].filter(key => Number(keyUpdatedAt[key] || 0) > Number(database.keyUpdatedAt?.[key] || 0)));
    for (const patch of entityPatches) {
      const key = patch?.key;
      const entityId = String(patch?.id ?? "");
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
    for (const key of overlay.scoreDeletes || []) {
      if (byKey.delete(String(key))) result.scoreDeletesApplied++;
    }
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

async function loadSeasonDatabase(year, activeYear, options = {}) {
  const target = Number(year);
  const force = options.force === true;
  const paths = [`${SEASON_DIRECTORY}/${target}.json.gz`, `${SEASON_DIRECTORY}/${target}.json`];
  let base = null;
  let usedPath = "";
  for (const repositoryPath of paths) {
    try {
      base = await githubJsonFile(repositoryPath, { force });
      usedPath = repositoryPath;
      break;
    } catch (error) {
      if (Number(error.status) !== 404) throw error;
    }
  }
  if (!base && target === Number(activeYear)) {
    base = await optionalGithubJsonFile(LEGACY_DATA_PATH, { force });
    if (base) usedPath = LEGACY_DATA_PATH;
  }
  if (!base) {
    const error = new Error(`No saved season file was found for ${target}. Checked ${paths.join(" and ")}${target === Number(activeYear) ? ` and ${LEGACY_DATA_PATH}` : ""}.`);
    error.status = 404;
    throw error;
  }

  const database = normalizeSeasonDatabase(base, target, activeYear);
  const baseSavedAt = Number(database.savedAt || 0);
  const statePath = seasonOverlayPath(target, "state");
  const scoresPath = seasonOverlayPath(target, "scores");

  // New LeagueSave saves write compact state and score overrides separately.
  // Apply them with the same timestamp and base-snapshot guards as the main site.
  const [stateOverlay, scoresOverlay] = await Promise.all([
    optionalGithubJsonFile(statePath, { force }),
    optionalGithubJsonFile(scoresPath, { force })
  ]);
  const stateResult = applySeasonOverlay(database, stateOverlay, "state", baseSavedAt);
  const scoresResult = applySeasonOverlay(database, scoresOverlay, "scores", baseSavedAt);
  const metaFor = repositoryPath => fileMetadata.get(`${REPOSITORY}|${resolvedBranch}|${repositoryPath}`) || null;
  const baseMeta = metaFor(usedPath);
  const stateMeta = metaFor(statePath);
  const scoresMeta = metaFor(scoresPath);
  database.sourcePath = usedPath;
  database.overlaysApplied = { state: stateResult.applied, scores: scoresResult.applied };
  database.sourceDiagnostics = {
    repository: REPOSITORY,
    branch: resolvedBranch || BRANCH_OVERRIDE || "unknown",
    base: {
      path: usedPath, sha: baseMeta?.sha || "", savedAt: baseSavedAt,
      size: baseMeta?.size || 0, gzip: !!baseMeta?.gzip,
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
    return send(res, 200, { ok: true, configured: validConfig(), repository: REPOSITORY, branch, configuredBranchOverride: BRANCH_OVERRIDE || "(repository default)", seasonIndexPath: SEASON_INDEX_PATH, seasonDirectory: SEASON_DIRECTORY, cacheTtlSeconds: Math.round(CACHE_TTL_MS / 1000), supportsSplitSaveOverlays: true, diagnosticsPath: "/api/archive/diagnostics?year=2020" });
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
