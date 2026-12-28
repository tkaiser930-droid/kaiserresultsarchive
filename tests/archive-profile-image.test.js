"use strict";

(async () => {

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "archive.js"), "utf8");
const css = fs.readFileSync(path.join(root, "archive.css"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const readme = fs.readFileSync(path.join(root, "README.txt"), "utf8");

const PNG_DATA_URL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

const helperStart = source.indexOf("const ATHLETE_PROFILE_IMAGE_MAX_DATA_URL_LENGTH");
const helperEnd = source.indexOf("const BRAND=", helperStart);
assert.ok(helperStart >= 0 && helperEnd > helperStart, "rider profile image helpers must be present");
const helperSource = source.slice(helperStart, helperEnd);
const apiCalls = [];
let apiResponder = () => ({ ok: true, profileImage: "" });
class FakeNode {
  constructor(tag, className = "") { this.tagName = tag; this.className = className; this.children = []; this.parentNode = null; this.src = ""; this.alt = ""; }
  append(...nodes) {
    for (const node of nodes) {
      if (node.parentNode) node.parentNode.children = node.parentNode.children.filter(child => child !== node);
      node.parentNode = this;
      this.children.push(node);
    }
  }
  querySelector(selector) {
    const wanted = selector.startsWith(".") ? selector.slice(1) : selector;
    for (const child of this.children) {
      if (String(child.className || "").split(/\s+/).includes(wanted)) return child;
      const nested = child.querySelector(selector);
      if (nested) return nested;
    }
    return null;
  }
}
const context = {
  esc: value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch])),
  clean: value => String(value ?? "").trim(),
  norm: value => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, ""),
  URLSearchParams,
  state: { profileImages: new Map(), profileImagePromises: new Map() },
  apiJson: async path => { apiCalls.push(path); return apiResponder(path); },
  document: { createElement: tag => new FakeNode(tag) }
};
vm.createContext(context);
vm.runInContext(`${helperSource}\nglobalThis.validImage = validAthleteProfileImageDataUrl;\nglobalThis.athleteImage = athleteProfileImage;\nglobalThis.photoHTML = athleteProfilePhotoHTML;\nglobalThis.loadImage = loadArchiveAthleteProfileImage;\nglobalThis.applyImage = applyAthleteProfilePhoto;`, context);

assert.equal(context.validImage(PNG_DATA_URL), true, "a saved PNG data URL is interpreted as a rider profile image");
assert.equal(context.validImage("data:image/jpeg;base64,/9j/"), true, "JPEG data URLs are supported");
assert.equal(context.validImage("data:image/webp;base64,UklG"), true, "WebP data URLs are supported");
assert.equal(context.validImage("data:image/gif;base64,R0lG"), true, "GIF data URLs are supported");
const largePng = "data:image/png;base64," + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(600 * 1024, 1)]).toString("base64");
assert.equal(context.validImage(largePng), true, "4K-profile images up to the 1 MB budget are interpreted");
assert.equal(context.validImage(`  ${PNG_DATA_URL}  `), true, "surrounding whitespace is tolerated");
for (const [label, value] of [
  ["missing value", undefined],
  ["empty string", ""],
  ["non-string", { src: PNG_DATA_URL }],
  ["script URL", "javascript:alert(1)"],
  ["remote URL", "https://example.com/rider.png"],
  ["SVG data URL", "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="],
  ["non-image data URL", "data:text/html;base64,PHNjcmlwdD4="],
  ["malformed base64", "data:image/png;base64,not-base64!!"],
  ["invalid base64 length", "data:image/png;base64,AAAAA"],
  ["oversized data URL", `data:image/png;base64,${"A".repeat(1400000)}`],
  ["over the 1 MB decoded image budget", `data:image/png;base64,${"A".repeat(1399976)}`]
]) {
  assert.equal(context.validImage(value), false, `${label} must not be interpreted as a profile image`);
}

