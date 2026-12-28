"use strict";

const API = "/api/archive";
const state = {
  index: null,
  activeYear: 2027,
  selectedYear: null,
  database: null,
  seasons: new Map(),
  seasonPromises: new Map(),
  groups: [],
  raceDisplayGroups: [],
  athletes: [],
  activeView: "races",
  profileRequest: 0,
  profileImages: new Map(),
  profileImagePromises: new Map(),
  entityHistory: null,
  entityHistoryPromise: null,
  forceReloadAll: false
};

const $ = id => document.getElementById(id);
const clean = value => String(value ?? "").trim();
const norm = value => clean(value).toLowerCase().replace(/[^a-z0-9]/g, "");
const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const asArray = value => Array.isArray(value) ? value : [];
const seriesOrder = ["SMX", "Triple Crown Series", "MXGP", "MXON", "MotoGP", "F1"];

/* Rider profile images are optional data URLs stored on athlete records in LeagueSave. */
const ATHLETE_PROFILE_IMAGE_MAX_DATA_URL_LENGTH = 1400000;
const ATHLETE_PROFILE_IMAGE_MAX_BYTES = 1024 * 1024;
const ATHLETE_PROFILE_IMAGE_DATA_URL_PATTERN = /^data:image\/(?:jpeg|png|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/;
function athleteProfileImageBase64Bytes(base64) {
  const value = typeof base64 === "string" ? base64 : "";
  if (!value || value.length % 4 !== 0) return 0;
  const padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
  return value.length / 4 * 3 - padding;
}
function validAthleteProfileImageDataUrl(value) {
  const image = typeof value === "string" ? value.trim() : "";
  if (!image || image.length > ATHLETE_PROFILE_IMAGE_MAX_DATA_URL_LENGTH) return false;
  const match = image.match(ATHLETE_PROFILE_IMAGE_DATA_URL_PATTERN);
  if (!match) return false;
  const bytes = athleteProfileImageBase64Bytes(match[1]);
  return bytes > 0 && bytes <= ATHLETE_PROFILE_IMAGE_MAX_BYTES;
}
function athleteProfileImage(athlete) {
  const value = typeof athlete?.profileImage === "string" ? athlete.profileImage.trim() : "";
  return validAthleteProfileImageDataUrl(value) ? value : "";
}
function athleteProfilePhotoHTML(athlete, imageOverride) {
  const image = imageOverride === undefined
    ? athleteProfileImage(athlete)
    : (validAthleteProfileImageDataUrl(imageOverride) ? imageOverride.trim() : "");
  if (!image) return "";
  return `<img class="athlete-detail-profile-image" src="${esc(image)}" alt="${esc(clean(athlete?.name) || "Unknown athlete")} profile photo">`;
}
function athleteProfileImageCacheKey(athlete, year) {
  return `${Number(year) || ""}|${clean(athlete?.id)}|${norm(athlete?.name)}|${norm(athlete?.primarySeries || athlete?.class || athlete?.riderClass)}`;
}
async function loadArchiveAthleteProfileImage(athlete, year) {
  const inline = athleteProfileImage(athlete);
  if (inline) return inline;
  if (athlete?.profileImageAvailable !== true) return "";
  const key = athleteProfileImageCacheKey(athlete, year);
  if (state.profileImages.has(key)) return state.profileImages.get(key);
  if (state.profileImagePromises.has(key)) return state.profileImagePromises.get(key);
  const task = (async () => {
    try {
      const params = new URLSearchParams({ year: String(year) });
      if (clean(athlete?.id)) params.set("id", clean(athlete.id));
      if (clean(athlete?.name)) params.set("name", clean(athlete.name));
      const riderClass = clean(athlete?.primarySeries || athlete?.class || athlete?.riderClass);
      if (riderClass) params.set("class", riderClass);
      const payload = await apiJson(`/profile-image?${params.toString()}`);
      const candidate = typeof payload?.profileImage === "string" ? payload.profileImage.trim() : "";
      const image = validAthleteProfileImageDataUrl(candidate) ? candidate : "";
      state.profileImages.set(key, image);
      return image;
    } catch {
      return "";
    }
  })();
  state.profileImagePromises.set(key, task);
  try { return await task; }
  finally { if (state.profileImagePromises.get(key) === task) state.profileImagePromises.delete(key); }
}
function applyAthleteProfilePhoto(dialog, athlete, image) {
  if (!dialog || !validAthleteProfileImageDataUrl(image)) return false;
  const shell = dialog.querySelector(".athlete-detail-shell");
  if (!shell || shell.querySelector(".athlete-detail-profile-image")) return false;
  const children = Array.from(shell.children || []);
  if (children.length < 2) return false;
  const body = document.createElement("div");
  body.className = "athlete-profile-body";
  const photo = document.createElement("img");
  photo.className = "athlete-detail-profile-image";
  photo.src = image.trim();
  photo.alt = `${clean(athlete?.name) || "Unknown athlete"} profile photo`;
  const content = document.createElement("div");
  content.className = "athlete-profile-content";
  for (const node of children.slice(1)) content.append(node);
  body.append(photo, content);
  shell.append(body);
  return true;
}

/* Original Kaiser Family Fantasy manufacturer and race-team logo mappings. */
const BRAND={
Honda:{color:"#E60012",logo:"honda",image:"https://global.honda/en/wingmark/assets/img/2dlogo/7.webp",fit:"wide"},
Yamaha:{color:"#003399",logo:"yamaha",image:"https://3.bp.blogspot.com/-Y_Pw6SK7wM8/VtbvwDNlfwI/AAAAAAAAOhY/n99f-418EnE/s1600/logo-yamaha-tuning_forks.jpg",fit:"square"},
Kawasaki:{color:"#006B3F",logo:"kawasaki",image:"https://servicehomologation.com/cdn/shop/files/KAWASAKI_LOGO.png?v=1744300377&width=2000",fit:"square"},KTM:{color:"#FF6600",logo:"ktm"},
Kove:{color:"#22A7A7",logo:"kove",image:"https://static.wixstatic.com/media/2280eb_e897db89dbf44cb481126b5750fd8e18~mv2.png",fit:"square"},
Fantic:{color:"#FFFFFF",logo:"fantic",image:"https://fantic.com/Content/img/logo.svg",fit:"wide"},
ZXMoto:{color:"#477DBB",logo:"zxmoto",image:"https://pbs.twimg.com/profile_images/2038585392216113152/R3eIOSVy.jpg",fit:"square"},
JHL:{color:"#D71920",logo:"jhl",image:"assets/logos/jhl-wordmark.svg",fit:"wide"},
Husqvarna:{color:"#FFFFFF",logo:"husqvarna",image:"https://cdn.simpleicons.org/husqvarna/002550"},GasGas:{color:"#E4002B",logo:"gasgas",image:"https://upload.wikimedia.org/wikipedia/commons/0/03/GASGAS_Logo.svg",fit:"wide"},Suzuki:{color:"#FFD400",logo:"suzuki",image:"https://cdn.simpleicons.org/suzuki/111111"},
Triumph:{color:"#111111",logo:"triumph",image:"assets/logos/triumph-logo.png",fit:"square"},
Beta:{color:"#D71920",logo:"beta",image:"https://media.cdnws.com/_i/46016/6385/1693/88/stickers-beta-ref8beta-autocollant-beta-moto-sticker-pour-moto-sport.jpeg",fit:"square"},Ducati:{color:"#800020",logo:"ducati"},
Aprilia:{color:"#5D3A9B",logo:"aprilia",image:"https://poptuning.fr/8726-large_default/aprilia-lion-sticker-autocollant.jpg",fit:"square"},
Ford:{color:"#00095B",logo:"ford",fit:"wide"},
Renault:{color:"#F6D500",image:"assets/logos/race-teams/renault.svg",fit:"square"},
"Honda Engines":{color:"#CC0000",logo:"honda",fit:"square"},
"Red Bull Racing":{color:"#001E62",logo:"redbull",image:"https://cdn.simpleicons.org/redbull/001E62"},
"Racing Bulls":{color:"#65C7F7",logo:"redbull",image:"https://cdn.simpleicons.org/redbull/001E62"},
McLaren:{color:"#D95B00",logo:"mclaren"},Ferrari:{color:"#DC0000",logo:"ferrari"},
Mercedes:{color:"#00A19B",logo:"mercedes",image:"https://upload.wikimedia.org/wikipedia/commons/9/98/Mercedes-Benz_Star_%281969-1986%2C_2025-%29.svg",fit:"square"},
Cadillac:{color:"#C7A96B",logo:"cadillac",image:"https://cdn.simpleicons.org/cadillac/C7A96B",fit:"square"},
"Aston Martin":{color:"#004225",logo:"astonmartin",image:"https://cdn.simpleicons.org/astonmartin/004225"},
Audi:{color:"#444444",logo:"audi",image:"https://cdn.simpleicons.org/audi/444444"},
Haas:{color:"#FFFFFF",logo:"haas",image:"https://f1store4.formula1.com/content/ws/all/686828d2-e6e4-4e2f-9056-412cd5fffbaf__1179X1179.jpg",fit:"square"},
Williams:{color:"#00AEEF",image:"assets/logos/williams-w.svg",fit:"square"},
Alpine:{color:"#F08ACB",logo:"alpine",image:"assets/logos/alpine-bwt-2025.webp",fit:"wide"}
};
const MANUFACTURER_PURPLE="#8E67F2";
const RACE_TEAM_BRANDS={
 "Bud Racing Kawasaki":{"color":"#006B3F","accent":"#006B3F","number":"#006B3F","image":"assets/logos/race-teams/bud-racing-kawasaki.webp","fit":"wide"},
 "Monster Energy Yamaha Star Racing":{"color":"#003399","accent":"#003399","number":"#003399","image":"assets/logos/race-teams/monster-energy-yamaha-star-racing.webp","fit":"wide"},
 "Champion Tool Storage KMR KTM":{"color":"#FF6600","accent":"#FF6600","number":"#FF6600","image":"assets/logos/race-teams/champion-tool-storage-kmr-ktm.png","fit":"square"},
 "Monster Energy CDR Yamaha":{"color":"#003399","accent":"#003399","number":"#003399","image":"assets/logos/race-teams/monster-energy-cdr-yamaha.png","fit":"square"},
 "Honda HRC Progressive":{"color":"#E60012","accent":"#E60012","number":"#E60012","image":"assets/logos/race-teams/honda-hrc-progressive-logo.png","fit":"wide"},
 "ClubMX Yamaha":{"color":"#003399","accent":"#003399","number":"#003399","image":"assets/logos/race-teams/clubmx-yamaha-logo.png","fit":"wide"},
 "Renault":{"color":"#F6D500","accent":"#F6D500","number":"#F6D500","image":"assets/logos/race-teams/renault-f1-team-2019.svg","fit":"wide"},
 "Kick Sauber":{"color":"#39FF14","accent":"#39FF14","number":"#39FF14","ink":"#0B0D0D","image":"assets/logos/race-teams/kick-sauber.svg","fit":"square"},
 "AlphaTauri":{"color":"#737B84","accent":"#737B84","number":"#737B84","image":"assets/logos/race-teams/scuderia-alphatauri-user.svg","fit":"square"},
 "Alfa Romeo":{"color":"#8A1538","accent":"#8A1538","number":"#8A1538","image":"assets/logos/race-teams/alfa-romeo.svg","fit":"wide"},
 "Racing Point":{"color":"#E5007D","accent":"#E5007D","number":"#E5007D","image":"assets/logos/race-teams/bwt-racing-point-user.webp","fit":"wide"},
 "Alpine":{"color":"#F08ACB","accent":"#F08ACB","number":"#F08ACB","image":"assets/logos/alpine-bwt-2025.webp","fit":"wide"},
 "Aston Martin":{"color":"#004225","accent":"#004225","number":"#004225","image":"https://cdn.simpleicons.org/astonmartin/004225","fallbackImage":"assets/logos/race-teams/aston-martin.svg","fit":"square"},
 "Audi":{"color":"#444444","accent":"#444444","number":"#444444","image":"https://cdn.simpleicons.org/audi/444444","fallbackImage":"assets/logos/race-teams/audi.svg","fit":"square"},
 "Cadillac":{"color":"#C7A96B","accent":"#C7A96B","number":"#C7A96B","image":"assets/logos/race-teams/cadillac-f1-team-2025.svg","fit":"wide"},
 "Ferrari":{"color":"#DC0000","accent":"#DC0000","number":"#DC0000","image":"https://cdn.simpleicons.org/ferrari/DC0000","fallbackImage":"assets/logos/race-teams/ferrari.svg","fit":"square"},
 "Haas":{"color":"#FFFFFF","accent":"#FFFFFF","number":"#FFFFFF","image":"https://f1store4.formula1.com/content/ws/all/686828d2-e6e4-4e2f-9056-412cd5fffbaf__1179X1179.jpg","fallbackImage":"assets/logos/race-teams/haas.svg","fit":"square"},
 "McLaren":{"color":"#D95B00","accent":"#D95B00","number":"#D95B00","image":"https://cdn.simpleicons.org/mclaren/D95B00","fallbackImage":"assets/logos/race-teams/mclaren.svg","fit":"square"},
 "Mercedes AMG Petronas":{"color":"#00A19B","accent":"#00A19B","number":"#00A19B","image":"assets/logos/race-teams/mercedes-amg-petronas-user.webp","fit":"square"},
 "Racing Bulls":{"color":"#65C7F7","accent":"#65C7F7","number":"#65C7F7","image":"https://cdn.simpleicons.org/redbull/001E62","fallbackImage":"assets/logos/race-teams/racing-bulls.svg","fit":"square"},
 "Red Bull Racing":{"color":"#001E62","accent":"#001E62","number":"#001E62","image":"assets/logos/race-teams/red-bull-racing-2026.svg","fit":"wide"},
 "Williams":{"color":"#00AEEF","accent":"#00AEEF","number":"#00AEEF","image":"assets/logos/williams-w.svg","fit":"square"},
 "Aprilia Racing":{"color":"#5D3A9B","accent":"#5D3A9B","number":"#5D3A9B","image":"https://poptuning.fr/8726-large_default/aprilia-lion-sticker-autocollant.jpg","fallbackImage":"assets/logos/race-teams/aprilia-racing.svg","fit":"square"},
 "BK8 Gresini Racing MotoGP":{"color":"#66BCE6","accent":"#173F78","number":"#77C9F1","image":"assets/logos/race-teams/bk8-gresini-racing-motogp-user.png","fit":"wide"},
 "Ducati Lenovo Team":{"color":"#800020","accent":"#800020","number":"#800020","image":"https://cdn.simpleicons.org/ducati/800020","fallbackImage":"assets/logos/race-teams/ducati-lenovo-team.svg","fit":"square"},
 "Honda HRC Castrol":{"color":"#E60012","accent":"#00529B","number":"#FF424F","image":"https://global.honda/en/wingmark/assets/img/2dlogo/7.webp","fallbackImage":"assets/logos/race-teams/honda-hrc-castrol.svg","fit":"wide"},
 "Castrol Honda LCR":{"color":"#006B45","accent":"#D71920","number":"#19B56A","image":"assets/logos/race-teams/castrol-honda-lcr-user.png","fit":"wide"},
 "Monster Energy Yamaha MotoGP":{"color":"#003399","accent":"#003399","number":"#003399","image":"https://3.bp.blogspot.com/-Y_Pw6SK7wM8/VtbvwDNlfwI/AAAAAAAAOhY/n99f-418EnE/s1600/logo-yamaha-tuning_forks.jpg","fallbackImage":"assets/logos/race-teams/monster-energy-yamaha-motogp.svg","fit":"square"},
 "Pertamina Enduro VR46 Racing Team":{"color":"#EFFF00","accent":"#EFFF00","number":"#EFFF00","ink":"#111318","image":"https://upload.wikimedia.org/wikipedia/commons/a/ab/Pertamina_Enduro_VR46_Racing_Team_-_logo_2024_updated.jpg","fallbackImage":"assets/logos/race-teams/pertamina-enduro-vr46-racing-team.svg","fit":"square"},
 "Prima Pramac Yamaha MotoGP":{"color":"#573B8A","accent":"#D7193F","number":"#B59AE7","image":"https://www.yamahamotogp.com/assets/img/team/ppym-logo.png","fallbackImage":"assets/logos/race-teams/prima-pramac-yamaha-motogp.svg","fit":"square"},
 "Red Bull KTM Factory Racing":{"color":"#F36C21","accent":"#111318","number":"#FF8A3D","image":"assets/logos/race-teams/red-bull-ktm-factory-racing.svg","fit":"wide"},
 "Red Bull KTM Tech3":{"color":"#F36C21","accent":"#142448","number":"#FF8747","image":"https://www.teamtech3.fr/Tech3-team-logo-2025.jpg","fallbackImage":"assets/logos/race-teams/red-bull-ktm-tech3.svg","fit":"square"},
 "Superfile Trackhouse MotoGP Team":{"color":"#0876B9","accent":"#D7EF00","number":"#43AEE4","image":"assets/logos/race-teams/superfile-trackhouse-motogp-user.png","fit":"wide"}
};
function raceTeamBrand(value){
 const lookup=norm(value);
 if(!lookup)return null;
 const aliases={
  monsterEnergyYamahaStarRacing:"Monster Energy Yamaha Star Racing",starRacingYamaha:"Monster Energy Yamaha Star Racing",monsterEnergyStarRacingYamaha:"Monster Energy Yamaha Star Racing",
  championToolStorageGeeboKMRKTM:"Champion Tool Storage KMR KTM",championToolStorageKMRKTMRacing:"Champion Tool Storage KMR KTM",
  lcrhondacastrol:"Castrol Honda LCR",hondalcrcastrol:"Castrol Honda LCR",hondalcr:"Castrol Honda LCR",gresiniracingmotogp:"BK8 Gresini Racing MotoGP",
  oracleRedBullRacing:"Red Bull Racing",visaCashAppRacingBulls:"Racing Bulls",visaCashAppRB:"Racing Bulls",
  mercedesAMGPetronasF1Team:"Mercedes AMG Petronas",kickSauber:"Kick Sauber",stakeF1TeamKickSauber:"Kick Sauber",stakeKickSauber:"Kick Sauber",kickSauberF1Team:"Kick Sauber",
  ducatiLenovo:"Ducati Lenovo Team",gresiniRacing:"BK8 Gresini Racing MotoGP",vr46RacingTeam:"Pertamina Enduro VR46 Racing Team",
  pramacRacing:"Prima Pramac Yamaha MotoGP",trackhouseMotoGP:"Superfile Trackhouse MotoGP Team",lcrHonda:"Castrol Honda LCR",
  hondaHRC:"Honda HRC Castrol",ktmTech3:"Red Bull KTM Tech3",redBullKTMTech3:"Red Bull KTM Tech3",
  renaultF1Team:"Renault",renaultSportF1Team:"Renault",renaultSportFormulaOneTeam:"Renault",
  scuderiaAlphaTauri:"AlphaTauri",scuderiaAlphaTauriF1Team:"AlphaTauri",alphaTauriF1Team:"AlphaTauri",
  alfaRomeoRacing:"Alfa Romeo",alfaRomeoRacingOrlen:"Alfa Romeo",alfaRomeoF1Team:"Alfa Romeo",
  bwtRacingPoint:"Racing Point",sportPesaRacingPoint:"Racing Point",sportPesaRacingPointBWT:"Racing Point",racingPointF1Team:"Racing Point"
 };
 const aliasKey=Object.keys(aliases).find(key=>norm(key)===lookup);
 const canonical=aliasKey?aliases[aliasKey]:"";
 if(canonical){const exact=Object.entries(RACE_TEAM_BRANDS).find(([label])=>norm(label)===norm(canonical));if(exact)return exact[1];}
 // Team names are often saved with sponsor prefixes or series suffixes.
 // Match the longest configured team label first to avoid confusing Racing Bulls
 // with Red Bull Racing or confusing factory and satellite MotoGP teams.
 const matches=Object.entries(RACE_TEAM_BRANDS)
  .map(([label,config])=>({label,config,key:norm(label)}))
  .filter(item=>item.key&&lookup.includes(item.key))
  .sort((a,b)=>b.key.length-a.key.length);
 return matches[0]?.config||null;
}
function brandKey(value){
 const m=clean(value).toLowerCase();
 // Check Racing Bulls before Red Bull Racing so the teams keep separate colors.
 if(m.includes("racing bulls")||m.includes("visa cash app rb")||m==="rb") return "Racing Bulls";
 if(m.includes("honda engines")) return "Honda Engines";
 if(m.replace(/[^a-z]/g,"").includes("gasgas")) return "GasGas";
 if(m.includes("aston martin")) return "Aston Martin";
 if(m.includes("williams")) return "Williams";
 if(m.replace(/[^a-z]/g,"").includes("zxmoto")) return "ZXMoto";
 if(m.includes("haas")) return "Haas";
 if(m.includes("alpine")) return "Alpine";
 if(m.includes("renault")) return "Renault";
 if(m.includes("audi")) return "Audi";
 return Object.keys(BRAND).find(k=>m.includes(k.toLowerCase()))||""
}
const mcolor=m=>BRAND[brandKey(m)]?.color||"#6B7280";


function setStatus(message, mode = "connected") {
  const node = $("archiveStatus");
  if (!node) return;
  node.className = `archive-status ${mode}`;
  $("archiveStatusText").textContent = message;
}

const ARCHIVE_API_TIMEOUT_MS = 45000;
const ARCHIVE_API_MAX_ATTEMPTS = 3;
function archiveApiRetryable(status) {
  return [408, 429, 500, 502, 503, 504].includes(Number(status));
}
async function apiJson(path) {
  let lastError = null;
  for (let attempt = 1; attempt <= ARCHIVE_API_MAX_ATTEMPTS; attempt++) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller && typeof setTimeout === "function"
      ? setTimeout(() => controller.abort(), ARCHIVE_API_TIMEOUT_MS)
      : null;
    try {
      const response = await fetch(`${API}${path}`, {
        cache: "no-store",
        headers: { Accept: "application/json" },
        ...(controller ? { signal: controller.signal } : {})
      });
      const payload = await response.json().catch(() => ({}));
      if (response.ok) return payload;
      const error = new Error(payload.error || `Archive request failed (${response.status}).`);
      error.status = response.status;
      if (!archiveApiRetryable(response.status) || attempt === ARCHIVE_API_MAX_ATTEMPTS) throw error;
      lastError = error;
    } catch (error) {
      if (error?.status && !archiveApiRetryable(error.status)) throw error;
      if (attempt === ARCHIVE_API_MAX_ATTEMPTS) {
        if (error?.name === "AbortError") throw new Error(`The archive server did not respond within ${Math.round(ARCHIVE_API_TIMEOUT_MS / 1000)} seconds.`);
        throw error;
      }
      lastError = error;
    } finally {
      if (timer && typeof clearTimeout === "function") clearTimeout(timer);
    }
    await new Promise(resolve => setTimeout(resolve, Math.min(2000, 300 * (2 ** (attempt - 1)))));
  }
  throw lastError || new Error("Archive request failed.");
}

function seasonYears() {
  const seasons = state.index?.seasons || {};
  return Object.keys(seasons).map(Number).filter(year => Number.isInteger(year) && year >= 2010 && year <= 2099).sort((a, b) => b - a);
}

function requestedAthleteProfileFromUrl(search = location.search) {
  const params = new URLSearchParams(search || "");
  const athleteId = clean(params.get("athleteId"));
  const athleteName = clean(params.get("athleteName"));
  if (!athleteId && !athleteName) return null;
  const requestedYear = Number(params.get("year"));
  const year = Number.isInteger(requestedYear) && requestedYear >= 2010 && requestedYear <= 2099 ? requestedYear : null;
  return { year, athleteId, athleteName, athleteClass: clean(params.get("athleteClass")) };
}

function resolveRequestedAthleteProfile(athletes, request) {
  const list = asArray(athletes);
  if (!request) return null;
  if (request.athleteId) {
    const byId = list.find(athlete => String(athlete.id || athlete.riderId || "") === request.athleteId);
    if (byId) return byId;
  }
  const wantedName = norm(request.athleteName);
  if (!wantedName) return null;
  const named = list.filter(athlete => norm(athlete.name || athlete.riderName) === wantedName);
  if (named.length === 1) return named[0];
  if (!request.athleteClass) return null;
  const wantedClass = norm(request.athleteClass);
  const classMatches = named.filter(athlete => {
    const associations = [athlete.primarySeries, athlete.class, athlete.riderClass, athlete.category, ...(Array.isArray(athlete.secondarySeries) ? athlete.secondarySeries : [])];
    return associations.some(value => norm(value) === wantedClass);
  });
  return classMatches.length === 1 ? classMatches[0] : null;
}

async function loadSeason(year, force = false) {
  const target = Number(year);
  if (!Number.isInteger(target) || target < 2010 || target > 2099) throw new Error("Choose a valid season year.");
  const forceRemote = force || state.forceReloadAll;
  if (!forceRemote && state.seasons.has(target)) return state.seasons.get(target);
  if (!forceRemote && state.seasonPromises.has(target)) return state.seasonPromises.get(target);
  const promise = (async () => {
    const refreshQuery = forceRemote ? "&refresh=1" : "";
    const database = await apiJson(`/season?year=${encodeURIComponent(target)}${refreshQuery}`);
    const normalized = normalizeDatabase(database, target);
    state.seasons.set(target, normalized);
    return normalized;
  })();
  state.seasonPromises.set(target, promise);
  try { return await promise; }
  finally { state.seasonPromises.delete(target); }
}

function normalizeDatabase(database, year) {
  const source = database?.state && typeof database.state === "object" ? database.state : database || {};
  return {
    seasonYear: Number(database?.seasonYear || year),
    archived: Boolean(database?.archived),
    athletes: asArray(source.kaiserFantasyAthletes),
    scores: asArray(source.kaiserFantasyScores).map(record => ({ ...record, seasonYear: Number(record.seasonYear || year) })),
    schedule: asArray(source.kaiserFantasySchedule),
    teams: asArray(source.kaiserFantasyTeams),
    keyUpdatedAt: database?.keyUpdatedAt && typeof database.keyUpdatedAt === "object" ? { ...database.keyUpdatedAt } : {},
    sourceDiagnostics: database?.sourceDiagnostics || null
  };
}

function compareGroups(a, b) {
  const aDate = Date.parse(a.eventDate || "") || 0;
  const bDate = Date.parse(b.eventDate || "") || 0;
  if (aDate && bDate && aDate !== bDate) return bDate - aDate;
  if (a.year === b.year && norm(a.series) === norm(b.series) && a.round && b.round && a.round !== b.round) return b.round - a.round;
  return b.year - a.year || (Date.parse(b.recordedAt || "") || 0) - (Date.parse(a.recordedAt || "") || 0) || b.round - a.round || a.event.localeCompare(b.event, undefined, { sensitivity: "base" });
}

function scoreGroupKey(record) {
  const group = clean(record.resultGroupId);
  if (group) return group;
  const scheduled = clean(record.scheduledEventId);
  if (scheduled) return `${scheduled}|${clean(record.division || record.riderClass)}|${clean(record.scoringPhase || record.phase)}`;
  return [record.seasonYear, record.series, record.division || record.riderClass, record.event, record.round, record.scoringPhase, record.recordedAt].map(clean).join("|");
}

const databaseLookupCache = new WeakMap();
const groupedScoreCache = new WeakMap();

function addLookup(map, key, value) {
  if (!key) return;
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
}

