import { AGENTS, type AgentId } from "./agents";
import { EFFORT, MODEL, getClient } from "./anthropic";

export type StreamEvent =
  | { type: "phase_start"; phase: number; label: string; agents: AgentTaskInfo[] }
  | { type: "agent_start"; phase: number; taskId: string; agent: AgentId; role: string }
  | {
      type: "agent_done";
      phase: number;
      taskId: string;
      agent: AgentId;
      role: string;
      content: string;
      usage: { input: number; output: number; cache_read: number; cache_write: number };
    }
  | { type: "agent_error"; phase: number; taskId: string; agent: AgentId; role: string; error: string }
  | { type: "phase_done"; phase: number }
  | { type: "complete" }
  | { type: "error"; error: string };

export interface AgentTaskInfo {
  taskId: string;
  agent: AgentId;
  role: string;
}

interface AgentTask extends AgentTaskInfo {
  buildUserMessage: (ctx: PhaseContext) => string;
  maxTokens?: number;
}

interface PhaseDef {
  number: number;
  label: string;
  tasks: AgentTask[];
}

interface PhaseContext {
  userRequest: string;
  outputs: Record<string, string>;
}

function asContextBlock(role: string, content: string): string {
  return `<${role}>\n${content}\n</${role}>`;
}

function buildPhases(): PhaseDef[] {
  return [
    {
      number: 1,
      label: "ヒアリング & プランニング",
      tasks: [
        {
          taskId: "p1.chat",
          agent: "chat",
          role: "ヒアリング",
          buildUserMessage: (ctx) =>
            `ユーザー要望:\n"""\n${ctx.userRequest}\n"""\n\n上記要望を傾聴・要約し、未確定事項を整理してください。`,
        },
        {
          taskId: "p1.pm",
          agent: "pm",
          role: "暫定プラン",
          buildUserMessage: (ctx) =>
            `ユーザー要望:\n"""\n${ctx.userRequest}\n"""\n\n暫定 WBS と並列実行プランの素案を作成してください。Chat AI のヒアリングは並行進行中なので、未確定事項は仮置きで構いません。`,
        },
      ],
    },
    {
      number: 2,
      label: "要件定義 & 提案",
      tasks: [
        {
          taskId: "p2.requirements",
          agent: "requirements",
          role: "要件定義書",
          buildUserMessage: (ctx) =>
            [
              `ユーザー要望:\n"""\n${ctx.userRequest}\n"""`,
              asContextBlock("chat_ai_output", ctx.outputs["p1.chat"] ?? ""),
              asContextBlock("pm_ai_output", ctx.outputs["p1.pm"] ?? ""),
              `上記を踏まえ、要件定義書を作成してください。`,
            ].join("\n\n"),
        },
        {
          taskId: "p2.proposal",
          agent: "docs",
          role: "提案書",
          buildUserMessage: (ctx) =>
            [
              `ユーザー要望:\n"""\n${ctx.userRequest}\n"""`,
              asContextBlock("chat_ai_output", ctx.outputs["p1.chat"] ?? ""),
              asContextBlock("pm_ai_output", ctx.outputs["p1.pm"] ?? ""),
              `上記を踏まえ、提案書（# 提案書 ... の構成で）を作成してください。`,
            ].join("\n\n"),
        },
      ],
    },
    {
      number: 3,
      label: "設計 & テスト計画",
      tasks: [
        {
          taskId: "p3.design",
          agent: "docs",
          role: "設計書",
          buildUserMessage: (ctx) =>
            [
              asContextBlock("requirements", ctx.outputs["p2.requirements"] ?? ""),
              `上記要件をもとに設計書（# 設計書 ... の構成で）を作成してください。Mermaid 図を含めてください。`,
            ].join("\n\n"),
        },
        {
          taskId: "p3.test-plan",
          agent: "test-design",
          role: "テスト計画",
          buildUserMessage: (ctx) =>
            [
              asContextBlock("requirements", ctx.outputs["p2.requirements"] ?? ""),
              `上記要件に対するテスト計画を作成してください。各受け入れ基準にテストケースを紐付けてください。`,
            ].join("\n\n"),
        },
      ],
    },
    {
      number: 4,
      label: "実装",
      tasks: [
        {
          taskId: "p4.code",
          agent: "code",
          role: "アプリ実装",
          buildUserMessage: (ctx) =>
            [
              asContextBlock("requirements", ctx.outputs["p2.requirements"] ?? ""),
              asContextBlock("design", ctx.outputs["p3.design"] ?? ""),
              `上記要件と設計に従ってアプリのコード実装を提示してください。`,
            ].join("\n\n"),
        },
        {
          taskId: "p4.infra",
          agent: "infra",
          role: "インフラ",
          buildUserMessage: (ctx) =>
            [
              asContextBlock("requirements", ctx.outputs["p2.requirements"] ?? ""),
              asContextBlock("design", ctx.outputs["p3.design"] ?? ""),
              `上記設計に対応する IaC・Dockerfile・CI/CD・運用手順を作成してください。`,
            ].join("\n\n"),
        },
        {
          taskId: "p4.tests",
          agent: "test-design",
          role: "テストコード",
          buildUserMessage: (ctx) =>
            [
              asContextBlock("requirements", ctx.outputs["p2.requirements"] ?? ""),
              asContextBlock("design", ctx.outputs["p3.design"] ?? ""),
              asContextBlock("test_plan", ctx.outputs["p3.test-plan"] ?? ""),
              `上記をもとに自動テストコード（プロジェクトに合うテストFWで）を作成してください。`,
            ].join("\n\n"),
        },
      ],
    },
    {
      number: 5,
      label: "検証",
      tasks: [
        {
          taskId: "p5.review",
          agent: "review",
          role: "レビュー",
          buildUserMessage: (ctx) =>
            [
              asContextBlock("requirements", ctx.outputs["p2.requirements"] ?? ""),
              asContextBlock("design", ctx.outputs["p3.design"] ?? ""),
              asContextBlock("code", ctx.outputs["p4.code"] ?? ""),
              asContextBlock("infra", ctx.outputs["p4.infra"] ?? ""),
              `上記コード・インフラ・設計をレビューし、指摘してください。書き換えはしないでください。`,
            ].join("\n\n"),
        },
        {
          taskId: "p5.test-run",
          agent: "test-run",
          role: "テスト実施プラン",
          buildUserMessage: (ctx) =>
            [
              asContextBlock("test_plan", ctx.outputs["p3.test-plan"] ?? ""),
              asContextBlock("tests", ctx.outputs["p4.tests"] ?? ""),
              asContextBlock("code", ctx.outputs["p4.code"] ?? ""),
              `上記をもとにテスト実行計画と失敗時の切り分けフロー、レポート雛形を作成してください。`,
            ].join("\n\n"),
        },
      ],
    },
    {
      number: 6,
      label: "取りまとめ",
      tasks: [
        {
          taskId: "p6.summary",
          agent: "pm",
          role: "最終レポート",
          buildUserMessage: (ctx) =>
            [
              `ユーザー要望:\n"""\n${ctx.userRequest}\n"""`,
              asContextBlock("review", ctx.outputs["p5.review"] ?? ""),
              asContextBlock("test_run", ctx.outputs["p5.test-run"] ?? ""),
              `これまでの全フェーズの結果を踏まえ、進捗・残タスク・次アクション・リスクを 1 枚にまとめてください。`,
            ].join("\n\n"),
        },
      ],
    },
  ];
}

