KAISER MOTORSPORTS RESULTS ARCHIVE
=================================

This is a separate, read-only website for browsing recorded race results and athlete history from the existing LeagueSave GitHub repository.

WHAT IT DOES
------------
- Uses the same Kaiser Family Fantasy SMX stylesheet, racing background, header mark and complete bundled logo asset set as the supplied league website.
- Reuses the original manufacturer logo mappings and the original F1/MotoGP race-team logo mappings, colours and sizing rules; local team-mark fallbacks are included for remote logo hosts.
- Displays race classifications by season, series, division, event and scoring session.
- Displays recorded bonuses, scoring-time number plates, rider/team colours, manufacturer labels and the race team recorded for each result. Race Results tables include Points Scored and cumulative Championship Points for the supported historical seasons: Supercross 2018–2023 uses the 26–1 position schedule; Supercross 2024–2026 uses the 25–0 schedule. Pro Motocross 2023 and earlier uses the 25–1 moto schedule for each Moto 1 and Moto 2; Pro Motocross 2024–2026 uses the 25–0 schedule for each moto. Supercross and Pro Motocross championship totals are separate, and Pro Motocross never carries Supercross points. SMX 2023–2026 begins a fresh playoff championship, seeds the top 20 in each class from combined Supercross + Pro Motocross regular-season points with 25, 22, 20, 18, then 17 down to 2 seed points, and adds SMX playoff results to those seed points. SMX uses the 25–0 position schedule; round 30 awards double and round 31 triple position points. For 2023 seeding, Supercross uses its 26–1 schedule and Pro Motocross uses its 25–1 moto schedule. MotoGP awards Sunday Grand Prix points to the top 15 (25, 20, 16, 13, 11, then 10 down to 1) and Saturday Sprint points to the top 9 (12, 9, 7, 6, 5, 4, 3, 2, 1); Sprint and Grand Prix sessions both contribute to one MotoGP season championship, with Sprint points included before the same-weekend Sunday Grand Prix total. Formula 1 from 2010 onward awards the supplied Grand Prix schedule (25, 18, 15, 12, 10, 8, 6, 4, 2, 1). F1 Sprints began in 2021, when the top three received 3, 2, 1 points; from 2022 onward the top eight receive 8 down to 1; the selected scoring phase determines the session schedule, so a Grand Prix always uses Grand Prix points even when the weekend event label mentions Sprint. Both sessions contribute to one F1 season championship, with Sprint points included before the same-weekend Grand Prix total. The F1 fastest-lap bonus adds one point to eligible top-10 Grand Prix finishers from 2019–2024; it does not apply to Sprints or the 2021 Belgian Grand Prix, which awards half of the regular Grand Prix points. Results can be sorted by race result or championship points; athlete-history/profile tables do not display points.
- Includes an athlete directory with manufacturer and race-team associations.
- Opens an athlete profile with recent recorded results, career rounds and segments, results by series/class, race-team history and an expandable older-results table.
- Displays an athlete's optional saved rider profile image as the full athlete profile background behind all content below the manufacturer banner, with a dark readability overlay. The image is shown complete at its natural aspect ratio and the profile background height grows dynamically from its dimensions (no cropping). Images are read from the athlete record's `profileImage` field in the same LeagueSave season data; only bounded JPG, PNG, WebP or GIF data URLs (up to 1 MB decoded, optimized for 4K profile backgrounds) are accepted, and profiles without a valid image keep their original appearance. The archive remains read-only and never uploads or edits images.
- Loads profile images lazily only when a rider is clicked. Season responses (`/api/archive/season`) never include profile image data URLs; they carry only a lightweight `profileImageAvailable` marker for riders whose saved image passes basic shape and size checks. Opening a rider paints the exact original no-image profile first, requests that single rider's image from `/api/archive/profile-image` (which performs full format and binary-signature validation), caches the result per season/rider in memory, and upgrades the profile stage only if the same profile is still open. Riders without an image make no image request, invalid or missing images keep the baseline profile, and Refresh data clears the cache.
- Includes separate Team History and Manufacturer History pages. Both use the original site's branded banner-card directory interface, series/season filters, search, selected-entity banner and athlete history table.
- Team and manufacturer history is built from recorded scoring results. The team/manufacturer saved on each historical scoring record is authoritative, including an explicitly empty value saved by the main site's historical correction tool. Current rider profiles are used only to fill legacy scoring rows that never stored those fields. Profile-only records are not added to the results-based history directory.
- Lets users open a historical session from an athlete profile and see the full classification with that athlete highlighted.
- Reads league-data/season-index.json and the individual league-data/seasons/YYYY.json.gz files from GitHub. Gzip-compressed season snapshots are decompressed on the archive server; older plain YYYY.json files and the former league-data/league-data.json active-season source remain supported as fallbacks.
- Uses the main Fantasy SMX server's actual `loadSeasonDatabase()`, `loadSeasonOverlay()`, `getSeasonRemote()` and `applySeasonOverlays()` implementation from the supplied main-site source package. The archive routes delegate season reads to that code rather than maintaining a second overlay merger. The vendored `main-reader/` JavaScript dependencies are byte-for-byte copies of the supplied main site; the embedded reader has read-only guards so legacy migration and season-index registration never write to LeagueSave.
- Resolves the repository default branch automatically when GITHUB_BRANCH is blank, and falls back to the repository default if a configured GITHUB_BRANCH no longer exists. The Refresh data control bypasses both browser and server file caches and re-reads the index, base seasons and overlays from GitHub. The archive remains read-only; it never writes to LeagueSave.
- Startup requests the season index and the server-resolved default active season concurrently (`/api/archive/season?year=default`), sharing the same in-flight GitHub index read instead of waiting for a second browser round trip. Split state and scoring overlays are read alongside the base season file.
- GitHub JSON reads use a short five-second in-memory fresh-read cache with in-flight coalescing; set GITHUB_JSON_READ_CACHE_MS to change the window (0 disables it). Normal warmed requests use the archive's server cache, while `refresh=1` bypasses both the short read cache and the season/overlay/index caches so refreshed data is read live from GitHub. Archive browser API requests time out after 45 seconds and retry transient failures up to three attempts.
- Exposes a read diagnostic at /api/archive/diagnostics?year=2020 (replace the year as needed). It identifies the Fantasy SMX reader, repository, active season, saved timestamp, per-collection update timestamps and effective athlete/team/result counts.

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
  GITHUB_JSON_READ_CACHE_MS  Optional; short GitHub JSON read freshness window in milliseconds (default 5000, 0 disables)
  PORT               Set automatically by most hosts; defaults to 10000

