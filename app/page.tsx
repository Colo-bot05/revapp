"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type AgentTaskInfo = { taskId: string; agent: string; role: string };

type StreamEvent =
  | { type: "phase_start"; phase: number; label: string; agents: AgentTaskInfo[] }
  | { type: "agent_start"; phase: number; taskId: string; agent: string; role: string }
  | {
      type: "agent_done";
      phase: number;
      taskId: string;
      agent: string;
      role: string;
      content: string;
      usage: { input: number; output: number; cache_read: number; cache_write: number };
    }
  | { type: "agent_error"; phase: number; taskId: string; agent: string; role: string; error: string }
  | { type: "phase_done"; phase: number }
  | { type: "complete" }
  | { type: "error"; error: string };

interface TaskState {
  phase: number;
  taskId: string;
  agent: string;
  role: string;
  status: "pending" | "running" | "done" | "error";
  content?: string;
  error?: string;
  usage?: { input: number; output: number; cache_read: number; cache_write: number };
}

const AGENT_EMOJI: Record<string, string> = {
  pm: "📋",
  chat: "💬",
  requirements: "📝",
  docs: "📄",
  code: "💻",
  infra: "🛠",
  review: "🔍",
  "test-design": "🧪",
  "test-run": "✅",
};

const AGENT_LABEL: Record<string, string> = {
  pm: "PM AI",
  chat: "Chat AI",
  requirements: "要件定義 AI",
  docs: "資料作成 AI",
  code: "コード実装 AI",
  infra: "インフラ AI",
  review: "レビュー AI",
  "test-design": "テスト作成 AI",
  "test-run": "テスト実施 AI",
};

export default function Home() {
  const [request, setRequest] = useState("");
  const [running, setRunning] = useState(false);
  const [tasks, setTasks] = useState<TaskState[]>([]);
  const [phaseStatus, setPhaseStatus] = useState<Record<number, "running" | "done">>({});
  const [error, setError] = useState<string | null>(null);
  const [openTaskIds, setOpenTaskIds] = useState<Set<string>>(new Set());
  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [tasks, phaseStatus]);

  const toggleOpen = (taskId: string) => {
    setOpenTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const stop = useCallback(() => {
    abortRef.current?.abort();
    setRunning(false);
  }, []);

  const submit = useCallback(async () => {
    const text = request.trim();
    if (!text || running) return;

    setRunning(true);
    setError(null);
    setTasks([]);
    setPhaseStatus({});
    setOpenTaskIds(new Set());

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request: text }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const errBody = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status}: ${errBody || res.statusText}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split("\n\n");
        buffer = parts.pop() ?? "";

        for (const part of parts) {
          const line = part.trim();
          if (!line || line.startsWith(":")) continue;
          if (!line.startsWith("data:")) continue;
          const json = line.slice(5).trim();
          if (!json) continue;

          let evt: StreamEvent;
          try {
            evt = JSON.parse(json) as StreamEvent;
          } catch {
            continue;
          }
          handleEvent(evt);
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        // user cancelled
      } else {
        const message = err instanceof Error ? err.message : String(err);
        setError(message);
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  }, [request, running]);

  function handleEvent(evt: StreamEvent) {
    if (evt.type === "phase_start") {
      setPhaseStatus((prev) => ({ ...prev, [evt.phase]: "running" }));
      setTasks((prev) => [
        ...prev,
        ...evt.agents.map<TaskState>((a) => ({
          phase: evt.phase,
          taskId: a.taskId,
          agent: a.agent,
          role: a.role,
          status: "pending",
        })),
      ]);
    } else if (evt.type === "agent_start") {
      setTasks((prev) =>
        prev.map((t) => (t.taskId === evt.taskId ? { ...t, status: "running" } : t)),
      );
    } else if (evt.type === "agent_done") {
      setTasks((prev) =>
        prev.map((t) =>
          t.taskId === evt.taskId
            ? { ...t, status: "done", content: evt.content, usage: evt.usage }
            : t,
        ),
      );
    } else if (evt.type === "agent_error") {
      setTasks((prev) =>
        prev.map((t) =>
          t.taskId === evt.taskId ? { ...t, status: "error", error: evt.error } : t,
        ),
      );
    } else if (evt.type === "phase_done") {
      setPhaseStatus((prev) => ({ ...prev, [evt.phase]: "done" }));
    } else if (evt.type === "error") {
      setError(evt.error);
    }
  }

  const phaseGroups = groupByPhase(tasks);

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col safe-top safe-bottom">
      <header className="sticky top-0 z-10 border-b border-border bg-bg/90 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold tracking-tight">
            <span className="mr-2">🤖</span>AI Dev Team
          </h1>
          {running ? (
            <button
              onClick={stop}
              className="rounded-md border border-border bg-panel px-3 py-1 text-xs text-muted hover:text-white"
            >
              停止
            </button>
          ) : null}
        </div>
        <p className="mt-1 text-xs text-muted">
          9 体の AI（PM/Chat/要件/資料/コード/インフラ/レビュー/テスト×2）が並列で動きます
        </p>
      </header>

      <section className="flex-1 px-4 py-4">
        {tasks.length === 0 && !running ? (
          <EmptyState />
        ) : (
          <div className="space-y-4">
            {phaseGroups.map(({ phase, label, items }) => (
              <PhaseCard
                key={phase}
                phase={phase}
                label={label}
                status={phaseStatus[phase]}
                tasks={items}
                openTaskIds={openTaskIds}
                onToggle={toggleOpen}
              />
            ))}
          </div>
        )}

        {error ? (
          <div className="mt-4 rounded-md border border-red-700 bg-red-900/30 p-3 text-sm text-red-200">
            エラー: {error}
          </div>
        ) : null}

        <div ref={scrollEndRef} />
      </section>

      <footer className="sticky bottom-0 border-t border-border bg-bg/95 px-4 py-3 backdrop-blur">
        <textarea
          value={request}
          onChange={(e) => setRequest(e.target.value)}
          placeholder="作りたいものを書いてください（例: 社内タスク管理アプリを作って）"
          rows={3}
          className="w-full resize-none rounded-md border border-border bg-panel p-3 text-sm text-white placeholder-muted outline-none focus:border-accent"
          disabled={running}
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-[11px] text-muted">
            Enterキーは改行 / 送信はボタンから
          </span>
          <button
            onClick={submit}
            disabled={running || !request.trim()}
            className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-bg disabled:cursor-not-allowed disabled:opacity-50"
          >
            {running ? "実行中…" : "AIチームを起動"}
          </button>
        </div>
      </footer>
    </main>
  );
}

