# Minesweeper MCP: stdioサーバでAIが遊べるようにする

> API側の実装については別記事でまとめています：  
> [（サンプル）AIが作業をサボって遊べるようにマインスイーパーを作った話：API編](https://example.com)

## はじめに
AIの実務道具として語られがちなMCPを、あえて「遊び」に使ってみました。目的はただひとつ、AIがマインスイーパーを勝手に遊べるようにすることです。テイストはジョーク寄りですが、実装は硬派にやる――というのが今回のテーマです。

MCPはざっくり言えば「AIが外部ツールを呼び出せるための共通プロトコル」です。本稿では、そのMCPを使ってRails製マインスイーパーAPIを叩けるstdioサーバを作った記録をまとめます。

## 何を作ったか
作ったのは、Minesweeper（Rails 8）のWeb/APIをAIから操作するための**MCP stdioサーバ**です。MCPホスト（Claude Code/Claude Desktop/Codexなど）からツールとして呼び出せるようにして、ゲームの開始・状態取得・セル操作・終了を全部API越しに叩けるようにしました。

具体的には次の機能を持ちます。

- `user_start` でユーザーに紐づく新しいゲームを開始します
- `game_state` で公開状態を取得します（トークン不要）
- `game_open` / `game_flag` / `game_chord` で盤面操作を行います
- `game_end` でゲームを終了します
- `user_games` で公開ゲーム一覧を取得します（任意）

「AIが勝手にマインスイーパーを遊ぶ」ために必要な最小機能だけに絞り、MCPのツール設計としても読みやすい粒度にしています。

## アーキテクチャ
構成はシンプルで、AIが呼ぶMCPサーバがRails APIを叩くだけです。UIは観戦専用で、操作はAPI経由に寄せています。

```
AI (MCP Host)
    │  stdio (JSON-RPC)
    ▼
MCP Server (minesweeper-mcp)
    │  HTTP (Bearer token)
    ▼
Rails Minesweeper API
    │
    ▼
Spectator UI (optional)
```

MCP側の責務は「入力検証 → Rails API呼び出し → レスポンス整形」のみです。ゲームロジックはすべてRails側に置き、MCPは薄くすることで保守性を確保しています。

## 実装ポイント
実装は「薄く・堅く」を意識しました。MCPサーバはstdioのJSON-RPCを受けて、Rails APIに最短距離でつなぐだけです。その上で、事故りやすいポイントは明示的に潰しています。

### 1. 設定の検証
`MINESWEEPER_BASE_URL` と `MINESWEEPER_BEARER_TOKEN` を環境変数で受け、起動時にバリデーションします。トークンは「操作系のツールだけで必須」にして、公開API（state/games）はトークン不要で動かせるように分けました。

```ts
const config = loadConfig(process.env);
const token = requireBearerToken(config);
```

`user_start` と `user_games` は `user_slug` が未指定の場合、`MINESWEEPER_USER_SLUG` を利用できるようにしています。

### 2. Rails APIクライアントを薄く
APIのURL組み立てとエラー整形を`RailsClient`に閉じ込めます。tool側は「入力検証→client呼び出し→返す」だけにすることで読みやすさを優先しました。

```ts
return rails.openCell(publicId, x, y);
```

### 3. MCP SDKでstdioを扱う
stdioのJSON-RPCはMCP SDKに任せ、`Server` + `StdioServerTransport` で起動します。stdoutはMCPプロトコル専用なので、**ログはstderrのみ**に固定します。

### 4. ツール粒度はAPI意図に合わせる
`user_start` / `game_open` / `game_flag` など、Rails APIの意図が分かる粒度で分割します。MCP側で無駄に抽象化せず、「この操作はこれ」という直接性を優先しました。

### 5. 起動時デバッグ出力
必要なときだけ起動時の情報をstderrへ出せるように、`MINESWEEPER_DEBUG_STARTUP=1` を用意しています。トークン値は表示せず、有無だけ出すようにしています。

## テスト戦略
MCPサーバは「薄い」のでユニットで守るポイントは少ないです。一方で、外部API連携とstdioのプロトコル部分は壊れやすいので、**unit / integration / e2e の3層**で確認する構成にしました。

### Unit
- envのバリデーション
- URL組み立て
- エラー整形
- 入力検証（座標の範囲など）

### Integration
Rails APIを実際に起動して、start/state/open/end を叩きます。特に「tokenが無いと落ちる」「stateは公開で取れる」みたいな境界条件を実測で担保します。

### E2E
stdio越しにMCP JSON-RPCを流し、`initialize` → `tools/list` → `tools/call` の一連が通ることを確認します。ここが通って初めて「AIから使える」と言えます。

## 詰まりポイントと学び
実装自体は直線的でしたが、実際に詰まったのは「地味だけど破壊力があるポイント」でした。

### 1. token と user_slug の紐づけ
Rails側でtokenが「別ユーザー」に紐づいていると、`/users/:slug/start` が401になります。MCP側は正しいAuthorizationを投げていても、API的には「正しいけど違うユーザー」という扱いになるので注意が必要です。ログで`token_digest`と`slug`の照合が見えるのは助かりました。

### 2. stdioの取り回し
stdoutはプロトコル専用なので、ログ混入は即死です。特にローカルでの動作検証時に、うっかりstdoutへ出力しないように注意が必要でした。

### 3. “thin” を維持するのが意外と難しい
便利そうな抽象化を足したくなりますが、結局Rails側に正の責務があるのでMCP側は薄いほうが壊れにくいです。「足さない勇気」が必要でした。

## まとめ
MCPは実務のための道具ですが、遊びにも使えます。しかも、遊びに使うと「プロトコルを正しく実装する」「エラーの境界を詰める」「テストを三層に分ける」みたいな硬派な学びが自然に出てきます。結果として、AIがマインスイーパーを勝手に遊べる環境ができました。

「AIの道具で遊ぶ」ことで得られる発見は意外と多いです。MCPの別の使い方も試したくなったら、また記事を書こうと思います。
