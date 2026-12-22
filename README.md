# huwei-skill：虎科同學站台 SKILL ＋ LINE BOT

以圖搜圖（CLIP，本機 CPU）＋ AI 確認（gpt-5.6-luna）認虎尾地標，搭配故事表、天氣、上網查。
同一份程式給兩個入口用：`4-learn.4impact.cc` 的 agent（站台），和 LINE 程式 `huwei-line`。
課程總覽見 [4-learn/huwei-classmate](https://github.com/4-learn/huwei-classmate)。

```
huwei/                  站台 skill（裝到 $DSH_HOME/skills/huwei）
├── SKILL.md            說明書：同學說什麼 → agent 跑哪個指令；哪些事不准做
├── huwei.mjs           唯一的工具（指令見下表）
├── audiences.md        對不同遊客怎麼講（站台和 LINE 共用）
└── data/
    ├── album/<地標>/   相簿（同學可加，檔名 u-*）
    ├── exam/<地標>/    考卷（-正面 / -難）＋ _非地標/
    ├── calib/          校準門檻用的非地標照（不考）
    └── story_sheet.txt 故事表 Google Sheet ID
line/                   LINE 程式（架構 A：流程寫死，AI 只管說話）
├── server.mjs          webhook、遊客模式、後台（密語 → 30 分鐘通行證）
├── huwei-line          老師腳本：on / off / passwd / persona / owner / log
├── run.sh              在主機上啟動容器
└── OPS.md              操作手冊
course-mode/            站台「課程模式」：開課時放到工作區 AGENTS.md 最前面
apps-script/            綁在故事表上的寫入程式（只能改 4 個故事欄位、留修改紀錄）
examples/               範例人設 skill（huwei-uncle）
tools/                  老師維護用（對話紀錄匯出）
```

## 安裝

站台：

```bash
git clone https://github.com/4-learn/huwei-skill /tmp/huwei-skill && bash /tmp/huwei-skill/install.sh
echo "sk-..." > $DSH_HOME/skills/huwei/data/.openai_key     # 或用 OPENAI_API_KEY
echo "<CWA 授權碼>" > $DSH_HOME/skills/huwei/data/.cwa_key   # 中央氣象署
bash /tmp/huwei-skill/course-mode/install.sh                # 開課時
```

LINE 程式：見 [line/OPS.md](line/OPS.md)。**從零重建（下學期）：見 [REBUILD.md](REBUILD.md)。**

## 指令（`node huwei.mjs <指令>`）

| 指令 | 做什麼 |
|---|---|
| `ask <照片...>` | 以圖搜圖找前 3 名 → AI 看參考照確認；照片上有地標招牌就以招牌為準；太不像直接「不認得」 |
| `ask --plain <照片...>` | 對照組：不查相簿，AI 直接猜 |
| `add <地標> <照片...>` | 加進相簿；自動擋重複與考卷題目 |
| `album [地標]` | 相簿統計／看某地標的照片（含加入時間） |
| `exam [--plain] [--limit N] [--only 地標]` | 考試，記錄歷史並和上次比較 |
| `miss [地標]` | 上次答錯的照片 |
| `story <地標>` | 讀故事表（簡介、與談人、訪談內容、導覽員補充分開顯示） |
| `story-edit <地標> <欄位> <append\|replace> <文字>` | 改故事表（要先進後台） |
| `weather [鄉鎮]` | 雲林天氣（中央氣象署） |
| `search <問題>` | 上網查會變動的資訊，附來源 |
| `audiences` | 對不同遊客怎麼講 |
| `skills` / `skill-new` / `skill-edit` / `skill-show` | 列出、建立、修改學生的 skill（名字只能英文小寫） |
| `line-login` / `line-status` / `line-publish` / `line-unpublish` / `line-log` / `line-logout` | LINE 後台 |
| `slim N` / `restore` / `index` | （老師）相簿瘦身／還原／重建索引 |

`--json`：`ask`、`story` 輸出一行 JSON，給 LINE 程式用。

基準（2026-11-21，Commons 照片，完整相簿）：正面 100%、難角度 92%、非地標說不認得 90%，88 題約 45 秒。
