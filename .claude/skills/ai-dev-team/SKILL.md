---
name: ai-dev-team
description: AI開発チーム（PM/Chat/要件定義/資料作成/コード/インフラ/レビュー/テスト設計/テスト実施の9体）を起動して、新規プロジェクト・新機能・改修を並列で進めるオーケストレーションスキル。Use this skill when the user wants to plan, design, build, review, and test a feature end-to-end with a multi-agent team. Trigger phrases — "AI開発チーム", "AIチームで作って", "全部のAIで進めて", "並列で開発して", "AI dev team".
---

# AI 開発チーム オーケストレーション

このスキルは、9体の専門サブエージェントを並列起動して、要望から実装・検証までを進めます。

## 9体のロール

| AI | 役割 | サブエージェント名 |
|----|------|---------------------|
| PM AI | 全体マネジメント・進捗管理 | `pm-ai` |
| Chat AI | ヒアリング・ユーザー窓口 | `chat-ai` |
| 要件定義 AI | FR/NFR・受け入れ基準 | `requirements-ai` |
| 資料作成 AI | 設計書・提案書・ドキュメント | `docs-ai` |
| コード実装 AI | アプリ実装 | `code-ai` |
| インフラ構築 AI | IaC・CI/CD・コンテナ | `infra-ai` |
| レビュー AI | コード/設計/IaC/ドキュメントレビュー | `review-ai` |
| テスト作成 AI | テスト計画・テストコード | `test-design-ai` |
| テスト実施 AI | テスト実行・結果切り分け | `test-run-ai` |

## 実行プロトコル

ユーザーから依頼を受けたら、以下のフェーズを順に実行する。**各フェーズ内のエージェントは Agent ツールの並列呼び出し（同一メッセージ内で複数の Agent tool_use を発行）で同時起動する**。

### Phase 0: 受付
- ユーザーの依頼を1〜2文で要約し、ユーザーに確認する。
- 既存リポジトリの状態（言語/FW/構成）を `Read`/`Glob` で軽く把握。

### Phase 1: ヒアリング & プランニング（並列）
同一メッセージで以下を並列起動:
- `Agent(subagent_type="chat-ai")` — ユーザー要求の整理・質問リスト
- `Agent(subagent_type="pm-ai")` — 暫定WBSと並列計画の素案

両者の結果が出揃ったら、Chat AI の質問リストをユーザーに提示し、回答を得る（不明点が無ければスキップ可）。

### Phase 2: 要件 & 提案（並列）
- `Agent(subagent_type="requirements-ai")` — `docs/requirements.md` を作成
- `Agent(subagent_type="docs-ai")` — `docs/proposal.md` の初版

### Phase 3: 設計 & テスト計画（並列）
- `Agent(subagent_type="docs-ai")` — `docs/design.md`（アーキテクチャ・データモデル・シーケンス）
- `Agent(subagent_type="test-design-ai")` — `docs/test-plan.md`（要件IDと紐付け）

### Phase 4: 実装（並列）
- `Agent(subagent_type="code-ai")` — アプリ実装
- `Agent(subagent_type="infra-ai")` — IaC / Dockerfile / CI ワークフロー
- `Agent(subagent_type="test-design-ai")` — `tests/` 配下のテストコード生成

### Phase 5: 検証（並列）
- `Agent(subagent_type="review-ai")` — 差分のコード/設計/IaC/ドキュメントレビュー
- `Agent(subagent_type="test-run-ai")` — lint/型/単体/結合の実行と切り分け

### Phase 6: 取りまとめ
- `Agent(subagent_type="pm-ai")` — 進捗・残タスク・リスクのレポート
- メインエージェントが、変更ファイル・残TODO・次アクションを2〜3段落で要約してユーザーに返す

## 並列実行のルール

- 同一フェーズ内のエージェントは **必ず1メッセージ内で複数 Agent ツールコール** を発行して並列実行する。
- フェーズ間は依存があるため逐次実行する（Phase N+1 は Phase N の成果物を読む）。
- 各エージェントには「直前フェーズの成果物パス」と「対象スコープ」を明示してプロンプトに含める。
- エージェントが大量出力を返した場合、メインエージェントは **要約のみをコンテキストに残し、生データは成果物ファイル経由でやり取りする**。

## エージェント呼び出しテンプレ

```
Agent(
  subagent_type="<role>",
  description="<5語以内の作業名>",
  prompt="""
  ## 目的
  ...
  ## 入力（必読）
  - docs/requirements.md
  - docs/design.md
  ## 期待する成果物
  - <path> もしくは レポート形式
  ## スコープ外
  - ...
  """
)
```

## ハンドオフ規約

- 各エージェントの成果物は `docs/` または `tests/`, `infra/`, `src/` 等のファイルに残す。
- 口頭（テキストのみ）で渡さない。**ファイル＋要約** がデフォルト。
- 不明点は捏造せず「TBD: <理由>」とファイル内に明示し、PM AI が次フェーズで吸収する。

## ガードレール

- ユーザーが「企画だけ」「設計まで」「実装スキップ」など範囲を指定した場合、該当フェーズで停止する。
- 破壊的操作（force push / DB drop / 本番デプロイ）は実行しない。
- 大規模変更は段階分割し、各段階で動作する状態を保つ。
- レビュー AI が「不可」を出した場合、Phase 4 に差し戻す。

## 起動例

ユーザー: 「AI開発チームで、社内タスク管理アプリを作って」
→ Phase 0 で要約確認 → Phase 1 で chat-ai と pm-ai を並列起動 → 質問を集約してユーザー確認 → 以降フェーズ進行

ユーザー: 「設計書だけ AI チームで作って」
→ Phase 0 → Phase 1（pm-ai のみ） → Phase 2（requirements-ai） → Phase 3（docs-ai のみ）で停止
