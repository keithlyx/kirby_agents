import assert from "node:assert/strict";
import test from "node:test";

import { extractFilePathsFromToolInput } from "../../server/lifecycle-spec.mjs";

test("the shared path extractor accepts the Antigravity, OpenCode, and Codex input keys", () => {
  const keys = [
    "TargetFile", "AbsolutePath", "path", "filePath", "File", "SearchPath",
    "file_path", "file", "absolute_path", "target_file",
  ];
  for (const key of keys) {
    assert.deepEqual(
      extractFilePathsFromToolInput("edit", { [key]: "/repo/packages/ui/index.js" }),
      ["packages/ui/index.js"],
      key
    );
  }
  const patch = "*** Update File: src/main.js\n*** Move to: src/app.js";
  assert.deepEqual(
    extractFilePathsFromToolInput("apply_patch", { patch, paths: ["src/app.js", "src/extra.js"] }),
    ["src/app.js", "src/extra.js", "src/main.js"]
  );
});

test("edit guards can retain full identity while display paths remain short", () => {
  const a = "C:\\projects\\a\\lib\\src\\index.js";
  const b = "/projects/b/lib/src/index.js";
  const input = { paths: [a, b, a, "broken\nname"] };
  assert.deepEqual(extractFilePathsFromToolInput("edit", input), ["lib/src/index.js"]);
  assert.deepEqual(extractFilePathsFromToolInput("edit", input, { preservePaths: true }), [a, b]);
});