function groupByPhase(tasks: TaskState[]): { phase: number; label: string; items: TaskState[] }[] {
  const labels: Record<number, string> = {
    1: "Phase 1: ヒアリング & プラン",
    2: "Phase 2: 要件 & 提案",
    3: "Phase 3: 設計 & テスト計画",
    4: "Phase 4: 実装",
    5: "Phase 5: 検証",
    6: "Phase 6: 取りまとめ",
  };
  const map = new Map<number, TaskState[]>();
  for (const t of tasks) {
    const arr = map.get(t.phase) ?? [];
    arr.push(t);
    map.set(t.phase, arr);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a - b)
    .map(([phase, items]) => ({ phase, label: labels[phase] ?? `Phase ${phase}`, items }));
}

function PhaseCard({
  phase,
  label,
  status,
  tasks,
  openTaskIds,
  onToggle,
}: {
  phase: number;
  label: string;
  status?: "running" | "done";
  tasks: TaskState[];
  openTaskIds: Set<string>;
  onToggle: (taskId: string) => void;
}) {
  return (
    <div className="rounded-lg border border-border bg-panel/60">
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <span className="text-sm font-medium">{label}</span>
        <PhaseBadge status={status} />
      </div>
      <ul className="divide-y divide-border">
        {tasks.map((t) => (
          <li key={t.taskId} className="px-3 py-2 text-sm">
            <button
              onClick={() => t.content && onToggle(t.taskId)}
              className="flex w-full items-center justify-between text-left"
            >
              <span className="flex items-center gap-2">
                <span aria-hidden>{AGENT_EMOJI[t.agent] ?? "🤖"}</span>
                <span>
                  <span className="font-medium">{AGENT_LABEL[t.agent] ?? t.agent}</span>
                  <span className="ml-2 text-xs text-muted">{t.role}</span>
                </span>
              </span>
              <StatusBadge status={t.status} />
            </button>
            {t.content && openTaskIds.has(t.taskId) ? (
              <pre className="mt-2 max-h-[60vh] overflow-auto rounded-md border border-border bg-bg p-3 text-xs leading-relaxed text-[#cdd6e4]">
                {t.content}
              </pre>
            ) : null}
            {t.error ? (
              <pre className="mt-2 rounded-md border border-red-700 bg-red-900/30 p-2 text-xs text-red-200">
                {t.error}
              </pre>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function PhaseBadge({ status }: { status?: "running" | "done" }) {
  if (status === "running")
    return <span className="text-xs text-accent">実行中…</span>;
  if (status === "done") return <span className="text-xs text-emerald-400">完了</span>;
  return <span className="text-xs text-muted">待機</span>;
}

function StatusBadge({ status }: { status: TaskState["status"] }) {
  if (status === "pending") return <span className="text-xs text-muted">待機</span>;
  if (status === "running")
    return (
      <span className="flex items-center gap-1 text-xs text-accent">
        <span className="inline-block h-1.5 w-1.5 animate-ping rounded-full bg-accent" />
        実行中
      </span>
    );
  if (status === "done") return <span className="text-xs text-emerald-400">✓ 完了</span>;
  return <span className="text-xs text-red-400">エラー</span>;
}

function EmptyState() {
  return (
    <div className="rounded-lg border border-dashed border-border bg-panel/40 p-6 text-center text-sm text-muted">
      <p className="mb-2 text-base font-medium text-white">AI 開発チームの起動方法</p>
      <p>下のボックスに作りたいものを書いて、「AIチームを起動」を押してください。</p>
      <p className="mt-2 text-xs">
        9 体の AI が 6 フェーズ（ヒアリング → 要件 → 設計 → 実装 → 検証 → 取りまとめ）に
        分かれて並列で動きます。
      </p>
    </div>
  );
}
