# 虎科同學 第 3 週：LINE BOT 操作手冊（老師用）

> 這份是老師自己用的，**不要分享給學生**。裡面沒有密語和金鑰。

## 相關連結

- 第 3 週簡報：<https://docs.google.com/presentation/d/1TzuVFhQcXRXY9MM3NWO-9FkLPr0VFa_XrXj1ynWeX4s/edit>
- bug 回報表（學生可編輯）：<https://docs.google.com/spreadsheets/d/132lhY0d7eVPQ0MC_BQSMt00L_r1wau1yyFfC1D0U_Zw/edit>
- 故事表：<https://docs.google.com/spreadsheets/d/119pAS6GOfOuG-8-Z0whtJMir1UR41_VsgllDkP5N-W8/edit>
- 站台：<https://4-learn.4impact.cc>（admin）

## 已經排好的自動切換（cms-server `at`）

| 時間 | 指令 | 看排程 | 取消 |
|---|---|---|---|
| 12/21 07:45 | `huwei-line on` ＋ `owner-off` | `sudo atq` | `sudo atrm <編號>` |
| **12/21 18:00** | `huwei-line off` ＋ `owner-on` | 同上 | 同上 |

執行結果寫在 `/srv/huwei-line/state/schedule.log`。

## 已經設定好

- 你的 LINE userId 已設為 owner。**12/21 07:45–18:00 會自動暫停**，讓你能用自己的帳號在第 6 頁示範；這段時間你傳給 AI 貓咪的訊息會由虎科同學回，推播照常。18:00 自動恢復。
- 模式目前是 `closed`；密語**還沒設**，請上課前一晚 `sudo huwei-line passwd`。

## 架構一句話

遊客的 LINE（借用 AI 貓咪 `@649yjgnv`）→ `nfu-webhook.4impact.cc/line` → cms-server 上的 `huwei-line` 容器 → 呼叫站台同一份 huwei（相簿、故事表、天氣、上網查）→ 回覆 LINE。

- 程式：<https://github.com/4-learn/huwei-skill/tree/main/line>
- 容器：`huwei-line`（cms-server，`127.0.0.1:8021`，`--restart unless-stopped`）
- 設定與紀錄：`/srv/huwei-line/state/`（`config.json`、`line-log.jsonl`）
- 金鑰：`/srv/huwei-line/secrets/`（權限 400，只有容器讀得到）

## 每次都先登入 cms-server

```bash
ssh gcp          # 或 ssh yillkid@cms-server
```

## 老師腳本 `huwei-line`

| 指令 | 做什麼 |
|---|---|
| `sudo huwei-line status` | 看 webhook 指到哪、上課／關閉、上架的口吻、密語有沒有設 |
| `sudo huwei-line on` | **上課**：開放，AI 貓咪的 webhook 切到虎科同學，並請 LINE 測一次 |
| `sudo huwei-line off` | **下課**：關閉，webhook 切回家庭 BOT（`swarm.4impact.cc/webhook/line/yillkid`） |
| `sudo huwei-line mode class` | 只開放，不動 webhook |
| `sudo huwei-line mode closed` | 只關閉，不動 webhook（有人傳來就回「課程已經結束」） |
| `sudo huwei-line passwd` | **設定／更換後台密語**（輸入時不顯示），舊的通行證立刻全部失效 |
| `sudo huwei-line persona list` | 看上架中的口吻、站台上可以上架的 skill |
| `sudo huwei-line persona huwei-uncle` | 設預設口吻（遊客沒按按鈕時用這個） |
| `sudo huwei-line persona off` | 預設口吻改回標準版 |
| `sudo huwei-line owner <你的 userId>` | 你自己傳的訊息照樣轉給家庭 BOT |
| `sudo huwei-line owner-off` | 暫停轉送：你的訊息也走虎科同學（上課示範用） |
| `sudo huwei-line owner-on` | 恢復轉送：你的訊息回到家庭 BOT |
| `sudo huwei-line log 20` | 看最近 20 筆 LINE 紀錄（遊客已匿名） |

## 上課當天流程（12/21）

| 時間 | 誰 | 做什麼 |
|---|---|---|
| 前一晚 | 老師 | `sudo huwei-line passwd` 設今天的密語 |
| 07:45 | 自動排程 | `huwei-line on`（也可以手動） |
| 07:50 | 老師 | 用手機傳一張照片給 AI 貓咪，確認有回 |
| 約 08:19 | 老師 | 第 6 頁：用自己的 LINE 示範「遊客先自我介紹」（備忘稿有步驟和照片連結） |
| 第三部 | 老師 | 公布密語給學生（後台模式） |
| 09:45 | 老師 | **現場** `sudo huwei-line passwd` 換掉密語，請學生再試一次 → 看到「通行證已過期」 |
| 18:00 | 自動排程 | `huwei-line off`＋`owner-on`，webhook 切回家庭 BOT |

