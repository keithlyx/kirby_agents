import { checkAgentFileLock, resolveWorkspaceFile } from "./store-helpers.mjs";

export function createEditLockRegistry({ agents, maybePath, maybeText, updateAgentTelemetry }) {
  const locksByAgent = new Map();

  function checkFileLock(opts = {}) {
    return checkAgentFileLock(agents, locksByAgent, opts, maybePath, maybeText);
  }

  function beginEditLock(id, { files = [], cwd = "", toolName = "", toolId = "" } = {}) {
    if (!agents.has(id)) return false;
    const identities = new Set(files.map((file) => resolveWorkspaceFile(file, cwd)).filter(Boolean));
    if (!identities.size) return false;
    const key = toolId ? "id:" + toolId : "tool:" + toolName + ":" + [...identities].sort().join("|");
    const locks = locksByAgent.get(id) || new Map();
    locks.set(key, { identities, files: [...files], toolName, toolId });
    locksByAgent.set(id, locks);
    return true;
  }

  function releaseEditLock(id, { files = [], cwd = "", toolName = "", toolId = "", all = false } = {}) {
    const locks = locksByAgent.get(id);
    if (!locks) return false;
    const identities = new Set(files.map((file) => resolveWorkspaceFile(file, cwd)).filter(Boolean));
    if (!all && !toolId && !toolName && !identities.size) return false;
    let removed = false;
    for (const [key, lock] of locks) {
      const matches = all || (toolId ? lock.toolId === toolId
        : (!toolName || lock.toolName === toolName)
          && (!identities.size || [...identities].every((file) => lock.identities.has(file))));
      if (matches) { locks.delete(key); removed = true; }
    }
    if (!removed) return false;
    if (!locks.size) locksByAgent.delete(id);
    updateAgentTelemetry(id, { replaceEditingFiles: [...locks.values()].flatMap((lock) => lock.files) });
    return true;
  }

  return {
    checkFileLock,
    beginEditLock,
    releaseEditLock,
    discardAgent: (id) => locksByAgent.delete(id),
    clear: () => locksByAgent.clear(),
  };
}
