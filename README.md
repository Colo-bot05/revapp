# AI 開発チーム (revapp)

Claude Code 上で動く **9体の専門サブエージェント** と、それらを並列起動する **オーケストレーション・スキル** のセット。

要望を入れると、ヒアリング → 要件定義 → 設計 → 実装 → テスト → レビューを、複数AIが分担・並列で進める。

## ロール一覧

| AI | 役割 | サブエージェント |
|----|------|------------------|
| PM AI | 全体マネジメント・WBS・進捗・リスク | `pm-ai` |
| Chat AI | ヒアリング・ユーザー窓口 | `chat-ai` |
| 要件定義 AI | FR/NFR・受け入れ基準・トレーサビリティ | `requirements-ai` |
| 資料作成 AI | 設計書・提案書・README・ADR | `docs-ai` |
| コード実装 AI | アプリ実装 | `code-ai` |
| インフラ構築 AI | IaC・Docker・CI/CD | `infra-ai` |
| レビュー AI | コード/設計/IaC/ドキュメント独立レビュー | `review-ai` |
| テスト作成 AI | テスト計画・テストコード | `test-design-ai` |
| テスト実施 AI | テスト実行・失敗切り分け | `test-run-ai` |

## 構成

```
.claude/
├── agents/                  # 9体のサブエージェント定義
│   ├── pm-ai.md
│   ├── chat-ai.md
│   ├── requirements-ai.md
│   ├── docs-ai.md
│   ├── code-ai.md
│   ├── infra-ai.md
│   ├── review-ai.md
│   ├── test-design-ai.md
│   └── test-run-ai.md
└── skills/
    └── ai-dev-team/
        └── SKILL.md         # 並列オーケストレーション
```

## 使い方

### 1. スキル経由でフルチームを起動
Claude Code のセッションで以下のように呼ぶ:

```
/ai-dev-team
```
または自然言語で

```
AI開発チームで、社内タスク管理アプリを作って
```

スキルが Phase 0〜6 を順に進め、各フェーズ内では複数AIを **同一メッセージ内の並列 Agent コール** で同時起動する。

### 2. 個別エージェントを直接呼ぶ
特定の役割だけ使いたいときは Claude Code の Agent ツールで `subagent_type` を直接指定:

- `pm-ai` — タスク分割だけしてほしい
- `requirements-ai` — 要件定義だけ整えてほしい
- `review-ai` — レビューだけかけてほしい
- など

## フェーズ設計

| Phase | 並列実行 | 出力先 |
|-------|----------|--------|
| 0. 受付 | — | （対話） |
| 1. ヒアリング & プラン | `chat-ai` ‖ `pm-ai` | 質問リスト・WBS素案 |
| 2. 要件 & 提案 | `requirements-ai` ‖ `docs-ai` | `docs/requirements.md`, `docs/proposal.md` |
| 3. 設計 & テスト計画 | `docs-ai` ‖ `test-design-ai` | `docs/design.md`, `docs/test-plan.md` |
| 4. 実装 | `code-ai` ‖ `infra-ai` ‖ `test-design-ai` | `src/`, `infra/`, `tests/` |
| 5. 検証 | `review-ai` ‖ `test-run-ai` | レビュー指摘・テスト結果 |
| 6. 取りまとめ | `pm-ai` | 進捗レポート |

`‖` は並列起動。

## ハンドオフ規約

- 各エージェントの成果物は **必ずファイルに残す**（`docs/`, `tests/`, `src/`, `infra/`）。
- 不明点は捏造せず `TBD: <理由>` で残し、PM AI が次フェーズで吸収。
- レビューAIが「不可」と判定した場合は Phase 4 に差し戻す。

## カスタマイズ

- ロールを追加: `.claude/agents/<name>.md` を frontmatter（`name`, `description`, `tools`, `model`）付きで作成。
- フェーズを変更: `.claude/skills/ai-dev-team/SKILL.md` の Phase 表を編集。
- スコープ限定（例: 設計までで止める）: スキル本文の「起動例」を参照。

## 注意

- 破壊的操作（force push、DB drop、本番デプロイ）はチームとして実行しない。
- 大規模変更は段階分割し、常に動く状態を保つ。
- 本リポジトリは Claude Code の `.claude/` 規約に従う。グローバルに共有したい場合は `~/.claude/agents/` などに配置する。