## LINE 上也能維護（跟站台同一組密語）

在 LINE 傳「**進入後台：密語**」，30 分鐘內可以用說的：

| 在 LINE 說 | 做什麼 |
|---|---|
| 「幫我在○○的導覽員補充加上……」「把○○的簡介改成……」 | 改故事表（4 個欄位都能改），先給你看、說好才寫 |
| 傳一張照片，再說「加進○○」 | 把照片加進相簿 |
| 「幫我建一個 skill，叫○○：……」「改一下 huwei-cat」 | 建立／修改 skill，名字自動用英文 |
| 「把它上架」「下架導覽貓」 | 上架／下架 LINE 口吻按鈕 |
| 「LINE 現在怎樣」「大家問了什麼」 | 狀態、紀錄 |
| 「離開後台」 | 結束 |

- 對不同遊客怎麼講（`audiences.md`）放在站台 `skills/huwei/audiences.md`，**站台和 LINE 讀同一份**。
- 換密語（`sudo huwei-line passwd`）後，站台和 LINE 的通行證同時失效。

## 學生在站台上用的後台指令

學生在 4-learn 站台用說的，AI 會呼叫 huwei：

| 學生說 | 背後的指令 |
|---|---|
| 「進入後台：<密語>，我們是第 2 組」 | `line-login <密語> 第 2 組` → 拿到 30 分鐘通行證 |
| 「把 huwei-cat 上架到 LINE，叫導覽貓」 | `line-publish huwei-cat 導覽貓` |
| 「下架導覽貓」 | `line-unpublish huwei-cat` |
| 「LINE 現在怎樣？」 | `line-status` |
| 「LINE 上大家問了什麼？」 | `line-log 20` |
| 「幫我在○○的導覽員補充加上……」 | `story-edit ○○ 導覽員補充 append ……`（只開放這一欄，記組別） |
| 「離開後台」 | `line-logout` |

- 密語**只存在 cms-server**（雜湊過），站台上找不到。
- **改故事表也要密語**：寫入網址只放在 cms-server（`/srv/huwei-line/secrets/story_api_url`），站台上已移除。故事表本身是「任何人可檢視、只有老師能編輯」。
- 錯 10 次會鎖 10 分鐘。
- 學生**不能**開關 LINE、不能換密語。

## 出事怎麼救

| 狀況 | 怎麼做 |
|---|---|
| LINE 都沒回 | `sudo huwei-line status` 看 webhook；`curl -s http://127.0.0.1:8021/healthz` 看程式活著沒 |
| 程式掛了 | `sudo docker restart huwei-line` |
| 程式一直壞 | `sudo huwei-line off` 先切回家庭 BOT，課堂改用站台示範 |
| 要重新部署 | `sudo bash /srv/huwei-line/run.sh` |
| 看錯誤 | `sudo docker logs --tail 50 huwei-line`；`sudo tail /srv/huwei-line/state/line-log.jsonl` |
| 我（ssh）連不上，只有一台能 curl 的電腦 | 見下方「緊急切回家庭 BOT」 |

### 緊急切回家庭 BOT（不需要 LINE Developers 後台）

token 在 `.swarm/keys/shared/line-ai-cat.token`，**不要貼進任何對話**：

```bash
curl -X PUT https://api.line.me/v2/bot/channel/webhook/endpoint \
  -H "Authorization: Bearer $(cat line-ai-cat.token)" \
  -H 'Content-Type: application/json' \
  -d '{"endpoint":"https://swarm.4impact.cc/webhook/line/yillkid"}'
```

## Cloudflare tunnel（不用動，備查）

`/etc/cloudflared/config.yml`，`nfu-webhook.4impact.cc`：

- `/line`、`/admin` → `localhost:8021`（新：huwei-line）
- 其他路徑 → `localhost:8001`（舊：rag-kit Gemini 版，沒動）

改之前的備份：`/etc/cloudflared/config.yml.bak-huwei-line-*`。
⚠️ `systemctl restart cloudflared` 會讓整條 tunnel 斷約 1 分鐘（4-learn、eva-admin 等都會斷），**上課中不要重啟**。

## 課後收尾

- 遊客對話紀錄（最近 10 輪）：`/srv/huwei-line/state/history/`，課後 `sudo rm -rf /srv/huwei-line/state/history/*`
- 遊客身分、位置：存在 `config.json` 的 `who`、`where`


1. `sudo huwei-line off`（排程會自動做）
2. 要完全停掉：`sudo docker stop huwei-line`
3. 虎科同學帳號（`@782quqvn`）的 webhook 目前指到 `linebot.zheforge.com/line/second`（KZ Studio），之後再處理
