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
  athletes: [],
  activeView: "races",
  profileRequest: 0
};

const $ = id => document.getElementById(id);
const clean = value => String(value ?? "").trim();
const norm = value => clean(value).toLowerCase().replace(/[^a-z0-9]/g, "");
const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const asArray = value => Array.isArray(value) ? value : [];
const seriesOrder = ["SMX", "Triple Crown Series", "MXGP", "MXON", "MotoGP", "F1"];

function setStatus(message, mode = "connected") {
  const node = $("archiveStatus");
  if (!node) return;
  node.className = `archive-status ${mode}`;
  $("archiveStatusText").textContent = message;
}

async function apiJson(path) {
  const response = await fetch(`${API}${path}`, { cache: "no-store", headers: { Accept: "application/json" } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Archive request failed (${response.status}).`);
  return payload;
}

function seasonYears() {
  const seasons = state.index?.seasons || {};
  return Object.keys(seasons).map(Number).filter(year => Number.isInteger(year) && year >= 2010 && year <= 2099).sort((a, b) => b - a);
}

async function loadSeason(year, force = false) {
  const target = Number(year);
  if (!Number.isInteger(target) || target < 2010 || target > 2099) throw new Error("Choose a valid season year.");
  if (!force && state.seasons.has(target)) return state.seasons.get(target);
  if (!force && state.seasonPromises.has(target)) return state.seasonPromises.get(target);
  const promise = (async () => {
    const database = await apiJson(`/season?year=${encodeURIComponent(target)}`);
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
    teams: asArray(source.kaiserFantasyTeams)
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

function resolveScheduledEvent(record, schedule) {
  const scheduledId = clean(record.scheduledEventId);
  if (scheduledId) {
    const exact = schedule.find(item => String(item.id || "") === scheduledId);
    if (exact) return exact;
  }
  const sameSeries = schedule.filter(item => !record.series || norm(item.series) === norm(record.series));
  const round = clean(record.round);
  const event = norm(record.event);
  const sameRound = round ? sameSeries.filter(item => clean(item.round) === round) : sameSeries;
  const roundAndName = event ? sameRound.filter(item => norm(item.name) === event) : [];
  if (roundAndName.length === 1) return roundAndName[0];
  if (sameRound.length === 1) return sameRound[0];
  const sameName = event ? sameSeries.filter(item => norm(item.name) === event) : [];
  return sameName.length === 1 ? sameName[0] : null;
}

function enrichScore(record, database) {
  const scheduled = resolveScheduledEvent(record, database.schedule);
  const rider = database.athletes.find(item =>
    (record.riderId && String(item.id || "") === String(record.riderId)) ||
    (record.riderName && norm(item.name) === norm(record.riderName))
  );
  let phase = clean(record.scoringPhase || record.phase);
  if (norm(record.series) === "triplecrownseries" || norm(record.series) === "tcs") {
    if (["race1", "moto1"].includes(norm(phase))) phase = "Moto 1";
    if (["race2", "moto2"].includes(norm(phase))) phase = "Moto 2";
  }
  return {
    ...record,
    event: clean(record.event || scheduled?.name),
    eventDate: clean(scheduled?.date || record.eventDate),
    round: record.round ?? scheduled?.round ?? "",
    eventType: clean(record.eventType || scheduled?.eventType),
    scoringPhase: phase,
    riderName: clean(record.riderName || record.athleteName || rider?.name || "Unknown athlete"),
    riderNumber: clean(record.riderNumber || rider?.number),
    manufacturer: clean(record.manufacturer || rider?.manufacturer || "Unknown Manufacturer"),
    riderRaceTeam: clean(record.riderRaceTeam || record.raceTeam || rider?.raceTeam),
    nationality: clean(record.nationality || rider?.nationality),
    teamName: clean(record.teamName || "Unrostered / Free Agent")
  };
}

function groupScores(database) {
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
  return [...groups.values()].map(group => ({ ...group, records: group.records.slice().sort((a, b) => Number(a.place || 999) - Number(b.place || 999)) })).sort(compareGroups);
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
  const bg = clean(record.riderNumberPlateBackgroundAtScoring);
  const ink = clean(record.riderNumberPlateInkAtScoring);
  if (/^#[0-9a-f]{6}$/i.test(bg) && /^#[0-9a-f]{6}$/i.test(ink)) return [bg, ink];
  const division = norm(record.division || record.riderClass);
  const series = norm(record.series);
  if (record.riderPointsLeaderAtScoring === true) return ["#E60012", "#FFFFFF"];
  if (division === "250" || division === "mx2" || division === "can250") return ["#000000", "#FFFFFF"];
  if (division === "450" || division === "mxgp" || division === "can450") return ["#FFFFFF", "#000000"];
  if (division === "f1" || division === "motogp") {
    const teamColor = clean(record.riderTeamColorAtScoring || record.riderTeamAccentAtScoring);
    return ["#000000", /^#[0-9a-f]{6}$/i.test(teamColor) ? teamColor : "#D1D5DB"];
  }
  if (series === "smx" && record.riderSMXChampionAtScoring) return ["#6B2FB9", "#F2D16B"];
  if (series === "triplecrownseries" && record.riderTripleCrownChampionAtScoring) return ["#6B2FB9", "#F2D16B"];
  if (["mxgp", "f1", "motogp"].includes(series) && record.riderWorldChampionAtScoring) return ["#000000", "#F2D16B"];
  if (division.startsWith("mxon")) return division === "mxonmx2" ? ["#000000", "#FFFFFF"] : ["#FFFFFF", "#000000"];
  const manufacturer = norm(record.manufacturer);
  const colors = { honda: "#E60012", yamaha: "#003399", ktm: "#F36C21", gasgas: "#E60012", kawasaki: "#006B3F", suzuki: "#D71920", husqvarna: "#00529B", ducati: "#800020", aprilia: "#5D3A9B", triumph: "#202020", beta: "#D71920" };
  return [colors[manufacturer] || "#6B7280", "#FFFFFF"];
}

function numberPlate(record) {
  const number = clean(record.riderNumber).replace(/^#+/, "");
  if (!number) return '<span class="race-number-slot" aria-hidden="true"></span>';
  const [background, ink] = plateColors(record);
  const mxon = norm(record.division || record.riderClass).startsWith("mxon");
  const flag = mxon ? nationalityFlag(record.nationality) : "";
  return `<span class="race-number" style="--number-color:${esc(background)};--number-ink:${esc(ink)}" aria-label="Racing number ${esc(number)}">${flag ? `${flag} ` : ""}${esc(number)}</span>`;
}

function nationalityFlag(code) {
  const known = { US: "🇺🇸", CA: "🇨🇦", AU: "🇦🇺", NZ: "🇳🇿", GB: "🇬🇧", FR: "🇫🇷", IT: "🇮🇹", ES: "🇪🇸", DE: "🇩🇪", BE: "🇧🇪", NL: "🇳🇱", CH: "🇨🇭", AT: "🇦🇹", JP: "🇯🇵", BR: "🇧🇷", ZA: "🇿🇦", SE: "🇸🇪", FI: "🇫🇮", DK: "🇩🇰", IE: "🇮🇪", PT: "🇵🇹", MX: "🇲🇽", AR: "🇦🇷", SI: "🇸🇮", CZ: "🇨🇿", NO: "🇳🇴", PL: "🇵🇱", HU: "🇭🇺", EE: "🇪🇪", LV: "🇱🇻", LT: "🇱🇹", RU: "🇷🇺", UA: "🇺🇦", HR: "🇭🇷", GR: "🇬🇷", MC: "🇲🇨", CO: "🇨🇴", CL: "🇨🇱", VE: "🇻🇪", PE: "🇵🇪", TH: "🇹🇭", ID: "🇮🇩", MY: "🇲🇾", PH: "🇵🇭", KR: "🇰🇷", CN: "🇨🇳", TR: "🇹🇷" };
  return known[clean(code).toUpperCase()] || "";
}

function brandColor(value) {
  const key = norm(value);
  const colors = { honda: "#E60012", yamaha: "#003399", ktm: "#F36C21", gasgas: "#E60012", kawasaki: "#006B3F", suzuki: "#D71920", husqvarna: "#00529B", ducati: "#800020", aprilia: "#5D3A9B", triumph: "#E4002B", beta: "#D71920", ford: "#00095B", mercedes: "#00A19B", ferrari: "#DC0000", alpine: "#F08ACB", mclaren: "#D95B00", audi: "#444444", renault: "#F6D500" };
  return colors[key] || "#6B7280";
}

function manufacturerBadge(value) {
  const label = clean(value) || "Unknown Manufacturer";
  const mark = label.split(/\s+/).map(part => part.replace(/[^a-z0-9]/gi, "")[0] || "").join("").slice(0, 2).toUpperCase() || "?";
  return `<span class="archive-manufacturer" style="--brand-color:${brandColor(label)}"><span class="archive-manufacturer-mark">${esc(mark)}</span>${esc(label)}</span>`;
}

function teamColor(record) {
  const color = clean(record.riderTeamColorAtScoring || record.riderManufacturerColorAtScoring);
  if (/^#[0-9a-f]{6}$/i.test(color)) return color;
  return brandColor(record.manufacturer || "");
}

function scoreBonusText(record) {
  return asArray(record.bonuses).length ? record.bonuses.map(esc).join(", ") : "—";
}

function raceResultTable(records, selectedAthlete = null, sourceYear = "") {
  const rows = records.map(record => {
    const selected = selectedAthlete && ((selectedAthlete.id && String(record.riderId || "") === String(selectedAthlete.id)) || norm(record.riderName) === norm(selectedAthlete.name));
    const nameButton = `<button type="button" class="archive-athlete-link" data-open-athlete="${esc(record.riderId || "")}" data-open-athlete-name="${esc(record.riderName)}" data-open-athlete-class="${esc(record.division || record.riderClass || "")}" data-open-athlete-year="${esc(sourceYear || record.seasonYear || "")}">${numberPlate(record)}<span>${esc(record.riderName || "Unknown athlete")}</span></button>`;
    return `<tr class="${selected ? "is-selected-athlete" : ""}"${selected ? ' aria-current="true"' : ""}>
      <td>${esc(ordinalPlace(record.place))}</td>
      <td class="historical-race-color-cell"><span class="archive-team-stripe" style="--historic-team-color:${esc(teamColor(record))}" title="Scoring-time team / manufacturer color"></span></td>
      <td><div class="archive-race-athlete">${nameButton}</div></td>
      <td>${manufacturerBadge(record.manufacturer)}</td>
      <td>${scoreBonusText(record)}</td>
      <td class="points">${Number(record.basePoints || 0).toLocaleString()}</td>
      <td class="points">${Number(record.bonusPoints || 0).toLocaleString()}</td>
      <td class="points"><strong>${Number(record.points || 0).toLocaleString()}</strong></td>
    </tr>`;
  }).join("");
  return `<table><thead><tr><th>Position</th><th></th><th>Athlete</th><th>Brand</th><th>Bonuses</th><th>Finish Points</th><th>Bonus Points</th><th>Total Points</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function fillSelect(select, options, placeholder, selected = "") {
  const current = String(selected || "");
  select.replaceChildren();
  if (placeholder) select.add(new Option(placeholder, ""));
  for (const item of options) select.add(new Option(item.label, item.value));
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
  const seriesValues = seriesDisplaySort([...new Set(state.groups.map(group => group.series).filter(Boolean))]);
  fillSelect($("raceSeries"), seriesValues.map(value => ({ value, label: value })), "All series", oldSeries);
  const selectedSeries = $("raceSeries").value;
  const divisions = [...new Set(state.groups.filter(group => !selectedSeries || norm(group.series) === norm(selectedSeries)).map(group => group.division).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  fillSelect($("raceDivision"), divisions.map(value => ({ value, label: value })), "All classes", oldDivision);
  const selectedDivision = $("raceDivision").value;
  const visible = state.groups.filter(group => (!selectedSeries || norm(group.series) === norm(selectedSeries)) && (!selectedDivision || norm(group.division) === norm(selectedDivision)));
  fillSelect($("raceEvent"), visible.map(group => ({ value: group.key, label: `${formatEventLabel(group)} · ${group.records.length} results${group.eventDate ? ` · ${formatDate(group.eventDate)}` : ""}` })), "Choose a scored session", oldEvent);
  if (!$("raceEvent").value && visible.length) $("raceEvent").value = visible[0].key;
  renderRaceResults();
}

function renderRaceResults() {
  const key = $("raceEvent").value;
  const group = state.groups.find(item => item.key === key);
  const target = $("raceResults");
  const empty = $("raceEmpty");
  if (!group) {
    $("raceSummary").innerHTML = '<h3>No scored session selected</h3>';
    target.innerHTML = "";
    empty.hidden = state.groups.length > 0;
    return;
  }
  const query = norm($("raceSearch").value);
  const filtered = query ? group.records.filter(record => `${record.riderName} ${record.riderNumber} ${record.manufacturer} ${record.riderRaceTeam}`.toLowerCase().includes($("raceSearch").value.toLowerCase().trim()) || norm(`${record.riderName} ${record.riderNumber} ${record.manufacturer} ${record.riderRaceTeam}`).includes(query)) : group.records;
  const heading = [group.series, group.division, group.eventType, group.scoringPhase].filter(Boolean).join(" · ");
  $("raceSummary").innerHTML = `<div><div class="race-subtitle">${esc(heading || "Race classification")}</div><h3>${esc(formatEventLabel(group, false))}</h3><div class="race-meta">${esc(group.year)}${group.eventDate ? ` · ${esc(formatDate(group.eventDate))}` : ""}${group.round ? ` · Round ${esc(group.round)}` : ""}</div></div><div class="race-count">${filtered.length.toLocaleString()} of ${group.records.length.toLocaleString()} classified athletes</div>`;
  target.innerHTML = filtered.length ? raceResultTable(filtered, null, group.year) : "";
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

function athleteSeriesList(athlete) {
  return [...new Set([clean(athlete.primarySeries || athlete.class), ...(Array.isArray(athlete.secondarySeries) ? athlete.secondarySeries : [])].filter(Boolean))];
}

function initAthleteFilters() {
  fillSelect($("athleteSeason"), seasonYears().map(year => ({ value: String(year), label: String(year) })), "");
  $("athleteSeason").value = String(state.selectedYear || state.activeYear);
  renderAthleteSeriesFilter();
  renderAthletes();
}

function renderAthleteSeriesFilter() {
  const old = $("athleteSeries").value;
  const series = seriesDisplaySort([...new Set(state.database.athletes.flatMap(athleteSeriesList))]);
  fillSelect($("athleteSeries"), series.map(value => ({ value, label: value })), "All series", old);
}

function renderAthletes() {
  const search = clean($("athleteSearch").value).toLowerCase();
  const selectedSeries = $("athleteSeries").value;
  const pointsByName = new Map();
  for (const record of state.database.scores) {
    const key = norm(record.riderName || record.athleteName);
    if (!key) continue;
    pointsByName.set(key, (pointsByName.get(key) || 0) + Number(record.points || 0));
  }
  const list = state.database.athletes.filter(athlete => {
    const series = athleteSeriesList(athlete);
    const haystack = [athlete.name, athlete.number, athlete.raceTeam, athlete.manufacturer, ...series].join(" ").toLowerCase();
    return (!search || haystack.includes(search)) && (!selectedSeries || series.some(value => norm(value) === norm(selectedSeries)));
  }).sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base" }));
  const rows = list.map(athlete => {
    const primary = clean(athlete.primarySeries || athlete.class);
    const seriesText = athleteSeriesList(athlete).join(" · ") || "—";
    const points = pointsByName.get(norm(athlete.name)) || 0;
    const recordCount = findAthleteScore(state.database, athlete).length;
    const number = clean(athlete.number) ? `<span class="race-number" style="--number-color:#202331;--number-ink:#e4c16a">${esc(athlete.number)}</span>` : "";
    return `<tr><td><button type="button" class="archive-athlete-link" data-open-athlete="${esc(athlete.id || "")}" data-open-athlete-name="${esc(athlete.name || "")}" data-open-athlete-class="${esc(primary)}">${number}<span>${esc(athlete.name || "Unknown athlete")}</span></button></td><td class="series">${esc(seriesText)}</td><td>${esc(athlete.raceTeam || "—")}</td><td>${manufacturerBadge(athlete.manufacturer || "Unknown Manufacturer")}</td><td class="points">${points.toLocaleString()}</td><td>${recordCount.toLocaleString()}</td></tr>`;
  }).join("");
  $("athleteTable").innerHTML = rows ? `<table><thead><tr><th>Athlete</th><th>Series</th><th>Race Team</th><th>Manufacturer</th><th>Season Points</th><th>Recorded Segments</th></tr></thead><tbody>${rows}</tbody></table>` : "";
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
  const totalPoints = ordered.reduce((sum, record) => sum + Number(record.points || 0), 0);
  const rounds = new Set(ordered.map(scoreRoundKey));
  const bySeries = new Map();
  for (const record of ordered) {
    const series = clean(record.series || record.riderClass || "Unknown");
    const division = clean(record.division || record.riderClass || "Unknown");
    const key = `${norm(series)}|${norm(division)}`;
    if (!bySeries.has(key)) bySeries.set(key, { series, division, total: 0, rounds: new Set() });
    const group = bySeries.get(key);
    group.total += Number(record.points || 0);
    group.rounds.add(scoreRoundKey(record));
  }
  const averages = [...bySeries.values()].map(group => ({
    ...group,
    rounds: group.rounds.size,
    average: group.rounds.size ? group.total / group.rounds.size : 0
  })).sort((a, b) => a.series.localeCompare(b.series) || a.division.localeCompare(b.division));
  const activeSeasonPoints = ordered.filter(record => Number(record.seasonYear) === Number(state.activeYear)).reduce((sum, record) => sum + Number(record.points || 0), 0);
  return { records: ordered, totalPoints, rounds: rounds.size, average: rounds.size ? totalPoints / rounds.size : 0, averages, activeSeasonPoints, missingYears };
}

function selectedAthleteBanner(record) {
  const color = teamColor(record);
  const manufacturer = clean(record.manufacturer || "Unknown Manufacturer");
  return `<div class="historical-race-selected-athlete" style="--historical-selected-brand-color:${esc(color)};--historical-selected-brand-ink:#fff">
    <div class="historical-race-selected-copy"><span>Selected athlete · ${esc(ordinalPlace(record.place))}</span><strong>${esc(record.riderName || "Unknown athlete")}</strong></div>
    <div class="historical-race-selected-brand-logo-wrap"><span class="historical-race-selected-brand-fallback">${esc(manufacturer)}</span></div>
    <div class="historical-race-selected-number">${numberPlate(record)}</div>
  </div>`;
}

function historyRow(record) {
  const series = clean(record.series || seriesForDivision(record.division || record.riderClass));
  const segment = [clean(record.division || record.riderClass), athleteHistoryDisplayPhase(record)].filter(Boolean).join(" · ") || "—";
  const eventLabel = formatEventLabel(record);
  return `<tr>
    <td>${esc(record.seasonYear || "—")}</td><td class="series">${esc(series || "—")}</td><td>${esc(segment)}</td>
    <td>${numberPlate(record)}</td>
    <td><button type="button" class="archive-profile-event-link" data-profile-race-year="${esc(record.seasonYear)}" data-profile-race-id="${esc(record.id || "")}" data-profile-race-group="${esc(record.resultGroupId || "")}">${esc(eventLabel)} <span aria-hidden="true">↗</span></button></td>
    <td>${esc(ordinalPlace(record.place))}</td><td>${scoreBonusText(record)}</td><td class="points">${Number(record.points || 0).toLocaleString()}</td>
    <td>${esc(record.teamName || "Unrostered / Free Agent")}</td><td>${esc(formatDate(record.eventDate || record.recordedAt))}</td>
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
  dialog._archiveAthlete = athlete;
  const currentDatabase = state.seasons.get(Number(sourceYear)) || state.database;
  const currentScores = findAthleteScore(currentDatabase, athlete);
  const currentPoints = currentScores.reduce((sum, record) => sum + Number(record.points || 0), 0);
  dialog.innerHTML = `<div class="athlete-detail-shell">
    <div class="archive-profile-banner"><strong>Kaiser Motorsports Results Archive</strong><span>Career scoring profile · ${esc(sourceYear)}</span></div>
    <header class="athlete-detail-header"><div><p class="eyebrow">ATHLETE PROFILE</p><h2>${numberPlate({ riderNumber: athlete.number, division: athlete.primarySeries || athlete.class, riderClass: athlete.class, series: athlete.primarySeries || athlete.class, manufacturer: athlete.manufacturer })}<span>${esc(athlete.name || "Unknown athlete")}</span></h2><p class="athlete-detail-affiliations">${esc(athleteSeriesList(athlete).join(" · ") || "Series not listed")}</p></div><button type="button" class="athlete-detail-close" data-close-profile aria-label="Close athlete profile">Close ✕</button></header>
    <div class="athlete-detail-meta"><span>${esc(athlete.raceTeam || "Race team not listed")}</span><span>${esc(athlete.manufacturer || "Manufacturer not listed")}</span></div>
    <div class="athlete-detail-stats" id="archiveCareerStats"><div><strong>${currentPoints.toLocaleString()}</strong><span>${esc(sourceYear)} season points</span></div><div><strong>—</strong><span>Career average / round</span></div><div><strong>—</strong><span>Career rounds scored</span></div><div><strong>—</strong><span>Career scored segments</span></div></div>
    <section class="athlete-detail-results archive-profile-results" id="archiveProfileResults"><div class="athlete-detail-results-heading"><h3>Most Recent Scored Results</h3><span>All saved seasons</span></div><div class="archive-profile-loading">Loading the athlete's saved results across seasons…</div></section>
    <section class="athlete-race-detail archive-race-detail" id="athleteRaceDetail" hidden></section>
  </div>`;
  if (typeof dialog.showModal === "function") { if (!dialog.open) dialog.showModal(); } else dialog.setAttribute("open", "");
  try {
    const seasons = await loadAllSeasonsForProfile((complete, total) => {
      if (request !== state.profileRequest) return;
      const loading = dialog.querySelector(".archive-profile-loading");
      if (loading) loading.textContent = `Loading season files from LeagueSave… ${complete} of ${total}`;
    });
    if (request !== state.profileRequest || !dialog.isConnected) return;
    const career = makeCareerHistory(athlete, seasons);
    const stats = dialog.querySelector("#archiveCareerStats");
    stats.innerHTML = `<div><strong>${Number(career.activeSeasonPoints || 0).toLocaleString()}</strong><span>${esc(state.activeYear)} season points</span></div><div><strong>${Number(career.average || 0).toFixed(2)}</strong><span>Career average / round</span></div><div><strong>${Number(career.rounds || 0).toLocaleString()}</strong><span>Career rounds scored</span></div><div><strong>${Number(career.records.length || 0).toLocaleString()}</strong><span>Career scored segments</span></div>`;
    const averages = career.averages.length ? `<div class="archive-career-breakdown"><h4>Career average by series and class</h4><div class="table"><table><thead><tr><th>Series</th><th>Class</th><th>Career Points</th><th>Rounds</th><th>Average / Round</th></tr></thead><tbody>${career.averages.map(item => `<tr><td>${esc(item.series)}</td><td>${esc(item.division)}</td><td class="points">${Number(item.total).toLocaleString()}</td><td>${item.rounds.toLocaleString()}</td><td class="points">${Number(item.average).toFixed(2)}</td></tr>`).join("")}</tbody></table></div></div>` : "";
    const recent = career.records.slice(0, 10);
    const older = career.records.slice(10);
    const columns = `<div class="table"><table><thead><tr><th>Season</th><th>Series</th><th>Class / Session</th><th>Number</th><th>Event / Round</th><th>Finish</th><th>Bonuses</th><th>Points</th><th>Team at Scoring</th><th>Race Date</th></tr></thead><tbody>${recent.map(historyRow).join("")}</tbody></table></div>`;
    const olderTable = older.length ? `<details class="historical-profile-season"><summary>Show ${older.length.toLocaleString()} older scored segment${older.length === 1 ? "" : "s"}</summary><div class="table"><table><thead><tr><th>Season</th><th>Series</th><th>Class / Session</th><th>Number</th><th>Event / Round</th><th>Finish</th><th>Bonuses</th><th>Points</th><th>Team at Scoring</th><th>Race Date</th></tr></thead><tbody>${older.map(historyRow).join("")}</tbody></table></div></details>` : "";
    const warning = career.missingYears.length ? `<p class="muted">Some season files could not be loaded: ${career.missingYears.join(", ")}. Displayed career totals include the seasons that were available.</p>` : "";
    const resultBlock = career.records.length ? `${averages}${columns}${olderTable}` : '<p class="muted">No scored race results have been recorded for this athlete in the saved seasons.</p>';
    dialog.querySelector("#archiveProfileResults").innerHTML = `<div class="athlete-detail-results-heading"><h3>Most Recent Scored Results</h3><span>${career.records.length.toLocaleString()} results · ${new Set(career.records.map(record => record.seasonYear)).size} seasons</span></div>${resultBlock}${warning}<p class="archive-career-footnote">Career average = points across all saved seasons divided by unique event rounds scored. Multiple motos and qualifying sessions at the same event count as one round. Team totals remain season-specific.</p>`;
  } catch (error) {
    if (request !== state.profileRequest || !dialog.isConnected) return;
    dialog.querySelector("#archiveProfileResults").innerHTML = `<div class="athlete-detail-results-heading"><h3>Most Recent Scored Results</h3></div><p class="muted">${esc(error.message || "The athlete history could not be loaded.")}</p>`;
  }
}

async function changeRaceSeason(year, force = false) {
  setStatus(`Loading ${year} season from LeagueSave…`, "loading");
  const database = await loadSeason(year, force);
  state.database = database;
  state.selectedYear = Number(year);
  state.groups = groupScores(database);
  state.athletes = database.athletes;
  $("raceSeason").value = String(year);
  $("athleteSeason").value = String(year);
  renderMetrics(database);
  renderRaceFilters(false);
  renderAthleteSeriesFilter();
  renderAthletes();
  setStatus(`Connected · ${year} season loaded from LeagueSave`, "connected");
}

async function initializeArchive() {
  setStatus("Connecting to LeagueSave…", "loading");
  try {
    state.index = await apiJson("/seasons");
    state.activeYear = Number(state.index.activeYear || 2027);
    const years = seasonYears();
    if (!years.length) throw new Error("The LeagueSave season index does not contain any saved seasons.");
    const options = years.map(year => ({ value: String(year), label: `${year}${year === state.activeYear ? " · Current" : ""}` }));
    fillSelect($("raceSeason"), options, "");
    fillSelect($("athleteSeason"), options, "");
    let defaultYear = years.includes(state.activeYear) ? state.activeYear : years[0];
    let database = await loadSeason(defaultYear);
    // A current season can exist before the first scoring session has been recorded.
    // For an archive landing page, open the most recent season that has actual results.
    if (!database.scores.length) {
      for (const year of years.filter(value => value < defaultYear)) {
        const older = await loadSeason(year);
        if (older.scores.length) { defaultYear = year; database = older; break; }
      }
    }
    await changeRaceSeason(defaultYear);
    $("metricSeasons").textContent = years.length.toLocaleString();
    if (defaultYear !== state.activeYear) setStatus(`Connected · Showing latest scored season ${defaultYear}; ${state.activeYear} is ready for new results`, "connected");
  } catch (error) {
    setStatus(error.message || "Could not connect to LeagueSave.", "error");
    $("raceSummary").innerHTML = `<div class="archive-error"><h3>LeagueSave data is unavailable</h3><p>${esc(error.message || "The archive could not load.")}</p><p class="muted">Check the archive server's GitHub connection settings and refresh this page.</p></div>`;
  }
}

function switchView(view) {
  state.activeView = view === "athletes" ? "athletes" : "races";
  $("race-results").hidden = state.activeView !== "races";
  $("athlete-history").hidden = state.activeView !== "athletes";
  document.querySelectorAll("[data-view-link]").forEach(link => link.classList.toggle("active", link.dataset.viewLink === state.activeView));
  if (state.activeView === "athletes") {
    if (!state.database) return;
    $("athleteSeason").value = String(state.selectedYear);
    renderAthleteSeriesFilter();
    renderAthletes();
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
  $("raceSearch").addEventListener("input", renderRaceResults);
  $("clearRaceSearch").addEventListener("click", () => { $("raceSearch").value = ""; renderRaceResults(); });
  $("athleteSeason").addEventListener("change", async () => {
    try {
      await changeRaceSeason(Number($("athleteSeason").value));
      switchView("athletes");
    } catch (error) { setStatus(error.message, "error"); }
  });
  $("athleteSeries").addEventListener("change", renderAthletes);
  $("athleteSearch").addEventListener("input", renderAthletes);
  $("refreshArchive").addEventListener("click", async () => {
    try {
      state.index = await apiJson("/seasons");
      state.activeYear = Number(state.index.activeYear || state.activeYear);
      state.seasons.clear();
      const options = seasonYears().map(year => ({ value: String(year), label: `${year}${year === state.activeYear ? " · Current" : ""}` }));
      fillSelect($("raceSeason"), options, "", String(state.selectedYear || state.activeYear));
      fillSelect($("athleteSeason"), options, "", String(state.selectedYear || state.activeYear));
      await changeRaceSeason(state.selectedYear || state.activeYear, true);
      setStatus("Connected · refreshed from LeagueSave", "connected");
    } catch (error) { setStatus(error.message, "error"); }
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