The repository and data paths already have the values shown above as defaults. Only GITHUB_TOKEN is required for a standard deployment. Leave GITHUB_BRANCH blank unless you intentionally want to pin a branch. A fine-grained token scoped to the LeagueSave repository with read-only Contents access is sufficient. Metadata read access may also be required by GitHub when creating the token.

The archive uses the main site's season caches and explicit GitHub reload method. The Refresh data control clears the main reader's season and override caches, refreshes the season index, and reloads the base snapshot and override files before rebuilding Team History and Manufacturer History.

RUN LOCALLY
-----------
1. Install Node.js 20 or newer.
2. Copy .env.example to .env.
3. Set GITHUB_TOKEN in .env. Do not commit .env or share the token.
4. Run: npm start
5. Open: http://localhost:10000

DEPLOY AS A SEPARATE RENDER WEBSITE
-----------------------------------
1. Put the contents of this folder in a separate GitHub repository, for example Kaiser-Motorsports-Results-Archive. Keep index.html, server.js, archive.js, github-backup.js, the complete main-reader/ folder, styles.css, archive.css, assets/, package.json, render.yaml and Dockerfile together at the repository root.
2. In Render, create a new Web Service connected to that archive repository. The included render.yaml defines the Node service and health check.
3. Add the GITHUB_TOKEN environment variable in Render. Use a token that can read the existing tkaiser930-droid/LeagueSave repository. Do not paste the token into archive.js, index.html, or any other browser file.
4. Confirm GITHUB_REPOSITORY is tkaiser930-droid/LeagueSave. Leave GITHUB_BRANCH blank, matching the main Fantasy SMX service, so both resolve the repository's actual default branch.
5. Deploy the new service. Its home page is the independent archive website; its data is read from the same LeagueSave repository used by the league app.

The archive is intentionally read-only. It has no roster, commissioner, save or write endpoints; the historical points display is calculated locally from recorded finish positions using the archive scoring rules. It does not require a separate data repository and does not change the existing LeagueSave service.

TROUBLESHOOTING
---------------
- A 503 or "missing GitHub connection settings" means GITHUB_TOKEN is not set on the archive hosting service.
- A GitHub 401 means the token is invalid or expired.
- A GitHub 403 means the token does not have Contents: Read permission for LeagueSave.
- A GitHub 404 means a repository or file path was not found. The configured paths are league-data/season-index.json, league-data/seasons/YYYY.json.gz, and the optional YYYY-state-overrides.json.gz / YYYY-scores-overrides.json.gz files. Missing override files are normal for seasons that have no split updates. The archive falls back to the legacy league-data/seasons/YYYY.json file, and for the active season only, league-data/league-data.json.
- To verify a specific historical season, open /api/archive/diagnostics?year=2020 or /api/archive/diagnostics?year=2024 on the deployed archive. Confirm the response identifies the Fantasy SMX server reader and the expected collection update timestamps and effective record counts. Use Refresh data after the main site has saved changes. Confirm the archive and main site use the same repository, season directory, season index path and blank GITHUB_BRANCH setting.
- The page defaults to the newest season with recorded scores. If the current season has no scores yet, it automatically opens the most recent prior season that does.

Triumph logo
The Triumph manufacturer logo: the original black Triumph artwork is bundled locally at assets/logos/triumph-logo.png and is used with the original square sizing. This avoids relying on the original external CDN URL that returned 404. The artwork itself is not redrawn or recoloured.

ALPINE LOGO ASSET
-----------------
The Alpine manufacturer and race-team logo mapping uses the exact supplied BWT Alpine Formula One Team WebP artwork at assets/logos/alpine-bwt-2025.webp. The source file is bundled unchanged; transparency and wide aspect ratio are preserved.

BWT RACING POINT LOGO ASSET
The Racing Point race-team mapping uses the exact user-supplied BWT Racing Point WebP at assets/logos/race-teams/bwt-racing-point-user.webp. The image is bundled byte-for-byte, retains its original wide aspect ratio, and is used only for the Racing Point race team; manufacturer mappings are unchanged.

The Red Bull Racing race-team mapping uses the exact user-supplied 2026 SVG at assets/logos/race-teams/red-bull-racing-2026.svg. The asset is bundled byte-for-byte and displayed with a wide fit. The Red Bull manufacturer mapping remains unchanged.

Race-result attribution correction
----------------------------------
Manufacturer-color series now derive the left-side result stripe from the
corrected manufacturer value, rather than allowing an old team/manufacturer
color snapshot to override a later manufacturer correction. F1 and MotoGP
team-color rows retain their scoring-time team color snapshots. An explicitly
empty saved riderRaceTeam or legacy raceTeam field is treated as a removal and
is not repopulated from an older alias or the current athlete profile. Older
score rows without either saved field continue to use the athlete profile as
a compatibility fallback. Regression coverage is included in
 tests/archive-race-result-attribution.test.js.
