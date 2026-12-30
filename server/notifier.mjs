/**
 * Outbound webhook notifier for Kirby Agents (zero runtime dependencies).
 *
 * Formats alerts cleanly for Discord, Slack, Telegram Bot API, or generic JSON
 * webhooks, enforces per-(agentId, type) cooldowns, respects `--redact`, and
 * never throws on network failure.
 */

function formatAlertText({ type, agentName, harness, detail, redact }) {
  const who = agentName || "Agent";
  const src = harness ? ` [${harness}]` : "";
  const suffix = redact || !detail ? "" : ` — ${String(detail).slice(0, 180)}`;
  switch (type) {
    case "needs_approval":
      return `✋ Kirby Agents: ${who}${src} needs approval${suffix}`;
    case "failed":
      return `✕ Kirby Agents: ${who}${src} failed${suffix}`;
    case "stalled":
      return `⏱ Kirby Agents: ${who}${src} stalled${suffix}`;
    case "collision":
      return `⚠ Kirby Agents: File collision involving ${who}${src}${suffix}`;
    default:
      return `★ Kirby Agents: ${who}${src} ${type}${suffix}`;
  }
}

export function createWebhookNotifier({
  webhookUrl = "",
  redact = false,
  cooldownMs = 15000,
  fetchImpl = globalThis.fetch,
} = {}) {
  const target = String(webhookUrl || "").trim();
  const lastSent = new Map();

  function buildBody(alert) {
    const text = formatAlertText({ ...alert, redact });
    const lower = target.toLowerCase();
    if (lower.includes("discord.com/api/webhooks/") || lower.includes("discordapp.com/api/webhooks/")) {
      return { content: text };
    }
    if (lower.includes("hooks.slack.com/")) {
      return { text };
    }
    if (lower.includes("api.telegram.org/bot")) {
      let chatId;
      try {
        chatId = new URL(target).searchParams.get("chat_id") || undefined;
      } catch {
        chatId = undefined;
      }
      return chatId ? { chat_id: chatId, text } : { text };
    }
    return {
      source: "kirby-agents",
      type: alert.type,
      agentId: alert.agentId || "",
      agentName: alert.agentName || "",
      harness: alert.harness || "",
      message: text,
      timestamp: Date.now(),
    };
  }

  async function notify(event = {}) {
    if (!target || typeof fetchImpl !== "function") return { sent: false, skipped: "disabled" };
    if (!event.type) return { sent: false, skipped: "missing-type" };

    const agentId = String(event.agent?.id || event.agentId || "global");
    const agentName = String(event.agent?.name || event.agentName || agentId);
    const harness = String(event.agent?.harness || event.harness || "");
    const detail = event.detail || event.agent?.lastError || event.agent?.approvalPrompt || "";
    const key = `${agentId}:${event.type}`;
    const now = Date.now();
    const prev = lastSent.get(key) ?? -Infinity;
    if (now - prev < cooldownMs) {
      return { sent: false, skipped: "cooldown" };
    }
    lastSent.set(key, now);

    const payload = buildBody({ type: event.type, agentId, agentName, harness, detail });
    try {
      const res = await fetchImpl(target, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
          ? AbortSignal.timeout(4000)
          : undefined,
      });
      return { sent: Boolean(res?.ok), status: res?.status ?? 0 };
    } catch {
      return { sent: false, skipped: "network-error" };
    }
  }

  return { notify, enabled: Boolean(target) };
}
