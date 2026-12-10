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
const BRANCH = String(process.env.GITHUB_BRANCH || "main").trim() || "main";
const TOKEN = String(process.env.GITHUB_TOKEN || "").trim();
const SEASON_INDEX_PATH = "league-data/season-index.json";
const SEASON_DIRECTORY = "league-data/seasons";
const CACHE_TTL_MS = Math.max(5000, Math.min(300000, Number(process.env.ARCHIVE_CACHE_TTL_MS || 30000)));
const RESPONSE_TIMEOUT_MS = Math.max(10000, Math.min(120000, Number(process.env.GITHUB_API_TIMEOUT_MS || 60000)));
const cache = new Map();
const inFlight = new Map();

// Serve the exact Triumph image used by the original league site through the
// archive origin. This preserves the source artwork byte-for-byte while
// avoiding the archive browser's direct third-party image-load failure.
const TRIUMPH_LOGO_SOURCE = "https://lirp.cdn-website.com/072a18a0/dms3rep/multi/opt/triumph-logo-640w.jpg";
const TRIUMPH_LOGO_CACHE_MS = 24 * 60 * 60 * 1000;
let triumphLogoCache = null;
let triumphLogoInFlight = null;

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
  const parts = REPOSITORY.split("/");
  return Boolean(TOKEN) && parts.length === 2 && parts.every(part => /^[A-Za-z0-9_.-]+$/.test(part));
}

function encodedRepoPath(value) {
  return String(value).split("/").map(encodeURIComponent).join("/");
}

async function githubJsonFile(repositoryPath) {
  if (!validConfig()) {
    const error = new Error("The archive server is missing its GitHub connection settings. Set GITHUB_TOKEN and GITHUB_REPOSITORY on the hosting service.");
    error.status = 503;
    throw error;
  }
  const cacheKey = `${REPOSITORY}|${BRANCH}|${repositoryPath}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.loadedAt < CACHE_TTL_MS) return cached.data;
  if (inFlight.has(cacheKey)) return inFlight.get(cacheKey);

  const promise = (async () => {
    const url = `https://api.github.com/repos/${REPOSITORY}/contents/${encodedRepoPath(repositoryPath)}?ref=${encodeURIComponent(BRANCH)}`;
    let response;
    try {
      response = await fetch(url, {
        headers: {
          Accept: "application/vnd.github.raw+json",
          Authorization: `Bearer ${TOKEN}`,
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "Kaiser-Motorsports-Results-Archive"
        },
        signal: AbortSignal.timeout(RESPONSE_TIMEOUT_MS)
      });
    } catch (error) {
      const wrapped = new Error(`Could not reach GitHub while reading ${repositoryPath}: ${error.message || "network error"}`);
      wrapped.status = 502;
      throw wrapped;
    }
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      let message = `GitHub returned HTTP ${response.status} while reading ${repositoryPath}.`;
      try {
        const parsed = JSON.parse(detail);
        if (parsed.message) message += ` ${parsed.message}`;
      } catch {
        if (detail) message += ` ${detail.slice(0, 220)}`;
      }
      if (response.status === 401) message += " Check that GITHUB_TOKEN is valid and has not expired.";
      if (response.status === 403) message += " The token needs Contents: Read access to the LeagueSave repository.";
      if (response.status === 404) message += " Check the repository name, branch, and season file path.";
      const error = new Error(message);
      error.status = response.status === 404 ? 404 : response.status >= 500 ? 502 : response.status;
      throw error;
    }
    // LeagueSave now stores season snapshots as gzip-compressed JSON files
    // (YYYY.json.gz). Request raw bytes and inspect the gzip signature instead
    // of trusting the filename or Content-Type; this also keeps plain JSON files
    // and GitHub's occasional base64 Contents API envelope readable.
    const rawBytes = Buffer.from(await response.arrayBuffer());
    let storedBytes = rawBytes;
    let data;
    try {
      if (storedBytes.length >= 2 && storedBytes[0] === 0x1f && storedBytes[1] === 0x8b) {
        storedBytes = zlib.gunzipSync(storedBytes, { maxOutputLength: 64 * 1024 * 1024 });
      }
      let text = storedBytes.toString("utf8");
      data = JSON.parse(text);

      // Be tolerant if GitHub supplies its normal Contents API JSON envelope
      // instead of raw file bytes for a compressed or plain repository file.
      if (data && data.type === "file" && typeof data.content === "string") {
        if (data.encoding === "base64") storedBytes = Buffer.from(data.content.replace(/\s/g, ""), "base64");
        else if (data.encoding === "utf-8") storedBytes = Buffer.from(data.content, "utf8");
        else throw new Error(`Unsupported GitHub file encoding: ${data.encoding || "missing"}`);
        if (storedBytes.length >= 2 && storedBytes[0] === 0x1f && storedBytes[1] === 0x8b) {
          storedBytes = zlib.gunzipSync(storedBytes, { maxOutputLength: 64 * 1024 * 1024 });
        }
        data = JSON.parse(storedBytes.toString("utf8"));
      }
      if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Expected a JSON object.");
    } catch (decodeError) {
      const error = new Error(`GitHub returned an unreadable season JSON file at ${repositoryPath}: ${decodeError.message || "invalid JSON"}`);
      error.status = 502;
      throw error;
    }
    cache.set(cacheKey, { data, loadedAt: Date.now() });
    return data;
  })();
  inFlight.set(cacheKey, promise);
  try { return await promise; }
  finally { inFlight.delete(cacheKey); }
}