assert.equal(context.athleteImage({}), "", "athletes without a profile image report no image");
assert.equal(context.athleteImage({ profileImage: "javascript:alert(1)" }), "", "unsafe profile images are ignored");
assert.equal(context.athleteImage({ profileImage: PNG_DATA_URL }), PNG_DATA_URL, "a valid saved profile image is returned");
assert.equal(context.photoHTML({ name: "Jett Lawrence" }), "", "no-image profiles generate no image markup at all");
assert.equal(context.photoHTML({ name: "Jett Lawrence", profileImage: "https://example.com/a.png" }), "", "invalid images generate no markup and fall back to the original profile");
assert.equal(
  context.photoHTML({ name: "Jett Lawrence", profileImage: PNG_DATA_URL }),
  `<img class="athlete-detail-profile-image" src="${PNG_DATA_URL}" alt="Jett Lawrence profile photo">`,
  "a valid profile image renders in the athlete profile header"
);
assert.equal(
  context.photoHTML({ name: 'A <B> "C"', profileImage: PNG_DATA_URL }),
  `<img class="athlete-detail-profile-image" src="${PNG_DATA_URL}" alt="A &lt;B&gt; &quot;C&quot; profile photo">`,
  "the profile image alternative text is escaped"
);

// The profile header must add the image and layout class only when an image exists;
// with no image the header output stays exactly the baseline markup.
assert.match(source, /function athleteProfilePhotoHTML\(athlete, imageOverride\)/, "the profile image helper accepts an on-demand loaded image override");
assert.match(source, /const profileImageHTML = athleteProfilePhotoHTML\(profileAthlete, cachedProfileImage\);/, "the athlete profile renders only an inline or already-cached rider profile image");
assert.match(source, /const inlineProfileImage = athleteProfileImage\(profileAthlete\);/, "the profile checks for an inline backup image without fetching on page load");
assert.ok(source.includes('const profileContentHTML = `<div class="archive-profile-banner">'), "the archive profile content is grouped so it can overlay the image stage");
assert.ok(source.includes('dialog.innerHTML = `<div class="athlete-detail-shell">${athleteProfileBrandBanner(profileAthlete)}${profileImageHTML ? `<div class="athlete-profile-body">${profileImageHTML}<div class="athlete-profile-content">${profileContentHTML}</div></div>` : profileContentHTML}</div>`;'), "the profile photo is inserted as a full-bleed background stage below the brand banner only when present, while no-image output keeps the original content order");
assert.match(source, /<header class="athlete-detail-header"><div><p class="eyebrow">ATHLETE PROFILE<\/p>/, "the profile header markup is unchanged, preserving the no-image header exactly");
assert.match(source, /athletes: asArray\(source\.kaiserFantasyAthletes\)/, "season normalization preserves athlete profileImage fields from LeagueSave");

