import fs from "node:fs";

export function readJsonFile(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

export function startPolling(poll, pollMs) {
  poll();
  const timer = setInterval(poll, pollMs);
  timer.unref?.();
  return timer;
}
