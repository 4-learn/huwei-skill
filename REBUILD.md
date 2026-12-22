# 從零重建虎科同學（下學期用）

2026 秋季上完課後（2026-12-22）全部停掉了。這份寫給**下一次要重開的人**（包括 AI 助手），照順序做就能回到上課時的狀態。上課版本的程式碼是標籤 `2026-fall`。

## 0. 目前的狀態（2026-12-22 收尾後）

| 東西 | 狀態 | 在哪 |
|---|---|---|
| Swarm 站台 `4-learn.4impact.cc` | **已關閉**（容器 `oc-4-learn` 停止）；對話紀錄已清空，課程模式已拿掉 | cms-server：`/srv/sites/4-learn/` |
| 站台上的 huwei skill | 還在（`skills/huwei`、`huwei-uncle`、`huwei-foodie`、`epic`） | `/srv/sites/4-learn/dsh-home/skills/` |
| LINE 程式 `huwei-line` | **容器已刪除**；程式、設定還在；密語已換成隨機的 | `/srv/huwei-line/app`、`/srv/huwei-line/state` |
| 金鑰（LINE、OpenAI、故事表寫入網址） | 還在，權限 400 | `/srv/huwei-line/secrets/` |
| 老師腳本 `huwei-line` | 還在 | `/usr/local/bin/huwei-line`（原始檔在 `line/huwei-line`） |
| Cloudflare tunnel | `nfu-webhook.4impact.cc` 的 `/line`、`/admin` → `localhost:8021` 那段**還在**（程式停了所以回 502） | `/etc/cloudflared/config.yml`；備份 `/srv/archive/huwei-2026-fall/` |
| AI 貓咪（老師的家庭 BOT，上課時借用） | webhook 已切回 `swarm.4impact.cc/webhook/line/yillkid` | LINE 官方帳號 `@649yjgnv` |
| 虎科同學 LINE 帳號 `@782quqvn` | webhook 指向 `linebot.zheforge.com/line/second`（KZ Studio，非我們的），**沒動** | |
| 故事表寫入（Apps Script） | 網址可能還有效，建議老師封存部署 | 故事表 → 擴充功能 → Apps Script |
| 第 1 版 rag-kit 容器 | 已停止、不會自動重啟 | cms-server `huwei-landmarks-line-bot` |
| 學生作品 | 封存在 GitHub | [huwei-classmate/archive/2026-fall](https://github.com/4-learn/huwei-classmate/tree/main/archive/2026-fall) |

cms-server 登入：`ssh gcp`（見 `~/.ssh/config`）。

## 1. 站台

```bash
ssh gcp
sudo docker start oc-4-learn                       # 平台會用同一個容器；或從 4impact 平台頁重新啟用站台
```

在站台的 agent 裡（或 `sudo docker exec oc-4-learn sh -c '...'`）：

```bash
cd /tmp && rm -rf huwei-skill && git clone -q https://github.com/4-learn/huwei-skill && cd huwei-skill
bash install.sh                                   # 裝 huwei（相簿照片、考卷、npm 套件）
bash course-mode/install.sh                       # 開課程模式（學生說「建 skill」不會被帶去開公司）
```

金鑰（**不要貼進對話**，直接寫檔）：

| 檔案 | 內容 | 來源 |
|---|---|---|
| `$DSH_HOME/skills/huwei/data/.openai_key` | OpenAI API key | `.swarm/keys/shared/openai-xiaozhen.token` |
| `$DSH_HOME/skills/huwei/data/.cwa_key` | 中央氣象署授權碼 | `hives/4-learn/.keys/cwa.token` |
| `$DSH_HOME/skills/huwei/data/line_admin_url.txt` | `https://nfu-webhook.4impact.cc/admin` | 固定 |

要放回學生作品：見 huwei-classmate `archive/2026-fall/README.md`。

驗收：站台說「這是哪裡？」附一張虎尾驛照片 → 認得；「講講虎尾驛的故事」→ 有故事；「明天虎尾會下雨嗎」→ 中央氣象署。

## 2. LINE 程式

```bash
ssh gcp
cd /tmp && rm -rf huwei-skill && git clone -q https://github.com/4-learn/huwei-skill
sudo mkdir -p /srv/huwei-line/app && sudo cp huwei-skill/line/server.mjs /srv/huwei-line/app/
sudo cp huwei-skill/line/huwei-line /usr/local/bin/ && sudo cp huwei-skill/line/run.sh /srv/huwei-line/
sudo bash /srv/huwei-line/run.sh                  # 啟動容器（掛載站台的 skills）
sudo huwei-line passwd                            # 設今天的後台密語
```

`/srv/huwei-line/secrets/` 要有（缺了就補，權限 400、owner 1005:1006）：

| 檔案 | 內容 |
|---|---|
| `line.secret`、`line.token` | 要用的 LINE 官方帳號 Channel secret / access token（2026 秋借用 AI 貓咪：`.swarm/keys/shared/line-ai-cat.*`；虎科同學帳號：`line-nfu-classmate.*`） |
| `openai.key` | OpenAI API key |
| `story_api_url` | 故事表 Apps Script 的網頁應用程式網址（見第 3 節） |

`/srv/huwei-line/state/config.json` 的 `owner` 是老師的 LINE userId（借用 AI 貓咪時，老師的訊息轉回家庭 BOT）。換帳號時用 `sudo huwei-line owner <userId>` 重設，或刪掉 `owner`、`passthrough` 兩個欄位。

Cloudflare tunnel 那段還在就不用動；不見了就加回 `/etc/cloudflared/config.yml`（在 `nfu-webhook.4impact.cc` 原本那條**前面**）：

```yaml
  - hostname: nfu-webhook.4impact.cc
    path: ^/(line|admin)(/.*)?$
    service: http://localhost:8021
```

⚠️ `systemctl restart cloudflared` 會讓整條 tunnel 斷約 1 分鐘（同一台上的其他網站也會斷），選沒人用的時間。

開課：`sudo huwei-line on`（切 webhook，並請 LINE 測一次）；下課：`sudo huwei-line off`。完整操作見 [line/OPS.md](line/OPS.md)。

驗收：手機傳虎尾驛照片給 BOT → 回故事；傳「進入後台：密語」→ 進得去；`sudo huwei-line log 5` 看得到紀錄。

## 3. 故事表寫入（Apps Script）

故事表：<https://docs.google.com/spreadsheets/d/119pAS6GOfOuG-8-Z0whtJMir1UR41_VsgllDkP5N-W8/edit>（任何人可檢視，只有老師能編輯）。

1. 故事表 → 擴充功能 → Apps Script → 貼上 [apps-script/story-api.gs](apps-script/story-api.gs)
2. 部署 → 新增部署作業 → 網頁應用程式；執行身分「我」、存取權「所有人」→ **授予存取權**
3. 複製網址，寫進 cms-server 的 `/srv/huwei-line/secrets/story_api_url`（**不要放進站台或 GitHub**）
4. 課後：管理部署作業 → 封存

## 4. 收尾（下課後）

1. `sudo huwei-line passwd` 換成沒人知道的密語，`sudo huwei-line off`
2. 停容器：`sudo docker update --restart=no huwei-line && sudo docker stop huwei-line`
3. 站台：`bash /tmp/huwei-skill/course-mode/uninstall.sh`，關站
4. Apps Script 封存部署
5. 學生作品搬進 huwei-classmate `archive/<學期>/`，上課對話不公開保存
