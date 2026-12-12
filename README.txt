KAISER MOTORSPORTS RESULTS ARCHIVE
=================================

This is a separate, read-only website for browsing recorded race results and athlete history from the existing LeagueSave GitHub repository.

WHAT IT DOES
------------
- Uses the same Kaiser Family Fantasy SMX stylesheet, racing background, header mark and complete bundled logo asset set as the supplied league website.
- Reuses the original manufacturer logo mappings and the original F1/MotoGP race-team logo mappings, colours and sizing rules; local team-mark fallbacks are included for remote logo hosts.
- Displays race classifications by season, series, division, event and scoring session.
- Displays recorded bonuses, scoring-time number plates, rider/team colours, manufacturer labels and the race team recorded for each result. Scoring points are not displayed anywhere in the archive.
- Includes an athlete directory with manufacturer and race-team associations.
- Opens an athlete profile with recent recorded results, career rounds and segments, results by series/class, race-team history and an expandable older-results table.
- Includes separate Team History and Manufacturer History pages. Both use the original site's branded banner-card directory interface, series/season filters, search, selected-entity banner and athlete history table.
- Team and manufacturer history combines the race-team/manufacturer snapshots saved on individual results with the rider's saved season-profile associations. Profile-only association changes appear separately as "Season profile" and do not rewrite historical scored-result snapshots. An explicitly blank saved race-team field is treated as a removal and is never repopulated from a stale rider profile; profile fallback is reserved for older result rows where the field is absent.
- Lets users open a historical session from an athlete profile and see the full classification with that athlete highlighted.
- Reads league-data/season-index.json and the individual league-data/seasons/YYYY.json.gz files from GitHub. Gzip-compressed season snapshots are decompressed on the archive server; older plain YYYY.json files and the former league-data/league-data.json active-season source remain supported as fallbacks.
- Matches the main site split-save format: it reads YYYY-state-overrides.json.gz and YYYY-scores-overrides.json.gz, applies changes only when baseSavedAt matches the season snapshot, merges athlete/team upserts and deletes, and applies score upserts and deletes. This is required for the archive to show the same current data as the main site.
- Follows the LeagueSave repository default branch automatically (GITHUB_BRANCH is blank in the supplied Render blueprint, matching the main Fantasy SMX site). A stale explicit branch override falls back to the repository default if that branch no longer exists. The Refresh data control bypasses both browser and server file caches and re-reads the index, base seasons and overlays from GitHub. The archive remains read-only; it never writes to LeagueSave.
- Exposes a live read diagnostic at /api/archive/diagnostics?year=2020 (replace the year as needed). It reports the resolved GitHub repository/branch, base-file path and SHA, each override file's SHA and baseSavedAt match, whether the overlay was actually applied, and the number of rider/team/result updates merged.

GITHUB CONNECTION
-----------------
The site uses a small Node.js server as a secure read-only proxy to GitHub. The GitHub token stays on the server and is never sent to the browser.

Required environment variables:

  GITHUB_TOKEN       A GitHub token with Contents: Read access to tkaiser930-droid/LeagueSave
  GITHUB_REPOSITORY  tkaiser930-droid/LeagueSave
  GITHUB_BRANCH      Optional; leave blank to use the repository default branch
  GITHUB_DATA_PATH   league-data/league-data.json (legacy active-season fallback)
  GITHUB_SEASON_DIRECTORY  league-data/seasons
  GITHUB_SEASON_INDEX_PATH league-data/season-index.json
  PORT               Set automatically by most hosts; defaults to 10000

The supplied Render blueprint uses the same repository and data paths as the main Fantasy SMX service. Only GITHUB_TOKEN is required for a standard deployment. Leave GITHUB_BRANCH blank to follow the actual repository default branch; set it only when you intentionally want to pin both sites to a specific branch. A fine-grained token scoped to the LeagueSave repository with read-only Contents access is sufficient. Metadata read access may also be required by GitHub when creating the token.