function databaseLookups(database) {
  if (!database || typeof database !== "object") return {
    schedule: [], scheduleById: new Map(), scheduleBySeries: new Map(),
    scheduleBySeriesRound: new Map(), scheduleBySeriesName: new Map(),
    athletes: [], athleteById: new Map(), athleteByName: new Map(), enrichedScores: new WeakMap(),
    scoresByYearDivision: new Map()
  };
  const cached = databaseLookupCache.get(database);
  if (cached) return cached;

  const schedule = asArray(database.schedule);
  const scheduleById = new Map();
  const scheduleBySeries = new Map();
  const scheduleBySeriesRound = new Map();
  const scheduleBySeriesName = new Map();
  for (const item of schedule) {
    const id = String(item.id || "");
    if (id && !scheduleById.has(id)) scheduleById.set(id, item);
    const series = norm(item.series);
    if (!series) continue;
    addLookup(scheduleBySeries, series, item);
    addLookup(scheduleBySeriesRound, `${series}|${clean(item.round)}`, item);
    addLookup(scheduleBySeriesName, `${series}|${norm(item.name)}`, item);
  }

  const athletes = asArray(database.athletes);
  const athleteById = new Map();
  const athleteByName = new Map();
  athletes.forEach((item, index) => {
    const id = String(item.id || "");
    const name = norm(item.name);
    if (id && !athleteById.has(id)) athleteById.set(id, { item, index });
    if (name && !athleteByName.has(name)) athleteByName.set(name, { item, index });
  });

  const scoresByYearDivision = new Map();
  for (const score of asArray(database.scores)) {
    const year = Number(score.seasonYear || database.seasonYear);
    const division = norm(score.division || score.riderClass);
    addLookup(scoresByYearDivision, `${year}|${division}`, score);
  }

  const indexes = {
    schedule, scheduleById, scheduleBySeries, scheduleBySeriesRound, scheduleBySeriesName,
    athletes, athleteById, athleteByName, enrichedScores: new WeakMap(), scoresByYearDivision
  };
  databaseLookupCache.set(database, indexes);
  return indexes;
}

function resolveScheduledEvent(record, scheduleOrIndexes) {
  const indexes = Array.isArray(scheduleOrIndexes) ? null : scheduleOrIndexes;
  const schedule = indexes ? indexes.schedule : asArray(scheduleOrIndexes);
  const scheduledId = clean(record.scheduledEventId);
  if (scheduledId) {
    const exact = indexes ? indexes.scheduleById.get(scheduledId) : schedule.find(item => String(item.id || "") === scheduledId);
    if (exact) return exact;
  }

  const series = norm(record.series);
  const sameSeries = indexes && series
    ? (indexes.scheduleBySeries.get(series) || [])
    : schedule.filter(item => !record.series || norm(item.series) === series);
  const round = clean(record.round);
  const event = norm(record.event);
  const sameRound = round
    ? (indexes && series
      ? (indexes.scheduleBySeriesRound.get(`${series}|${round}`) || [])
      : sameSeries.filter(item => clean(item.round) === round))
    : sameSeries;
  const roundAndName = event ? sameRound.filter(item => norm(item.name) === event) : [];
  if (roundAndName.length === 1) return roundAndName[0];
  if (sameRound.length === 1) return sameRound[0];
  const sameName = event
    ? (indexes && series
      ? (indexes.scheduleBySeriesName.get(`${series}|${event}`) || [])
      : sameSeries.filter(item => norm(item.name) === event))
    : [];
  return sameName.length === 1 ? sameName[0] : null;
}

function enrichScore(record, database) {
  const indexes = databaseLookups(database);
  const cached = record && typeof record === "object" ? indexes.enrichedScores.get(record) : null;
  if (cached) return cached;
  const scheduled = resolveScheduledEvent(record, indexes);
  const riderId = String(record.riderId || "");
  const riderName = norm(record.riderName);
  const byId = riderId ? indexes.athleteById.get(riderId) : null;
  const byName = riderName ? indexes.athleteByName.get(riderName) : null;
  // Preserve Array.find's original first-match behavior when either the ID or
  // name matched a profile row; the lowest source-array index wins.
  const rider = byId && byName
    ? (byId.index <= byName.index ? byId.item : byName.item)
    : (byId?.item || byName?.item);
  let phase = clean(record.scoringPhase || record.phase);
  if (norm(record.series) === "triplecrownseries" || norm(record.series) === "tcs") {
    if (["race1", "moto1"].includes(norm(phase))) phase = "Moto 1";
    if (["race2", "moto2"].includes(norm(phase))) phase = "Moto 2";
  }
  // Historical scoring rows are authoritative for race attribution. In
  // particular, an explicitly empty riderRaceTeam/raceTeam means the team
  // was removed; do not resurrect it from the legacy alias or current profile.
  const hasSavedRaceTeam = Object.prototype.hasOwnProperty.call(record || {}, "riderRaceTeam");
  const hasLegacyRaceTeam = Object.prototype.hasOwnProperty.call(record || {}, "raceTeam");
  const savedRaceTeam = hasSavedRaceTeam
    ? record.riderRaceTeam
    : hasLegacyRaceTeam
      ? record.raceTeam
      : (rider?.raceTeam ?? rider?.riderRaceTeam);
  const enriched = {
    ...record,
    event: clean(record.event || scheduled?.name),
    eventDate: clean(scheduled?.date || record.eventDate),
    round: record.round ?? scheduled?.round ?? "",
    eventType: clean(record.eventType || scheduled?.eventType),
    // Preserve regional metadata when an older result row relies on its
    // scheduled event for the East/West classification.
    scheduledDivisionRegion: clean(scheduled?.divisionRegion || scheduled?.riderDivisionRegion || ""),
    scheduledRegion: clean(scheduled?.region || scheduled?.coast || ""),
    scheduledSession: clean(scheduled?.session || scheduled?.sessionName || ""),
    scheduledEventName: clean(scheduled?.name || ""),
    scheduledEventTypeDetail: clean(scheduled?.eventTypeDetail || scheduled?.eventTypeName || ""),
    scheduledDivision: clean(scheduled?.division || scheduled?.riderClass || scheduled?.className || ""),
    scoringPhase: phase,
    riderName: clean(record.riderName || record.athleteName || rider?.name || "Unknown athlete"),
    riderClass: clean(record.riderClass || record.athleteClass || rider?.primarySeries || rider?.class || rider?.riderClass || ""),
    athleteClass: clean(record.athleteClass || rider?.primarySeries || rider?.class || rider?.riderClass || ""),
    savedRiderClass: clean(record.riderClass || ""),
    savedAthleteClass: clean(record.athleteClass || ""),
    // Keep a saved result's regional tag separate from the athlete profile's
    // default coast. An East/West Showdown result must count for both regions
    // even when the rider profile itself is tagged East or West.
    // Keep rider assignment separate from the event's divisionRegion. The
    // latter can be East/West for a shared Showdown even when this rider is
    // registered to only one coast.
    riderDivisionRegion: clean(record.riderDivisionRegion || ""),
    athleteDivisionRegion: clean(rider?.divisionRegion || rider?.riderDivisionRegion || rider?.region || ""),
    athletePrimarySeries: clean(rider?.primarySeries || rider?.class || rider?.riderClass || ""),
    athleteSecondarySeries: asArray(rider?.secondarySeries).map(value => clean(value)).filter(Boolean),
    athleteSupercross250Region: clean(rider?.supercross250Region || rider?.sx250Region || rider?.divisionRegion250 || rider?.riderDivisionRegion250 || ""),
    riderNumber: clean(record.riderNumber || rider?.number),
    manufacturer: clean(record.manufacturer || rider?.manufacturer || "Unknown Manufacturer"),
    riderRaceTeam: clean(savedRaceTeam),
    nationality: clean(record.nationality || rider?.nationality),
    teamName: clean(record.teamName || "Unrostered / Free Agent")
  };
  if (record && typeof record === "object") indexes.enrichedScores.set(record, enriched);
  return enriched;
}

function databaseScoresForYearDivision(database, year, division) {
  const indexes = databaseLookups(database);
  return indexes.scoresByYearDivision.get(`${Number(year)}|${norm(division)}`) || [];
}

function groupScores(database) {
  if (database && typeof database === "object") {
    const cached = groupedScoreCache.get(database);
    if (cached) return cached;
  }
  const groups = new Map();
  for (const original of database.scores) {
    const record = enrichScore(original, database);
    const key = scoreGroupKey(record);
    if (!groups.has(key)) groups.set(key, {
      key,
      records: [],
      year: Number(record.seasonYear || database.seasonYear),
      series: clean(record.series || record.riderClass || record.division || "Unknown"),
      division: clean(record.division || record.riderClass || "Unknown"),
      event: clean(record.event || "Unlisted event"),
      round: Number(record.round || 0),
      scoringPhase: clean(record.scoringPhase),
      eventType: clean(record.eventType),
      eventDate: clean(record.eventDate),
      recordedAt: clean(record.recordedAt),
      scheduledEventId: clean(record.scheduledEventId),
      resultGroupId: clean(record.resultGroupId)
    });
    const group = groups.get(key);
    group.records.push(record);
    if (Date.parse(record.eventDate || "") > (Date.parse(group.eventDate || "") || 0)) group.eventDate = record.eventDate;
    if (Date.parse(record.recordedAt || "") > (Date.parse(group.recordedAt || "") || 0)) group.recordedAt = record.recordedAt;
    if (!group.scoringPhase && record.scoringPhase) group.scoringPhase = record.scoringPhase;
    if (!group.eventType && record.eventType) group.eventType = record.eventType;
  }
  const result = [...groups.values()].map(group => ({ ...group, records: group.records.slice().sort((a, b) => Number(a.place || 999) - Number(b.place || 999)) })).sort(compareGroups);
  if (database && typeof database === "object") groupedScoreCache.set(database, result);
  return result;
}

function motocrossOverallKind(record) {
  const kind = pointsRaceKind(record);
  return ["motocross", "mxgp", "tripleCrownSeries"].includes(kind) ? kind : "";
}

function motocrossOverallEventIdentity(record, kind = motocrossOverallKind(record)) {
  const year = Number(record?.year || record?.seasonYear || 0);
  const series = norm(record?.series || championshipSeriesLabel(record) || kind);
  const division = norm(record?.division || record?.riderClass || record?.athleteClass || "");
  const scheduledId = clean(record?.scheduledEventId);
  const round = clean(record?.round);
  const eventName = clean(record?.event || record?.eventName || record?.eventTitle)
    .replace(/[\s:_-]*(?:moto|race)\s*[12]$/i, "");
  const eventDate = clean(record?.eventDate || "");
  const eventKey = round
    ? `round:${round}`
    : scheduledId
      ? `scheduled:${scheduledId}`
      : `event:${norm(eventName)}|date:${eventDate}`;
  return [year, kind, series, division, eventKey].join("|");
}

function betterMotoRecord(candidate, current, kind) {
  if (!current) return true;
  const candidatePlace = Number(candidate?.place);
  const currentPlace = Number(current?.place);
  const candidateValid = Number.isInteger(candidatePlace) && candidatePlace > 0;
  const currentValid = Number.isInteger(currentPlace) && currentPlace > 0;
  if (candidateValid !== currentValid) return candidateValid;
  if (candidateValid && candidatePlace !== currentPlace) return candidatePlace < currentPlace;
  const candidatePoints = pointsRacePointsForRecord(candidate, kind) ?? 0;
  const currentPoints = pointsRacePointsForRecord(current, kind) ?? 0;
  if (candidatePoints !== currentPoints) return candidatePoints > currentPoints;
  return (Date.parse(candidate?.recordedAt || "") || 0) > (Date.parse(current?.recordedAt || "") || 0);
}

function motocrossOverallTieBreakPlace(record) {
  const moto2Place = Number(record?.moto2Place);
  if (Number.isInteger(moto2Place) && moto2Place > 0) return moto2Place;
  // When a rider does not start Moto 2, use their Moto 1 finish as the
  // overall tie-breaker instead of pushing every one-moto rider behind all
  // riders who completed Moto 2 (or resolving their ties alphabetically).
  const moto1Place = Number(record?.moto1Place);
  return Number.isInteger(moto1Place) && moto1Place > 0
    ? moto1Place
    : Number.MAX_SAFE_INTEGER;
}

function compareMotocrossOverallRows(a, b) {
  const pointsDifference = Number(b.overallPoints || 0) - Number(a.overallPoints || 0);
  if (pointsDifference) return pointsDifference;
  const aTieBreakPlace = motocrossOverallTieBreakPlace(a);
  const bTieBreakPlace = motocrossOverallTieBreakPlace(b);
  if (aTieBreakPlace !== bTieBreakPlace) return aTieBreakPlace - bTieBreakPlace;
  return clean(a.riderName).localeCompare(clean(b.riderName), undefined, { sensitivity: "base" });
}

function motocrossOverallRiderKey(record) {
  // Rider IDs are the most reliable cross-moto identity. Name-only keys can
  // collapse distinct athletes when punctuation/diacritics normalize to the
  // same value, and several unnamed rows otherwise all collapse to
  // "Unknown athlete". Fall back to the saved name, then plate, then the
  // individual result-row ID when the source has no usable rider identity.
  const riderId = clean(record?.riderId || record?.athleteId);
  if (riderId) return `id:${riderId}`;
  const riderName = norm(record?.riderName || record?.athleteName);
  if (riderName && riderName !== "unknownathlete") return `name:${riderName}`;
  const riderNumber = norm(record?.riderNumber || record?.number);
  if (riderNumber) return `number:${riderNumber}`;
  const resultId = clean(record?.id);
  return resultId ? `result:${resultId}` : "";
}

