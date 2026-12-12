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
- Team and manufacturer history are reconstructed from the associations saved on each season's recorded result entries, rather than assuming the athlete's latest association applied to earlier seasons.
- Lets users open a historical session from an athlete profile and see the full classification with that athlete highlighted.
- Reads league-data/season-index.json and the individual league-data/seasons/YYYY.json.gz files from GitHub. Gzip-compressed season snapshots are decompressed on the archive server; older plain YYYY.json files remain supported as a fallback. It does not copy, alter or write to LeagueSave.

GITHUB CONNECTION
-----------------
The site uses a small Node.js server as a secure read-only proxy to GitHub. The GitHub token stays on the server and is never sent to the browser.

Required environment variables:

  GITHUB_TOKEN       A GitHub token with Contents: Read access to tkaiser930-droid/LeagueSave
  GITHUB_REPOSITORY  tkaiser930-droid/LeagueSave
  GITHUB_BRANCH      main
  PORT               Set automatically by most hosts; defaults to 10000

The repository and branch variables already have the values shown above as defaults. Only GITHUB_TOKEN is required for a standard deployment. A fine-grained token scoped to the LeagueSave repository with read-only Contents access is sufficient. Metadata read access may also be required by GitHub when creating the token.

The archive caches each GitHub file in the server process for 30 seconds by default. Use the Refresh data control in the page to clear the browser's loaded season data and fetch it again. The server cache naturally expires after its configured interval.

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
4. Confirm GITHUB_REPOSITORY is tkaiser930-droid/LeagueSave and GITHUB_BRANCH is main.
5. Deploy the new service. Its home page is the independent archive website; its data is read from the same LeagueSave repository used by the league app.

The archive is intentionally read-only. It has no scoring, roster, commissioner, save or write endpoints. It does not require a separate data repository and does not change the existing LeagueSave service.

TROUBLESHOOTING
---------------
- A 503 or "missing GitHub connection settings" means GITHUB_TOKEN is not set on the archive hosting service.
- A GitHub 401 means the token is invalid or expired.
- A GitHub 403 means the token does not have Contents: Read permission for LeagueSave.
- A GitHub 404 means the repository, branch or season file path was not found. The configured paths are league-data/season-index.json and league-data/seasons/YYYY.json.gz. The archive falls back to the legacy league-data/seasons/YYYY.json path when a compressed season file is not present.
- The page defaults to the newest season with recorded scores. If the current season has no scores yet, it automatically opens the most recent prior season that does.

Triumph logo
The Triumph manufacturer logo: the original black Triumph artwork is bundled locally at assets/logos/triumph-logo.png and is used with the original square sizing. This avoids relying on the original external CDN URL that returned 404. The artwork itself is not redrawn or recoloured.

ALPINE LOGO ASSET
-----------------
The Alpine manufacturer and race-team logo mapping uses the exact supplied BWT Alpine Formula One Team WebP artwork at assets/logos/alpine-bwt-2025.webp. The source file is bundled unchanged; transparency and wide aspect ratio are preserved.

BWT RACING POINT LOGO ASSET
The Racing Point race-team mapping uses the exact user-supplied BWT Racing Point WebP at assets/logos/race-teams/bwt-racing-point-user.webp. The image is bundled byte-for-byte, retains its original wide aspect ratio, and is used only for the Racing Point race team; manufacturer mappings are unchanged.

The Red Bull Racing race-team mapping uses the exact user-supplied 2026 SVG at assets/logos/race-teams/red-bull-racing-2026.svg. The asset is bundled byte-for-byte and displayed with a wide fit. The Red Bull manufacturer mapping remains unchanged.