// Lazy profile opening: baseline first, one on-demand request for the clicked
// rider, then inject the image into the existing shell only if still current.
const openStart = source.indexOf("async function openAthleteProfile(");
const openEnd = source.indexOf("const HISTORY_SERIES_ORDER", openStart);
assert.ok(openStart >= 0 && openEnd > openStart, "openAthleteProfile must be present");
const openSource = source.slice(openStart, openEnd);
const paintIndex = openSource.indexOf("dialog.innerHTML = `<div class=\"athlete-detail-shell\">");
const lazyIndex = openSource.indexOf("if (!cachedProfileImage && profileAthlete?.profileImageAvailable === true)");
assert.ok(paintIndex >= 0 && lazyIndex > paintIndex, "the profile paints the exact baseline shell before requesting a lazy image");
assert.match(openSource, /loadArchiveAthleteProfileImage\(profileAthlete, sourceYear\)\.then\(image => \{/, "the clicked rider's saved image is requested only after the profile opens");
assert.match(openSource, /if \(request !== state\.profileRequest \|\| !dialog\.isConnected \|\| !dialog\.open\) return;/, "a stale or closed profile ignores a late lazy image response");
assert.match(openSource, /applyAthleteProfilePhoto\(dialog, profileAthlete, image\);/, "the lazy image is injected into the existing profile shell when it arrives");
assert.match(source, /state\.profileImages\.clear\(\);/, "reloading all seasons clears the per-rider profile image cache");

// On-demand loader: only requests one clicked rider's image, caches valid and
// empty results, and coalesces concurrent requests for the same rider.
apiCalls.length = 0;
apiResponder = () => ({ ok: true, profileImage: PNG_DATA_URL });
const lazyAthlete = { id: "rider-1", name: "Jett Lawrence", primarySeries: "450", profileImageAvailable: true };
assert.equal(await context.loadImage({ id: "rider-2", name: "No Image", primarySeries: "450" }, 2027), "", "riders without an availability marker never request an image");
assert.equal(apiCalls.length, 0, "no-image riders trigger no profile image request");
assert.equal(await context.loadImage(lazyAthlete, 2027), PNG_DATA_URL, "the clicked rider's valid image is returned on demand");
assert.equal(apiCalls.length, 1, "one request loads the clicked rider's image");
assert.equal(apiCalls[0], "/profile-image?year=2027&id=rider-1&name=Jett+Lawrence&class=450", "the on-demand request identifies the clicked rider and season");
assert.equal(await context.loadImage(lazyAthlete, 2027), PNG_DATA_URL, "the image is served from the per-rider cache afterwards");
assert.equal(apiCalls.length, 1, "a cached rider triggers no additional network request");
assert.equal(await context.loadImage({ id: "rider-3", name: "Inline Rider", profileImage: PNG_DATA_URL }, 2027), PNG_DATA_URL, "an inline backup image is used without a request");
assert.equal(apiCalls.length, 1, "inline images do not trigger on-demand requests");
apiResponder = () => ({ ok: true, profileImage: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" });
assert.equal(await context.loadImage({ id: "rider-4", name: "Invalid Saved Image", profileImageAvailable: true }, 2027), "", "an invalid stored image returns no image");
const invalidCalls = apiCalls.length;
assert.equal(await context.loadImage({ id: "rider-4", name: "Invalid Saved Image", profileImageAvailable: true }, 2027), "", "an empty/invalid on-demand result stays cached");
assert.equal(apiCalls.length, invalidCalls, "a cached invalid result is not requested again");
apiResponder = () => { throw new Error("offline"); };
assert.equal(await context.loadImage({ id: "rider-5", name: "Offline Rider", profileImageAvailable: true }, 2027), "", "a failed image request falls back quietly");
assert.equal(await context.loadImage({ id: "rider-5", name: "Offline Rider", profileImageAvailable: true }, 2027), "", "a failed request can be retried on a later click");

// Late image injection wraps the existing baseline children only when the
// profile shell is still present and has no image yet.
const shell = new FakeNode("div", "athlete-detail-shell");
const banner = new FakeNode("div", "athlete-manufacturer-banner");
const contentA = new FakeNode("div", "archive-profile-banner");
const contentB = new FakeNode("header", "athlete-detail-header");
shell.append(banner, contentA, contentB);
const dialog = { querySelector: selector => selector === ".athlete-detail-shell" ? shell : shell.querySelector(selector) };
assert.equal(context.applyImage(dialog, { name: "Jett Lawrence" }, PNG_DATA_URL), true, "a valid lazy image is injected into the existing baseline shell");
assert.equal(shell.children.length, 2, "the image stage is appended below the manufacturer brand banner");
assert.equal(shell.children[0], banner, "the manufacturer banner remains the first shell child");
assert.equal(shell.children[1].className, "athlete-profile-body", "the image stage uses the same profile body wrapper as an eager image");
assert.deepEqual(shell.children[1].children.map(node => node.className), ["athlete-detail-profile-image", "athlete-profile-content"], "the image and existing content are wrapped in the same structure");
assert.deepEqual(shell.children[1].children[1].children, [contentA, contentB], "all original profile content nodes move inside the overlay content wrapper");
assert.equal(shell.children[1].children[0].src, PNG_DATA_URL, "the injected image uses the validated data URL");
assert.equal(shell.children[1].children[0].alt, "Jett Lawrence profile photo", "the injected image keeps accessible alternative text");
assert.equal(context.applyImage(dialog, { name: "Jett Lawrence" }, PNG_DATA_URL), false, "a profile that already has an image is not wrapped twice");
assert.equal(context.applyImage({ querySelector: () => null }, { name: "Jett Lawrence" }, PNG_DATA_URL), false, "a missing profile shell safely ignores the image");

// The profile photo is the same size and shape as the fantasy site profile photo.
assert.match(css, /\.athlete-profile-body\{display:grid;grid-template-columns:minmax\(0,1fr\);position:relative;isolation:isolate;margin:-20px -22px -22px;background:#11131a\}/, "profile body forms a full-bleed background stage only when an image is present");
assert.match(css, /\.athlete-detail-profile-image\{grid-area:1\/1;position:relative;z-index:0;display:block;width:100%;height:auto;align-self:center;/, "the archive profile image scales at its natural aspect ratio so the complete image is always visible without cropping");
assert.ok(!css.includes(".athlete-detail-profile-image{position:absolute;inset:0;z-index:-2;"), "the archive profile image no longer uses a cropping full-bleed background layer");
assert.match(css, /\.athlete-profile-body::before\{[^}]*background:linear-gradient\(180deg,rgba\(10,12,18,\.28\),[^}]*\}/, "the background photo receives a dark readability overlay only when present");
assert.match(css, /\.athlete-profile-content\{grid-area:1\/1;position:relative;z-index:2;min-width:0;padding:20px 22px 22px\}/, "profile content overlays the background image while preserving its original spacing");
assert.match(css, /@media\(max-width:680px\)\{\.athlete-profile-body\{margin:-20px -14px -14px\}\.athlete-profile-content\{padding:20px 14px 14px\}\}/, "the background stage and content spacing adapt to mobile shell padding");

// Cache-busting and documentation follow the archive release conventions.
assert.match(html, /href="archive\.css\?v=20261227f-athlete-profile-images"/, "the archive stylesheet cache key is updated");
assert.match(html, /src="archive\.js\?v=20261227f-athlete-profile-images"/, "the archive script cache key is updated");
assert.match(readme, /profileImage/, "README documents how the archive reads rider profile images");
assert.match(readme, /remains read-only/, "README confirms the archive still does not write images");

// Confirm the archive normalization keeps profileImage intact in the athlete list.
const normalizeStart = source.indexOf("function normalizeDatabase(database, year) {");
const normalizeEnd = source.indexOf("\nfunction ", normalizeStart + 1);
const normalizeSource = source.slice(normalizeStart, normalizeEnd);
const normalizeContext = { asArray: value => Array.isArray(value) ? value : [], URLSearchParams, norm: value => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, ""), clean: value => String(value ?? "").trim(), esc: value => String(value ?? ""), state: {} };
vm.runInNewContext(`${normalizeSource}\nglobalThis.result = normalizeDatabase({ state: { kaiserFantasyAthletes: [{ id: "rider-1", name: "Jett Lawrence", profileImage: "${PNG_DATA_URL}" }] } }, 2027);`, normalizeContext);
assert.equal(normalizeContext.result.athletes[0].profileImage, PNG_DATA_URL, "normalized archive season data keeps the rider profile image");

console.log("Archive rider profile image tests passed: saved profileImage data URLs are validated, loaded only on demand in a cached per-rider request, injected into the baseline shell when the profile is still current, safely escaped, and leave the no-image profile markup unchanged.");
})().catch(error => { console.error(error); process.exitCode = 1; });