function mostCommonMotocrossOverallField(records, field) {
  const counts = new Map();
  for (const record of asArray(records)) {
    const value = clean(record?.[field]);
    if (!value) continue;
    const key = norm(value);
    const entry = counts.get(key) || { value, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }
  return [...counts.values()].sort((a, b) => b.count - a.count)[0]?.value || "";
}

function buildMotocrossOverallGroups(groups) {
  const events = new Map();
  for (const sourceGroup of asArray(groups)) {
    const groupKind = motocrossOverallKind(sourceGroup);
    if (!groupKind) continue;
    const sourceRecords = asArray(sourceGroup.records);
    // A result group represents one scheduled session. Use its session and
    // event metadata as the authoritative context for every row in it. Some
    // historical records have blank phase/event fields or a rider's primary
    // MXGP/MX2 class where the event division belongs; checking those row
    // fields independently can silently discard valid finishers or split
    // them into a second, incomplete overall.
    const eventSeries = mostCommonMotocrossOverallField(sourceRecords, "series") || clean(sourceGroup.series);
    const eventDivision = mostCommonMotocrossOverallField(sourceRecords, "division") || clean(sourceGroup.division);
    const eventContext = {
      ...sourceGroup,
      series: eventSeries,
      division: eventDivision
    };
    const identity = motocrossOverallEventIdentity(eventContext, groupKind);

    for (const original of sourceRecords) {
      const moto = motoPointsOrder(original) || motoPointsOrder(sourceGroup);
      // Overall results use Sunday Moto 1 and Moto 2 only. In particular,
      // MXGP qualifying races are never folded into an event overall.
      if (moto !== 1 && moto !== 2) continue;
      const record = {
        ...original,
        seasonYear: Number(original.seasonYear || sourceGroup.year),
        series: eventSeries || clean(original.series),
        division: eventDivision || clean(original.division || original.riderClass),
        event: clean(original.event || sourceGroup.event),
        round: original.round ?? sourceGroup.round,
        eventDate: clean(original.eventDate || sourceGroup.eventDate),
        scheduledEventId: clean(original.scheduledEventId || sourceGroup.scheduledEventId),
        scoringPhase: clean(original.scoringPhase || original.phase || sourceGroup.scoringPhase)
      };
      if (!events.has(identity)) {
        events.set(identity, {
          identity,
          source: eventContext,
          kind: groupKind,
          riders: new Map()
        });
      }
      const event = events.get(identity);
      const riderKey = motocrossOverallRiderKey(record);
      if (!riderKey) continue;
      if (!event.riders.has(riderKey)) {
        event.riders.set(riderKey, {
          riderKey,
          riderName: clean(record.riderName || record.athleteName || "Unknown athlete"),
          moto1Record: null,
          moto2Record: null
        });
      }
      const rider = event.riders.get(riderKey);
      const slot = moto === 1 ? "moto1Record" : "moto2Record";
      if (betterMotoRecord(record, rider[slot], groupKind)) rider[slot] = record;
      // Prefer the rider ID/name and display metadata from Moto 2 when
      // available, because it is the final session of the overall.
      if (moto === 2 || !rider.displayRecord) rider.displayRecord = record;
    }
  }

  const overallGroups = [];
  for (const event of events.values()) {
    const source = event.source;
    const rows = [...event.riders.values()].map(rider => {
      const moto1PlaceValue = Number(rider.moto1Record?.place);
      const moto2PlaceValue = Number(rider.moto2Record?.place);
      const moto1Place = Number.isInteger(moto1PlaceValue) && moto1PlaceValue > 0 ? moto1PlaceValue : null;
      const moto2Place = Number.isInteger(moto2PlaceValue) && moto2PlaceValue > 0 ? moto2PlaceValue : null;
      const moto1Points = rider.moto1Record ? (pointsRacePointsForRecord(rider.moto1Record, event.kind) ?? 0) : null;
      const moto2Points = rider.moto2Record ? (pointsRacePointsForRecord(rider.moto2Record, event.kind) ?? 0) : null;
      const display = rider.displayRecord || rider.moto2Record || rider.moto1Record || {};
      return {
        ...display,
        riderName: rider.riderName || display.riderName,
        scoringPhase: "Overall",
        phase: "Overall",
        moto1Record: rider.moto1Record,
        moto2Record: rider.moto2Record,
        moto1Place,
        moto2Place,
        moto1Points,
        moto2Points,
        overallPoints: Number(moto1Points || 0) + Number(moto2Points || 0)
      };
    });
    rows.sort(compareMotocrossOverallRows);
    let currentPlace = 0;
    let previous = null;
    rows.forEach((row, index) => {
      const sameOverallRank = previous
        && Number(previous.overallPoints || 0) === Number(row.overallPoints || 0)
        && motocrossOverallTieBreakPlace(previous) === motocrossOverallTieBreakPlace(row);
      if (!sameOverallRank) currentPlace = index + 1;
      row.place = currentPlace;
      previous = row;
    });
    if (!rows.length) continue;
    overallGroups.push({
      key: `motocross-overall:${event.identity}`,
      _motocrossOverall: true,
      _overallEventIdentity: event.identity,
      year: Number(source.year || rows[0].seasonYear),
      series: clean(source.series || rows[0].series),
      division: clean(source.division || rows[0].division || rows[0].riderClass),
      event: clean(source.event || rows[0].event || "Unlisted event"),
      round: source.round ?? rows[0].round ?? "",
      scoringPhase: "Overall",
      eventType: clean(source.eventType || rows[0].eventType),
      eventDate: clean(source.eventDate || rows[0].eventDate),
      recordedAt: clean(source.recordedAt),
      scheduledEventId: clean(source.scheduledEventId || rows[0].scheduledEventId),
      records: rows
    });
  }
  return overallGroups;
}

function raceDisplayGroupEventIdentity(group) {
  if (group?._overallEventIdentity) return group._overallEventIdentity;
  const kind = motocrossOverallKind(group);
  return kind ? motocrossOverallEventIdentity(group, kind) : "";
}

function raceDisplayGroupOrder(group) {
  if (group?._motocrossOverall) return 3;
  const moto = motoPointsOrder(group);
  return moto || 0;
}

function buildRaceDisplayGroups(groups) {
  const displayGroups = [...asArray(groups), ...buildMotocrossOverallGroups(groups)];
  return displayGroups.sort((a, b) => {
    const aEvent = raceDisplayGroupEventIdentity(a);
    const bEvent = raceDisplayGroupEventIdentity(b);
    if (aEvent && aEvent === bEvent) return raceDisplayGroupOrder(a) - raceDisplayGroupOrder(b);
    return compareGroups(a, b);
  });
}

function motocrossOverallResultTable(records, sourceYear = "") {
  const formatMotoResult = (record, place, points) => {
    if (!record) return '<span class="archive-overall-moto-missing">—</span>';
    const result = Number.isInteger(place) && place > 0 ? esc(ordinalPlace(place)) : "—";
    return `<span class="archive-overall-moto-place">${result}</span><span class="archive-overall-moto-points">${Number(points || 0).toLocaleString()} pts</span>`;
  };
  const rows = asArray(records).map(record => {
    const display = record.moto2Record || record.moto1Record || record;
    const nameButton = `<button type="button" class="archive-athlete-link" data-open-athlete="${esc(display.riderId || "")}" data-open-athlete-name="${esc(record.riderName || display.riderName || "Unknown athlete")}" data-open-athlete-class="${esc(display.division || display.riderClass || "")}" data-open-athlete-year="${esc(sourceYear || record.seasonYear || "")}">${numberPlate(display)}<span>${esc(record.riderName || "Unknown athlete")}</span></button>`;
    return `<tr>
      <td>${esc(ordinalPlace(record.place))}</td>
      <td class="archive-overall-moto-cell">${formatMotoResult(record.moto1Record, record.moto1Place, record.moto1Points)}</td>
      <td class="archive-overall-moto-cell">${formatMotoResult(record.moto2Record, record.moto2Place, record.moto2Points)}</td>
      <td class="archive-supercross-points-cell archive-overall-points">${Number(record.overallPoints || 0).toLocaleString()}</td>
      <td class="historical-race-color-cell"><span class="archive-team-stripe" style="--historic-team-color:${esc(teamColor(display))}" title="Manufacturer or scoring-time team color"></span></td>
      <td><div class="archive-race-athlete">${nameButton}</div></td>
      <td>${manufacturerBadge(display.manufacturer)}</td>
      <td>${esc(display.riderRaceTeam || "—")}</td>
    </tr>`;
  }).join("");
  return `<table class="archive-motocross-overall-table"><thead><tr><th>Overall</th><th>Moto 1</th><th>Moto 2</th><th>Overall Points</th><th></th><th>Athlete</th><th>Manufacturer</th><th>Race Team</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function formatEventLabel(record, includePhase = true) {
  const parts = [clean(record.event) || "Unlisted event"];
  if (record.round !== undefined && record.round !== null && clean(record.round)) parts.push(`Round ${record.round}`);
  if (includePhase && clean(record.scoringPhase)) parts.push(clean(record.scoringPhase));
  return parts.join(" · ");
}

function formatDate(value) {
  const raw = clean(value);
  if (!raw) return "—";
  const dateOnly = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    const [, year, month, day] = dateOnly;
    return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), 12)));
  }
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/Vancouver", month: "short", day: "numeric", year: "numeric" }).format(date);
}

function ordinalPlace(value) {
  const place = Number(value);
  if (!Number.isFinite(place) || place < 1) return "—";
  const lastTwo = place % 100;
  const suffix = lastTwo >= 11 && lastTwo <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[place % 10] || "th");
  return `${place}${suffix}`;
}

function seriesForDivision(division) {
  const key = norm(division);
  if (["250", "450", "smx"].includes(key)) return "SMX";
  if (["can", "can250", "can450", "triplecrownseries"].includes(key)) return "Triple Crown Series";
  if (["mxgp", "mx2"].includes(key)) return "MXGP";
  if (key.startsWith("mxon")) return "MXON";
  if (key === "f1") return "F1";
  if (key === "motogp") return "MotoGP";
  return clean(division);
}

function seriesDisplaySort(values) {
  return values.slice().sort((a, b) => {
    const ai = seriesOrder.findIndex(value => norm(value) === norm(a));
    const bi = seriesOrder.findIndex(value => norm(value) === norm(b));
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi) || a.localeCompare(b);
  });
}

function plateColors(record) {
  // A rider who is both the reigning SMX champion and the current points
  // leader gets the combined gold-on-red plate. This title combination takes
  // priority over saved scoring-time colors so older snapshots render it too.
  if (record.riderSMXChampionAtScoring === true && record.riderPointsLeaderAtScoring === true) {
    return ["#E60012", "#F2D16B"];
  }

  // Prefer the exact colors written to the score at entry time. The flag-based
  // rules below are a compatibility fallback for older score snapshots that
  // retained the title flags but did not retain explicit plate colors.
  const bg = clean(record.riderNumberPlateBackgroundAtScoring);
  const ink = clean(record.riderNumberPlateInkAtScoring);
  if (/^#[0-9a-f]{6}$/i.test(bg) && /^#[0-9a-f]{6}$/i.test(ink)) return [bg, ink];

  const division = norm(record.division || record.riderClass);
  const series = norm(record.series || seriesForDivision(record.division || record.riderClass));

  // MXON plates have their own flag-backed treatment, independent of the
  // points-leader and other championship schemes.
  if (division.startsWith("mxon")) {
    return division === "mxonmx2" ? ["#000000", "#FFFFFF"] : ["#FFFFFF", "#000000"];
  }

  let colors;
  if (division === "250" || division === "mx2" || division === "can250") colors = ["#000000", "#FFFFFF"];
  else if (division === "450" || division === "mxgp" || division === "can450") colors = ["#FFFFFF", "#000000"];
  else if (division === "f1" || division === "motogp") {
    const savedTeamColor = clean(record.riderTeamColorAtScoring || record.riderTeamAccentAtScoring);
    const configuredTeamColor = historicalTeamBrandConfig(record)?.number || historicalTeamBrandConfig(record)?.color || "#D1D5DB";
    colors = ["#000000", /^#[0-9a-f]{6}$/i.test(savedTeamColor) ? savedTeamColor : configuredTeamColor];
  } else {
    const manufacturer = norm(record.manufacturer);
    const manufacturerColors = { honda: "#E60012", yamaha: "#003399", ktm: "#F36C21", gasgas: "#E60012", kawasaki: "#006B3F", suzuki: "#D71920", husqvarna: "#00529B", ducati: "#800020", aprilia: "#5D3A9B", triumph: "#202020", beta: "#D71920" };
    colors = [manufacturerColors[manufacturer] || "#6B7280", "#FFFFFF"];
  }

  // Championship styling overrides the normal class/team plate. These flags
  // are the values captured on this individual result, never the athlete's
  // current profile state.
  if (record.riderPointsLeaderAtScoring === true) return ["#E60012", "#FFFFFF"];
  if (series === "smx" && record.riderSMXChampionAtScoring === true) return ["#6B2FB9", "#F2D16B"];
  if (series === "triplecrownseries" && record.riderTripleCrownChampionAtScoring === true) return ["#6B2FB9", "#F2D16B"];
  if (["mxgp", "f1", "motogp"].includes(series) && record.riderWorldChampionAtScoring === true) return ["#000000", "#F2D16B"];
  return colors;
}

function isMxonRecord(record) {
  const series = norm(record?.series);
  const division = norm(record?.division || record?.riderClass);
  // Event records commonly store the event series as MXON while keeping the
  // actual competition division as plain MXGP, MX2, or Open. Both forms must
  // use the original flag-backed MXON plate treatment throughout the archive.
  return series === "mxon" || series === "motocrossofnations" || division.startsWith("mxon");
}

function numberPlate(record) {
  const number = clean(record.riderNumber).replace(/^#+/, "");
  if (!number) return '<span class="race-number-slot" aria-hidden="true"></span>';

  // Reproduce the original site's special MXON plate. A recorded MXON title
  // uses the rider's scoring-time country flag behind a gold number; a regular
  // MXON plate keeps the flag-backed white number treatment. Use event series
  // as well as division so bare MXGP / MX2 / Open divisions are recognized.
  if (isMxonRecord(record)) {
    const flag = nationalityFlag(record.nationality);
    if (record.riderMXONChampionAtScoring === true) {
      return `<span class="race-number race-number-mxon-champion" aria-label="Racing number ${esc(number)}, MXON champion">${flag ? `<span class="race-number-mxon-flag" aria-hidden="true">${flag}</span>` : ""}<span class="race-number-mxon-value">${esc(number)}</span></span>`;
    }
    return `<span class="race-number race-number-mxon-regular" aria-label="Racing number ${esc(number)}, country flag background">${flag ? `<span class="race-number-mxon-regular-flag" aria-hidden="true">${flag}</span>` : ""}<span class="race-number-mxon-regular-value">${esc(number)}</span></span>`;
  }

  const [background, ink] = plateColors(record);
  return `<span class="race-number" style="--number-color:${esc(background)};--number-ink:${esc(ink)}" aria-label="Racing number ${esc(number)}">${esc(number)}</span>`;
}

// Rebuild the scoring-time snapshot used by the original site's athlete-history table.
// Each history row uses the champion/points-leader state and saved plate colors from
// that result, so the newest result at the top of the table reflects the latest status.
function athletePlateSnapshotFromRecord(athlete, record) {
  if (!record) return { ...athlete };
  return {
    ...athlete,
    riderNumberPlateBackgroundAtScoring: record.riderNumberPlateBackgroundAtScoring || "",
    riderNumberPlateInkAtScoring: record.riderNumberPlateInkAtScoring || "",
    riderPointsLeaderAtScoring: record.riderPointsLeaderAtScoring === true,
    riderSMXChampionAtScoring: record.riderSMXChampionAtScoring === true,
    riderTripleCrownChampionAtScoring: record.riderTripleCrownChampionAtScoring === true,
    riderWorldChampionAtScoring: record.riderWorldChampionAtScoring === true,
    riderMXONChampionAtScoring: record.riderMXONChampionAtScoring === true
  };
}

// The profile heading keeps the athlete's normal, current class plate. Recent
// scoring-time champion/leader styles belong in the athlete-history Number column.
function athleteProfileNumberPlateHTML(athlete) {
  return numberPlate({
    ...athlete,
    riderNumber: clean(athlete.number),
    division: clean(athlete.class || athlete.primarySeries),
    riderClass: clean(athlete.class || athlete.primarySeries),
    series: clean(athlete.primarySeries || seriesForDivision(athlete.class)),
    manufacturer: clean(athlete.manufacturer),
    nationality: clean(athlete.nationality)
  });
}

function athleteHistoryNumberPlateHTML(athlete, result) {
  const snapshot = athletePlateSnapshotFromRecord(athlete, result);
  const historicalRaceTeam = athleteHistoryRaceTeamValue(athlete, result);
  return numberPlate({
    ...snapshot,
    ...result,
    riderNumber: clean(result?.riderNumber) || clean(athlete.number),
    division: clean(result?.division || result?.riderClass || athlete.primarySeries || athlete.class),
    riderClass: clean(result?.riderClass || result?.division || athlete.class || athlete.primarySeries),
    series: clean(result?.series || seriesForDivision(result?.division || result?.riderClass || athlete.class)),
    manufacturer: clean(result?.manufacturer || athlete.manufacturer),
    nationality: clean(result?.nationality || athlete.nationality),
    riderRaceTeam: historicalRaceTeam
  });
}

/* Country and regional flag data copied from the original Kaiser Family Fantasy site. */
const ARCHIVE_COUNTRIES=[["AF","Afghanistan"],["AL","Albania"],["DZ","Algeria"],["AS","American Samoa"],["AD","Andorra"],["AO","Angola"],["AI","Anguilla"],["AQ","Antarctica"],["AG","Antigua and Barbuda"],["AR","Argentina"],["AM","Armenia"],["AW","Aruba"],["AU","Australia"],["AT","Austria"],["AZ","Azerbaijan"],["BS","Bahamas"],["BH","Bahrain"],["BD","Bangladesh"],["BB","Barbados"],["BY","Belarus"],["BE","Belgium"],["BZ","Belize"],["BJ","Benin"],["BM","Bermuda"],["BT","Bhutan"],["BO","Bolivia, Plurinational State of"],["BQ","Bonaire, Sint Eustatius and Saba"],["BA","Bosnia and Herzegovina"],["BW","Botswana"],["BV","Bouvet Island"],["BR","Brazil"],["IO","British Indian Ocean Territory"],["BN","Brunei Darussalam"],["BG","Bulgaria"],["BF","Burkina Faso"],["BI","Burundi"],["CV","Cabo Verde"],["KH","Cambodia"],["CM","Cameroon"],["CA","Canada"],["KY","Cayman Islands"],["CF","Central African Republic"],["TD","Chad"],["CL","Chile"],["CN","China"],["CX","Christmas Island"],["CC","Cocos (Keeling) Islands"],["CO","Colombia"],["KM","Comoros"],["CG","Congo"],["CD","Congo, The Democratic Republic of the"],["CK","Cook Islands"],["CR","Costa Rica"],["HR","Croatia"],["CU","Cuba"],["CW","Curaçao"],["CY","Cyprus"],["CZ","Czechia"],["CI","Côte d'Ivoire"],["DK","Denmark"],["DJ","Djibouti"],["DM","Dominica"],["DO","Dominican Republic"],["EC","Ecuador"],["EG","Egypt"],["SV","El Salvador"],["GQ","Equatorial Guinea"],["ER","Eritrea"],["EE","Estonia"],["SZ","Eswatini"],["ET","Ethiopia"],["FK","Falkland Islands (Malvinas)"],["FO","Faroe Islands"],["FJ","Fiji"],["FI","Finland"],["FR","France"],["GF","French Guiana"],["PF","French Polynesia"],["TF","French Southern Territories"],["GA","Gabon"],["GM","Gambia"],["GE","Georgia"],["DE","Germany"],["GH","Ghana"],["GI","Gibraltar"],["GR","Greece"],["GL","Greenland"],["GD","Grenada"],["GP","Guadeloupe"],["GU","Guam"],["GT","Guatemala"],["GG","Guernsey"],["GN","Guinea"],["GW","Guinea-Bissau"],["GY","Guyana"],["HT","Haiti"],["HM","Heard Island and McDonald Islands"],["VA","Holy See (Vatican City State)"],["HN","Honduras"],["HK","Hong Kong"],["HU","Hungary"],["IS","Iceland"],["IN","India"],["ID","Indonesia"],["IR","Iran, Islamic Republic of"],["IQ","Iraq"],["IE","Ireland"],["IM","Isle of Man"],["IL","Israel"],["IT","Italy"],["JM","Jamaica"],["JP","Japan"],["JE","Jersey"],["JO","Jordan"],["KZ","Kazakhstan"],["KE","Kenya"],["KI","Kiribati"],["KP","Korea, Democratic People's Republic of"],["KR","Korea, Republic of"],["KW","Kuwait"],["KG","Kyrgyzstan"],["LA","Lao People's Democratic Republic"],["LV","Latvia"],["LB","Lebanon"],["LS","Lesotho"],["LR","Liberia"],["LY","Libya"],["LI","Liechtenstein"],["LT","Lithuania"],["LU","Luxembourg"],["MO","Macao"],["MG","Madagascar"],["MW","Malawi"],["MY","Malaysia"],["MV","Maldives"],["ML","Mali"],["MT","Malta"],["MH","Marshall Islands"],["MQ","Martinique"],["MR","Mauritania"],["MU","Mauritius"],["YT","Mayotte"],["MX","Mexico"],["FM","Micronesia, Federated States of"],["MD","Moldova, Republic of"],["MC","Monaco"],["MN","Mongolia"],["ME","Montenegro"],["MS","Montserrat"],["MA","Morocco"],["MZ","Mozambique"],["MM","Myanmar"],["NA","Namibia"],["NR","Nauru"],["NP","Nepal"],["NL","Netherlands"],["NC","New Caledonia"],["NZ","New Zealand"],["NI","Nicaragua"],["NE","Niger"],["NG","Nigeria"],["NU","Niue"],["NF","Norfolk Island"],["MK","North Macedonia"],["MP","Northern Mariana Islands"],["NO","Norway"],["OM","Oman"],["PK","Pakistan"],["PW","Palau"],["PS","Palestine, State of"],["PA","Panama"],["PG","Papua New Guinea"],["PY","Paraguay"],["PE","Peru"],["PH","Philippines"],["PN","Pitcairn"],["PL","Poland"],["PT","Portugal"],["PR","Puerto Rico"],["QA","Qatar"],["RO","Romania"],["RU","Russian Federation"],["RW","Rwanda"],["RE","Réunion"],["BL","Saint Barthélemy"],["SH","Saint Helena, Ascension and Tristan da Cunha"],["KN","Saint Kitts and Nevis"],["LC","Saint Lucia"],["MF","Saint Martin (French part)"],["PM","Saint Pierre and Miquelon"],["VC","Saint Vincent and the Grenadines"],["WS","Samoa"],["SM","San Marino"],["ST","Sao Tome and Principe"],["SA","Saudi Arabia"],["SN","Senegal"],["RS","Serbia"],["SC","Seychelles"],["SL","Sierra Leone"],["SG","Singapore"],["SX","Sint Maarten (Dutch part)"],["SK","Slovakia"],["SI","Slovenia"],["SB","Solomon Islands"],["SO","Somalia"],["ZA","South Africa"],["GS","South Georgia and the South Sandwich Islands"],["SS","South Sudan"],["ES","Spain"],["LK","Sri Lanka"],["SD","Sudan"],["SR","Suriname"],["SJ","Svalbard and Jan Mayen"],["SE","Sweden"],["CH","Switzerland"],["SY","Syrian Arab Republic"],["TW","Taiwan, Province of China"],["TJ","Tajikistan"],["TZ","Tanzania, United Republic of"],["TH","Thailand"],["TL","Timor-Leste"],["TG","Togo"],["TK","Tokelau"],["TO","Tonga"],["TT","Trinidad and Tobago"],["TN","Tunisia"],["TM","Turkmenistan"],["TC","Turks and Caicos Islands"],["TV","Tuvalu"],["TR","Türkiye"],["UG","Uganda"],["UA","Ukraine"],["AE","United Arab Emirates"],["GB","United Kingdom"],["US","United States"],["UM","United States Minor Outlying Islands"],["UY","Uruguay"],["UZ","Uzbekistan"],["VU","Vanuatu"],["VE","Venezuela, Bolivarian Republic of"],["VN","Viet Nam"],["VG","Virgin Islands, British"],["VI","Virgin Islands, U.S."],["WF","Wallis and Futuna"],["EH","Western Sahara"],["YE","Yemen"],["ZM","Zambia"],["ZW","Zimbabwe"],["AX","Åland Islands"]];
const ARCHIVE_COUNTRY_CODE_BY_NAME = new Map(ARCHIVE_COUNTRIES.map(([code, name]) => [norm(name), code]));
const ARCHIVE_SUBDIVISION_FLAG_ALIASES={"AR-BA":"AR-B","AR-CABA":"AR-C","AR-RNE":"AR-R","AZ-BAK":"AZ-BA","HU-01":"HU-BU"};
// Use direct image references for regions where generated CSS selectors were unreliable
// or where an official/de-facto regional emblem is the best documented visual.
// The saved country and sub-region codes remain unchanged.;
const ARCHIVE_SUBDIVISION_FLAG_IMAGE_URLS={
 "US-FL":"https://commons.wikimedia.org/wiki/Special:FilePath/Flag_of_Florida.svg",
 "ES-CT":"https://commons.wikimedia.org/wiki/Special:FilePath/Flag_of_Catalonia.svg",
 "DE-TH":"https://commons.wikimedia.org/wiki/Special:FilePath/Flag_of_Thuringia_%28state%29.svg",
 "AU-VIC":"https://commons.wikimedia.org/wiki/Special:FilePath/Flag_of_Victoria_%28Australia%29.svg",
 "US-OR":"https://commons.wikimedia.org/wiki/Special:FilePath/Flag_of_Oregon.svg",
 "US-MI":"https://commons.wikimedia.org/wiki/Special:FilePath/Flag_of_Michigan.svg",
 "MX-JAL":"https://commons.wikimedia.org/wiki/Special:FilePath/Flag_of_Jalisco.svg",
 "BE-VLI":"https://commons.wikimedia.org/wiki/Special:FilePath/Flag_of_Limburg_%28Belgium%29.svg",
 "US-TN":"https://commons.wikimedia.org/wiki/Special:FilePath/Flag_of_Tennessee.svg",
 // Emilia-Romagna's commonly used de-facto regional flag; the region has no flag regulation.
 "IT-EMR":"https://upload.wikimedia.org/wikipedia/commons/7/77/Flag_of_Emilia-Romagna_%28de_facto%29.svg",
 // Hawke's Bay: original, simplified heraldic flag interpretation based on the black-and-white provincial colours and gold hawk described by Hastings District Council.
 "NZ-HKB":"assets/flags/nz-hkb-gold-hawk.svg",
 // Earlier documented flag design for Mecca; newer province variations are reported but lack a stable direct flag file.
 "SA-02":"https://upload.wikimedia.org/wikipedia/commons/9/92/Flag_of_Mecca.svg",
 // Shanghai's officially recognized city emblem, shown on white (rather than mislabelled as an official flag).
 "CN-SH":"https://english.shanghai.gov.cn/cmsres/38/38634fda91364cdeaa9d6c1cc4e68442/01b2fa883e6f876c2f372fb261c5d86e.jpg",
 // FOTW documents the Antalya provincial flag as white with the Governorate emblem.
 "TR-03":"assets/flags/tr-03-afyonkarahisar-governorate.svg",
 "TR-07":"assets/flags/tr-07-antalya-governorate.svg",
 // FOTW documents the Istanbul provincial flag as white with the Governorate emblem.
 "TR-34":"https://images.seeklogo.com/logo-png/44/1/t-c-istanbul-valiligi-logo-png_seeklogo-449973.png"
};
const ARCHIVE_SUBDIVISION_FLAG_LABEL_OVERRIDES={
 "NZ-HKB":"Hawke's Bay black-and-white flag with gold hawk (stylized regional design)",
 "IT-EMR":"Emilia-Romagna de-facto regional flag",
 "SA-02":"Earlier documented flag of Mecca (city design)",
 "CN-SH":"Shanghai official city emblem (not a permanent city flag)",
 "TR-03":"Afyonkarahisar provincial flag with Governorate emblem",
 "TR-07":"Antalya provincial flag with Governorate emblem",
 "TR-34":"Istanbul Governorate emblem used on its provincial flag"
};
// These saved sub-regions do not have a sufficiently reliable standalone flag or emblem asset.;
const ARCHIVE_SUBDIVISION_FLAGS_UNAVAILABLE=new Set(["MC-MC","QA-ZA","SG-01"]);
function archiveCountryCode(value) {
  const raw = clean(value);
  if (!raw) return '';
  const upper = raw.toUpperCase();
  if (ARCHIVE_COUNTRIES.some(([code]) => code === upper)) return upper;
  return ARCHIVE_COUNTRY_CODE_BY_NAME.get(norm(raw)) || '';
}
function archiveFlagEmoji(value) {
  const code = archiveCountryCode(value);
  if (!/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(...[...code].map(character => 0x1F1E6 + character.charCodeAt(0) - 65));
}
function archiveSubdivisionFlagCode(country, region = '') {
  const parent = archiveCountryCode(country);
  const raw = clean(region).toUpperCase().replace(/\s+/g, '');
  if (!parent || !raw) return '';
  const full = raw.startsWith(parent + '-') ? raw : parent + '-' + raw;
  return ARCHIVE_SUBDIVISION_FLAG_ALIASES[full] || full;
}
function archiveSubdivisionFlagHTML(country, region = '') {
  const code = archiveSubdivisionFlagCode(country, region);
  if (!code || ARCHIVE_SUBDIVISION_FLAGS_UNAVAILABLE.has(code)) return '';
  const label = ARCHIVE_SUBDIVISION_FLAG_LABEL_OVERRIDES[code] || 'Regional flag';
  const image = ARCHIVE_SUBDIVISION_FLAG_IMAGE_URLS[code];
  if (image) {
    return '<span class="subdivision-flag fi subdivision-flag-custom" style="background-image:url(\'' + esc(image) + '\')" role="img" aria-label="' + esc(label) + '" title="' + esc(label) + '" data-subdivision-code="' + esc(code) + '"></span>';
  }
  return '<span class="subdivision-flag fi fi-' + esc(code.toLowerCase()) + '" role="img" aria-label="Regional flag" title="Regional flag" data-subdivision-code="' + esc(code) + '"></span>';
}
function athleteFlagPairHTML(country, region = '') {
  const flag = archiveFlagEmoji(country);
  const detail = [clean(country), clean(region)].filter(Boolean).join(' · ') || 'Nationality not set';
  return '<span class="athlete-flag-pair" title="' + esc(detail) + '" aria-label="' + esc(detail) + '"><span class="country-flag-symbol">' + flag + '</span>' + archiveSubdivisionFlagHTML(country, region) + '</span>';
}

function nationalityFlag(code) {
  const known = { US: "🇺🇸", CA: "🇨🇦", AU: "🇦🇺", NZ: "🇳🇿", GB: "🇬🇧", FR: "🇫🇷", IT: "🇮🇹", ES: "🇪🇸", DE: "🇩🇪", BE: "🇧🇪", NL: "🇳🇱", CH: "🇨🇭", AT: "🇦🇹", JP: "🇯🇵", BR: "🇧🇷", ZA: "🇿🇦", SE: "🇸🇪", FI: "🇫🇮", DK: "🇩🇰", IE: "🇮🇪", PT: "🇵🇹", MX: "🇲🇽", AR: "🇦🇷", SI: "🇸🇮", CZ: "🇨🇿", NO: "🇳🇴", PL: "🇵🇱", HU: "🇭🇺", EE: "🇪🇪", LV: "🇱🇻", LT: "🇱🇹", RU: "🇷🇺", UA: "🇺🇦", HR: "🇭🇷", GR: "🇬🇷", MC: "🇲🇨", CO: "🇨🇴", CL: "🇨🇱", VE: "🇻🇪", PE: "🇵🇪", TH: "🇹🇭", ID: "🇮🇩", MY: "🇲🇾", PH: "🇵🇭", KR: "🇰🇷", CN: "🇨🇳", TR: "🇹🇷" };
  return known[clean(code).toUpperCase()] || "";
}

function brandColor(value) {
  return mcolor(value);
}

function brandImageSource(value) {
  const key = brandKey(value);
  const brand = BRAND[key];
  return brand?.image || (brand?.logo ? `https://cdn.simpleicons.org/${brand.logo}/${(brand.color || MANUFACTURER_PURPLE).slice(1)}` : "");
}

function manufacturerLogoHTML(value, className = "historical-race-selected-brand-logo") {
  const raw = clean(value) || "Unknown Manufacturer";
  const key = brandKey(raw);
  const brand = BRAND[key];
  const image = brandImageSource(raw);
  const fit = brand?.fit === "wide" ? " wide" : brand?.fit === "square" ? " square" : "";
  const monogram = raw.split(/\s+/).map(part => part.replace(/[^a-z0-9]/gi, "")[0] || "").filter(Boolean).slice(0, 3).join("").toUpperCase() || "?";
  return image
    ? `<img class="${className}${fit}" src="${esc(image)}" alt="${esc(raw)} logo" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.hidden=true">`
    : `<span class="${className} historical-race-selected-brand-fallback" role="img" aria-label="${esc(raw)} logo">${esc(monogram)}</span>`;
}

function manufacturerBadge(value) {
  const key = brandKey(value);
  const brand = BRAND[key];
  const label = clean(value) || key || "Unknown Manufacturer";
  const image = brandImageSource(label);
  const isJHL = key === "JHL";
  const logoClass = brand?.fit === "wide" ? "brand-logo-wide" : brand?.fit === "square" ? "brand-logo-square" : "brand-logo";
  return `<span class="brand-badge archive-manufacturer${isJHL ? " brand-badge-jhl" : ""}" style="--brand-color:${mcolor(label)}" title="${esc(label)}">${image ? `<img class="${logoClass}${isJHL ? " brand-logo-wordmark" : ""}${key === "GasGas" ? " brand-logo-gasgas" : ""}" src="${esc(image)}" alt="${esc(label)} logo" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.hidden=true">` : ""}<span class="brand-label">${esc(label)}</span></span>`;
}

function isTeamColorSeries(record) {
  const values = [record?.series, record?.division, record?.riderClass, record?.athleteClass, record?.class].map(value => norm(value)).filter(Boolean);
  return values.some(value => value === "f1" || value === "formula1" || value === "formulaone" || (value.startsWith("f1") && !value.includes("academy")) || value === "motogp" || value.startsWith("motogp"));
}

function historicalTeamBrandConfig(record) {
  const teamName = clean(record?.riderRaceTeam || "");
  if (!teamName) return null;
  const direct = raceTeamBrand(teamName);
  if (direct) return direct;
  const seriesValues = [record?.series, record?.division, record?.riderClass, record?.athleteClass, record?.class].map(value => norm(value));
  const isMotoGP = seriesValues.some(value => value === "motogp" || value.startsWith("motogp"));
  const isF1 = seriesValues.some(value => value === "f1" || value === "formula1" || value === "formulaone" || (value.startsWith("f1") && !value.includes("academy")));
  const teamKey = norm(teamName);
  let canonical = "";
  if (isMotoGP) {
    if (teamKey.includes("gresini")) canonical = "BK8 Gresini Racing MotoGP";
    else if (teamKey.includes("vr46") || teamKey.includes("pertaminaenduro")) canonical = "Pertamina Enduro VR46 Racing Team";
    else if (teamKey.includes("pramac")) canonical = "Prima Pramac Yamaha MotoGP";
    else if (teamKey.includes("trackhouse")) canonical = "Superfile Trackhouse MotoGP Team";
    else if (teamKey.includes("tech3")) canonical = "Red Bull KTM Tech3";
    else if (teamKey.includes("ducati")) canonical = "Ducati Lenovo Team";
    else if (teamKey.includes("aprilia")) canonical = "Aprilia Racing";
    else if (teamKey.includes("yamaha")) canonical = "Monster Energy Yamaha MotoGP";
    else if (teamKey.includes("honda")) canonical = teamKey.includes("lcr") ? "Castrol Honda LCR" : "Honda HRC Castrol";
    else if (teamKey.includes("ktm")) canonical = "Red Bull KTM Factory Racing";
  } else if (isF1) {
    if (teamKey.includes("mercedes")) canonical = "Mercedes AMG Petronas";
    else if (teamKey.includes("redbull") && !teamKey.includes("racingbulls")) canonical = "Red Bull Racing";
    else if (teamKey === "rb" || teamKey.includes("racingbulls")) canonical = "Racing Bulls";
  }
  return canonical ? raceTeamBrand(canonical) : null;
}

function isMotoGPKTMFactoryTeam(record) {
  const values = [record?.series, record?.division, record?.riderClass, record?.athleteClass, record?.class].map(value => norm(value));
  const isMotoGP = values.some(value => value === "motogp" || value.startsWith("motogp"));
  const teamKey = norm(record?.riderRaceTeam || record?.raceTeam || "");
  return isMotoGP && (teamKey.includes("ktmfactory") || (teamKey.includes("redbullktm") && !teamKey.includes("tech3")));
}

function historicalSelectedBrandHTML(record) {
  if (isTeamColorSeries(record) && clean(record?.riderRaceTeam)) {
    if (isMotoGPKTMFactoryTeam(record)) {
      return `<div class="historical-race-selected-brand-logo-wrap">${manufacturerLogoHTML("KTM")}</div>`;
    }
    const teamName = clean(record.riderRaceTeam) || "Unknown Race Team";
    const config = historicalTeamBrandConfig(record) || {};
    const image = config.image || "";
    const fit = config.fit === "square" ? " square" : " wide";
    const fallback = config.fallbackImage || "";
    const logo = image ? `<img class="historical-race-selected-brand-logo${fit}" src="${esc(image)}" ${fallback ? `data-fallback="${esc(fallback)}"` : ""} alt="Race team logo" loading="lazy" referrerpolicy="no-referrer" onerror="if(this.dataset.fallback){this.src=this.dataset.fallback;this.dataset.fallback='';}else{this.onerror=null;this.hidden=true;}">` : "";
    return `<div class="historical-race-selected-brand-logo-wrap historical-race-selected-team-brand">${logo}</div>`;
  }
  return `<div class="historical-race-selected-brand-logo-wrap">${manufacturerLogoHTML(record.manufacturer || "Unknown Manufacturer")}</div>`;
}

function athleteProfileUsesManufacturerColorTeamLogo(athlete) {
  const isTargetSeries = value => {
    const key = norm(value);
    return ["smx", "250", "450", "can", "can250", "can450", "triplecrownseries", "mxgp", "mx2"].includes(key)
      || /^(250|450)(east|west)$/.test(key);
  };
  // The primary series is authoritative: an MXON MXGP-class rider must keep
  // MXON's existing flag/manufacturer treatment rather than inheriting MXGP.
  const primarySeries = clean(athlete?.primarySeries);
  if (primarySeries) return isTargetSeries(primarySeries);
  return [athlete?.class, athlete?.riderClass, athlete?.category].some(isTargetSeries);
}

function athleteProfileBrandBanner(athlete) {
  const seriesRecord = { series: athlete?.primarySeries, division: athlete?.class, class: athlete?.class };
  const isTeamSeries = isTeamColorSeries(seriesRecord);
  const isManufacturerColorTeamLogo = !isTeamSeries && athleteProfileUsesManufacturerColorTeamLogo(athlete);
  const teamName = clean(athlete?.raceTeam);
  let config, logoLabel, bannerCopy = "";
  if (isTeamSeries && teamName) {
    // F1 and MotoGP retain their existing race-team-colour banner treatment.
    logoLabel = "Race team";
    if (isMotoGPKTMFactoryTeam({ series: athlete?.primarySeries || athlete?.class, division: athlete?.primarySeries || athlete?.class, riderRaceTeam: teamName })) {
      const ktm = BRAND.KTM || {};
      const team = raceTeamBrand(teamName) || {};
      config = { ...ktm, color: team.color || ktm.color, image: brandImageSource("KTM"), fit: ktm.fit || "square" };
    } else config = raceTeamBrand(teamName) || { color: "#344054", image: "", fit: "wide" };
  } else if (isManufacturerColorTeamLogo && teamName) {
    // SMX, Triple Crown Series and MXGP use the manufacturer's colour as the
    // banner, but show the saved race-team logo and name in that banner.
    logoLabel = "Race team";
    const manufacturer = clean(athlete?.manufacturer) || "Unknown Manufacturer";
    const manufacturerBrand = BRAND[brandKey(manufacturer)] || {};
    const teamBrand = raceTeamBrand(teamName) || {};
    config = {
      ...manufacturerBrand,
      color: mcolor(manufacturer),
      image: teamBrand.image || "",
      fallbackImage: teamBrand.fallbackImage || "",
      fit: teamBrand.fit || "wide"
    };
    bannerCopy = `<div class="athlete-manufacturer-banner-copy"><span>Race Team</span><strong>${esc(teamName)}</strong></div>`;
  } else {
    logoLabel = "Manufacturer";
    const manufacturer = clean(athlete?.manufacturer) || "Unknown Manufacturer";
    const brand = BRAND[brandKey(manufacturer)] || {};
    config = { ...brand, color: mcolor(manufacturer), image: brandImageSource(manufacturer) };
  }
  const color = config.color || "#6B7280";
  const rgb = color.match(/^#([0-9a-f]{6})$/i)?.[1] || "6B7280";
  const channels = [0, 2, 4].map(index => parseInt(rgb.slice(index, index + 2), 16));
  const brightness = (channels[0] * 299 + channels[1] * 587 + channels[2] * 114) / 1000;
  const ink = config.ink || (brightness > 160 ? "#111318" : "#FFFFFF");
  const logoClass = config.fit === "square" ? "square" : config.fit === "wide" ? "wide" : "standard";
  const image = config.image || "";
  const fallback = config.fallbackImage || "";
  const bannerClass = bannerCopy ? "athlete-manufacturer-team-banner" : "athlete-logo-only-banner";
  const ariaLabel = bannerCopy ? `${logoLabel}: ${teamName}; manufacturer colour banner` : `${logoLabel} logo`;
  // F1/MotoGP and manufacturer-only profiles preserve their prior logo treatment.
  return `<div class="athlete-manufacturer-banner ${bannerClass}" style="--athlete-mfr-color:${esc(color)};--athlete-mfr-ink:${ink}" aria-label="${esc(ariaLabel)}"><div class="athlete-manufacturer-banner-brand">${image ? `<img class="athlete-manufacturer-logo ${logoClass}" src="${esc(image)}" ${fallback ? `data-fallback="${esc(fallback)}"` : ""} alt="${logoLabel} logo" loading="lazy" referrerpolicy="no-referrer" onerror="if(this.dataset.fallback){this.src=this.dataset.fallback;this.dataset.fallback='';}else{this.onerror=null;this.hidden=true;}">` : ""}${bannerCopy}</div></div>`;
}
function isPertaminaVR46Team(value) {
  const key = norm(typeof value === "object" ? (value?.riderRaceTeam || value?.raceTeam || "") : value);
  return key.includes("vr46") || key.includes("pertaminaenduro");
}

function historicalRaceTeamColor(teamName, savedColor = "", fallback = "") {
  if (isPertaminaVR46Team(teamName)) return "#EFFF00";
  // Team-color series keep their scoring-time team color when a saved
  // snapshot exists. The configured team/manufacturer mapping is the fallback.
  if (/^#[0-9a-f]{6}$/i.test(String(savedColor || ""))) return String(savedColor);
  return raceTeamBrand(teamName)?.color || fallback || "#6B7280";
}

function teamColor(record) {
  const manufacturer = clean(record?.manufacturer || "");
  const manufacturerIsKnown = !!brandKey(manufacturer);
  const manufacturerColor = brandColor(manufacturer);
  const savedManufacturerColor = clean(record?.riderManufacturerColorAtScoring || "");
  const savedTeamColor = clean(record?.riderTeamColorAtScoring || "");

  if (isTeamColorSeries(record)) {
    const teamName = clean(record?.riderRaceTeam || "");
    if (teamName) {
      return historicalRaceTeamColor(teamName, savedTeamColor, historicalTeamBrandConfig(record)?.color || manufacturerColor);
    }
    // When a team association has explicitly been removed, use the
    // manufacturer's identity instead of leaving the old team's stripe behind.
    if (manufacturerIsKnown) return manufacturerColor;
    if (/^#[0-9a-f]{6}$/i.test(savedManufacturerColor)) return savedManufacturerColor;
    return manufacturerColor;
  }

  // Manufacturer-color series must follow the corrected manufacturer field.
  // Do not let an old team-color snapshot mask a correction from Yamaha to KTM.
  if (manufacturerIsKnown) return manufacturerColor;
  if (/^#[0-9a-f]{6}$/i.test(savedManufacturerColor)) return savedManufacturerColor;
  if (/^#[0-9a-f]{6}$/i.test(savedTeamColor)) return savedTeamColor;
  return manufacturerColor;
}

function scoreBonusText(record) {
  return asArray(record.bonuses).length ? record.bonuses.map(esc).join(", ") : "—";
}

// Position schedules used by the archive. The 2024–2026 schedule is shared
// by Supercross, Pro Motocross and SMX; SMX 2023 uses that same playoff
// schedule and seeding structure. Earlier Supercross and Pro Motocross
// seasons use their own historical regular-season schedules.
const RACE_POINTS_BY_PLACE = [null, 25, 22, 20, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
const SUPERCROSS_2018_2023_POINTS_BY_PLACE = [null, 26, 23, 21, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
const MOTOCROSS_2023_AND_EARLIER_POINTS_BY_PLACE = [null, 25, 22, 20, 18, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
// Triple Crown Series and MXGP award this same 25–1 schedule separately
// for Moto 1 and Moto 2. It applies independently of the SX/MX historical
// schedules, whose 2024–2026 scoring and earlier rules remain unchanged.
const TRIPLE_CROWN_MXGP_POINTS_BY_PLACE = [null, 25, 22, 20, 18, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
// MXGP qualifying races have awarded championship points since 2023: 10–1 for the top 10.
const MXGP_QUALIFYING_RACE_POINTS_BY_PLACE = [null, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
const MOTOGP_GRAND_PRIX_POINTS_BY_PLACE = [null, 25, 20, 16, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
const MOTOGP_SPRINT_POINTS_BY_PLACE = [null, 12, 9, 7, 6, 5, 4, 3, 2, 1];
const F1_GRAND_PRIX_POINTS_BY_PLACE = [null, 25, 18, 15, 12, 10, 8, 6, 4, 2, 1, ...Array(12).fill(0)];
const F1_2021_SPRINT_POINTS_BY_PLACE = [null, 3, 2, 1, ...Array(18).fill(0)];
const F1_SPRINT_POINTS_BY_PLACE = [null, 8, 7, 6, 5, 4, 3, 2, 1, ...Array(14).fill(0)];

function pointsForPlace(value) {
  const place = Number(value);
  return Number.isInteger(place) && place >= 1 && place < RACE_POINTS_BY_PLACE.length
    ? RACE_POINTS_BY_PLACE[place]
    : null;
}

function pointsScheduleForSeason(yearValue, kind) {
  const year = Number(yearValue || 0);
  // MotoGP and F1 use separate Grand Prix and Sprint schedules. These
  // championships combine both sessions into one season total.
  if (kind === "motogp") return MOTOGP_GRAND_PRIX_POINTS_BY_PLACE;
  if (kind === "motogpSprint") return MOTOGP_SPRINT_POINTS_BY_PLACE;
  if (kind === "f1" && year >= 2010) return F1_GRAND_PRIX_POINTS_BY_PLACE;
  // F1 Sprint points began in 2021 with 3–2–1 for the top three. The 8–1
  // top-eight schedule was introduced in 2022 and applies from that season on.
  if (kind === "f1Sprint" && year === 2021) return F1_2021_SPRINT_POINTS_BY_PLACE;
  if (kind === "f1Sprint" && year >= 2022) return F1_SPRINT_POINTS_BY_PLACE;
  if (kind === "mxgpQualifyingRace" && year >= 2023) return MXGP_QUALIFYING_RACE_POINTS_BY_PLACE;
  if (kind === "tripleCrownSeries" || kind === "mxgp") return TRIPLE_CROWN_MXGP_POINTS_BY_PLACE;
  if (year >= 2024 && year <= 2026) return RACE_POINTS_BY_PLACE;
  // SMX 2023 follows the same playoff scoring, seeding, and multiplier rules
  // as SMX 2024–2026. Its regular-season seed inputs still use the historical
  // 2018–2023 Supercross and 2023-and-earlier Pro Motocross schedules above.
  if (kind === "smx" && year === 2023) return RACE_POINTS_BY_PLACE;
  if (kind === "supercross" && year >= 2018 && year <= 2023) return SUPERCROSS_2018_2023_POINTS_BY_PLACE;
  if (kind === "motocross" && year >= 1900 && year <= 2023) return MOTOCROSS_2023_AND_EARLIER_POINTS_BY_PLACE;
  return null;
}

function pointsForRacePlace(value, year, kind) {
  const place = Number(value);
  const schedule = pointsScheduleForSeason(year, kind);
  return schedule && Number.isInteger(place) && place >= 1 && place < schedule.length
    ? schedule[place]
    : null;
}

// Kept as a named helper for the existing Supercross checks and scoring rules.
function supercrossPointsForPlace(value, year = 2026) {
  return pointsForRacePlace(value, year, "supercross");
}

function pointsRaceKind(value) {
  const record = value && typeof value === "object" ? value : { eventType: value };
  const key = norm(record.eventType);
  const seriesCandidates = [record.series, record.riderClass, record.division].map(norm).filter(Boolean);
  const seriesKey = norm(record.series || record.riderClass || record.division);
  const phaseKey = norm(record.scoringPhase || record.phase);
  const hasMxOnContext = seriesCandidates.some(value => value === "mxon" || value.startsWith("mxon"));
  const isTripleCrownSeries = seriesCandidates.some(value => ["triplecrownseries", "triplecrown", "tcs", "can", "can250", "can450"].includes(value))
    || (!hasMxOnContext && ["triplecrownseries", "triplecrown", "tcs"].includes(key));
  if (isTripleCrownSeries) return "tripleCrownSeries";
  // Event type describes the competition actually scored. A rider's saved
  // riderClass can be stale or can describe their primary world championship
  // even when the result is from an SMX 250/450 Supercross or Motocross round.
  // Resolve these explicit off-road event types before MXGP/MX2 profile tags
  // so valid domestic results are not misclassified as MXGP motos.
  if (key === "supercross" || key.includes("supercross")) return "supercross";
  if (key === "motocross" || key.includes("motocross")) return "motocross";
  const isMxgpSeries = seriesCandidates.some(value => value === "mxgp" || value === "mx2")
    || (!hasMxOnContext && (key === "mxgp" || key === "mx2"));
  if (isMxgpSeries) {
    const qualifyingText = [record.eventType, record.scoringPhase, record.phase].map(norm).join(" ");
    if (/qualifyingrace|qualirace/.test(qualifyingText)) return "mxgpQualifyingRace";
    return "mxgp";
  }
  const motoGPRecord = seriesKey === "motogp" || key.includes("motogp");
  if (motoGPRecord) {
    if (key.includes("sprint") || phaseKey.includes("sprint")) return "motogpSprint";
    return "motogp";
  }
  const f1Series = ["f1", "formula1", "formulaone", "fiaformula1"].includes(seriesKey)
    || (/^(?:f1|formula1|formulaone)(?:grandprix|gp|championship|series)$/.test(seriesKey));
  const f1Event = key === "f1" || key.includes("formula1") || key.includes("formulaone") || (key.includes("f1") && !key.includes("academy"));
  if ((f1Series || f1Event) && !seriesKey.includes("academy") && !key.includes("academy")) {
    // The event type may describe the whole weekend (for example, "F1 Sprint
    // Weekend") rather than the individual classification. The explicit
    // scoring phase is authoritative: only a Sprint phase receives Sprint
    // points; a Grand Prix/Race phase always keeps the 25–1 GP schedule.
    if (phaseKey) return phaseKey.includes("sprint") ? "f1Sprint" : "f1";
    return key.includes("sprint") ? "f1Sprint" : "f1";
  }
  if (["smx", "supermotocross", "smxplayoffs", "supermotocrossplayoffs"].includes(key)) return "smx";
  return "";
}

function isMotoGPPointsKind(kind) {
  return kind === "motogp" || kind === "motogpSprint";
}

function isF1PointsKind(kind) {
  return kind === "f1" || kind === "f1Sprint";
}

function isMotoPointsKind(kind) {
  return kind === "motocross" || kind === "tripleCrownSeries" || kind === "mxgp";
}

function isMxgpPointsKind(kind) {
  return kind === "mxgp" || kind === "mxgpQualifyingRace";
}

function motoPointsOrder(recordOrPhase) {
  const phase = recordOrPhase && typeof recordOrPhase === "object"
    ? (recordOrPhase.scoringPhase || recordOrPhase.phase)
    : recordOrPhase;
  return motocrossMotoOrder(phase);
}

function isSameSplitSessionChampionship(recordKind, selectedKind) {
  return (isMotoGPPointsKind(recordKind) && isMotoGPPointsKind(selectedKind))
    || (isF1PointsKind(recordKind) && isF1PointsKind(selectedKind));
}

function samePointsChampionshipKind(recordKind, selectedKind) {
  return isSameSplitSessionChampionship(recordKind, selectedKind)
    || (isMxgpPointsKind(recordKind) && isMxgpPointsKind(selectedKind))
    || recordKind === selectedKind;
}

function isPointsRaceRecord(record) {
  const year = Number(record?.seasonYear || 0);
  const kind = pointsRaceKind(record);
  if (!pointsScheduleForSeason(year, kind)) return false;
  const phase = norm(record?.scoringPhase || record?.phase);
  if (/(heat|qualifying|practice|lcq|lastchance)/.test(phase) && kind !== "mxgpQualifyingRace") return false;
  if (kind === "mxgpQualifyingRace") return true;
  return !isMotoPointsKind(kind) || motoPointsOrder(record) > 0;
}

function isPointsRaceGroup(group) {
  if (!group || !pointsScheduleForSeason(group.year, pointsRaceKind(group))) return false;
  const kind = pointsRaceKind(group);
  const phase = norm(group.scoringPhase);
  if (/(heat|qualifying|practice|lcq|lastchance)/.test(phase) && kind !== "mxgpQualifyingRace") return false;
  if (kind === "mxgpQualifyingRace") return true;
  return !isMotoPointsKind(kind) || motoPointsOrder(group) > 0;
}

function isSupercrossRaceRecord(record) {
  return isPointsRaceRecord(record) && pointsRaceKind(record) === "supercross";
}

function isSupercrossRaceGroup(group) {
  return isPointsRaceGroup(group) && pointsRaceKind(group) === "supercross";
}

function pointsRaceRiderKey(record) {
  return norm(record?.riderName || record?.athleteName);
}

function supercrossRiderKey(record) {
  // Rider names are present in both current and older score snapshots, while
  // rider IDs were not consistently retained in every historical season.
  return pointsRaceRiderKey(record);
}

function usesCurrentAthleteProfiles(database, year) {
  // The selected database's seasonYear identifies the file being viewed, not
  // the currently active LeagueSave season. Historical season files naturally
  // have seasonYear === the requested year, so comparing those two values
  // incorrectly applies today's athlete coast/class profile to archived
  // championships (for example, a rider who moved from 250 East to 250 West).
  const activeYearCandidates = [
    database?.sourceDiagnostics?.activeYear,
    database?.activeYear,
    state.activeYear
  ];
  const activeYear = activeYearCandidates
    .map(value => Number(value))
    .find(value => Number.isInteger(value) && value >= 2010 && value <= 2099);
  return activeYear !== undefined && Number(year) === activeYear;
}

function parseSupercrossRegionTags(value) {
  const text = clean(value);
  const key = norm(text);
  if (!key) return [];
  const hasEast = /east|eastern/.test(key);
  const hasWest = /west|western/.test(key);
  if ((hasEast && hasWest) || /^(?:both|combined|ew|showdown)$/.test(key) || key.includes("showdown")) {
    return ["east", "west"];
  }
  if (hasEast) return ["east"];
  if (hasWest) return ["west"];
  return [];
}

function supercrossRecordRegions(record) {
  // Event/schedule context describes the round being scored and takes
  // precedence over a rider's default East/West profile classification.
  // This is important for riders whose only 250SX appearances are shared
  // East/West Showdown rounds: those results belong in BOTH championships.
  const eventFields = [
    record?.scheduledDivisionRegion, record?.scheduledRegion,
    record?.scheduledDivision, record?.scheduledSession,
    record?.scheduledEventName, record?.scheduledEventTypeDetail,
    record?.eventTypeDetail, record?.eventTypeName,
    record?.eventName, record?.eventTitle,
    record?.session, record?.sessionName, record?.sessionLabel,
    record?.heatLabel, record?.raceName, record?.event
  ];
  const eventTags = eventFields.map(parseSupercrossRegionTags).filter(tags => tags.length);
  // If any event-level field explicitly marks the round as shared, it must
  // override a single-coast designation inherited from the athlete profile.
  if (eventTags.some(tags => tags.length === 2)) return ["east", "west"];
  if (eventTags.length) return eventTags[0];

  // Result-level regional tags are next most authoritative. They are stored
  // on the score row in some generations of LeagueSave data.
  const explicitFields = [
    record?.divisionRegion, record?.riderDivisionRegion, record?.region,
    record?.riderRegion, record?.seriesRegion, record?.classRegion, record?.coast
  ];
  const explicitTags = explicitFields.map(parseSupercrossRegionTags).filter(tags => tags.length);
  if (explicitTags.some(tags => tags.length === 2)) return ["east", "west"];
  if (explicitTags.length) return explicitTags[0];

  // Class labels provide a fallback when older result rows have no separate
  // event-region field (for example, riderClass = "250 East/West").
  const classFields = [
    record?.division, record?.riderClass, record?.athleteClass,
    record?.class, record?.className, record?.divisionName, record?.riderDivision,
    record?.riderClassName, record?.seriesClass, record?.series
  ];
  const classTags = classFields.map(parseSupercrossRegionTags).filter(tags => tags.length);
  if (classTags.some(tags => tags.length === 2)) return ["east", "west"];
  if (classTags.length) return classTags[0];

  // Athlete profile region is deliberately last: it identifies the rider's
  // normal class but must not narrow a shared East/West round to one coast.
  return parseSupercrossRegionTags(record?.athleteDivisionRegion);
}

function supercrossRegionKey(record) {
  const regions = supercrossRecordRegions(record);
  return regions.length === 1 ? regions[0] : "";
}

function isSupercross250Record(record) {
  if (pointsRaceKind(record) !== "supercross") return false;
  // Saved division/schedule fields describe the scored entry. Enriched
  // riderClass/athleteClass may fall back to the athlete's primary class, so
  // they must not turn a 450 result into a 250 result (or vice versa).
  // The score row's own saved class must win over a schedule lookup. Legacy
  // schedules can resolve an ambiguous/shared event to a different class
  // (often 450), even when the saved result row is a 250 entry. If that
  // scheduled class is checked first, valid 250 points disappear from the
  // regional championship totals. Only consult scheduledDivision when the
  // result itself has no usable class marker.
  const savedClassFields = [
    record?.division,
    record?.savedRiderClass, record?.savedAthleteClass,
    record?.class, record?.className, record?.divisionName,
    record?.riderDivision, record?.riderClassName, record?.seriesClass
  ];
  const explicitCategory = savedClassFields.find(value => /(?:250|450)/.test(norm(value)));
  if (explicitCategory) {
    const key = norm(explicitCategory);
    return key.includes("250") && !key.includes("450");
  }
  const scheduledCategory = [record?.scheduledDivision].find(value => /(?:250|450)/.test(norm(value)));
  if (scheduledCategory) {
    const key = norm(scheduledCategory);
    return key.includes("250") && !key.includes("450");
  }
  // Compatibility fallback for older score rows that never saved a division.
  return [record?.riderClass, record?.athleteClass].some(value => {
    const division = norm(value);
    return division.includes("250") && !division.includes("450");
  });
}

const HISTORICAL_250_SUPERCROSS_REGION_ROUNDS = Object.freeze({
  // Official 2024 250SX regional schedule. The archived LeagueSave schedule
  // contains stale/inconsistent eventTypeDetail coast labels for several
  // rounds (and `region` is only a geographic state code such as US-FL), so
  // the published round assignment is authoritative for this season.
  2024: Object.freeze({
    west: new Set([1, 2, 3, 4, 6, 11, 12, 16]),
    east: new Set([5, 7, 8, 9, 10, 13, 15]),
    shared: new Set([14, 17])
  })
});

function officialHistorical250SupercrossRegions(record) {
  const year = Number(record?.seasonYear || record?.year || 0);
  const schedule = HISTORICAL_250_SUPERCROSS_REGION_ROUNDS[year];
  if (!schedule || pointsRaceKind(record) !== "supercross" || !isSupercross250Record(record)) return [];

  const roundValue = record?.round ?? record?.scheduledRound;
  const roundMatch = String(roundValue ?? "").match(/\d+/);
  const round = roundMatch ? Number(roundMatch[0]) : 0;
  if (!round) return [];
  if (schedule.shared.has(round)) return ["east", "west"];
  if (schedule.east.has(round)) return ["east"];
  if (schedule.west.has(round)) return ["west"];
  return [];
}

function supercrossEventRegions(record) {
  // Explicit region fields saved on the individual score row are class-entry
  // metadata and outrank the schedule. Do not use generic `region` here: in
  // the archive it is commonly a geographic code (US-FL, US-CA), not a coast.
  const savedDivisionRegionFields = [
    record?.divisionRegion, record?.riderDivisionRegion,
    record?.classRegion, record?.coast
  ];
  const savedDivisionRegionTags = savedDivisionRegionFields
    .map(parseSupercrossRegionTags).filter(tags => tags.length);
  if (savedDivisionRegionTags.some(tags => tags.length === 2)) return ["east", "west"];
  if (savedDivisionRegionTags.length) return savedDivisionRegionTags[0];

  // The published 2024 250SX round map overrides scheduled eventTypeDetail
  // and the generic geographic `region` field. Several archived coast labels
  // are stale (for example, Round 8 is marked West in the saved schedule but
  // is an East-only round; Round 14 is marked East but is a shared Showdown).
  // This override is specific to 2024 250 Supercross and does not affect
  // 450SX, Motocross, or SMX playoff results.
  const official2024Regions = officialHistorical250SupercrossRegions(record);
  if (official2024Regions.length) return official2024Regions;

  // These fields describe the event/session being scored. They take
  // precedence over the rider's season assignment, particularly for a
  // Showdown that is shared by both coasts.
  const eventFields = [
    record?.scheduledDivisionRegion, record?.scheduledRegion,
    record?.scheduledDivision, record?.scheduledSession,
    record?.scheduledEventName, record?.scheduledEventTypeDetail,
    record?.eventTypeDetail, record?.eventTypeName,
    record?.eventName, record?.eventTitle,
    record?.session, record?.sessionName, record?.sessionLabel,
    record?.heatLabel, record?.raceName, record?.event
  ];
  const eventTags = eventFields.map(parseSupercrossRegionTags).filter(tags => tags.length);
  if (eventTags.some(tags => tags.length === 2)) return ["east", "west"];
  if (eventTags.length) return eventTags[0];

  const resultFields = [
    record?.divisionRegion, record?.region, record?.riderRegion,
    record?.seriesRegion, record?.classRegion, record?.coast
  ];
  const resultTags = resultFields.map(parseSupercrossRegionTags).filter(tags => tags.length);
  if (resultTags.some(tags => tags.length === 2)) return ["east", "west"];
  if (resultTags.length) return resultTags[0];

  // A saved class label can identify a regional round in older data that has
  // no separate schedule or event-region metadata.
  const savedRiderClass = Object.prototype.hasOwnProperty.call(record || {}, "savedRiderClass")
    ? record.savedRiderClass : record?.riderClass;
  const savedAthleteClass = Object.prototype.hasOwnProperty.call(record || {}, "savedAthleteClass")
    ? record.savedAthleteClass : record?.athleteClass;
  const classFields = [
    record?.division, savedRiderClass, savedAthleteClass,
    record?.class, record?.className, record?.divisionName,
    record?.riderDivision, record?.riderClassName, record?.seriesClass
  ];
  const classTags = classFields.map(parseSupercrossRegionTags).filter(tags => tags.length);
  if (classTags.some(tags => tags.length === 2)) return ["east", "west"];
  if (classTags.length) return classTags[0];
  return [];
}

function hasSupercross250ClassMarker(value) {
  const key = norm(value);
  return key.includes("250") && !key.includes("450");
}

function supercross250ProfileRegion(athlete) {
  if (!athlete || typeof athlete !== "object") return "";

  // Prefer a field explicitly attached to the 250 Supercross classification.
  // A rider can race 450 on the East coast while contesting 250 West, so a
  // generic athlete divisionRegion must never override 250-specific data.
  const explicit250RegionFields = [
    athlete.supercross250Region, athlete.sx250Region,
    athlete.divisionRegion250, athlete.riderDivisionRegion250,
    athlete.classRegions?.["250"], athlete.classRegions?.["250SX"],
    athlete.divisionRegions?.["250"], athlete.seriesRegions?.["250"]
  ];
  for (const value of explicit250RegionFields) {
    const regions = parseSupercrossRegionTags(value);
    if (regions.length === 1) return regions[0];
  }

  const primaryClass = athlete.primarySeries || athlete.class || athlete.riderClass || "";
  const secondaryClasses = asArray(athlete.secondarySeries);
  const classCandidates = [primaryClass, ...secondaryClasses];

  // A coast written directly into a class name is class-specific and safe to
  // use even when the rider's primary class is 450.
  for (const value of classCandidates) {
    if (!hasSupercross250ClassMarker(value)) continue;
    const regions = parseSupercrossRegionTags(value);
    if (regions.length === 1) return regions[0];
  }

  return "";
}

function supercross250ProfileFallbackRegion(athlete) {
  if (!athlete || typeof athlete !== "object") return "";
  const primaryClass = athlete.primarySeries || athlete.class || athlete.riderClass || "";
  // This is only a fallback for 250 riders with no single-coast result row.
  // Result-derived 250 coast assignment always takes precedence.
  if (!hasSupercross250ClassMarker(primaryClass)) return "";
  for (const value of [athlete.riderDivisionRegion, athlete.divisionRegion, athlete.region]) {
    const regions = parseSupercrossRegionTags(value);
    if (regions.length === 1) return regions[0];
  }
  return "";
}

function supercrossRiderPrimaryRegion(record, includeCurrentProfile = true) {
  // Score-row assignment fields are tied to this rider's saved class entry and
  // therefore take precedence over schedule/event coast metadata.
  const riderAssignment = parseSupercrossRegionTags(record?.riderDivisionRegion);
  if (riderAssignment.length === 1) return riderAssignment[0];

  // Only class labels that explicitly identify the 250 category can assign a
  // 250 regional championship. A 450 East/West label must not classify the
  // same rider's separate 250 entry.
  const savedClassFields = [record?.savedRiderClass, record?.savedAthleteClass, record?.primarySeries];
  for (const value of savedClassFields) {
    if (!hasSupercross250ClassMarker(value)) continue;
    const regions = parseSupercrossRegionTags(value);
    if (regions.length === 1) return regions[0];
  }

  if (includeCurrentProfile) {
    const profileRegion = supercross250ProfileRegion({
      primarySeries: record?.athletePrimarySeries || record?.athleteClass || "",
      class: record?.athleteClass || "",
      secondarySeries: record?.athleteSecondarySeries,
      divisionRegion: record?.athleteDivisionRegion,
      riderDivisionRegion: record?.athleteRiderDivisionRegion,
      supercross250Region: record?.athleteSupercross250Region
    });
    if (profileRegion) return profileRegion;
  }
  return "";
}

function buildSupercrossRiderPrimaryRegions(database, year) {
  const regionsByRider = new Map();
  const inferredByRider = new Map();
  const useCurrentProfiles = usesCurrentAthleteProfiles(database, year);
  const profileRegion = athlete => supercross250ProfileRegion(athlete);

  // Current-season athlete records are the strongest source. For historical
  // seasons, use the saved result metadata instead of today's rider profile.
  if (useCurrentProfiles) {
    for (const athlete of asArray(database?.athletes)) {
      const key = norm(athlete?.name || athlete?.riderName);
      const region = profileRegion(athlete);
      if (key && region && !regionsByRider.has(key)) regionsByRider.set(key, region);
    }
  }

  // Some result rows do not carry a rider coast. Infer it from single-coast
  // 250SX appearances, counting each round once. Shared Showdowns are ignored
  // for assignment so they cannot classify one rider into both championships.
  for (const original of asArray(database?.scores)) {
    const record = enrichScore(original, database);
    if (Number(record.seasonYear || database?.seasonYear) !== Number(year)) continue;
    if (!isPointsRaceRecord(record) || !isSupercross250Record(record)) continue;
    const riderKey = pointsRaceRiderKey(record);
    if (!riderKey || regionsByRider.has(riderKey)) continue;

    const directRegion = supercrossRiderPrimaryRegion(record, useCurrentProfiles);
    if (directRegion) {
      regionsByRider.set(riderKey, directRegion);
      continue;
    }
    const eventRegions = supercrossEventRegions(record);
    if (eventRegions.length !== 1) continue;
    if (!inferredByRider.has(riderKey)) inferredByRider.set(riderKey, { east: new Set(), west: new Set(), firstRegion: eventRegions[0] });
    const inferred = inferredByRider.get(riderKey);
    inferred[eventRegions[0]].add(supercrossRoundKey(record));
  }

  for (const [riderKey, inferred] of inferredByRider) {
    if (regionsByRider.has(riderKey)) continue;
    const eastRounds = inferred.east.size;
    const westRounds = inferred.west.size;
    if (eastRounds || westRounds) {
      regionsByRider.set(riderKey, eastRounds === westRounds ? inferred.firstRegion : (eastRounds > westRounds ? "east" : "west"));
    }
  }

  // Only use the profile's generic divisionRegion as a last resort for riders
  // who have no single-coast 250 result. If the rider has a 450 result on the
  // opposite coast, that generic profile region belongs to the 450 entry and
  // is not safe to apply to the 250 championship.
  if (useCurrentProfiles) {
    const fourFiftyRegionsByRider = new Map();
    for (const original of asArray(database?.scores)) {
      const record = enrichScore(original, database);
      if (Number(record.seasonYear || database?.seasonYear) !== Number(year)) continue;
      if (!isPointsRaceRecord(record) || pointsRaceKind(record) !== "supercross" || isSupercross250Record(record)) continue;
      const riderKey = pointsRaceRiderKey(record);
      if (!riderKey) continue;
      const regions = supercrossEventRegions(record);
      if (regions.length !== 1) continue;
      if (!fourFiftyRegionsByRider.has(riderKey)) fourFiftyRegionsByRider.set(riderKey, new Set());
      fourFiftyRegionsByRider.get(riderKey).add(regions[0]);
    }

    for (const athlete of asArray(database?.athletes)) {
      const riderKey = norm(athlete?.name || athlete?.riderName);
      if (!riderKey || regionsByRider.has(riderKey)) continue;
      const fallbackRegion = supercross250ProfileFallbackRegion(athlete);
      if (!fallbackRegion) continue;
      const fourFiftyRegions = fourFiftyRegionsByRider.get(riderKey) || new Set();
      const conflictsWith450 = [...fourFiftyRegions].some(region => region !== fallbackRegion);
      if (!conflictsWith450) regionsByRider.set(riderKey, fallbackRegion);
    }
  }
  return regionsByRider;
}

function supercrossRecordIncludesRegion(record, selectedRegion, riderPrimaryRegion = "", includeCurrentProfile = true) {
  const selected = norm(selectedRegion);
  if (!["east", "west"].includes(selected)) return false;
  const assignedRegion = norm(riderPrimaryRegion) || supercrossRiderPrimaryRegion(record, includeCurrentProfile);
  const eventRegions = supercrossEventRegions(record);

  // Only riders assigned to the selected coast may appear in that table.
  // A shared East/West Showdown contributes to the rider's own coast, not both.
  if (assignedRegion) {
    if (assignedRegion !== selected) return false;
    return !eventRegions.length || eventRegions.length === 2 || eventRegions.includes(selected);
  }

  // With no rider assignment, ordinary East-only/West-only rounds can still
  // establish a coast. A Showdown alone is ambiguous and must not duplicate a
  // rider into both standings.
  return eventRegions.length === 1 && eventRegions[0] === selected;
}

function supercrossRoundKey(record) {
  if (clean(record?.round)) return `round:${clean(record.round)}`;
  if (clean(record?.scheduledEventId)) return `event:${clean(record.scheduledEventId)}`;
  return `event:${norm(record?.event)}|date:${clean(record?.eventDate)}`;
}

function motocrossMotoOrder(value) {
  const phase = norm(value);
  if (/^(moto|race)1(?:overall|result|results)?$/.test(phase)) return 1;
  if (/^(moto|race)2(?:overall|result|results)?$/.test(phase)) return 2;
  return 0;
}

function pointsRaceSessionKey(record, kind) {
  const resolvedKind = kind || pointsRaceKind(record);
  const roundKey = `${supercrossRoundKey(record)}|type:${resolvedKind}`;
  // Motocross, Triple Crown Series and MXGP award the schedule separately
  // for Moto 1 and Moto 2. Canonicalize the session so aliases such as Race 1
  // and Moto 1 cannot accidentally count twice.
  if (isMotoPointsKind(resolvedKind)) return `${roundKey}|moto:${motoPointsOrder(record) || "unspecified"}`;
  // MotoGP and F1 have two separately scored sessions in a weekend. Keep
  // Sprint and Grand Prix as distinct contributions so neither overwrites the other.
  if (isSameSplitSessionChampionship(resolvedKind, resolvedKind)) {
    return `${roundKey}|session:${resolvedKind === "motogpSprint" || resolvedKind === "f1Sprint" ? "sprint" : "grandprix"}`;
  }
  return roundKey;
}

function bonusEntryText(value) {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (!value || typeof value !== "object") return "";
  return [value.key, value.type, value.label, value.name, value.title, value.description, value.bonus, value.bonusKey, value.bonusLabel, value.bonusName]
    .filter(item => item !== undefined && item !== null).join(" ");
}

function recordHasFastestLapBonus(record) {
  const directFlags = ["fastestLap", "fastLap", "fastestLapAwarded", "fastestLapWinner", "hasFastestLap", "isFastestLap", "fastestLapFlag", "fastestLapAtScoring", "riderFastestLapAtScoring"];
  if (directFlags.some(field => record?.[field] === true)) return true;
  const directLabels = [record?.fastestLap, record?.fastestLapBonus, record?.bonusKey, record?.bonusLabel, record?.bonusName];
  if (directLabels.some(value => /fast(?:est)?\s*lap/i.test(bonusEntryText(value)))) return true;
  const bonuses = Array.isArray(record?.bonuses) ? record.bonuses : (record?.bonuses == null ? [] : [record.bonuses]);
  return bonuses.some(value => /fast(?:est)?\s*lap/i.test(bonusEntryText(value)));
}

function is2021BelgianGrandPrix(record) {
  if (Number(record?.seasonYear || 0) !== 2021) return false;
  const eventText = [record?.event, record?.eventName, record?.eventTitle, record?.grandPrix, record?.location, record?.venue]
    .filter(Boolean).join(" ");
  const eventKey = norm(eventText);
  if (eventKey.includes("belgium") || eventKey.includes("belgian") || eventKey.includes("spafrancorchamps")) return true;
  // In the 2021 F1 calendar, Round 12 was the Belgian Grand Prix. The round
  // fallback covers older score snapshots with no stored event name.
  return Number(record?.round || 0) === 12;
}

function pointsRacePointsForRecord(record, kind = pointsRaceKind(record)) {
  const year = Number(record?.seasonYear || 0);
  const basePoints = pointsForRacePlace(record?.place, year, kind);
  if (basePoints === null) return null;
  if (kind === "f1") {
    const belgianHalfPoints = is2021BelgianGrandPrix(record);
    let points = belgianHalfPoints ? basePoints / 2 : basePoints;
    const place = Number(record?.place);
    if (!belgianHalfPoints && year >= 2019 && year <= 2024 && place >= 1 && place <= 10 && recordHasFastestLapBonus(record)) {
      points += 1;
    }
    return points;
  }
  if (kind !== "smx") return basePoints;
  const round = Number(record?.round || 0);
  if (round === 30) return basePoints * 2;
  if (round === 31) return basePoints * 3;
  return basePoints;
}

function mxgpRecordIsThroughSelectedSession(record, selectedGroup, recordKind, selectedKind) {
  if (!isMxgpPointsKind(recordKind) || !isMxgpPointsKind(selectedKind)) return false;
  const sameRound = supercrossRoundKey(record) === supercrossRoundKey(selectedGroup);
  if (!sameRound) return false;
  // The qualifying race is the first scoring session of an MXGP weekend.
  // It contributes to either Sunday moto, but Sunday motos never count when
  // the selected session is Saturday's qualifying race.
  if (selectedKind === "mxgpQualifyingRace") {
    return recordKind === "mxgpQualifyingRace"
      && pointsRaceSessionKey(record, recordKind) === pointsRaceSessionKey(selectedGroup, selectedKind);
  }
  if (recordKind === "mxgpQualifyingRace") return true;
  const recordMoto = motoPointsOrder(record);
  const selectedMoto = motoPointsOrder(selectedGroup);
  return !!recordMoto && !!selectedMoto && recordMoto <= selectedMoto;
}

function pointsRaceRecordIsThroughSelectedSession(record, selectedGroup, selectedKind) {
  const recordRound = Number(record?.round);
  const selectedRound = Number(selectedGroup?.round);
  const recordKind = pointsRaceKind(record);
  if (Number.isFinite(recordRound) && recordRound > 0 && Number.isFinite(selectedRound) && selectedRound > 0) {
    if (recordRound < selectedRound) return true;
    if (recordRound > selectedRound) return false;
    // MXGP qualifying races precede Moto 1 and Moto 2 in the same round.
    if (isMxgpPointsKind(recordKind) && isMxgpPointsKind(selectedKind)) {
      return mxgpRecordIsThroughSelectedSession(record, selectedGroup, recordKind, selectedKind);
    }
    // A same-numbered current session belongs only to the selected event type;
    // earlier numbered sessions from any SMX discipline remain in the season total.
    if (isSameSplitSessionChampionship(recordKind, selectedKind)) {
      const baseKind = selectedKind === "motogp" || selectedKind === "motogpSprint" ? "motogp" : "f1";
      const sprintKind = `${baseKind}Sprint`;
      if (selectedKind === baseKind) {
        return recordKind === sprintKind || pointsRaceSessionKey(record, recordKind) === pointsRaceSessionKey(selectedGroup, selectedKind);
      }
      return recordKind === sprintKind && pointsRaceSessionKey(record, recordKind) === pointsRaceSessionKey(selectedGroup, selectedKind);
    }
    if (recordKind !== selectedKind) return false;
    if (isMotoPointsKind(selectedKind)) {
      const recordMoto = motoPointsOrder(record);
      const selectedMoto = motoPointsOrder(selectedGroup);
      if (recordMoto && selectedMoto) {
        return supercrossRoundKey(record) === supercrossRoundKey(selectedGroup) && recordMoto <= selectedMoto;
      }
      return false;
    }
    return pointsRaceSessionKey(record, recordKind) === pointsRaceSessionKey(selectedGroup, selectedKind);
  }

  const recordDate = Date.parse(record?.eventDate || "") || 0;
  const selectedDate = Date.parse(selectedGroup?.eventDate || "") || 0;
  if (recordDate && selectedDate) {
    if (recordDate < selectedDate) return true;
    if (recordDate > selectedDate) return false;
    if (isMxgpPointsKind(recordKind) && isMxgpPointsKind(selectedKind)) {
      return mxgpRecordIsThroughSelectedSession(record, selectedGroup, recordKind, selectedKind);
    }
    if (isSameSplitSessionChampionship(recordKind, selectedKind)) {
      const baseKind = selectedKind === "motogp" || selectedKind === "motogpSprint" ? "motogp" : "f1";
      const sprintKind = `${baseKind}Sprint`;
      if (selectedKind === baseKind) {
        return recordKind === sprintKind || pointsRaceSessionKey(record, recordKind) === pointsRaceSessionKey(selectedGroup, selectedKind);
      }
      return recordKind === sprintKind && pointsRaceSessionKey(record, recordKind) === pointsRaceSessionKey(selectedGroup, selectedKind);
    }
    if (recordKind !== selectedKind) return false;
    if (isMotoPointsKind(selectedKind)) {
      const recordMoto = motoPointsOrder(record);
      const selectedMoto = motoPointsOrder(selectedGroup);
      if (recordMoto && selectedMoto) {
        return supercrossRoundKey(record) === supercrossRoundKey(selectedGroup) && recordMoto <= selectedMoto;
      }
      return false;
    }
  }
  if (isMxgpPointsKind(recordKind) && isMxgpPointsKind(selectedKind)) {
    return mxgpRecordIsThroughSelectedSession(record, selectedGroup, recordKind, selectedKind);
  }
  if (recordKind === selectedKind && isMotoPointsKind(selectedKind)) {
    const recordMoto = motoPointsOrder(record);
    const selectedMoto = motoPointsOrder(selectedGroup);
    return !!recordMoto && !!selectedMoto
      && supercrossRoundKey(record) === supercrossRoundKey(selectedGroup)
      && recordMoto <= selectedMoto;
  }
  if (isSameSplitSessionChampionship(recordKind, selectedKind)) {
    const baseKind = selectedKind === "motogp" || selectedKind === "motogpSprint" ? "motogp" : "f1";
    const sprintKind = `${baseKind}Sprint`;
    if (selectedKind === baseKind && recordKind === sprintKind) {
      return supercrossRoundKey(record) === supercrossRoundKey(selectedGroup);
    }
    return recordKind === selectedKind
      && pointsRaceSessionKey(record, recordKind) === pointsRaceSessionKey(selectedGroup, selectedKind);
  }
  return recordKind === selectedKind
    && pointsRaceSessionKey(record, recordKind) === pointsRaceSessionKey(selectedGroup, selectedKind);
}

const SMX_SEED_POINTS_BY_RANK = [null, 25, 22, 20, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2];

function buildSmxSeedPoints(database, selectedGroup) {
  const seasonYear = Number(selectedGroup?.year);
  const selectedDivision = norm(selectedGroup?.division);
  const selectedSeries = norm(selectedGroup?.series);
  const regularSeasonResults = new Map();

  // Supercross and Pro Motocross are separate championships: SX points do
  // not carry into MX standings. For SMX seeding only, combine both completed
  // regular-season point totals, ranking the 250 and 450 classes separately.
  for (const original of databaseScoresForYearDivision(database, seasonYear, selectedDivision)) {
    const record = enrichScore(original, database);
    if (!isPointsRaceRecord(record)) continue;
    const recordKind = pointsRaceKind(record.eventType);
    if (recordKind !== "supercross" && recordKind !== "motocross") continue;
    if (Number(record.seasonYear || database.seasonYear) !== seasonYear) continue;
    if (norm(record.division || record.riderClass) !== selectedDivision) continue;
    if (selectedSeries && norm(record.series) && norm(record.series) !== selectedSeries) continue;

    const riderKey = pointsRaceRiderKey(record);
    const points = pointsRacePointsForRecord(record, recordKind);
    if (!riderKey || points === null) continue;

    // Event type is part of the session key, so a Supercross round and a
    // Motocross moto can never overwrite or collapse into one another.
    const resultKey = `${riderKey}|${pointsRaceSessionKey(record, recordKind)}`;
    const previous = regularSeasonResults.get(resultKey);
    const place = Number(record.place);
    // Duplicate saved rows for one rider/session contribute only once.
    if (previous === undefined || points > previous.points) {
      regularSeasonResults.set(resultKey, { points, place });
    }
  }

  const standings = new Map();
  for (const [resultKey, result] of regularSeasonResults) {
    const riderKey = resultKey.slice(0, resultKey.indexOf("|"));
    if (!standings.has(riderKey)) standings.set(riderKey, { points: 0, finishes: Array(23).fill(0) });
    const standing = standings.get(riderKey);
    standing.points += result.points;
    if (Number.isInteger(result.place) && result.place >= 1 && result.place <= 22) {
      standing.finishes[result.place] += 1;
    }
  }

  const ranked = [...standings.entries()].sort((a, b) => {
    if (a[1].points !== b[1].points) return b[1].points - a[1].points;
    for (let place = 1; place <= 22; place++) {
      if (a[1].finishes[place] !== b[1].finishes[place]) {
        return b[1].finishes[place] - a[1].finishes[place];
      }
    }
    return a[0].localeCompare(b[0]);
  });

  return new Map(ranked.slice(0, 20).map(([riderKey], index) => [
    riderKey,
    SMX_SEED_POINTS_BY_RANK[index + 1]
  ]));
}

function buildRaceChampionshipTotals(database, selectedGroup) {
  if (!isPointsRaceGroup(selectedGroup)) return null;
  const kind = pointsRaceKind(selectedGroup);
  const selectedDivision = norm(selectedGroup.division);
  const selectedSeries = norm(selectedGroup.series);
  // Coast assignment is a 250 Supercross-only rule. 450 riders race one
  // championship across every SX round, even when the event metadata itself
  // carries an East or West label. Build regional filters only from 250 rows.
  const selectedRegionsByRider = kind === "supercross" ? new Map(asArray(selectedGroup.records)
    .filter(isSupercross250Record)
    .map(record => [pointsRaceRiderKey(record), supercrossRegionKey(record)])
    .filter(([riderKey]) => riderKey)) : new Map();
  const resultsByRiderAndSession = new Map();
  // SMX is a fresh championship: begin with seed points based on combined
  // Supercross + Pro Motocross regular-season standings, then add only SMX
  // playoff round points. Neither regular-season series carries its raw total.
  const totals = kind === "smx" ? buildSmxSeedPoints(database, selectedGroup) : new Map();

  for (const original of databaseScoresForYearDivision(database, selectedGroup.year, selectedDivision)) {
    const record = enrichScore(original, database);
    if (!isPointsRaceRecord(record)) continue;
    if (Number(record.seasonYear || database.seasonYear) !== Number(selectedGroup.year)) continue;
    if (norm(record.division || record.riderClass) !== selectedDivision) continue;
    if (selectedSeries && norm(record.series) && norm(record.series) !== selectedSeries) continue;

    const recordKind = pointsRaceKind(record);
    // Supercross, Pro Motocross and SMX are separate championship segments.
    // MotoGP keeps one season championship with Sprint and Sunday GP sessions.
    // Motocross accumulates both motos independently of SX; SMX starts from
    // combined SX + MX seeds and then adds playoff rounds only.
    if (!samePointsChampionshipKind(recordKind, kind)) continue;

    const riderKey = pointsRaceRiderKey(record);
    if (kind === "supercross" && isSupercross250Record(record) && selectedRegionsByRider.has(riderKey)) {
      const selectedRegion = selectedRegionsByRider.get(riderKey);
      if (selectedRegion && supercrossRegionKey(record) !== selectedRegion) continue;
    }
    if (!pointsRaceRecordIsThroughSelectedSession(record, selectedGroup, kind)) continue;

    const points = pointsRacePointsForRecord(record, recordKind);
    if (!riderKey || points === null) continue;
    const resultKey = `${riderKey}|${pointsRaceSessionKey(record, recordKind)}`;
    const previous = resultsByRiderAndSession.get(resultKey);
    // Guard against duplicate saved rows for the same rider and scoring
    // session; each moto/round contributes once using its best valid result.
    if (previous === undefined || points > previous) resultsByRiderAndSession.set(resultKey, points);
  }

  for (const [resultKey, points] of resultsByRiderAndSession) {
    const riderKey = resultKey.slice(0, resultKey.indexOf("|"));
    totals.set(riderKey, (totals.get(riderKey) || 0) + points);
  }
  return totals;
}

function buildSupercrossChampionshipTotals(database, selectedGroup) {
  return isSupercrossRaceGroup(selectedGroup) ? buildRaceChampionshipTotals(database, selectedGroup) : null;
}

// The 250 East and 250 West championships share East/West Showdown rounds.
// Showdown points count toward the rider's assigned coast, while the rider is
// displayed in exactly one regional championship.
function buildSupercrossRegionalChampionshipTotals(database, year, selectedRegion) {
  const region = norm(selectedRegion);
  if (!database || !["east", "west"].includes(region)) return new Map();
  const riderRegions = buildSupercrossRiderPrimaryRegions(database, year);
  const useCurrentProfiles = usesCurrentAthleteProfiles(database, year);
  const resultsByRiderAndSession = new Map();
  for (const original of asArray(database.scores)) {
    const record = enrichScore(original, database);
    if (Number(record.seasonYear || database.seasonYear) !== Number(year)) continue;
    if (!isPointsRaceRecord(record) || !isSupercross250Record(record)) continue;
    const riderKey = pointsRaceRiderKey(record);
    if (!riderKey || !supercrossRecordIncludesRegion(record, region, riderRegions.get(riderKey), useCurrentProfiles)) continue;

    const points = pointsRacePointsForRecord(record, "supercross");
    if (!riderKey || points === null) continue;
    const resultKey = `${riderKey}|${pointsRaceSessionKey(record, "supercross")}`;
    const previous = resultsByRiderAndSession.get(resultKey);
    if (previous === undefined || points > previous) resultsByRiderAndSession.set(resultKey, points);
  }

  const totals = new Map();
  for (const [resultKey, points] of resultsByRiderAndSession) {
    const riderKey = resultKey.slice(0, resultKey.indexOf("|"));
    totals.set(riderKey, (totals.get(riderKey) || 0) + points);
  }
  return totals;
}

// Championship tie-breaks follow SMX Rule Book 1.9.7. Supercross counts
// Main Event and Triple Crown Overall finishes; Motocross counts each moto;
// SMX counts only SMX Finals overall finishes (not the regular-season seed).
function isDisqualifiedPointsRaceResult(record) {
  const disqualifiedFlags = [
    "disqualified", "isDisqualified", "disqualifiedAtScoring",
    "riderDisqualifiedAtScoring", "raceDisqualified", "isDQ", "dq", "dsq"
  ];
  if (disqualifiedFlags.some(field => record?.[field] === true || norm(record?.[field]) === "true")) return true;
  const statusFields = [
    "status", "resultStatus", "finishStatus", "riderStatus", "raceStatus",
    "classificationStatus", "statusAtScoring", "finishStatusAtScoring",
    "resultStatusAtScoring", "penaltyStatus", "disqualification", "disqualificationStatus"
  ];
  return statusFields.some(field => /(?:^|[^a-z])(?:dq|dsq|disqualified|disqualification)(?:$|[^a-z])/i.test(clean(record?.[field])));
}

function compareChampionshipResultChronology(a, b) {
  const aDate = Date.parse(a?.eventDate || "") || 0;
  const bDate = Date.parse(b?.eventDate || "") || 0;
  if (aDate !== bDate) return aDate - bDate;
  const aRound = Number(a?.round || 0);
  const bRound = Number(b?.round || 0);
  if (aRound !== bRound) return aRound - bRound;
  const aMoto = motoPointsOrder(a);
  const bMoto = motoPointsOrder(b);
  if (aMoto !== bMoto) return aMoto - bMoto;
  const aRecorded = Date.parse(a?.recordedAt || "") || 0;
  const bRecorded = Date.parse(b?.recordedAt || "") || 0;
  if (aRecorded !== bRecorded) return aRecorded - bRecorded;
  return norm(a?.event).localeCompare(norm(b?.event));
}

function championshipTieBreakStatsFromResults(resultsByRiderAndSession) {
  const results = [...resultsByRiderAndSession.values()];
  let latestSessionKey = "";
  let latestRecord = null;
  for (const result of results) {
    if (!latestRecord || compareChampionshipResultChronology(result.record, latestRecord) > 0) {
      latestRecord = result.record;
      latestSessionKey = result.sessionKey;
    }
  }

  const statsByRider = new Map();
  for (const result of results) {
    const stats = statsByRider.get(result.riderKey) || {
      finishes: Array(101).fill(0),
      lastRacePlace: null
    };
    if (Number.isInteger(result.place) && result.place > 0 && result.place < stats.finishes.length) {
      stats.finishes[result.place] += 1;
      if (result.sessionKey === latestSessionKey
        && (stats.lastRacePlace === null || result.place < stats.lastRacePlace)) {
        stats.lastRacePlace = result.place;
      }
    }
    statsByRider.set(result.riderKey, stats);
  }
  return statsByRider;
}

function buildRaceChampionshipTieBreakers(database, selectedGroup) {
  if (!isPointsRaceGroup(selectedGroup)) return null;
  const kind = pointsRaceKind(selectedGroup);
  if (!['supercross', 'motocross', 'smx'].includes(kind)) return null;
  const selectedDivision = norm(selectedGroup.division);
  const selectedSeries = norm(selectedGroup.series);
  const selectedRegionsByRider = kind === "supercross" ? new Map(asArray(selectedGroup.records)
    .filter(isSupercross250Record)
    .map(record => [pointsRaceRiderKey(record), supercrossRegionKey(record)])
    .filter(([riderKey]) => riderKey)) : new Map();
  const resultsByRiderAndSession = new Map();

  for (const original of databaseScoresForYearDivision(database, selectedGroup.year, selectedDivision)) {
    const record = enrichScore(original, database);
    if (!isPointsRaceRecord(record)) continue;
    if (Number(record.seasonYear || database.seasonYear) !== Number(selectedGroup.year)) continue;
    if (norm(record.division || record.riderClass) !== selectedDivision) continue;
    if (selectedSeries && norm(record.series) && norm(record.series) !== selectedSeries) continue;
    const recordKind = pointsRaceKind(record);
    if (!samePointsChampionshipKind(recordKind, kind)) continue;
    const riderKey = pointsRaceRiderKey(record);
    if (!riderKey) continue;
    if (kind === "supercross" && isSupercross250Record(record) && selectedRegionsByRider.has(riderKey)) {
      const selectedRegion = selectedRegionsByRider.get(riderKey);
      if (selectedRegion && supercrossRegionKey(record) !== selectedRegion) continue;
    }
    if (!pointsRaceRecordIsThroughSelectedSession(record, selectedGroup, kind)) continue;
    if (isDisqualifiedPointsRaceResult(record)) continue;

    const points = pointsRacePointsForRecord(record, recordKind);
    const place = Number(record.place);
    if (points === null || !Number.isInteger(place) || place < 1 || place > 100) continue;
    const sessionKey = pointsRaceSessionKey(record, recordKind);
    const resultKey = `${riderKey}|${sessionKey}`;
    const previous = resultsByRiderAndSession.get(resultKey);
    if (previous === undefined || points > previous.points || (points === previous.points && place < previous.place)) {
      resultsByRiderAndSession.set(resultKey, { riderKey, sessionKey, record, points, place });
    }
  }
  return championshipTieBreakStatsFromResults(resultsByRiderAndSession);
}

function buildSupercrossRegionalChampionshipTieBreakers(database, year, selectedRegion) {
  const region = norm(selectedRegion);
  if (!database || !["east", "west"].includes(region)) return new Map();
  const riderRegions = buildSupercrossRiderPrimaryRegions(database, year);
  const useCurrentProfiles = usesCurrentAthleteProfiles(database, year);
  const resultsByRiderAndSession = new Map();
  for (const original of asArray(database.scores)) {
    const record = enrichScore(original, database);
    if (Number(record.seasonYear || database.seasonYear) !== Number(year)) continue;
    if (!isPointsRaceRecord(record) || !isSupercross250Record(record)) continue;
    const riderKey = pointsRaceRiderKey(record);
    if (!riderKey || !supercrossRecordIncludesRegion(record, region, riderRegions.get(riderKey), useCurrentProfiles)) continue;
    if (isDisqualifiedPointsRaceResult(record)) continue;
    const points = pointsRacePointsForRecord(record, "supercross");
    const place = Number(record.place);
    if (points === null || !Number.isInteger(place) || place < 1 || place > 100) continue;
    const sessionKey = pointsRaceSessionKey(record, "supercross");
    const resultKey = `${riderKey}|${sessionKey}`;
    const previous = resultsByRiderAndSession.get(resultKey);
    if (previous === undefined || points > previous.points || (points === previous.points && place < previous.place)) {
      resultsByRiderAndSession.set(resultKey, { riderKey, sessionKey, record, points, place });
    }
  }
  return championshipTieBreakStatsFromResults(resultsByRiderAndSession);
}

function compareChampionshipTieBreakStats(aStats, bStats) {
  const aFinishes = aStats?.finishes || [];
  const bFinishes = bStats?.finishes || [];
  // The rules say first places, then second places, third places, and so on.
  for (let place = 1; place < 100; place++) {
    const aCount = Number(aFinishes[place] || 0);
    const bCount = Number(bFinishes[place] || 0);
    if (aCount !== bCount) return bCount - aCount;
  }
  // If all finish counts match, the better result in the championship's last
  // scoring race/session wins. No result in that final session ranks last.
  const aLast = Number.isInteger(aStats?.lastRacePlace) ? aStats.lastRacePlace : Number.MAX_SAFE_INTEGER;
  const bLast = Number.isInteger(bStats?.lastRacePlace) ? bStats.lastRacePlace : Number.MAX_SAFE_INTEGER;
  if (aLast !== bLast) return aLast < bLast ? -1 : 1;
  return 0;
}

function sortChampionshipStandingRows(rows, tieBreakers = null) {
  const sorted = asArray(rows).slice().sort((a, b) => {
    const aPoints = Number(a.points) || 0;
    const bPoints = Number(b.points) || 0;
    if (aPoints !== bPoints) return bPoints - aPoints;
    if (tieBreakers instanceof Map) {
      const tieBreak = compareChampionshipTieBreakStats(tieBreakers.get(a.key), tieBreakers.get(b.key));
      if (tieBreak) return tieBreak;
    }
    return String(a.key || "").localeCompare(String(b.key || ""));
  });
  let currentPlace = 0;
  let previous = null;
  return sorted.map((row, index) => {
    const sameOfficialRank = tieBreakers instanceof Map && previous
      && Number(previous.points || 0) === Number(row.points || 0)
      && compareChampionshipTieBreakStats(tieBreakers.get(previous.key), tieBreakers.get(row.key)) === 0;
    if (!sameOfficialRank) currentPlace = index + 1;
    previous = row;
    return { ...row, place: currentPlace };
  });
}

function sortChampionshipResults(records, sortMode = "race", championshipTotals = null) {
  const mode = sortMode === "championship" ? "championship" : "race";
  return asArray(records).map((record, index) => ({ record, index })).sort((a, b) => {
    const aPlace = Number(a.record?.place);
    const bPlace = Number(b.record?.place);
    const safeAPlace = Number.isFinite(aPlace) && aPlace > 0 ? aPlace : Number.MAX_SAFE_INTEGER;
    const safeBPlace = Number.isFinite(bPlace) && bPlace > 0 ? bPlace : Number.MAX_SAFE_INTEGER;
    if (mode === "championship") {
      const aPoints = championshipTotals instanceof Map ? Number(championshipTotals.get(pointsRaceRiderKey(a.record)) || 0) : 0;
      const bPoints = championshipTotals instanceof Map ? Number(championshipTotals.get(pointsRaceRiderKey(b.record)) || 0) : 0;
      if (aPoints !== bPoints) return bPoints - aPoints;
    }
    if (safeAPlace !== safeBPlace) return safeAPlace - safeBPlace;
    return a.index - b.index;
  }).map(item => item.record);
}

function sortSupercrossResults(records, sortMode = "race", supercrossTotals = null) {
  return sortChampionshipResults(records, sortMode, supercrossTotals);
}

function raceResultTable(records, selectedAthlete = null, sourceYear = "", championshipTotals = null, scoringKind = "") {
  const rows = records.map(record => {
    const selected = selectedAthlete && ((selectedAthlete.id && String(record.riderId || "") === String(selectedAthlete.id)) || norm(record.riderName) === norm(selectedAthlete.name));
    const nameButton = `<button type="button" class="archive-athlete-link" data-open-athlete="${esc(record.riderId || "")}" data-open-athlete-name="${esc(record.riderName)}" data-open-athlete-class="${esc(record.division || record.riderClass || "")}" data-open-athlete-year="${esc(sourceYear || record.seasonYear || "")}">${numberPlate(record)}<span>${esc(record.riderName || "Unknown athlete")}</span></button>`;
    const pointsCell = championshipTotals instanceof Map
      ? `<td class="archive-supercross-points-cell">${pointsRacePointsForRecord(record, scoringKind) ?? "—"}</td><td class="archive-supercross-points-cell archive-supercross-championship-points">${championshipTotals.get(pointsRaceRiderKey(record)) ?? 0}</td>`
      : "";
    return `<tr class="${selected ? "is-selected-athlete" : ""}"${selected ? ' aria-current="true"' : ""}>
      <td>${esc(ordinalPlace(record.place))}</td>
      ${pointsCell}
      <td class="historical-race-color-cell"><span class="archive-team-stripe" style="--historic-team-color:${esc(teamColor(record))}" title="Manufacturer or scoring-time team color"></span></td>
      <td><div class="archive-race-athlete">${nameButton}</div></td>
      <td>${manufacturerBadge(record.manufacturer)}</td>
      <td>${esc(record.riderRaceTeam || "—")}</td>
      <td>${scoreBonusText(record)}</td>
    </tr>`;
  }).join("");
  const pointsHeaders = championshipTotals instanceof Map ? "<th>Points Scored</th><th>Championship Points</th>" : "";
  return `<table><thead><tr><th>Position</th>${pointsHeaders}<th></th><th>Athlete</th><th>Manufacturer</th><th>Race Team</th><th>Bonuses</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function championshipSeriesLabel(record) {
  const series = clean(record.series || record.riderClass || record.division || "Other");
  const kind = pointsRaceKind(record);
  if (kind === "motogp" || kind === "motogpSprint") return "MotoGP";
  if (kind === "f1" || kind === "f1Sprint") return "F1";
  if (kind === "mxgp" || kind === "mxgpQualifyingRace") return "MXGP";
  if (kind === "tripleCrownSeries") return "Triple Crown Series";
  // LeagueSave stores Supercross, Pro Motocross and SMX playoff results
  // under the shared SMX series. Expose them as separate championship choices
  // so each class can be viewed independently in the Championships filters.
  if (kind === "supercross") return "Supercross";
  if (kind === "motocross") return "Motocross";
  if (kind === "smx") return "SMX";
  return series;
}

function championshipDivisionLabel(record) {
  const division = clean(record.division || record.riderClass || record.series || "Overall");
  if (isSupercross250Record(record)) {
    const regions = supercrossRecordRegions(record);
    if (regions.length === 1) return `250 ${regions[0] === "east" ? "East" : "West"}`;
  }
  return division;
}

function championshipDivisionLabels(record) {
  if (isSupercross250Record(record)) {
    const regions = supercrossRecordRegions(record);
    if (regions.length) return regions.map(region => `250 ${region === "east" ? "East" : "West"}`);
  }
  return [championshipDivisionLabel(record)];
}

function renderChampionshipFilters() {
  if (!state.database) return;
  const season = Number($("championshipSeason").value || state.selectedYear);
  const valid = state.groups.flatMap(group => group.records)
    .filter(record => isPointsRaceRecord(record) && Number(record.seasonYear || state.database.seasonYear) === season);
  const series = [...new Set(valid.map(championshipSeriesLabel))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  const selectedSeries = $("championshipSeries").value;
  fillSelect($("championshipSeries"), series.map(value => ({ value, label: value })), "All series", selectedSeries);
  const selected = $("championshipSeries").value;
  let divisions = [...new Set(valid
    .filter(record => !selected || norm(championshipSeriesLabel(record)) === norm(selected))
    .flatMap(championshipDivisionLabels))];
  const has250Supercross = norm(selected) === "supercross"
    && valid.some(record => championshipSeriesLabel(record) === "Supercross" && isSupercross250Record(record));
  if (has250Supercross) {
    divisions = divisions.filter(label => !/^250(?:\s+(?:East|West))?$/i.test(label));
    divisions.push("250 East", "250 West");
  }
  divisions.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  fillSelect($("championshipDivision"), divisions.map(value => ({ value, label: value })), "All classes", $("championshipDivision").value);
}

// Archived championship standings derive plate status from the completed
// season's championship table, not from whichever result snapshot happens to
// be newest for that rider. Keep the live/current season on its existing
// scoring-time behavior.
function championshipStandingsPlateRecord(record, row, isCurrentSeason) {
  if (!record || isCurrentSeason) return record;
  const series = norm(row?.series);
  if (!['supercross', 'motocross', 'smx'].includes(series)) return record;

  const isLeader = Number(row?.place) === 1;
  const wasReigningSmxChampion = record.riderSMXChampionAtScoring === true;
  const displayRecord = {
    ...record,
    // Stored colors can describe a mid-season points-leader snapshot. Let the
    // archived championship rules below determine the standings-table plate.
    riderNumberPlateBackgroundAtScoring: '',
    riderNumberPlateInkAtScoring: '',
    riderPointsLeaderAtScoring: false,
    riderSMXChampionAtScoring: false
  };

  if (series === 'smx') {
    // The winner of the archived SMX playoff championship is the SMX champion.
    displayRecord.series = 'SMX';
    displayRecord.riderSMXChampionAtScoring = isLeader;
  } else {
    // In Supercross and Motocross, only the championship points leader gets
    // red. A defending SMX champion keeps purple/gold unless they lead points.
    displayRecord.riderPointsLeaderAtScoring = isLeader;
    // Keep both flags when the defending SMX champion also leads the current
    // Supercross/Motocross standings; plateColors() renders their combined
    // gold-on-red treatment instead of dropping the reigning-champion status.
    displayRecord.riderSMXChampionAtScoring = wasReigningSmxChampion;
    if (displayRecord.riderSMXChampionAtScoring && !isLeader) displayRecord.series = 'SMX';
  }
  return displayRecord;
}

function renderChampionships() {
  if (!state.database) return;
  const year = Number($("championshipSeason").value || state.selectedYear);
  const seriesFilter = $("championshipSeries").value;
  const divisionFilter = $("championshipDivision").value;
  const selectedRegional250 = norm(seriesFilter) === "supercross"
    && ["250east", "250west"].includes(norm(divisionFilter));
  const selectedRegion = selectedRegional250 ? (norm(divisionFilter) === "250east" ? "east" : "west") : "";
  const groups = state.groups.filter(group => group.year === year && isPointsRaceGroup(group)
    // Regional 250 standings are based on the event type and the result-level
    // region tags, not the shared LeagueSave series label. Some East/West-only
    // rounds have legacy series metadata that does not normalize to the
    // visible "Supercross" filter, so do not discard those groups here.
    && (selectedRegional250
      ? isSupercrossRaceGroup(group) && group.records.some(isSupercross250Record)
      : (!seriesFilter || norm(championshipSeriesLabel(group)) === norm(seriesFilter))
        && (!divisionFilter || norm(championshipDivisionLabel(group)) === norm(divisionFilter))));

  let standings = [];
  if (selectedRegional250) {
    const riderRegions = buildSupercrossRiderPrimaryRegions(state.database, year);
    const useCurrentProfiles = usesCurrentAthleteProfiles(state.database, year);
    const latestByRider = new Map();
    for (const group of groups) {
      for (const record of group.records) {
        const riderKey = pointsRaceRiderKey(record);
        if (!isSupercross250Record(record) || !riderKey || !supercrossRecordIncludesRegion(record, selectedRegion, riderRegions.get(riderKey), useCurrentProfiles)) continue;
        const key = riderKey;
        const prior = latestByRider.get(key);
        if (!prior || compareGroups(group, prior.group) < 0) latestByRider.set(key, { record, group });
      }
    }
    const totals = buildSupercrossRegionalChampionshipTotals(state.database, year, selectedRegion);
    const tieBreakers = buildSupercrossRegionalChampionshipTieBreakers(state.database, year, selectedRegion);
    const rows = sortChampionshipStandingRows([...totals.entries()]
      .map(([key, points]) => ({ key, points: Number(points) || 0, record: latestByRider.get(key)?.record }))
      .filter(row => row.record), tieBreakers);
    rows.forEach(row => standings.push({
      ...row,
      series: "Supercross",
      division: selectedRegion === "east" ? "250 East" : "250 West"
    }));
  } else {
    const championshipGroups = new Map();
    for (const group of groups) {
      const kind = pointsRaceKind(group);
      const key = `${norm(championshipSeriesLabel(group))}|${norm(championshipDivisionLabel(group))}|${isMotoGPPointsKind(kind) ? "motogp" : isF1PointsKind(kind) ? "f1" : isMxgpPointsKind(kind) ? "mxgp" : kind}`;
      const current = championshipGroups.get(key);
      if (!current || compareGroups(group, current) < 0) championshipGroups.set(key, group);
    }
    const latestByChampionship = new Map();
    for (const candidate of groups) {
      const championshipKey = `${norm(championshipSeriesLabel(candidate))}|${norm(championshipDivisionLabel(candidate))}`;
      if (!latestByChampionship.has(championshipKey)) latestByChampionship.set(championshipKey, new Map());
      const latestByRider = latestByChampionship.get(championshipKey);
      for (const record of candidate.records) {
        const key = pointsRaceRiderKey(record);
        const prior = latestByRider.get(key);
        if (!prior || compareGroups(candidate, prior.group) < 0) latestByRider.set(key, { record, group: candidate });
      }
    }

    for (const group of championshipGroups.values()) {
      const totals = buildRaceChampionshipTotals(state.database, group);
      if (!(totals instanceof Map)) continue;
      const tieBreakers = buildRaceChampionshipTieBreakers(state.database, group);
      const championshipKey = `${norm(championshipSeriesLabel(group))}|${norm(championshipDivisionLabel(group))}`;
      const latestByRider = latestByChampionship.get(championshipKey) || new Map();
      const rows = sortChampionshipStandingRows([...totals.entries()].map(([key, points]) => ({ key, points: Number(points) || 0, record: latestByRider.get(key)?.record }))
        .filter(row => row.record), tieBreakers);
      rows.forEach(row => standings.push({ ...row, series: championshipSeriesLabel(group), division: championshipDivisionLabel(group) }));
    }
  }

  standings.sort((a, b) => norm(a.series).localeCompare(norm(b.series)) || norm(a.division).localeCompare(norm(b.division)) || a.place - b.place);
  const current = year === Number(state.activeYear);
  $("championshipSeasonLabel").innerHTML = `<span></span> ${current ? "Current season" : "Historical season"} · ${year}`;
  $("championshipSummary").innerHTML = `<div><h3>${esc(year)} Championship Standings</h3><div class="race-meta">${current ? "Current season · updates as LeagueSave results are recorded" : "Completed historical season"}</div></div><span class="race-count">${standings.length.toLocaleString()} classified standings</span>`;
  $("championshipTable").innerHTML = standings.length ? `<table><thead><tr><th>Position</th><th>Points</th><th></th><th>Athlete</th><th>Manufacturer</th><th>Race Team</th><th>Series</th><th>Class / Division</th></tr></thead><tbody>${standings.map(row => {
    const record = row.record;
    const plateRecord = championshipStandingsPlateRecord(record, row, current);
    const nameButton = `<button type="button" class="archive-athlete-link" data-open-athlete="${esc(record.riderId || "")}" data-open-athlete-name="${esc(record.riderName)}" data-open-athlete-class="${esc(record.division || record.riderClass || "")}" data-open-athlete-year="${year}">${numberPlate(plateRecord)}<span>${esc(record.riderName || "Unknown athlete")}</span></button>`;
    return `<tr><td>${ordinalPlace(row.place)}</td><td class="archive-supercross-championship-points">${row.points}</td><td class="historical-race-color-cell"><span class="archive-team-stripe" style="--historic-team-color:${esc(teamColor(record))}"></span></td><td><div class="archive-race-athlete">${nameButton}</div></td><td>${manufacturerBadge(record.manufacturer)}</td><td>${esc(record.riderRaceTeam || "—")}</td><td>${esc(row.series)}</td><td>${esc(row.division)}</td></tr>`;
  }).join("")}</tbody></table>` : "";
  $("championshipEmpty").hidden = standings.length > 0;
}

function fillSelect(select, options, placeholder, selected = "", alphabetical = true) {
  const current = String(selected || "");
  const ordered = alphabetical
    ? options.slice().sort((a, b) => String(a.label).localeCompare(String(b.label), undefined, { numeric: true, sensitivity: "base" }))
    : options;
  select.replaceChildren();
  if (placeholder) select.add(new Option(placeholder, ""));
  for (const item of ordered) select.add(new Option(item.label, item.value));
  if ([...select.options].some(option => option.value === current)) select.value = current;
}

function renderMetrics(database) {
  $("metricSeasons").textContent = seasonYears().length.toLocaleString();
  $("metricEvents").textContent = state.groups.length.toLocaleString();
  $("metricAthletes").textContent = database.athletes.length.toLocaleString();
  $("metricRaces").textContent = database.scores.length.toLocaleString();
}

function renderRaceFilters(keepEvent = true) {
  const oldSeries = $("raceSeries").value;
  const oldDivision = $("raceDivision").value;
  const oldEvent = keepEvent ? $("raceEvent").value : "";
  const displayGroups = state.raceDisplayGroups.length ? state.raceDisplayGroups : state.groups;
  const seriesValues = seriesDisplaySort([...new Set(displayGroups.map(group => group.series).filter(Boolean))]);
  fillSelect($("raceSeries"), seriesValues.map(value => ({ value, label: value })), "All series", oldSeries);
  const selectedSeries = $("raceSeries").value;
  const divisions = [...new Set(displayGroups.filter(group => !selectedSeries || norm(group.series) === norm(selectedSeries)).map(group => group.division).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  fillSelect($("raceDivision"), divisions.map(value => ({ value, label: value })), "All classes", oldDivision);
  const selectedDivision = $("raceDivision").value;
  const visible = displayGroups.filter(group => (!selectedSeries || norm(group.series) === norm(selectedSeries)) && (!selectedDivision || norm(group.division) === norm(selectedDivision)));
  fillSelect($("raceEvent"), visible.map(group => ({ value: group.key, label: `${formatEventLabel(group)} · ${group.records.length} results${group.eventDate ? ` · ${formatDate(group.eventDate)}` : ""}` })), "Choose a scored session", oldEvent, false);
  if (!$("raceEvent").value && visible.length) $("raceEvent").value = visible[0].key;
  renderRaceResults();
}

function renderRaceResults() {
  const key = $("raceEvent").value;
  const group = (state.raceDisplayGroups.length ? state.raceDisplayGroups : state.groups).find(item => item.key === key);
  const target = $("raceResults");
  const empty = $("raceEmpty");
  if (!group) {
    $("raceSummary").innerHTML = '<h3>No scored session selected</h3>';
    target.innerHTML = "";
    if ($("raceSortLabel")) $("raceSortLabel").hidden = true;
    empty.hidden = (state.raceDisplayGroups.length ? state.raceDisplayGroups : state.groups).length > 0;
    return;
  }
  const query = norm($("raceSearch").value);
  const filtered = query ? group.records.filter(record => `${record.riderName} ${record.riderNumber} ${record.manufacturer} ${record.riderRaceTeam}`.toLowerCase().includes($("raceSearch").value.toLowerCase().trim()) || norm(`${record.riderName} ${record.riderNumber} ${record.manufacturer} ${record.riderRaceTeam}`).includes(query)) : group.records;
  const heading = [group.series, group.division, group.eventType, group.scoringPhase].filter(Boolean).join(" · ");
  const sortLabel = $("raceSortLabel");
  $("raceSummary").innerHTML = `<div><div class="race-subtitle">${esc(heading || "Race classification")}</div><h3>${esc(formatEventLabel(group, false))}</h3><div class="race-meta">${esc(group.year)}${group.eventDate ? ` · ${esc(formatDate(group.eventDate))}` : ""}${group.round ? ` · Round ${esc(group.round)}` : ""}</div></div><div class="race-count">${filtered.length.toLocaleString()} of ${group.records.length.toLocaleString()} classified athletes</div>`;
  if (group._motocrossOverall) {
    if (sortLabel) sortLabel.hidden = true;
    target.innerHTML = filtered.length ? motocrossOverallResultTable(filtered, group.year) : "";
    empty.hidden = filtered.length > 0;
    if (!filtered.length) empty.textContent = "No athletes match this overall result.";
    return;
  }
  const championshipTotals = isPointsRaceGroup(group)
    ? buildRaceChampionshipTotals(state.database, group)
    : null;
  const scoringKind = pointsRaceKind(group);
  if (sortLabel) sortLabel.hidden = !(championshipTotals instanceof Map);
  const displayRecords = championshipTotals instanceof Map
    ? sortChampionshipResults(filtered, $("raceSort")?.value || "race", championshipTotals)
    : filtered;
  target.innerHTML = displayRecords.length ? raceResultTable(displayRecords, null, group.year, championshipTotals, scoringKind) : "";
  empty.hidden = filtered.length > 0;
  if (!filtered.length) empty.textContent = "No athletes match this search in the selected session.";
}

function findAthleteScore(database, athlete) {
  return database.scores.filter(record => {
    const recordName = norm(record.riderName || record.athleteName);
    if (!recordName || recordName !== norm(athlete.name)) return false;
    if (record.riderId && athlete.id && String(record.riderId) === String(athlete.id)) return true;
    return true;
  });
}

// The athlete directory's number badge reflects the latest scored snapshot for
// the class currently being viewed. Keep the lookup class-specific so a newer
// result in another class cannot change the selected class's plate styling.
function latestAthleteClassResult(database, athlete, className) {
  const classKey = norm(className || athleteClassForDisplay(athlete));
  if (!classKey) return null;
  const matching = findAthleteScore(database, athlete).filter(record => {
    const recordClass = clean(record.division || record.riderClass || record.athleteClass || record.class);
    return norm(recordClass) === classKey;
  });
  matching.sort((a, b) => {
    const dateDifference = (Date.parse(b.eventDate || "") || 0) - (Date.parse(a.eventDate || "") || 0);
    if (dateDifference) return dateDifference;
    const recordedDifference = (Date.parse(b.recordedAt || "") || 0) - (Date.parse(a.recordedAt || "") || 0);
    if (recordedDifference) return recordedDifference;
    return Number(b.round || 0) - Number(a.round || 0);
  });
  return matching[0] || null;
}

function athleteDirectoryNumberPlateHTML(athlete, className, database) {
  const displayClass = athleteClassForDisplay(athlete, className);
  const displayNumber = athleteNumberForClass(athlete, displayClass);
  if (!displayNumber) return '<span class="race-number-slot" aria-hidden="true"></span>';

  const latestResult = latestAthleteClassResult(database, athlete, displayClass);
  if (latestResult) {
    return athleteHistoryNumberPlateHTML(athlete, {
      ...latestResult,
      // The source site's directory uses the selected class's saved number;
      // never let an old result snapshot replace that filtered number.
      riderNumber: displayNumber,
      division: displayClass,
      riderClass: displayClass
    });
  }

  // Riders without a scored result in this season/class keep the normal class
  // plate treatment instead of inheriting a champion/leader state elsewhere.
  return numberPlate({
    riderNumber: displayNumber,
    division: displayClass,
    riderClass: displayClass,
    series: seriesForDivision(displayClass),
    manufacturer: clean(athlete.manufacturer),
    nationality: clean(athlete.nationality)
  });
}

function athleteSeriesList(athlete) {
  return [...new Set([clean(athlete.primarySeries || athlete.class), ...(Array.isArray(athlete.secondarySeries) ? athlete.secondarySeries : [])].filter(Boolean))];
}

// Match the source site's category-specific number behavior: a secondary class
// uses its saved secondaryNumbers entry, while the primary class keeps number.
function athleteNumberForClass(athlete, className = "") {
  const requested = clean(className);
  const primary = clean(athlete?.primarySeries || athlete?.class);
  const main = clean(athlete?.number ?? athlete?.riderNumber ?? "");
  if (!requested || norm(requested) === norm(primary)) return main;
  const map = athlete?.secondaryNumbers && typeof athlete.secondaryNumbers === "object" && !Array.isArray(athlete.secondaryNumbers)
    ? athlete.secondaryNumbers
    : {};
  const requestedKey = Object.keys(map).find(value => norm(value) === norm(requested));
  if (requestedKey && clean(map[requestedKey])) return clean(map[requestedKey]);
  const aliases = {
    mxonmxgp: ["MXGP", "MXON MXGP"],
    mxonmx2: ["MX2", "MXON MX2"],
    mxonopen: ["Open", "MXON Open"]
  };
  const aliasKeys = aliases[norm(requested)] || [];
  const aliasKey = Object.keys(map).find(value => aliasKeys.some(alias => norm(alias) === norm(value)));
  return aliasKey && clean(map[aliasKey]) ? clean(map[aliasKey]) : main;
}

function athleteClassForDisplay(athlete, selectedClass = "") {
  const available = athleteSeriesList(athlete);
  if (selectedClass && available.some(value => norm(value) === norm(selectedClass))) return clean(selectedClass);
  return clean(athlete?.primarySeries || athlete?.class);
}

// Build independent totals for every rider/class pair. The athlete directory
// uses the selected filter's class, or each athlete's primary class when the
// filter is set to All series. Points from other classes never leak into rank.
function athleteClassScoreIndex(scores, athletes) {
  const byId = new Map();
  const byName = new Map();
  const athletesById = new Map();
  const athletesByName = new Map();
  for (const athlete of athletes || []) {
    if (athlete?.id) athletesById.set(String(athlete.id), athlete);
    if (athlete?.name) athletesByName.set(norm(athlete.name), athlete);
  }
  for (const record of scores || []) {
    const riderId = clean(record.riderId);
    const name = norm(record.riderName || record.athleteName);
    const athlete = (riderId && athletesById.get(riderId)) || (name && athletesByName.get(name));
    const division = clean(record.division || record.riderClass || record.athleteClass || record.class || athlete?.primarySeries || athlete?.class);
    if (!division) continue;
    const classKey = norm(division);
    const score = Number(record.points || 0);
    const safeScore = Number.isFinite(score) ? score : 0;
    if (riderId) {
      const key = `${riderId}|${classKey}`;
      byId.set(key, (byId.get(key) || 0) + safeScore);
    }
    if (name) {
      const key = `${name}|${classKey}`;
      byName.set(key, (byName.get(key) || 0) + safeScore);
    }
  }
  return { byId, byName };
}

function athleteSeasonClassScore(athlete, selectedClass, index) {
  const displayClass = athleteClassForDisplay(athlete, selectedClass);
  const classKey = norm(displayClass);
  if (!classKey) return 0;
  const riderId = clean(athlete?.id);
  const name = norm(athlete?.name);
  const idKey = `${riderId}|${classKey}`;
  if (riderId && index.byId.has(idKey)) return index.byId.get(idKey);
  const nameKey = `${name}|${classKey}`;
  return name && index.byName.has(nameKey) ? index.byName.get(nameKey) : 0;
}

function initAthleteFilters() {
  fillSelect($("athleteSeason"), seasonYears().map(year => ({ value: String(year), label: String(year) })), "", "", false);
  $("athleteSeason").value = String(state.selectedYear || state.activeYear);
  renderAthleteSeriesFilter();
  renderAthletes();
}

function renderAthleteSeriesFilter() {
  const old = $("athleteSeries").value;
  const series = seriesDisplaySort([...new Set(state.database.athletes.flatMap(athleteSeriesList))]);
  fillSelect($("athleteSeries"), series.map(value => ({ value, label: value })), "All series", old);
}

function athleteHistoryRaceTeamValue(athlete, result) {
  if (Object.prototype.hasOwnProperty.call(result || {}, "riderRaceTeam")) return clean(result.riderRaceTeam);
  if (Object.prototype.hasOwnProperty.call(result || {}, "raceTeam")) return clean(result.raceTeam);
  return clean(athlete?.raceTeam ?? athlete?.riderRaceTeam);
}

function athleteHistoryCurrentAttribution(athlete, className, database) {
  const latest = latestAthleteClassResult(database, athlete, className);
  if (latest) return enrichScore(latest, database);
  return {
    series: seriesForDivision(className || athlete?.primarySeries || athlete?.class),
    division: clean(className || athlete?.class || athlete?.primarySeries),
    manufacturer: clean(athlete?.manufacturer),
    riderRaceTeam: athleteHistoryRaceTeamValue(athlete, null)
  };
}

function historyManufacturerCellHTML(record) {
  const manufacturer = clean(record?.manufacturer) || "Unknown Manufacturer";
  const color = teamColor(record);
  const colorLabel = isTeamColorSeries(record) && clean(record?.riderRaceTeam) ? "Race-team color" : "Manufacturer color";
  return `<div class="archive-history-brand-cell"><span class="archive-team-stripe" style="--historic-team-color:${esc(color)}" title="${colorLabel}"></span>${manufacturerBadge(manufacturer)}</div>`;
}

function renderAthletes() {
  const search = clean($("athleteSearch").value).toLowerCase();
  const selectedSeries = $("athleteSeries").value;
  const classScoreIndex = athleteClassScoreIndex(state.database.scores, state.database.athletes);
  const seasonScoreFor = athlete => athleteSeasonClassScore(athlete, selectedSeries, classScoreIndex);
  const list = state.database.athletes.filter(athlete => {
    const series = athleteSeriesList(athlete);
    const haystack = [athlete.name, athlete.number, athlete.raceTeam, athlete.manufacturer, ...series].join(" ").toLowerCase();
    return (!search || haystack.includes(search)) && (!selectedSeries || series.some(value => norm(value) === norm(selectedSeries)));
  }).sort((a, b) => seasonScoreFor(b) - seasonScoreFor(a) || String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base" }));
  const rows = list.map(athlete => {
    const displayClass = athleteClassForDisplay(athlete, selectedSeries);
    const seriesText = athleteSeriesList(athlete).join(" · ") || "—";
    const recordCount = findAthleteScore(state.database, athlete).length;
    // Match the original site's class-specific number and apply the latest
    // scoring-time points-leader/champion plate styling for that same class.
    const number = athleteDirectoryNumberPlateHTML(athlete, displayClass, state.database);
    // The Athlete History directory uses the latest saved result attribution
    // for the selected class, so corrected manufacturers and removed teams
    // match the Race Results page instead of stale current-profile fields.
    const attribution = athleteHistoryCurrentAttribution(athlete, displayClass, state.database);
    const manufacturerCell = historyManufacturerCellHTML(attribution);
    const raceTeam = clean(attribution.riderRaceTeam) || "—";
    return `<tr><td><button type="button" class="archive-athlete-link" data-open-athlete="${esc(athlete.id || "")}" data-open-athlete-name="${esc(athlete.name || "")}" data-open-athlete-class="${esc(displayClass)}">${athleteFlagPairHTML(athlete.nationality, athlete.nationalityRegion)}${number}<span class="archive-athlete-name-label">${esc(athlete.name || "Unknown athlete")}</span></button></td><td class="series">${esc(seriesText)}</td><td>${manufacturerCell}</td><td>${esc(raceTeam)}</td><td>${recordCount.toLocaleString()}</td></tr>`;
  }).join("");
  $("athleteTable").innerHTML = rows ? `<table><thead><tr><th>Athlete</th><th>Series</th><th>Manufacturer</th><th>Race Team</th><th>Recorded Segments</th></tr></thead><tbody>${rows}</tbody></table>` : "";
  $("athleteListCount").textContent = `${list.length.toLocaleString()} athletes · Season ${state.selectedYear}`;
  $("athleteEmpty").hidden = list.length > 0;
  if (!list.length) $("athleteEmpty").textContent = "No athletes match this search.";
}

function athleteHistorySeriesKey(record) {
  const series = norm(record.series || record.riderClass || record.division || "unknown");
  return ["can", "can250", "can450", "triplecrown", "tcs"].includes(series) ? "triplecrownseries" : series;
}

function athleteHistoryDisplayPhase(record) {
  const series = athleteHistorySeriesKey(record);
  const raw = clean(record.scoringPhase || record.phase);
  const phase = norm(raw);
  if (series === "triplecrownseries") {
    if (phase === "race1" || phase === "moto1" || phase.endsWith("moto1")) return "Moto 1";
    if (phase === "race2" || phase === "moto2" || phase.endsWith("moto2")) return "Moto 2";
  }
  return raw;
}

function historySessionOrder(record) {
  const series = athleteHistorySeriesKey(record);
  const phase = norm(athleteHistoryDisplayPhase(record));
  if (series === "f1" || series === "motogp") {
    if (phase.includes("grandprix") || phase === "gp") return 0;
    if (phase.includes("sprint")) return 1;
  }
  if (series === "mxgp") {
    if (phase === "moto2") return 0;
    if (phase === "moto1") return 1;
    if (phase.includes("qualifyingrace") || phase === "qualifying") return 2;
  }
  if (series === "mxon") {
    if (phase === "moto3") return 0;
    if (phase === "moto2") return 1;
    if (phase === "moto1") return 2;
    if (phase.includes("openqualifyingrace")) return 3;
    if (phase.includes("mxgpqualifyingrace")) return 4;
    if (phase.includes("mx2qualifyingrace")) return 5;
  }
  if (series === "triplecrownseries") {
    if (phase === "moto2" || phase === "race2" || phase.endsWith("moto2")) return 0;
    if (phase === "moto1" || phase === "race1" || phase.endsWith("moto1")) return 1;
  }
  const moto = phase.match(/^moto([1-3])$/);
  if (moto) return 3 - Number(moto[1]);
  const race = phase.match(/^race([1-3])$/);
  if (race) return 3 - Number(race[1]);
  return 50;
}

function historyEventKey(record) {
  const year = String(record.seasonYear || "");
  const series = athleteHistorySeriesKey(record);
  const division = norm(record.division || record.riderClass || "");
  const scheduled = clean(record.scheduledEventId);
  if (scheduled) return `${year}|${series}|${division}|schedule:${scheduled}`;
  return `${year}|${series}|${division}|event:${norm(record.event)}|round:${clean(record.round)}`;
}

function sortHistory(records) {
  const groups = new Map();
  for (const record of records) {
    const key = historyEventKey(record);
    if (!groups.has(key)) groups.set(key, { records: [], date: 0, recorded: 0, year: Number(record.seasonYear || 0), round: Number(record.round || 0), series: athleteHistorySeriesKey(record), event: clean(record.event) });
    const group = groups.get(key);
    group.records.push(record);
    group.date = Math.max(group.date, Date.parse(record.eventDate || "") || 0);
    group.recorded = Math.max(group.recorded, Date.parse(record.recordedAt || "") || 0);
    group.year = Math.max(group.year, Number(record.seasonYear || 0));
    group.round = Math.max(group.round, Number(record.round || 0));
  }
  const sorted = [...groups.values()].sort((a, b) => {
    if (a.date && b.date && a.date !== b.date) return b.date - a.date;
    if (a.year === b.year && a.series === b.series && a.round && b.round && a.round !== b.round) return b.round - a.round;
    return b.date - a.date || b.year - a.year || b.recorded - a.recorded || b.round - a.round || a.event.localeCompare(b.event);
  });
  return sorted.flatMap(group => group.records.slice().sort((a, b) => historySessionOrder(a) - historySessionOrder(b) || (Date.parse(a.recordedAt || "") || 0) - (Date.parse(b.recordedAt || "") || 0) || Number(a.place || 999) - Number(b.place || 999)));
}

function athleteProfileDisplayAttribution(athlete, database) {
  const nonMxOnRecords = findAthleteScore(database, athlete)
    .filter(record => norm(record.series) !== "mxon" && norm(record.eventType) !== "mxon")
    .slice()
    .sort((a, b) => {
      const dateDifference = (Date.parse(b.eventDate || "") || 0) - (Date.parse(a.eventDate || "") || 0);
      if (dateDifference) return dateDifference;
      const recordedDifference = (Date.parse(b.recordedAt || "") || 0) - (Date.parse(a.recordedAt || "") || 0);
      if (recordedDifference) return recordedDifference;
      return Number(b.round || 0) - Number(a.round || 0);
    });

  // The athlete directory can retain an outdated profile raceTeam value (for
  // example, a nationality/team label). Scored race rows are the authoritative
  // source for the actual racing team. MXON rows are excluded because they can
  // represent a national team rather than the rider's regular race team.
  const teamRecord = nonMxOnRecords.find(record =>
    Object.prototype.hasOwnProperty.call(record || {}, "riderRaceTeam")
    || Object.prototype.hasOwnProperty.call(record || {}, "raceTeam")
  );
  const manufacturerRecord = nonMxOnRecords.find(record => clean(record?.manufacturer));
  const raceTeam = teamRecord
    ? clean(Object.prototype.hasOwnProperty.call(teamRecord, "riderRaceTeam") ? teamRecord.riderRaceTeam : teamRecord.raceTeam)
    : clean(athlete?.raceTeam ?? athlete?.riderRaceTeam);

  return {
    ...athlete,
    raceTeam,
    manufacturer: clean(manufacturerRecord?.manufacturer) || clean(athlete?.manufacturer)
  };
}

async function loadAllSeasonsForProfile(onProgress) {
  const years = seasonYears();
  const results = new Map();
  let index = 0;
  let completed = 0;
  const worker = async () => {
    while (index < years.length) {
      const year = years[index++];
      try { results.set(year, await loadSeason(year)); }
      catch (error) { results.set(year, { error: error.message, seasonYear: year, scores: [], athletes: [], schedule: [] }); }
      completed++;
      onProgress?.(completed, years.length, year);
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, years.length) }, worker));
  return results;
}

function scoreMatchesAthlete(record, athlete) {
  const recordName = norm(record.riderName || record.athleteName);
  const requestedName = norm(athlete.name);
  if (recordName && requestedName && recordName !== requestedName) return false;
  return !!requestedName && recordName === requestedName;
}

function scoreRoundKey(record) {
  const year = Number(record.seasonYear || 0);
  const series = norm(record.series || record.riderClass || record.division || "unknown");
  if (record.scheduledEventId) return `${year}|${series}|event:${record.scheduledEventId}`;
  return `${year}|${series}|event:${norm(record.event || "")}|round:${record.round ?? ""}`;
}

function makeCareerHistory(athlete, seasons) {
  const records = [];
  const missingYears = [];
  for (const [year, database] of seasons) {
    if (database.error) { missingYears.push(year); continue; }
    for (const original of database.scores) {
      if (!scoreMatchesAthlete(original, athlete)) continue;
      const enriched = enrichScore(original, database);
      records.push({ ...enriched, seasonYear: Number(original.seasonYear || year), scoringPhase: athleteHistoryDisplayPhase(enriched) });
    }
  }
  const ordered = sortHistory(records);
  const rounds = new Set(ordered.map(scoreRoundKey));
  const bySeries = new Map();
  for (const record of ordered) {
    const series = clean(record.series || record.riderClass || "Unknown");
    const division = clean(record.division || record.riderClass || "Unknown");
    const key = `${norm(series)}|${norm(division)}`;
    if (!bySeries.has(key)) bySeries.set(key, { series, division, rounds: new Set(), segments: 0, podiums: 0 });
    const group = bySeries.get(key);
    group.rounds.add(scoreRoundKey(record));
    group.segments += 1;
    if (Number(record.place) > 0 && Number(record.place) <= 3) group.podiums += 1;
  }
  const breakdown = [...bySeries.values()].map(group => ({
    series: group.series,
    division: group.division,
    rounds: group.rounds.size,
    segments: group.segments,
    podiums: group.podiums
  })).sort((a, b) => a.series.localeCompare(b.series) || a.division.localeCompare(b.division));
  const podiums = ordered.filter(record => Number(record.place) > 0 && Number(record.place) <= 3).length;
  return { records: ordered, rounds: rounds.size, segments: ordered.length, podiums, breakdown, missingYears };
}

function selectedAthleteBanner(record) {
  const color = teamColor(record);
  const rgb = color.match(/^#([0-9a-f]{6})$/i)?.[1] || "6B7280";
  const channels = [0, 2, 4].map(index => parseInt(rgb.slice(index, index + 2), 16));
  const brightness = (channels[0] * 299 + channels[1] * 587 + channels[2] * 114) / 1000;
  const ink = brightness > 160 ? "#111318" : "#FFFFFF";
  return `<div class="historical-race-selected-athlete" style="--historical-selected-brand-color:${esc(color)};--historical-selected-brand-ink:${ink}">
    <div class="historical-race-selected-copy"><span>Selected athlete · ${esc(ordinalPlace(record.place))}</span><strong>${esc(record.riderName || "Unknown athlete")}</strong></div>
    ${historicalSelectedBrandHTML(record)}
    <div class="historical-race-selected-number">${numberPlate(record)}</div>
  </div>`;
}

function historyRow(record, athlete) {
  const series = clean(record.series || seriesForDivision(record.division || record.riderClass));
  const segment = [clean(record.division || record.riderClass), athleteHistoryDisplayPhase(record)].filter(Boolean).join(" · ") || "—";
  const eventLabel = formatEventLabel(record);
  return `<tr>
    <td>${esc(record.seasonYear || "—")}</td><td class="series">${esc(series || "—")}</td><td>${esc(segment)}</td>
    <td>${athleteHistoryNumberPlateHTML(athlete || {}, record)}</td>
    <td>${historyManufacturerCellHTML(record)}</td>
    <td>${esc(clean(record.riderRaceTeam) || "—")}</td>
    <td><button type="button" class="archive-profile-event-link" data-profile-race-year="${esc(record.seasonYear)}" data-profile-race-id="${esc(record.id || "")}" data-profile-race-group="${esc(record.resultGroupId || "")}">${esc(eventLabel)} <span aria-hidden="true">↗</span></button></td>
    <td>${esc(ordinalPlace(record.place))}</td><td>${scoreBonusText(record)}</td><td>${esc(formatDate(record.eventDate || record.recordedAt))}</td>
  </tr>`;
}

function renderHistoryRaceDetail(dialog, year, recordId, resultGroupId) {
  const target = dialog.querySelector("#athleteRaceDetail");
  if (!target) return;
  const database = state.seasons.get(Number(year));
  if (!database) {
    target.hidden = false;
    target.innerHTML = `<p class="muted">The ${esc(year)} season data is not available in this session.</p>`;
    return;
  }
  let records = database.scores.filter(record => resultGroupId && String(record.resultGroupId || "") === String(resultGroupId));
  if (!records.length && recordId) {
    const selected = database.scores.find(record => String(record.id || "") === String(recordId));
    if (selected) records = database.scores.filter(record => scoreGroupKey(record) === scoreGroupKey(selected));
  }
  if (!records.length) {
    target.hidden = false;
    target.innerHTML = `<p class="muted">The complete race classification could not be found for ${esc(year)}.</p>`;
    return;
  }
  records = records.map(record => enrichScore(record, database)).sort((a, b) => Number(a.place || 999) - Number(b.place || 999));
  const selected = records.find(record => norm(record.riderName) === norm(dialog._archiveAthlete?.name));
  const first = records[0];
  const heading = [first.series, first.division, first.eventType, first.scoringPhase].filter(Boolean).join(" · ");
  target.hidden = false;
  target.innerHTML = `<div class="athlete-detail-results-heading"><h3>Race Results · ${esc(formatEventLabel(first, false))}</h3><span>${esc(year)} · ${records.length.toLocaleString()} Athletes</span></div>
    ${heading ? `<p class="historical-race-subheading">${esc(heading)}</p>` : ""}
    ${selected ? selectedAthleteBanner(selected) : ""}
    <div class="table historical-race-results-table">${raceResultTable(records, dialog._archiveAthlete, year)}</div>
    <button type="button" class="archive-profile-close" data-close-profile-race>Close race results</button>`;
  target.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function openAthleteProfile(athlete, sourceYear) {
  const dialog = $("athleteDetailDialog");
  const request = ++state.profileRequest;
  const currentDatabase = state.seasons.get(Number(sourceYear)) || state.database;
  const profileAthlete = athleteProfileDisplayAttribution(athlete, currentDatabase);
  const inlineProfileImage = athleteProfileImage(profileAthlete);
  const cachedProfileImage = inlineProfileImage || state.profileImages.get(athleteProfileImageCacheKey(profileAthlete, sourceYear)) || "";
  const profileImageHTML = athleteProfilePhotoHTML(profileAthlete, cachedProfileImage);
  dialog._archiveAthlete = profileAthlete;
  const currentScores = findAthleteScore(currentDatabase, profileAthlete);
  const profileContentHTML = `<div class="archive-profile-banner"><strong>Kaiser Motorsports Results Archive</strong><span>Athlete history · ${esc(sourceYear)}</span></div>
    <header class="athlete-detail-header"><div><p class="eyebrow">ATHLETE PROFILE</p><h2 class="athlete-profile-title">${athleteFlagPairHTML(profileAthlete.nationality, profileAthlete.nationalityRegion)}<span>${athleteProfileNumberPlateHTML(profileAthlete)}</span><span>${esc(profileAthlete.name || "Unknown athlete")}</span></h2><p class="athlete-detail-affiliations">${esc(athleteSeriesList(profileAthlete).join(" · ") || "Series not listed")}</p></div><button type="button" class="athlete-detail-close" data-close-profile aria-label="Close athlete profile">Close ✕</button></header>
    <div class="athlete-detail-meta"><span>Race Team: ${esc(profileAthlete.raceTeam || "Not listed")}</span><span>Manufacturer: ${esc(profileAthlete.manufacturer || "Not listed")}</span></div>
    <div class="athlete-detail-stats" id="archiveCareerStats"><div><strong>${currentScores.length.toLocaleString()}</strong><span>${esc(sourceYear)} recorded segments</span></div><div><strong>—</strong><span>Career rounds</span></div><div><strong>—</strong><span>Career segments</span></div><div><strong>—</strong><span>Career podiums</span></div></div>
    <section class="athlete-detail-results archive-profile-results" id="archiveProfileResults"><div class="athlete-detail-results-heading"><h3>Most Recent Scored Results</h3><span>All saved seasons</span></div><div class="archive-profile-loading">Loading the athlete's saved results across seasons…</div></section>
    <section class="athlete-race-detail archive-race-detail" id="athleteRaceDetail" hidden></section>`;
  dialog.innerHTML = `<div class="athlete-detail-shell">${athleteProfileBrandBanner(profileAthlete)}${profileImageHTML ? `<div class="athlete-profile-body">${profileImageHTML}<div class="athlete-profile-content">${profileContentHTML}</div></div>` : profileContentHTML}</div>`;
  if (typeof dialog.showModal === "function") { if (!dialog.open) dialog.showModal(); } else dialog.setAttribute("open", "");
  if (!cachedProfileImage && profileAthlete?.profileImageAvailable === true) {
    loadArchiveAthleteProfileImage(profileAthlete, sourceYear).then(image => {
      if (request !== state.profileRequest || !dialog.isConnected || !dialog.open) return;
      applyAthleteProfilePhoto(dialog, profileAthlete, image);
    });
  }
  try {
    const seasons = await loadAllSeasonsForProfile((complete, total) => {
      if (request !== state.profileRequest) return;
      const loading = dialog.querySelector(".archive-profile-loading");
      if (loading) loading.textContent = `Loading season files from LeagueSave… ${complete} of ${total}`;
    });
    if (request !== state.profileRequest || !dialog.isConnected) return;
    const career = makeCareerHistory(profileAthlete, seasons);
    const stats = dialog.querySelector("#archiveCareerStats");
    stats.innerHTML = `<div><strong>${currentScores.length.toLocaleString()}</strong><span>${esc(sourceYear)} recorded segments</span></div><div><strong>${Number(career.rounds || 0).toLocaleString()}</strong><span>Career rounds</span></div><div><strong>${Number(career.segments || 0).toLocaleString()}</strong><span>Career segments</span></div><div><strong>${Number(career.podiums || 0).toLocaleString()}</strong><span>Career podiums</span></div>`;
    const breakdown = career.breakdown.length ? `<div class="archive-career-breakdown"><h4>Career results by series and class</h4><div class="table"><table><thead><tr><th>Series</th><th>Class</th><th>Rounds</th><th>Recorded Segments</th><th>Podiums</th></tr></thead><tbody>${career.breakdown.map(item => `<tr><td>${esc(item.series)}</td><td>${esc(item.division)}</td><td>${item.rounds.toLocaleString()}</td><td>${item.segments.toLocaleString()}</td><td>${item.podiums.toLocaleString()}</td></tr>`).join("")}</tbody></table></div></div>` : "";
    const recent = career.records.slice(0, 10);
    const older = career.records.slice(10);
    const columns = `<div class="table"><table><thead><tr><th>Season</th><th>Series</th><th>Class / Session</th><th>Number</th><th>Manufacturer</th><th>Race Team</th><th>Event / Round</th><th>Finish</th><th>Bonuses</th><th>Race Date</th></tr></thead><tbody>${recent.map(record => historyRow(record, profileAthlete)).join("")}</tbody></table></div>`;
    const olderTable = older.length ? `<details class="historical-profile-season"><summary>Show ${older.length.toLocaleString()} older scored segment${older.length === 1 ? "" : "s"}</summary><div class="table"><table><thead><tr><th>Season</th><th>Series</th><th>Class / Session</th><th>Number</th><th>Manufacturer</th><th>Race Team</th><th>Event / Round</th><th>Finish</th><th>Bonuses</th><th>Race Date</th></tr></thead><tbody>${older.map(record => historyRow(record, profileAthlete)).join("")}</tbody></table></div></details>` : "";
    const warning = career.missingYears.length ? `<p class="muted">Some season files could not be loaded: ${career.missingYears.join(", ")}. Displayed career totals include the seasons that were available.</p>` : "";
    const resultBlock = career.records.length ? `${breakdown}${columns}${olderTable}` : '<p class="muted">No scored race results have been recorded for this athlete in the saved seasons.</p>';
    dialog.querySelector("#archiveProfileResults").innerHTML = `<div class="athlete-detail-results-heading"><h3>Most Recent Scored Results</h3><span>${career.records.length.toLocaleString()} results · ${new Set(career.records.map(record => record.seasonYear)).size} seasons</span></div>${resultBlock}${warning}<p class="archive-career-footnote">Rounds count each scheduled event once within a series, even when multiple motos or qualifying sessions are recorded.</p>`;
  } catch (error) {
    if (request !== state.profileRequest || !dialog.isConnected) return;
    dialog.querySelector("#archiveProfileResults").innerHTML = `<div class="athlete-detail-results-heading"><h3>Most Recent Scored Results</h3></div><p class="muted">${esc(error.message || "The athlete history could not be loaded.")}</p>`;
  }
}

const HISTORY_SERIES_ORDER = ["SMX", "Triple Crown Series", "MXGP", "MXON", "MotoGP", "F1"];
function historySeriesLabel(record) {
  const raw = clean(record.series || record.division || record.riderClass || "Unknown");
  const key = norm(raw);
  if (["can", "can250", "can450", "tcs", "triplecrownseries"].includes(key)) return "Triple Crown Series";
  return raw;
}
function historySortSeries(values) {
  return [...values].sort((a, b) => {
    const ai = HISTORY_SERIES_ORDER.findIndex(value => norm(value) === norm(a));
    const bi = HISTORY_SERIES_ORDER.findIndex(value => norm(value) === norm(b));
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi) || a.localeCompare(b);
  });
}
function latestHistoryRecord(a, b) {
  if (!a) return b;
  if (!b) return a;
  // Season year is the primary chronology. Import/recorded timestamps can be
  // newer for an older season when historical data is corrected later.
  const aYear = Number(a.seasonYear || 0);
  const bYear = Number(b.seasonYear || 0);
  if (aYear !== bYear) return bYear > aYear ? b : a;
  const aDate = Date.parse(a.eventDate || a.raceDate || a.date || "") || Date.parse(a.recordedAt || "") || 0;
  const bDate = Date.parse(b.eventDate || b.raceDate || b.date || "") || Date.parse(b.recordedAt || "") || 0;
  if (aDate !== bDate) return bDate > aDate ? b : a;
  const aRound = Number(a.round || a.roundNumber || 0);
  const bRound = Number(b.round || b.roundNumber || 0);
  return bRound > aRound ? b : a;
}
function historyRiderIdentity(record) {
  // Rider IDs are not consistently stable across imported historical seasons:
  // a single athlete can have a different ID in each season's roster. Use the
  // normalized athlete name as the cross-season identity, with the ID only as
  // a fallback for records that genuinely have no rider name.
  const name = clean(record?.riderName || record?.athleteName);
  const nameKey = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  if (nameKey) return `name:${nameKey}`;
  const id = clean(record?.riderId || record?.athleteId);
  return id ? `id:${id.toLowerCase()}` : "";
}

function historyAssociationRecord(record, database) {
  const enriched = enrichScore(record, database);
  const rider = asArray(database?.athletes).find(item =>
    (record?.riderId && String(item?.id || item?.riderId || "") === String(record.riderId)) ||
    (record?.riderName && norm(item?.name || item?.riderName) === norm(record.riderName || record.athleteName))
  );
  // Team History represents historical scoring attribution, not today's rider
  // profile. Fantasy SMX's historical correction tool writes riderRaceTeam (and
  // manufacturer) directly onto the selected scoring records. Those saved fields
  // must win even when explicitly empty; a profile is only a fallback for legacy
  // score rows that never stored the attribution fields at all.
  if (Object.prototype.hasOwnProperty.call(record || {}, "riderRaceTeam")) {
    enriched.riderRaceTeam = clean(record.riderRaceTeam);
  } else if (Object.prototype.hasOwnProperty.call(record || {}, "raceTeam")) {
    enriched.riderRaceTeam = clean(record.raceTeam);
  } else if (rider) {
    if (Object.prototype.hasOwnProperty.call(rider, "raceTeam")) enriched.riderRaceTeam = clean(rider.raceTeam);
    else if (Object.prototype.hasOwnProperty.call(rider, "riderRaceTeam")) enriched.riderRaceTeam = clean(rider.riderRaceTeam);
  }
  if (Object.prototype.hasOwnProperty.call(record || {}, "manufacturer")) {
    enriched.manufacturer = clean(record.manufacturer);
  } else if (rider && Object.prototype.hasOwnProperty.call(rider, "manufacturer")) {
    enriched.manufacturer = clean(rider.manufacturer);
  }
  return enriched;
}

function buildEntityHistory(seasons) {
  const result = { teams: new Map(), manufacturers: new Map(), missingYears: [] };
  const definitions = [
    { kind: "teams", field: "riderRaceTeam", counterpart: "manufacturer" },
    { kind: "manufacturers", field: "manufacturer", counterpart: "riderRaceTeam" }
  ];
  for (const [year, database] of seasons) {
    if (database?.error) { result.missingYears.push(Number(year)); continue; }
    for (const original of asArray(database?.scores)) {
      const record = historyAssociationRecord({ ...original, seasonYear: Number(original.seasonYear || year) }, database);
      const athleteName = clean(record.riderName) || "Unknown athlete";
      const athleteKey = historyRiderIdentity(record);
      if (!athleteKey) continue;
      const series = historySeriesLabel(record);
      const season = Number(record.seasonYear || year);
      const eventKey = `${season}|${athleteHistorySeriesKey(record)}|${norm(record.division || record.riderClass)}|${clean(record.scheduledEventId) || `${norm(record.event)}|${clean(record.round)}`}`;
      for (const definition of definitions) {
        const rawLabel = clean(record[definition.field]);
        if (!rawLabel || norm(rawLabel) === "unknownmanufacturer" || norm(rawLabel) === "unknownraceteam") continue;
        const label = definition.kind === "manufacturers" ? (brandKey(rawLabel) || rawLabel) : rawLabel;
        const groupKey = norm(label);
        if (!groupKey) continue;
        const target = result[definition.kind];
        if (!target.has(groupKey)) target.set(groupKey, {
          key: groupKey, label, entries: new Map(), seasons: new Set(), series: new Set(), segments: 0,
          associationCounts: new Map(), manufacturerCounts: new Map()
        });
        const group = target.get(groupKey);
        group.segments++;
        group.seasons.add(season);
        group.series.add(series);
        const association = clean(record[definition.counterpart]);
        if (association) group.associationCounts.set(association, (group.associationCounts.get(association) || 0) + 1);
        const entry = group.entries.get(athleteKey) || {
          key: athleteKey,
          id: clean(record.riderId),
          name: athleteName,
          nationality: clean(record.nationality),
          nationalityRegion: clean(record.nationalityRegion),
          series: new Set(), seasons: new Set(), associations: new Map(), periods: new Map(),
          events: new Set(), segments: 0, latestResult: null, latestNumberRecord: null, latestYear: season,
          number: clean(record.riderNumber), division: clean(record.division || record.riderClass),
          manufacturer: clean(record.manufacturer), raceTeam: clean(record.riderRaceTeam)
        };
        entry.series.add(series);
        entry.seasons.add(season);
        if (association) entry.associations.set(association, (entry.associations.get(association) || 0) + 1);
        if (!entry.periods.has(season)) entry.periods.set(season, { year: season, series: new Set(), associations: new Map(), events: new Set(), segments: 0, latestNumberRecord: null });
        const period = entry.periods.get(season);
        period.series.add(series);
        if (clean(record.riderNumber)) period.latestNumberRecord = latestHistoryRecord(period.latestNumberRecord, record);
        if (association) period.associations.set(association, (period.associations.get(association) || 0) + 1);
        period.events.add(eventKey);
        period.segments++;
        entry.events.add(eventKey);
        entry.segments++;
        entry.latestResult = latestHistoryRecord(entry.latestResult, record);
        if (clean(record.riderNumber)) {
          entry.latestNumberRecord = latestHistoryRecord(entry.latestNumberRecord, record);
        }
        entry.latestYear = Number(entry.latestResult?.seasonYear || season);
        if (entry.latestResult) {
          entry.id = clean(entry.latestResult.riderId || entry.id);
          entry.name = clean(entry.latestResult.riderName || entry.name);
          entry.nationality = clean(entry.latestResult.nationality || entry.nationality);
          entry.nationalityRegion = clean(entry.latestResult.nationalityRegion || entry.nationalityRegion);
          entry.number = clean(entry.latestResult.riderNumber || entry.number);
          entry.division = clean(entry.latestResult.division || entry.latestResult.riderClass || entry.division);
          entry.manufacturer = clean(entry.latestResult.manufacturer || entry.manufacturer);
          entry.raceTeam = clean(entry.latestResult.riderRaceTeam || entry.raceTeam);
        }
        group.entries.set(athleteKey, entry);
      }
    }


  }
  const finalize = (kind, map) => [...map.values()].map(group => {
    const entries = [...group.entries.values()].map(entry => ({
      ...entry,
      number: clean(entry.latestNumberRecord?.riderNumber || entry.number),
      rider: {
        id: entry.id, name: entry.name, number: clean(entry.latestNumberRecord?.riderNumber || entry.number), class: entry.division,
        primarySeries: entry.division || [...entry.series][0] || "",
        secondarySeries: [], manufacturer: entry.manufacturer, raceTeam: entry.raceTeam,
        nationality: entry.nationality, nationalityRegion: entry.nationalityRegion
      },
      series: historySortSeries([...entry.series]),
      seasons: [...entry.seasons].sort((a, b) => b - a),
      associations: [...entry.associations.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(item => item[0]),
      history: [...entry.periods.values()].map(period => {
        const resultAssociations = [...period.associations.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(item => item[0]);
        return {
          year: period.year,
          series: historySortSeries([...period.series]),
          associations: resultAssociations,
          eventCount: period.events.size,
          segments: period.segments,
          latestNumberRecord: period.latestNumberRecord
        };
      }).sort((a, b) => b.year - a.year),
      eventCount: entry.events.size
    })).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
    const dominantAssociation = [...group.associationCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || "";
    return {
      key: group.key, label: group.label, entries, athleteCount: entries.length, segments: group.segments,
      seasons: [...group.seasons].sort((a, b) => b - a), series: historySortSeries([...group.series]),
      dominantAssociation, kind
    };
  }).sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));
  return {
    teams: finalize("teams", result.teams),
    manufacturers: finalize("manufacturers", result.manufacturers),
    missingYears: result.missingYears.sort((a, b) => b - a)
  };
}
async function ensureEntityHistory() {
  if (state.entityHistory) return state.entityHistory;
  if (state.entityHistoryPromise) return state.entityHistoryPromise;
  state.entityHistoryPromise = (async () => {
    const seasons = await loadAllSeasonsForProfile((complete, total, year) => {
      setStatus(`Loading team and manufacturer history… ${complete} of ${total} seasons`, "loading");
    });
    state.entityHistory = buildEntityHistory(seasons);
    const missing = state.entityHistory.missingYears.length;
    setStatus(
      missing
        ? `Connected · loaded history with ${missing} unavailable season${missing === 1 ? "" : "s"}`
        : "Connected · complete team and manufacturer history loaded",
      missing ? "loading" : "connected"
    );
    populateEntityHistoryFilters("teams");
    populateEntityHistoryFilters("manufacturers");
    renderEntityHistory("teams");
    renderEntityHistory("manufacturers");
    return state.entityHistory;
  })();
  try { return await state.entityHistoryPromise; }
  finally { state.entityHistoryPromise = null; }
}
function entityHistoryConfig(kind) {
  return kind === "teams" ? {
    groups: state.entityHistory?.teams || [], entity: "teamHistoryEntity", series: "teamHistorySeries", season: "teamHistorySeason",
    search: "teamHistorySearch", count: "teamHistoryCount", menu: "teamHistoryMenu", detail: "teamHistoryDetail",
    banner: "teamHistoryBanner", summary: "teamHistorySummary", rows: "teamHistoryRiders", empty: "teamHistoryEmpty",
    back: "teamHistoryBack", fieldLabel: "race team", allLabel: "All Race Teams", otherHeading: "Manufacturer", allHeader: "Race Teams"
  } : {
    groups: state.entityHistory?.manufacturers || [], entity: "manufacturerHistoryEntity", series: "manufacturerHistorySeries", season: "manufacturerHistorySeason",
    search: "manufacturerHistorySearch", count: "manufacturerHistoryCount", menu: "manufacturerHistoryMenu", detail: "manufacturerHistoryDetail",
    banner: "manufacturerHistoryBanner", summary: "manufacturerHistorySummary", rows: "manufacturerHistoryRiders", empty: "manufacturerHistoryEmpty",
    back: "manufacturerHistoryBack", fieldLabel: "manufacturer", allLabel: "All Manufacturers", otherHeading: "Race Teams", allHeader: "Manufacturers"
  };
}
function historyEntityBannerHTML(group, kind, variant = "directory") {
  const isTeam = kind === "teams";
  let baseLabel = isTeam ? group.dominantAssociation : group.label;
  let config = {};
  let kicker = isTeam ? "RACE TEAM" : "MANUFACTURER";
  const knownRaceTeam = isTeam ? raceTeamBrand(group.label) : null;
  if (knownRaceTeam) {
    // Team History is specifically a race-team directory. Use its configured
    // race-team artwork regardless of the historical series label spelling.
    config = knownRaceTeam;
  } else {
    const manufacturer = isTeam ? (baseLabel || group.label) : group.label;
    const brand = BRAND[brandKey(manufacturer)] || {};
    config = { ...brand, color: mcolor(manufacturer), image: brandImageSource(manufacturer) };
  }
  const color = config.color || (isTeam ? "#344054" : mcolor(group.label));
  const rgb = color.match(/^#([0-9a-f]{6})$/i)?.[1] || "6B7280";
  const channels = [0, 2, 4].map(index => parseInt(rgb.slice(index, index + 2), 16));
  const brightness = (channels[0] * 299 + channels[1] * 587 + channels[2] * 114) / 1000;
  const ink = config.ink || (brightness > 160 ? "#111318" : "#FFFFFF");
  const fit = config.fit === "square" ? "square" : config.fit === "wide" ? "wide" : "standard";
  const image = config.image || "";
  const fallback = config.fallbackImage || "";
  const display = esc(group.label);
  const label = esc(kicker);
  return `<div class="athlete-manufacturer-banner directory-brand-banner" style="--athlete-mfr-color:${esc(color)};--athlete-mfr-ink:${ink}" aria-label="${label}: ${display}"><div class="athlete-manufacturer-banner-brand">${image ? `<img class="athlete-manufacturer-logo ${fit}" src="${esc(image)}" ${fallback ? `data-fallback="${esc(fallback)}"` : ""} alt="${display} ${isTeam ? "race team" : "manufacturer"} logo" loading="lazy" referrerpolicy="no-referrer" onerror="if(this.dataset.fallback){this.src=this.dataset.fallback;this.dataset.fallback='';}else{this.hidden=true;}">` : ""}<div class="athlete-manufacturer-banner-copy"><span>${label}</span><strong>${display}</strong></div></div></div>`;
}
function historyPeriodsForEntry(entry, series, season) {
  return (entry.history || []).filter(period =>
    (!series || period.series.some(value => norm(value) === norm(series))) &&
    (!season || period.year === Number(season))
  );
}
function historySeasonRangeLabel(years) {
  const sorted = [...new Set(years.map(Number).filter(Number.isFinite))].sort((a, b) => a - b);
  if (!sorted.length) return "—";
  return sorted.length === 1 ? String(sorted[0]) : `${sorted[0]}–${sorted[sorted.length - 1]}`;
}
function teamHistoryRowModel(entry, series, season) {
  const periods = historyPeriodsForEntry(entry, series, season);
  if (!periods.length) return null;
  return {
    periods,
    seasonLabel: historySeasonRangeLabel(periods.map(period => period.year)),
    series: historySortSeries([...new Set(periods.flatMap(period => period.series))]),
    associations: [...new Set(periods.flatMap(period => period.associations || []))].sort((a, b) => a.localeCompare(b)),
    latestNumberRecord: periods.reduce((latest, period) => latestHistoryRecord(latest, period.latestNumberRecord), null),
    eventCount: periods.reduce((sum, period) => sum + Number(period.eventCount || 0), 0)
  };
}
function teamHistoryRiderNumberForSort(entry, model) {
  // Match the exact number source used by historyAthleteButtonHTML: a filtered
  // team-tenure record first, then the rider's latest saved record/profile.
  const record = model?.latestNumberRecord || entry?.latestNumberRecord || entry?.latestResult || {};
  return clean(record.riderNumber || entry?.rider?.number || entry?.number || "");
}
function compareTeamHistoryRiders(a, b) {
  const aPlate = teamHistoryRiderNumberForSort(a.entry, a.model);
  const bPlate = teamHistoryRiderNumberForSort(b.entry, b.model);
  const aDigits = aPlate.match(/\d+/);
  const bDigits = bPlate.match(/\d+/);
  const aNumber = aDigits ? Number(aDigits[0]) : Number.POSITIVE_INFINITY;
  const bNumber = bDigits ? Number(bDigits[0]) : Number.POSITIVE_INFINITY;
  return aNumber - bNumber ||
    aPlate.localeCompare(bPlate, undefined, { numeric: true, sensitivity: "base" }) ||
    String(a.entry?.name || "").localeCompare(String(b.entry?.name || ""), undefined, { sensitivity: "base" });
}
function historyMatches(group, entry, series, season, search) {
  if (!historyPeriodsForEntry(entry, series, season).length) return false;
  if (!search) return true;
  return norm([group.label, entry.name, entry.number, entry.manufacturer, entry.raceTeam, ...entry.series, ...entry.associations].join(" ")).includes(norm(search));
}
function historyAthleteButtonHTML(entry, filteredNumberRecord = null) {
  const result = entry.latestResult || {};
  const record = filteredNumberRecord || entry.latestNumberRecord || result;
  const rider = entry.rider || {};
  const year = entry.latestYear || result.seasonYear || state.selectedYear;
  const number = record.riderNumber ? athleteHistoryNumberPlateHTML(rider, record) : athleteProfileNumberPlateHTML(rider);
  return `<button type="button" class="archive-athlete-link" data-open-athlete="${esc(entry.id || "")}" data-open-athlete-name="${esc(entry.name)}" data-open-athlete-class="${esc(entry.division || rider.class || "")}" data-open-athlete-year="${esc(year)}">${athleteFlagPairHTML(entry.nationality, entry.nationalityRegion)}${number}<span class="archive-athlete-name-label">${esc(entry.name)}</span></button>`;
}
function populateEntityHistoryFilters(kind) {
  if (!state.entityHistory) return;
  const config = entityHistoryConfig(kind);
  const groups = config.groups;
  const entitySelect = $(config.entity);
  const seriesSelect = $(config.series);
  const seasonSelect = $(config.season);
  if (!entitySelect || !seriesSelect || !seasonSelect) return;
  const selectedEntity = entitySelect.value;
  const selectedSeries = seriesSelect.value;
  const selectedSeason = seasonSelect.value;
  fillSelect(entitySelect, groups.map(group => ({ value: group.key, label: group.label })), config.allLabel, selectedEntity);
  const series = historySortSeries([...new Set(groups.flatMap(group => group.series))]);
  fillSelect(seriesSelect, series.map(value => ({ value, label: value })), "All series", selectedSeries);
  const years = [...new Set(groups.flatMap(group => group.seasons))].sort((a, b) => b - a);
  fillSelect(seasonSelect, years.map(year => ({ value: String(year), label: String(year) })), "All seasons", selectedSeason, false);
}
function renderEntityHistory(kind) {
  if (!state.entityHistory) return;
  const config = entityHistoryConfig(kind);
  const entitySelect = $(config.entity);
  if (!entitySelect) return;
  const selectedKey = entitySelect.value;
  const series = $(config.series).value;
  const season = $(config.season).value;
  const search = clean($(config.search).value);
  const groups = config.groups;
  const selected = selectedKey ? groups.find(group => group.key === selectedKey) : null;
  const detail = $(config.detail);
  const menu = $(config.menu);
  const rows = $(config.rows);
  const banner = $(config.banner);
  const summary = $(config.summary);
  const count = $(config.count);
  const empty = $(config.empty);
  if (selected) {
    menu.hidden = true;
    detail.hidden = false;
    banner.innerHTML = historyEntityBannerHTML(selected, kind, "profile");
    const entries = selected.entries.filter(entry => historyMatches(selected, entry, series, season, search));
    if (kind === "teams") {
      // A race-team roster shows one row per athlete across the selected
      // team's full recorded tenure. The number plate comes from that rider's
      // most recent non-empty number recorded for this specific team.
      const displayEntries = entries.map(entry => ({ entry, model: teamHistoryRowModel(entry, series, season) }))
        .filter(item => item.model)
        .sort(compareTeamHistoryRiders);
      const visibleYears = [...new Set(displayEntries.flatMap(item => item.model.periods.map(period => period.year)))];
      summary.textContent = `${displayEntries.length.toLocaleString()} athlete${displayEntries.length === 1 ? "" : "s"} · Seasons: ${historySeasonRangeLabel(visibleYears)}`;
      const tableRows = displayEntries.map(({ entry, model }) => {
        const associationHTML = model.associations.map(value => manufacturerBadge(value)).join(" ") || "—";
        const eventCount = model.eventCount ? model.eventCount.toLocaleString() : "—";
        return `<tr><td>${historyAthleteButtonHTML(entry, model.latestNumberRecord)}</td><td>${esc(model.seasonLabel)}</td><td class="series">${esc(model.series.join(" · "))}</td><td>${associationHTML}</td><td>${eventCount}</td></tr>`;
      }).join("");
      rows.innerHTML = tableRows ? `<table><thead><tr><th>Athlete</th><th>Seasons</th><th>Series</th><th>Manufacturer</th><th>Recorded Events</th></tr></thead><tbody>${tableRows}</tbody></table>` : "";
      empty.hidden = displayEntries.length > 0;
      count.textContent = `${displayEntries.length.toLocaleString()} athletes associated with ${selected.label}${series ? ` · ${series}` : ""}${season ? ` · ${season}` : ""}. Each athlete is listed once.`;
      return;
    }
    // Manufacturer History retains its existing one-row-per-season layout.
    const periods = entries.flatMap(entry => historyPeriodsForEntry(entry, series, season)
      .map(period => ({ entry, period })));
    const seasonLabels = [...new Set(periods.map(item => item.period.year))].sort((a, b) => b - a).join(", ");
    const summaryParts = [`${entries.length.toLocaleString()} athlete${entries.length === 1 ? "" : "s"}`, `${periods.length.toLocaleString()} athlete-season entries`, `Seasons: ${seasonLabels || "—"}`];
    summary.textContent = summaryParts.join(" · ");
    const associationLabel = "Race Team";
    const tableRows = periods.map(({ entry, period }) => {
      const associationHTML = period.associations.map(value => esc(value)).join(" · ") || "—";
      const eventCount = period.eventCount ? period.eventCount.toLocaleString() : "—";
      return `<tr><td>${historyAthleteButtonHTML(entry)}</td><td>${period.year}</td><td class="series">${esc(period.series.join(" · "))}</td><td>${associationHTML}</td><td>${eventCount}</td></tr>`;
    }).join("");
    rows.innerHTML = tableRows ? `<table><thead><tr><th>Athlete</th><th>Season</th><th>Series</th><th>${associationLabel}</th><th>Recorded Events</th></tr></thead><tbody>${tableRows}</tbody></table>` : "";
    empty.hidden = periods.length > 0;
    count.textContent = `${entries.length.toLocaleString()} athletes associated with ${selected.label}${series ? ` · ${series}` : ""}${season ? ` · ${season}` : ""}.`;
    return;
  }
  detail.hidden = true;
  menu.hidden = false;
  banner.innerHTML = "";
  rows.innerHTML = "";
  const visible = groups.map(group => ({ group, entries: group.entries.filter(entry => historyMatches(group, entry, series, season, search)) }))
    .filter(item => item.entries.length > 0 || (!series && !season && !search));
  menu.innerHTML = visible.map(({ group, entries }) => {
    const bannerHTML = historyEntityBannerHTML(group, kind, "directory");
    const yearRange = group.seasons.length ? `${Math.min(...group.seasons)}–${Math.max(...group.seasons)}` : "";
    const meta = `${entries.length.toLocaleString()} athlete${entries.length === 1 ? "" : "s"}${yearRange ? ` · ${yearRange}` : ""}`;
    return `<button type="button" class="directory-choice" data-history-key="${esc(group.key)}" aria-label="View ${esc(group.label)} history">${bannerHTML}<span class="directory-choice-count">${meta}</span></button>`;
  }).join("") || '<p class="muted">No matching entries found.</p>';
  const noun = kind === "teams" ? "race team" : "manufacturer";
  count.textContent = `${visible.length.toLocaleString()} ${noun}${visible.length === 1 ? "" : "s"} shown${series ? ` · ${series}` : ""}${season ? ` · ${season}` : ""}. Select a banner to view its history.`;
}
function bindEntityHistoryPage(kind) {
  const config = entityHistoryConfig(kind);
  [config.entity, config.series, config.season].forEach(id => $(id)?.addEventListener("change", () => renderEntityHistory(kind)));
  $(config.search)?.addEventListener("input", () => renderEntityHistory(kind));
  $(kind === "teams" ? "clearTeamHistorySearch" : "clearManufacturerHistorySearch")?.addEventListener("click", () => { $(config.search).value = ""; renderEntityHistory(kind); });
  $(config.menu)?.addEventListener("click", event => {
    const button = event.target.closest("[data-history-key]");
    if (!button) return;
    $(config.entity).value = button.dataset.historyKey;
    renderEntityHistory(kind);
  });
  $(config.back)?.addEventListener("click", () => { $(config.entity).value = ""; renderEntityHistory(kind); });
}

async function changeRaceSeason(year, force = false, renderOtherViews = true) {
  setStatus(`Loading ${year} season from LeagueSave…`, "loading");
  const database = await loadSeason(year, force);
  state.database = database;
  state.selectedYear = Number(year);
  state.groups = groupScores(database);
  state.raceDisplayGroups = buildRaceDisplayGroups(state.groups);
  state.athletes = database.athletes;
  $("raceSeason").value = String(year);
  $("athleteSeason").value = String(year);
  if ($("championshipSeason") && !$("championshipSeason").value) $("championshipSeason").value = String(year);
  if (renderOtherViews) {
    renderMetrics(database);
    renderRaceFilters(false);
    renderAthleteSeriesFilter();
    renderAthletes();
  }
  const diagnostics = database.sourceDiagnostics;
  if (diagnostics?.reader) {
    setStatus(`Connected · ${year} loaded using the Fantasy SMX season reader`, "connected");
  } else setStatus(`Connected · ${year} season loaded from LeagueSave`, "connected");
}

async function initializeArchive() {
  setStatus("Connecting to LeagueSave…", "loading");
  try {
    const profileRequest = requestedAthleteProfileFromUrl(location.search);
    const hasRequestedProfileYear = Number.isInteger(profileRequest?.year) && profileRequest.year >= 2010 && profileRequest.year <= 2099;
    // The normal landing page needs the season index and the active season.
    // Request them together; /season defaults to the index's activeYear on the
    // server and shares the same in-flight index read instead of waiting for a
    // second browser round trip before starting the season download.
    const indexPromise = apiJson("/seasons");
    const activeSeasonPromise = hasRequestedProfileYear
      ? null
      : apiJson("/season?year=default").then(
          payload => ({ ok: true, payload }),
          error => ({ ok: false, error })
        );
    state.index = await indexPromise;
    state.activeYear = Number(state.index.activeYear || 2027);
    const years = seasonYears();
    if (!years.length) throw new Error("The LeagueSave season index does not contain any saved seasons.");
    const options = years.map(year => ({ value: String(year), label: `${year}${year === state.activeYear ? " · Current" : ""}` }));
    fillSelect($("raceSeason"), options, "", "", false);
    fillSelect($("athleteSeason"), options, "", "", false);
    fillSelect($("championshipSeason"), options, "", String(state.activeYear), false);
    const linkedYear = profileRequest?.year && years.includes(profileRequest.year) ? profileRequest.year : null;
    let defaultYear = linkedYear || (years.includes(state.activeYear) ? state.activeYear : years[0]);
    let database;
    if (activeSeasonPromise && defaultYear === state.activeYear) {
      const prefetched = await activeSeasonPromise;
      if (!prefetched.ok) throw prefetched.error;
      const prefetchedYear = Number(prefetched.payload?.seasonYear || defaultYear);
      if (prefetchedYear === defaultYear) {
        database = normalizeDatabase(prefetched.payload, defaultYear);
        state.seasons.set(defaultYear, database);
      } else database = await loadSeason(defaultYear);
    } else database = await loadSeason(defaultYear);
    // A current season can exist before the first scoring session has been recorded.
    // For a normal archive landing page, open the most recent season that has actual results.
    // A profile deep link keeps its requested season even when that year has no scores yet.
    if (!profileRequest && !database.scores.length) {
      for (const year of years.filter(value => value < defaultYear)) {
        const older = await loadSeason(year);
        if (older.scores.length) { defaultYear = year; database = older; break; }
      }
    }
    await changeRaceSeason(defaultYear);
    const hashViews = { "#race-results": "races", "#championships": "championships", "#athlete-history": "athletes", "#team-history": "teams", "#manufacturer-history": "manufacturers" };
    if (profileRequest) {
      await switchView("athletes");
      const requestedAthlete = resolveRequestedAthleteProfile(database.athletes, profileRequest);
      if (requestedAthlete) await openAthleteProfile(requestedAthlete, defaultYear);
      else {
        if (profileRequest.athleteName) $("athleteSearch").value = profileRequest.athleteName;
        renderAthletes();
        setStatus(`Connected · Could not find ${profileRequest.athleteName || "the requested athlete"} in ${defaultYear}. Search the athlete directory or choose another season.`, "error");
      }
    } else if (hashViews[location.hash]) await switchView(hashViews[location.hash]);
    $("metricSeasons").textContent = years.length.toLocaleString();
    if (!profileRequest && defaultYear !== state.activeYear) setStatus(`Connected · Showing latest scored season ${defaultYear}; ${state.activeYear} is ready for new results`, "connected");
  } catch (error) {
    setStatus(error.message || "Could not connect to LeagueSave.", "error");
    $("raceSummary").innerHTML = `<div class="archive-error"><h3>LeagueSave data is unavailable</h3><p>${esc(error.message || "The archive could not load.")}</p><p class="muted">Check the archive server's GitHub connection settings and refresh this page.</p></div>`;
  }
}

async function switchView(view) {
  const allowed = ["races", "championships", "athletes", "teams", "manufacturers"];
  state.activeView = allowed.includes(view) ? view : "races";
  $("race-results").hidden = state.activeView !== "races";
  $("championships").hidden = state.activeView !== "championships";
  $("athlete-history").hidden = state.activeView !== "athletes";
  $("team-history").hidden = state.activeView !== "teams";
  $("manufacturer-history").hidden = state.activeView !== "manufacturers";
  document.querySelectorAll("[data-view-link]").forEach(link => link.classList.toggle("active", link.dataset.viewLink === state.activeView));
  if (state.activeView === "championships") {
    if (!$("championshipSeason").value) $("championshipSeason").value = String(state.selectedYear);
    const year = Number($("championshipSeason").value);
    if (!state.database || state.selectedYear !== year) await changeRaceSeason(year, false, false);
    renderChampionshipFilters();
    renderChampionships();
  }
  if (state.activeView === "races") {
    if (state.database) { renderMetrics(state.database); renderRaceFilters(false); }
  }
  if (state.activeView === "athletes") {
    if (!state.database) return;
    renderMetrics(state.database);
    $("athleteSeason").value = String(state.selectedYear);
    renderAthleteSeriesFilter();
    renderAthletes();
  }
  if (state.activeView === "teams" || state.activeView === "manufacturers") {
    const countId = state.activeView === "teams" ? "teamHistoryCount" : "manufacturerHistoryCount";
    $(countId).textContent = "Loading historical associations from LeagueSave…";
    try { await ensureEntityHistory(); renderEntityHistory(state.activeView); }
    catch (error) { $(countId).textContent = error.message || "Could not load the history data."; setStatus(error.message || "Could not load history.", "error"); }
  }
}
function bindEvents() {
  $("raceSeason").addEventListener("change", async () => {
    try { await changeRaceSeason(Number($("raceSeason").value)); }
    catch (error) { setStatus(error.message, "error"); }
  });
  $("raceSeries").addEventListener("change", () => renderRaceFilters(false));
  $("raceDivision").addEventListener("change", () => renderRaceFilters(false));
  $("raceEvent").addEventListener("change", renderRaceResults);
  $("raceSort")?.addEventListener("change", renderRaceResults);
  $("raceSearch").addEventListener("input", renderRaceResults);
  $("clearRaceSearch").addEventListener("click", () => { $("raceSearch").value = ""; renderRaceResults(); });
  $("athleteSeason").addEventListener("change", async () => {
    try {
      await changeRaceSeason(Number($("athleteSeason").value));
      switchView("athletes");
    } catch (error) { setStatus(error.message, "error"); }
  });
  $("athleteSeries").addEventListener("change", renderAthletes);
  $("championshipSeason").addEventListener("change", async () => {
    try { await changeRaceSeason(Number($("championshipSeason").value), false, false); renderChampionshipFilters(); renderChampionships(); }
    catch (error) { setStatus(error.message, "error"); }
  });
  $("championshipSeries").addEventListener("change", () => { renderChampionshipFilters(); renderChampionships(); });
  $("championshipDivision").addEventListener("change", renderChampionships);
  $("athleteSearch").addEventListener("input", renderAthletes);
  bindEntityHistoryPage("teams");
  bindEntityHistoryPage("manufacturers");
  $("refreshArchive").addEventListener("click", async () => {
    state.forceReloadAll = true;
    try {
      state.index = await apiJson("/seasons?refresh=1");
      state.activeYear = Number(state.index.activeYear || state.activeYear);
      state.seasons.clear();
      state.seasonPromises.clear();
      state.profileImages.clear();
      state.profileImagePromises.clear();
      state.entityHistory = null;
      state.entityHistoryPromise = null;
      const options = seasonYears().map(year => ({ value: String(year), label: `${year}${year === state.activeYear ? " · Current" : ""}` }));
      fillSelect($("raceSeason"), options, "", String(state.selectedYear || state.activeYear), false);
      fillSelect($("athleteSeason"), options, "", String(state.selectedYear || state.activeYear), false);
      fillSelect($("championshipSeason"), options, "", String(state.selectedYear || state.activeYear), false);
      await changeRaceSeason(state.selectedYear || state.activeYear, true);
      if (state.activeView === "championships") { renderChampionshipFilters(); renderChampionships(); }
      else if (state.activeView === "teams" || state.activeView === "manufacturers") {
        await switchView(state.activeView);
      } else {
        setStatus("Connected · refreshed from the latest LeagueSave base and overrides", "connected");
      }
    } catch (error) { setStatus(error.message, "error"); }
    finally { state.forceReloadAll = false; }
  });
  document.querySelectorAll("[data-view-link]").forEach(link => link.addEventListener("click", event => {
    event.preventDefault();
    switchView(link.dataset.viewLink);
    history.replaceState(null, "", link.getAttribute("href"));
  }));
  document.addEventListener("click", event => {
    const athleteButton = event.target.closest("[data-open-athlete]");
    if (athleteButton) {
      const id = athleteButton.dataset.openAthlete;
      const name = athleteButton.dataset.openAthleteName || "Unknown athlete";
      const sourceYear = Number(athleteButton.dataset.openAthleteYear || state.selectedYear);
      const sourceDatabase = state.seasons.get(sourceYear) || state.database;
      const athlete = sourceDatabase.athletes.find(item => (id && String(item.id || "") === id) || norm(item.name) === norm(name)) || { id, name, class: athleteButton.dataset.openAthleteClass || "", primarySeries: athleteButton.dataset.openAthleteClass || "" };
      openAthleteProfile(athlete, sourceYear);
      return;
    }
    const historyLink = event.target.closest("[data-profile-race-year]");
    if (historyLink) {
      event.preventDefault();
      const dialog = $("athleteDetailDialog");
      renderHistoryRaceDetail(dialog, historyLink.dataset.profileRaceYear, historyLink.dataset.profileRaceId, historyLink.dataset.profileRaceGroup);
      return;
    }
    if (event.target.closest("[data-close-profile]")) { state.profileRequest++; $("athleteDetailDialog").close(); return; }
    if (event.target.closest("[data-close-profile-race]")) {
      const target = $("athleteDetailDialog").querySelector("#athleteRaceDetail");
      target.hidden = true;
      target.innerHTML = "";
    }
  });
  $("athleteDetailDialog").addEventListener("click", event => {
    if (event.target === $("athleteDetailDialog")) $("athleteDetailDialog").close();
  });
}

bindEvents();
initializeArchive();
