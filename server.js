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
// Use the main Fantasy SMX server's own season loading and override merge path.
// The vendored reader is locked to read-only mode so archive requests can never save.
process.env.KF_READER_READ_ONLY = "true";
const mainSeasonReader = require("./main-reader/server");
const githubBackup = createGithubBackup(ROOT);

const PORT = Number(process.env.PORT || 10000);
const HOST = process.env.HOST || "0.0.0.0";
const DEFAULT_REPOSITORY = "tkaiser930-droid/LeagueSave";
const REPOSITORY = String(process.env.GITHUB_REPOSITORY || DEFAULT_REPOSITORY).trim();
const BRANCH_OVERRIDE = String(process.env.GITHUB_BRANCH || "").trim();
const TOKEN = String(process.env.GITHUB_TOKEN || "").trim();
const SEASON_INDEX_PATH = String(process.env.GITHUB_SEASON_INDEX_PATH || "league-data/season-index.json").trim();
const SEASON_DIRECTORY = String(process.env.GITHUB_SEASON_DIRECTORY || "league-data/seasons").trim();
const LEGACY_DATA_PATH = String(process.env.GITHUB_DATA_PATH || "league-data/league-data.json").trim();
const RESPONSE_TIMEOUT_MS = Math.max(5000, Math.min(60000, Number(process.env.GITHUB_API_TIMEOUT_MS || 20000)));
const API_MAX_ATTEMPTS = Math.max(1, Math.min(5, Number(process.env.GITHUB_API_MAX_ATTEMPTS || 4)));

function send(res, status, payload, extraHeaders = {}) {
  const body = Buffer.from(JSON.stringify(payload));
  const acceptEncoding = String(res.req?.headers?.["accept-encoding"] || "");
  const gzipEntry = acceptEncoding.split(",").map(value => value.trim()).find(value => /^gzip(?:\s*;|$)/i.test(value));
  const gzipAllowed = gzipEntry && !/\bq=0(?:\.0*)?\b/i.test(gzipEntry);
  const shouldCompress = status !== 204 && body.length >= 1024 && gzipAllowed;
  const responseBody = shouldCompress
    ? zlib.gzipSync(body, { level: zlib.constants.Z_BEST_SPEED })
    : body;
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Vary": "Accept-Encoding",
    ...extraHeaders
  };
  if (shouldCompress) headers["Content-Encoding"] = "gzip";
  headers["Content-Length"] = responseBody.length;
  res.writeHead(status, headers);
  res.end(responseBody);
}

function validConfig() {
  return githubBackup.configured();
}

async function resolveBranch(force = false) {
  const remote = await githubBackup.getJsonFile(SEASON_INDEX_PATH, {
    timeoutMs: RESPONSE_TIMEOUT_MS,
    maxAttempts: API_MAX_ATTEMPTS,
    refresh: force
  });
  if (!remote.configured) {
    const error = new Error("The archive server is missing its GitHub connection settings. Set GITHUB_TOKEN and GITHUB_REPOSITORY on the hosting service.");
    error.status = 503;
    throw error;
  }
  return remote.branch || BRANCH_OVERRIDE || "unknown";
}

function validYear(value) {
  const year = Number(value);
  return Number.isInteger(year) && year >= 2010 && year <= 2099;
}

async function loadSeasonDatabase(year, activeYear, options = {}) {
  const target = Number(year);
  if (!validYear(target)) {
    const error = new Error("A season year from 2010 through 2099 is required.");
    error.status = 400;
    throw error;
  }
  // The base season, state overrides and scoring overrides are all read and
  // merged by the same implementation Fantasy SMX itself calls.
  const index = await mainSeasonReader.getSeasonIndex();
  const database = options.force === true
    ? await mainSeasonReader.reloadSeasonFromGithub(target)
    : await mainSeasonReader.loadSeasonDatabase(target);
  const config = mainSeasonReader.getReaderConfigSummary();
  database.sourceDiagnostics = {
    reader: "Fantasy SMX server.js · loadSeasonDatabase/applySeasonOverlays",
    repository: config.repository || REPOSITORY,
    branch: BRANCH_OVERRIDE || "repository default (auto-detect)",
    seasonYear: target,
    activeYear: Number(index.activeYear || activeYear || 2027),
    savedAt: Number(database.savedAt || 0),
    keyUpdatedAt: { ...(database.keyUpdatedAt || {}) },
    effective: {
      athletes: Array.isArray(database.state?.kaiserFantasyAthletes) ? database.state.kaiserFantasyAthletes.length : 0,
      teams: Array.isArray(database.state?.kaiserFantasyTeams) ? database.state.kaiserFantasyTeams.length : 0,
      scores: Array.isArray(database.state?.kaiserFantasyScores) ? database.state.kaiserFantasyScores.length : 0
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
    return send(res, 200, { ok: true, configured: validConfig(), repository: REPOSITORY, branch, configuredBranchOverride: BRANCH_OVERRIDE || "(repository default)", seasonIndexPath: SEASON_INDEX_PATH, seasonDirectory: SEASON_DIRECTORY, supportsSplitSaveOverlays: true, sharedReader: "Fantasy SMX server.js", diagnosticsPath: "/api/archive/diagnostics?year=2020" });
  }

  if (url.pathname === "/api/archive/seasons") {
    const index = await mainSeasonReader.getSeasonIndex(forceRefresh);
    return send(res, 200, {
      activeYear: Number(index.activeYear || 2027),
      seasons: index.seasons && typeof index.seasons === "object" ? index.seasons : {}
    });
  }

  if (url.pathname === "/api/archive/diagnostics") {
    const year = Number(url.searchParams.get("year"));
    if (!validYear(year)) return send(res, 400, { error: "A season year from 2010 through 2099 is required." });
    const index = await mainSeasonReader.getSeasonIndex(forceRefresh);
    const database = await loadSeasonDatabase(year, Number(index.activeYear || 2027), { force: forceRefresh });
    return send(res, 200, { ok: true, seasonYear: year, sourceDiagnostics: database.sourceDiagnostics || null });
  }

  if (url.pathname === "/api/archive/season") {
    const year = Number(url.searchParams.get("year"));
    if (!validYear(year)) return send(res, 400, { error: "A season year from 2010 through 2099 is required." });
    const index = await mainSeasonReader.getSeasonIndex(forceRefresh);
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