The archive caches each GitHub file in the server process for 30 seconds by default. The Refresh data control forces a fresh read of the season index, selected season base file and both override files, and also reloads all season data needed by Team History and Manufacturer History.

RUN LOCALLY
-----------
1. Install Node.js 20 or newer.
2. Copy .env.example to .env.
3. Set GITHUB_TOKEN in .env. Do not commit .env or share the token.
4. Run: npm start
5. Open: http://localhost:10000

DEPLOY AS A SEPARATE RENDER WEBSITE
-----------------------------------
1. Put the contents of this folder in a separate GitHub repository, for example Kaiser-Motorsports-Results-Archive. Keep the folder's index.html, server.js, archive.js, styles.css, archive.css, assets/, package.json, render.yaml and Dockerfile together at the repository root.
2. In Render, create a new Web Service connected to that archive repository. The included render.yaml defines the Node service and health check.
3. Add the GITHUB_TOKEN environment variable in Render. Use a token that can read the existing tkaiser930-droid/LeagueSave repository. Do not paste the token into archive.js, index.html, or any other browser file.
4. Confirm GITHUB_REPOSITORY is tkaiser930-droid/LeagueSave and clear any existing GITHUB_BRANCH value in the archive service. It must be blank to follow the same default branch as the main Fantasy SMX site. An explicit value such as `main` can make the archive read an older branch even while that branch still exists.
5. Deploy the new service. Its home page is the independent archive website; its data is read from the same LeagueSave repository used by the league app.

The archive is intentionally read-only. It has no scoring, roster, commissioner, save or write endpoints. It does not require a separate data repository and does not change the existing LeagueSave service.

TROUBLESHOOTING
---------------
- A 503 or "missing GitHub connection settings" means GITHUB_TOKEN is not set on the archive hosting service.
- A GitHub 401 means the token is invalid or expired.
- A GitHub 403 means the token does not have Contents: Read permission for LeagueSave.
- A GitHub 404 means a repository or file path was not found. The configured paths are league-data/season-index.json, league-data/seasons/YYYY.json.gz, and the optional YYYY-state-overrides.json.gz / YYYY-scores-overrides.json.gz files. Missing override files are normal for seasons that have no split updates. The archive falls back to the legacy league-data/seasons/YYYY.json file, and for the active season only, league-data/league-data.json.
- To verify a specific historical season, open /api/archive/diagnostics?year=2020 or /api/archive/diagnostics?year=2024 on the deployed archive. Both overrides should report baseMatches=true when present. The diagnostics include state profile upsert/delete counts and result upsert/delete counts. If the endpoint shows the expected updates but a page still looks stale, use Refresh data and check that page's season filter. If it reports the wrong repository, branch, or base path, correct the matching Render environment variable.
- The page defaults to the newest season with recorded scores. If the current season has no scores yet, it automatically opens the most recent prior season that does.

Triumph logo
The Triumph manufacturer logo: the original black Triumph artwork is bundled locally at assets/logos/triumph-logo.png and is used with the original square sizing. This avoids relying on the original external CDN URL that returned 404. The artwork itself is not redrawn or recoloured.

ALPINE LOGO ASSET
-----------------
The Alpine manufacturer and race-team logo mapping uses the exact supplied BWT Alpine Formula One Team WebP artwork at assets/logos/alpine-bwt-2025.webp. The source file is bundled unchanged; transparency and wide aspect ratio are preserved.

BWT RACING POINT LOGO ASSET
The Racing Point race-team mapping uses the exact user-supplied BWT Racing Point WebP at assets/logos/race-teams/bwt-racing-point-user.webp. The image is bundled byte-for-byte, retains its original wide aspect ratio, and is used only for the Racing Point race team; manufacturer mappings are unchanged.

The Red Bull Racing race-team mapping uses the exact user-supplied 2026 SVG at assets/logos/race-teams/red-bull-racing-2026.svg. The asset is bundled byte-for-byte and displayed with a wide fit. The Red Bull manufacturer mapping remains unchanged.