async function loadTriumphLogoBytes() {
  if (triumphLogoCache && Date.now() - triumphLogoCache.loadedAt < TRIUMPH_LOGO_CACHE_MS) {
    return triumphLogoCache.bytes;
  }
  if (triumphLogoInFlight) return triumphLogoInFlight;

  triumphLogoInFlight = (async () => {
    let response;
    try {
      response = await fetch(TRIUMPH_LOGO_SOURCE, {
        headers: {
          Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
          // Use the main league site's origin as the referrer, matching the
          // site where this original, unmodified asset is already in use.
          Referer: "https://kaiserleague.onrender.com/",
          "User-Agent": "Mozilla/5.0 (compatible; Kaiser-Motorsports-Archive/1.0)"
        },
        signal: AbortSignal.timeout(15000)
      });
    } catch (error) {
      const wrapped = new Error(`Could not retrieve the original Triumph logo: ${error.message || "network error"}`);
      wrapped.status = 502;
      throw wrapped;
    }
    if (!response.ok) {
      const error = new Error(`The original Triumph logo source returned HTTP ${response.status}.`);
      error.status = 502;
      throw error;
    }
    const contentType = String(response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (contentType && !contentType.startsWith("image/")) {
      const error = new Error("The original Triumph logo source did not return an image.");
      error.status = 502;
      throw error;
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    // The source is a JPG. Check the JPEG signature so an HTML block page can
    // never be mistaken for the logo and cached as a successful image response.
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) {
      const error = new Error("The original Triumph logo source returned invalid JPEG data.");
      error.status = 502;
      throw error;
    }
    triumphLogoCache = { bytes, loadedAt: Date.now() };
    return bytes;
  })();

  try { return await triumphLogoInFlight; }
  finally { triumphLogoInFlight = null; }
}

async function serveTriumphLogo(req, res) {
  const bytes = await loadTriumphLogoBytes();
  res.writeHead(200, {
    "Content-Type": "image/jpeg",
    "Content-Length": bytes.length,
    "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin"
  });
  if (req.method === "HEAD") res.end();
  else res.end(bytes);
}

function validYear(value) {
  const year = Number(value);
  return Number.isInteger(year) && year >= 2010 && year <= 2099;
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
      "Cache-Control": filePath.endsWith(".html") || filePath.endsWith(".js") ? "no-cache" : "public, max-age=3600",
      "X-Content-Type-Options": "nosniff"
    });
    if (req.method === "HEAD") { res.end(); return; }
    fs.createReadStream(filePath).pipe(res);
  });
}

async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "This archive is read-only." }, { Allow: "GET, HEAD" });

  if (url.pathname === "/api/archive/assets/triumph-logo.jpg") {
    return serveTriumphLogo(req, res);
  }

  if (url.pathname === "/api/archive/health") {
    return send(res, 200, { ok: true, configured: validConfig(), repository: REPOSITORY, branch: BRANCH, cacheTtlSeconds: Math.round(CACHE_TTL_MS / 1000) });
  }

  if (url.pathname === "/api/archive/seasons") {
    const index = await githubJsonFile(SEASON_INDEX_PATH);
    return send(res, 200, {
      activeYear: Number(index.activeYear || 2027),
      seasons: index.seasons && typeof index.seasons === "object" ? index.seasons : {}
    });
  }

  if (url.pathname === "/api/archive/season") {
    const year = Number(url.searchParams.get("year"));
    if (!validYear(year)) return send(res, 400, { error: "A season year from 2010 through 2099 is required." });
    let database;
    const compressedPath = `${SEASON_DIRECTORY}/${year}.json.gz`;
    const legacyPath = `${SEASON_DIRECTORY}/${year}.json`;
    try {
      // New LeagueSave format: gzip-compressed JSON. Prefer this file whenever
      // it exists so the archive follows the same source the league now writes.
      database = await githubJsonFile(compressedPath);
    } catch (error) {
      if (Number(error.status) !== 404) throw error;
      // Backward compatibility for seasons that have not yet been migrated.
      try {
        database = await githubJsonFile(legacyPath);
      } catch (legacyError) {
        if (Number(legacyError.status) !== 404) throw legacyError;
        const missing = new Error(`No saved season file was found for ${year}. Checked ${compressedPath} and ${legacyPath}.`);
        missing.status = 404;
        throw missing;
      }
    }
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
  console.log(`Kaiser Motorsports Results Archive listening on ${HOST}:${PORT}`);
  console.log(`GitHub source: ${REPOSITORY} (${BRANCH})`);
  if (!TOKEN) console.warn("GITHUB_TOKEN is not configured. The website will load, but GitHub data requests will return an error until it is set.");
});