interface CallResult {
  text: string;
  usage: { input: number; output: number; cache_read: number; cache_write: number };
}

async function callAgent(task: AgentTask, ctx: PhaseContext): Promise<CallResult> {
  const def = AGENTS[task.agent];
  const client = getClient();
  const userMessage = task.buildUserMessage(ctx);

  const response = await client.messages.create({
    model: MODEL,
    max_tokens: task.maxTokens ?? 4096,
    system: [
      {
        type: "text",
        text: def.system,
        cache_control: { type: "ephemeral" },
      },
    ],
    messages: [{ role: "user", content: userMessage }],
    // output_config is supported on Opus 4.7 / 4.6 / Sonnet 4.6; SDK type may
    // lag behind the API shape, so we widen the call site.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ...({ output_config: { effort: EFFORT } } as any),
  });

  const text = response.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("")
    .trim();

  const usage = response.usage as unknown as {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens?: number;
    cache_creation_input_tokens?: number;
  };

  return {
    text,
    usage: {
      input: usage.input_tokens ?? 0,
      output: usage.output_tokens ?? 0,
      cache_read: usage.cache_read_input_tokens ?? 0,
      cache_write: usage.cache_creation_input_tokens ?? 0,
    },
  };
}

export async function runDevTeam(
  userRequest: string,
  emit: (event: StreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const phases = buildPhases();
  const ctx: PhaseContext = { userRequest, outputs: {} };

  for (const phase of phases) {
    if (signal?.aborted) {
      emit({ type: "error", error: "aborted" });
      return;
    }

    emit({
      type: "phase_start",
      phase: phase.number,
      label: phase.label,
      agents: phase.tasks.map((t) => ({
        taskId: t.taskId,
        agent: t.agent,
        role: t.role,
      })),
    });

    const results = await Promise.allSettled(
      phase.tasks.map(async (task) => {
        emit({
          type: "agent_start",
          phase: phase.number,
          taskId: task.taskId,
          agent: task.agent,
          role: task.role,
        });
        try {
          const result = await callAgent(task, ctx);
          ctx.outputs[task.taskId] = result.text;
          emit({
            type: "agent_done",
            phase: phase.number,
            taskId: task.taskId,
            agent: task.agent,
            role: task.role,
            content: result.text,
            usage: result.usage,
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          emit({
            type: "agent_error",
            phase: phase.number,
            taskId: task.taskId,
            agent: task.agent,
            role: task.role,
            error: message,
          });
          throw err;
        }
      }),
    );

    emit({ type: "phase_done", phase: phase.number });

    const fatal = results.find((r) => r.status === "rejected");
    if (fatal) {
      emit({
        type: "error",
        error:
          fatal.status === "rejected"
            ? `Phase ${phase.number} で失敗したため中断しました: ${
                fatal.reason instanceof Error ? fatal.reason.message : String(fatal.reason)
              }`
            : "unknown",
      });
      return;
    }
  }

  emit({ type: "complete" });
}
