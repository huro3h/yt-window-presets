import { NONE, pick, pickResult, urlCandidates } from "./window-presets/core/rules.js";

export function isYouTubeHost(url) {
  try {
    return /^(www\.)?youtube\.com$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function isYouTubeVideoPage(url) {
  if (!isYouTubeHost(url)) return false;
  const { pathname } = new URL(url);
  return (
    pathname === "/watch" ||
    /^\/live\/[^/]+$/.test(pathname) ||
    /^\/(@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)\/live\/?$/.test(pathname)
  );
}

export function reportMatches(report, url) {
  if (!report || typeof url !== "string") return false;
  const strip = (s) => String(s).split("#")[0];
  if (strip(report.url) !== strip(url)) return false;
  const u = new URL(url);
  if (u.pathname === "/watch") return report.videoId === u.searchParams.get("v");
  return true;
}

export function foldText(s) {
  return String(s).normalize("NFKC").toLowerCase();
}

export function normalizeKeyword(input) {
  if (typeof input !== "string") return null;
  const s = input.trim();
  return s || null;
}

export function titleCandidates(presets, title) {
  const t = foldText(title || "").trim();
  if (!t) return [];
  const out = [];
  (presets || []).forEach((preset, rank) => {
    if ((preset.keywords || []).some((k) => foldText(k) && t.includes(foldText(k)))) {
      out.push({ preset, by: "title", rank });
    }
  });
  return out;
}

export function portraitCandidates(presets, orientation) {
  if (orientation !== "portrait") return [];
  const out = [];
  (presets || []).forEach((preset, rank) => {
    if (preset.portrait) out.push({ preset, by: "portrait", rank });
  });
  return out;
}

export function resolveYouTube(presets, url, report) {
  if (!isYouTubeHost(url)) return undefined;
  if (!isYouTubeVideoPage(url)) return { ...NONE, notLive: true };
  if (!reportMatches(report, url)) return { ...NONE, pending: true };
  if (!report.isLive) return { ...NONE, notLive: true };
  const known = [...urlCandidates(presets, url), ...titleCandidates(presets, report.title)];
  if (report.orientation == null) {
    const best = pick(known);
    const waiting = (presets || []).some((p, rank) => p.portrait && (!best || rank < best.rank));
    if (waiting) return { ...NONE, pending: true };
  }
  const matched = pickResult([...known, ...portraitCandidates(presets, report.orientation)]);
  if (matched.preset) return matched;
  const fallback = (presets || []).find((p) => p.isDefault);
  return fallback ? { ...NONE, preset: fallback, by: "default" } : NONE;
}

export function migratePriority(presets) {
  if (!(presets || []).some((p) => "priority" in p)) return null;
  const num = (p) => (Number.isFinite(Number(p.priority)) ? Number(p.priority) : 0);
  return presets
    .map((p, i) => ({ p, i }))
    .sort((a, b) => num(b.p) - num(a.p) || a.i - b.i)
    .map(({ p }) => {
      const { priority, ...rest } = p;
      return rest;
    });
}

export function exportPreset(p) {
  return { keywords: p.keywords || [], isDefault: !!p.isDefault, portrait: !!p.portrait };
}

export function importPreset(p, state) {
  const isDefault = p.isDefault === true && !state.hasDefault;
  state.hasDefault ||= isDefault;
  return {
    keywords: [...new Set((Array.isArray(p.keywords) ? p.keywords : []).map(normalizeKeyword).filter(Boolean))],
    ...(isDefault ? { isDefault: true } : {}),
    ...(p.portrait === true ? { portrait: true } : {}),
  };
}
