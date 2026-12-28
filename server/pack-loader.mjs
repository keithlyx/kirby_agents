/**
 * Optional local custom sprite pack loader for Dreamland Office.
 *
 * Reads ~/.dreamland-office/packs/<packName>/pack.json (or an explicit --pack-dir),
 * validates PNG paths strictly within the pack directory (no path traversal),
 * maps valid overrides to /api/pack-asset/<relPath>, and resolves asset requests safely.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function getDefaultPacksDir() {
  return path.join(os.homedir(), ".dreamland-office", "packs");
}

function emptyPack(warnings = []) {
  return {
    enabled: false,
    name: null,
    version: null,
    dir: null,
    frameWidth: 104,
    frameHeight: 128,
    frames: 9,
    overrides: {},
    warnings,
    resolvePackAsset() {
      return null;
    },
  };
}

function isInsideDir(baseDir, candidatePath) {
  const rel = path.relative(baseDir, candidatePath);
  if (!rel || rel === "") return false;
  if (rel.startsWith("..") || path.isAbsolute(rel)) return false;
  return true;
}

function sanitizeRelativePngPath(rawRel) {
  if (typeof rawRel !== "string") return null;
  if (rawRel.includes("\0")) return null;
  const trimmed = rawRel.trim().replace(/^\/+/, "");
  if (!trimmed) return null;
  // Reject Windows drive letters or backslashes attempting traversal
  if (/^[a-zA-Z]:/.test(trimmed)) return null;
  const normalized = trimmed.replace(/\\/g, "/");
  const segments = normalized.split("/");
  if (segments.some(seg => !seg || seg === "." || seg === "..")) {
    return null;
  }
  const cleanRel = segments.join("/");
  if (!cleanRel.toLowerCase().endsWith(".png")) {
    return null;
  }
  return cleanRel;
}

function resolveSafePng(baseDir, realBaseDir, rawRel) {
  const cleanRel = sanitizeRelativePngPath(rawRel);
  if (!cleanRel) return null;

  const candidate = path.resolve(baseDir, cleanRel);
  if (!isInsideDir(baseDir, candidate)) return null;

  let stat;
  try {
    stat = fs.statSync(candidate);
  } catch {
    return null;
  }
  if (!stat.isFile()) return null;

  let realCandidate;
  try {
    realCandidate = fs.realpathSync(candidate);
  } catch {
    return null;
  }
  if (!isInsideDir(realBaseDir, realCandidate)) return null;

  return { rel: cleanRel, abs: realCandidate };
}

function encodeAssetUrl(rel) {
  return "/api/pack-asset/" + rel.split("/").map(encodeURIComponent).join("/");
}

export function loadSpritePack({ packName = null, packDir = null, packsRoot = null } = {}) {
  const warnings = [];
  if (!packName && !packDir) {
    return emptyPack(warnings);
  }

  let resolvedDir = null;
  if (packDir) {
    resolvedDir = path.resolve(String(packDir));
  } else {
    const cleanName = String(packName).trim();
    if (!cleanName || cleanName.includes("..") || cleanName.includes("/") || cleanName.includes("\\") || cleanName.includes("\0")) {
      warnings.push(`Rejected invalid pack name: ${packName}`);
      return emptyPack(warnings);
    }
    const root = path.resolve(packsRoot || getDefaultPacksDir());
    const candidateDir = path.resolve(root, cleanName);
    if (!isInsideDir(root, candidateDir)) {
      warnings.push(`Rejected pack path outside packs directory: ${packName}`);
      return emptyPack(warnings);
    }
    resolvedDir = candidateDir;
  }

  let realBaseDir;
  try {
    const stat = fs.statSync(resolvedDir);
    if (!stat.isDirectory()) {
      warnings.push(`Pack path is not a directory: ${resolvedDir}`);
      return emptyPack(warnings);
    }
    realBaseDir = fs.realpathSync(resolvedDir);
  } catch {
    warnings.push(`Pack directory not found: ${resolvedDir}`);
    return emptyPack(warnings);
  }

  const manifestPath = path.join(resolvedDir, "pack.json");
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch (err) {
    warnings.push(`Failed to read pack.json: ${err.message}`);
    return emptyPack(warnings);
  }

  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    warnings.push("pack.json must be a JSON object");
    return emptyPack(warnings);
  }

  const overrides = {};
  if (manifest.overrides && typeof manifest.overrides === "object" && !Array.isArray(manifest.overrides)) {
    for (const [castId, spec] of Object.entries(manifest.overrides)) {
      if (!spec || typeof spec !== "object" || Array.isArray(spec)) continue;
      const entry = {};

      if (typeof spec.displayName === "string" && spec.displayName.trim()) {
        entry.displayName = spec.displayName.trim();
      }
      if (spec.portrait != null) {
        const resolved = resolveSafePng(resolvedDir, realBaseDir, spec.portrait);
        if (resolved) {
          entry.portraitUrl = encodeAssetUrl(resolved.rel);
        } else {
          warnings.push(`Ignored invalid portrait override for "${castId}": ${spec.portrait}`);
        }
      }
      if (spec.sheet != null) {
        const resolved = resolveSafePng(resolvedDir, realBaseDir, spec.sheet);
        if (resolved) {
          entry.sheetUrl = encodeAssetUrl(resolved.rel);
        } else {
          warnings.push(`Ignored invalid sheet override for "${castId}": ${spec.sheet}`);
        }
      }

      if (Object.keys(entry).length > 0) {
        overrides[castId] = entry;
      }
    }
  }

  function resolvePackAsset(relPath) {
    if (typeof relPath !== "string") return null;
    let decoded;
    try {
      decoded = relPath
        .replace(/^\/+/, "")
        .split("/")
        .map(seg => decodeURIComponent(seg))
        .join("/");
    } catch {
      return null;
    }
    const resolved = resolveSafePng(resolvedDir, realBaseDir, decoded);
    return resolved ? resolved.abs : null;
  }

  return {
    enabled: true,
    name: typeof manifest.name === "string" && manifest.name.trim() ? manifest.name.trim() : (packName || path.basename(resolvedDir)),
    version: typeof manifest.version === "string" ? manifest.version : "1.0.0",
    dir: realBaseDir,
    frameWidth: Number.isFinite(manifest.frameWidth) ? manifest.frameWidth : 104,
    frameHeight: Number.isFinite(manifest.frameHeight) ? manifest.frameHeight : 128,
    frames: Number.isFinite(manifest.frames) ? manifest.frames : 9,
    overrides,
    warnings,
    resolvePackAsset,
  };
}
