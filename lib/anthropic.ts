import Anthropic from "@anthropic-ai/sdk";

let _client: Anthropic | null = null;

export function getClient(): Anthropic {
  if (!_client) {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error("ANTHROPIC_API_KEY is not set");
    }
    _client = new Anthropic();
  }
  return _client;
}

export const MODEL = process.env.AI_DEV_TEAM_MODEL ?? "claude-opus-4-7";

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

const VALID_EFFORTS: readonly Effort[] = [
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
];

export const EFFORT: Effort = (() => {
  const raw = process.env.AI_DEV_TEAM_EFFORT;
  if (raw && (VALID_EFFORTS as readonly string[]).includes(raw)) {
    return raw as Effort;
  }
  return "medium";
})();

export const MAX_CONCURRENCY = (() => {
  const raw = process.env.AI_DEV_TEAM_MAX_CONCURRENCY;
  if (!raw) return 9;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : 9;
})();
