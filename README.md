# AI 開発チーム (revapp)

9 体の専門 AI（PM/Chat/要件定義/資料作成/コード実装/インフラ/レビュー/テスト作成/テスト実施）を **並列で動かす** ための 2 つの実装が同居しています。

| 利用シーン | 使うべきもの | 場所 |
|-----------|--------------|------|
| 普段の Claude Code 上での開発（CLI / IDE / claude.ai/code） | **Claude Code サブエージェント + スキル** | `.claude/` |
| **iPhone Safari** などモバイルから使いたい | **Next.js PWA**（Anthropic API 並列呼び出し） | `app/`, `lib/`, `public/` |

両者は同じロール定義を共有しているので、好きな方から呼べます。

---

## ロール一覧

| AI | 役割 | サブエージェント名 / API ID |
|----|------|------------------|
| 📋 PM AI | 全体マネジメント・WBS・進捗・リスク | `pm-ai` / `pm` |
| 💬 Chat AI | ヒアリング・ユーザー窓口 | `chat-ai` / `chat` |
| 📝 要件定義 AI | FR/NFR・受け入れ基準・トレーサビリティ | `requirements-ai` / `requirements` |
| 📄 資料作成 AI | 設計書・提案書・README・ADR | `docs-ai` / `docs` |
| 💻 コード実装 AI | アプリ実装 | `code-ai` / `code` |
| 🛠 インフラ AI | IaC・Docker・CI/CD | `infra-ai` / `infra` |
| 🔍 レビュー AI | コード/設計/IaC/ドキュメント独立レビュー | `review-ai` / `review` |
| 🧪 テスト作成 AI | テスト計画・テストコード | `test-design-ai` / `test-design` |
| ✅ テスト実施 AI | テスト実行計画・失敗切り分け | `test-run-ai` / `test-run` |

## フェーズ設計（両実装とも同じ）

| Phase | 並列実行 | 主な成果物 |
|-------|----------|-----------|
| 1. ヒアリング & プラン | Chat ‖ PM | 質問リスト・WBS素案 |
| 2. 要件 & 提案 | 要件定義 ‖ 資料作成 | 要件定義書・提案書 |
| 3. 設計 & テスト計画 | 資料作成 ‖ テスト作成 | 設計書・テスト計画 |
| 4. 実装 | コード ‖ インフラ ‖ テスト作成 | コード・IaC・テストコード |
| 5. 検証 | レビュー ‖ テスト実施 | レビュー指摘・実行プラン |
| 6. 取りまとめ | PM | 進捗レポート |

`‖` は並列。

---

## A. Claude Code 上で使う（`.claude/`）

Claude Code（CLI / Mac/Win デスクトップ / VS Code / JetBrains / claude.ai/code Web）で、サブエージェント＋スキルとして動きます。

```
/ai-dev-team
```
または自然言語で

```
AI開発チームで、社内タスク管理アプリを作って
```

スキルが各フェーズで複数の Agent ツールコールを並列発行します。個別ロールは `subagent_type` を直接指定して呼べます（例: `pm-ai` だけ呼ぶ）。

### iPhone から claude.ai/code を使う場合
Safari で `claude.ai/code` を開き、このリポジトリを選択して `/ai-dev-team` を実行すれば、サブエージェントもそのまま並列で動きます。最も追加コストが低い選択肢です。

---

## B. iPhone 向け PWA として使う（`app/`）

Next.js + Anthropic SDK で組まれた、iPhone Safari で使える **PWA チャットアプリ** です。同じ 9 体を Anthropic API で並列呼び出しし、フェーズ進捗を SSE でストリーミングします。

### 構成
```
app/
├── layout.tsx
├── page.tsx                # モバイル最適チャット UI
├── globals.css
└── api/run/route.ts        # SSE オーケストレーション API
lib/
├── agents.ts               # 9 体の system prompt
├── orchestrator.ts         # 6 フェーズの並列実行ロジック
└── anthropic.ts            # SDK クライアント + モデル/エフォート
public/
├── manifest.webmanifest    # PWA マニフェスト
└── icon.svg
```

### セットアップ
```bash
npm install
cp .env.example .env.local
# .env.local に ANTHROPIC_API_KEY を設定
npm run dev
```
ブラウザで http://localhost:3000 を開き、要望を入力 → 「AIチームを起動」。

### 主な仕様
- **モデル**: 既定 `claude-opus-4-7`（`AI_DEV_TEAM_MODEL` で変更可）。
- **Effort**: 既定 `medium`（`AI_DEV_TEAM_EFFORT=low|medium|high|xhigh|max`）。
- **プロンプトキャッシュ**: 各エージェントの system prompt に `cache_control: ephemeral` を付与。2 回目以降の同一エージェント呼び出しが安価に。
- **並列実行**: 各フェーズ内のエージェントは `Promise.all` で同時呼び出し。
- **SSE ストリーム**: `phase_start` / `agent_start` / `agent_done` / `phase_done` / `complete` を逐次配信。

### iPhone Safari からの使い方
1. デプロイ後（Vercel 等）、iPhone Safari で URL を開く
2. 共有 →「ホーム画面に追加」で **PWA** として常駐
3. 全画面・スタンドアロンで起動。安全領域 (`safe-area-inset`) も対応

### デプロイ先の例
- **Vercel** が最短（`vercel deploy`）。Edge ではなく Node ランタイムを使うため `route.ts` で `runtime = "nodejs"` 指定済み。
- 自前で動かす場合: `npm run build && npm start`。

### コスト・安全に関する注意
- **API キーはサーバーサイド限定**。フロントには露出しません（`/api/run` 経由）。
- 9 エージェント × 6 フェーズで Opus 4.7 を呼ぶため、1 リクエストの API コストは大きめ。検証用途では `AI_DEV_TEAM_EFFORT=low` から始めると安全。
- 公開する場合は **必ず認証層を前段に置く**こと（このリポジトリには認証は同梱されていません）。

### スクリプト
| コマンド | 内容 |
|----------|------|
| `npm run dev` | 開発サーバ |
| `npm run build` | 本番ビルド |
| `npm start` | 本番サーバ起動 |
| `npm run typecheck` | TypeScript 型検査 |
| `npm run lint` | ESLint |

---

## カスタマイズ

- **ロール追加**: `.claude/agents/<name>.md` を作成 + `lib/agents.ts` の `AGENTS` に追加。
- **フェーズ変更**: スキル側は `.claude/skills/ai-dev-team/SKILL.md`、PWA 側は `lib/orchestrator.ts` の `buildPhases()`。
- **モデル変更**: `AI_DEV_TEAM_MODEL` を `claude-sonnet-4-6` 等に。

## ガードレール

- 破壊的操作（force push / DB drop / 本番デプロイ）はチームとして実行しない。
- 大規模変更は段階分割し、常に動く状態を保つ。
- レビュー AI が「不可」を出した場合は Phase 4 に差し戻す。
