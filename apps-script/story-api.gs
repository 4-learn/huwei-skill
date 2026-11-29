/**
 * 虎科同學 v3 故事表：讓課程助教用說的改故事
 * 只能改這一份試算表的「故事」分頁，而且只能改 4 個故事欄位。
 * 每次修改都記在「修改紀錄」分頁，可以照著改回去。
 *
 * 安裝：試算表 → 擴充功能 → Apps Script → 貼上本檔 → 部署 → 新增部署作業
 *       類型「網頁應用程式」、執行身分「我」、存取權「所有人」→ 複製網址給助教
 */
const SHEET = '故事';
const LOG = '修改紀錄';
const FIELDS = ['簡介', '與談人', '訪談內容', '導覽員補充'];
const MAX_LEN = 3000;

function doGet() { return out({ ok: true, fields: FIELDS }); }

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const b = JSON.parse(e.postData.contents || '{}');
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ss.getSheetByName(SHEET);
    const data = sh.getDataRange().getValues();
    const hdr = data[0].map(h => String(h).split('（')[0].trim());
    const col = hdr.indexOf(String(b.field || '').trim());
    if (FIELDS.indexOf(hdr[col]) < 0) return out({ ok: false, error: '只能改這些欄位：' + FIELDS.join('、') });
    const names = data.slice(1).map(r => String(r[0]).trim());
    const row = names.indexOf(String(b.landmark || '').trim());
    if (row < 0) return out({ ok: false, error: '故事表沒有「' + b.landmark + '」，現有：' + names.filter(Boolean).join('、') });
    const text = String(b.text || '');
    if (!text.trim() && b.mode !== 'replace') return out({ ok: false, error: '沒有要寫入的文字' });
    const cell = sh.getRange(row + 2, col + 1);
    const before = String(cell.getValue());
    const after = b.mode === 'replace' ? text : (before ? before + '\n' + text : text);
    if (after.length > MAX_LEN) return out({ ok: false, error: '太長了（上限 ' + MAX_LEN + ' 字）' });
    cell.setValue(after);
    let log = ss.getSheetByName(LOG);
    if (!log) { log = ss.insertSheet(LOG); log.appendRow(['時間', '地標', '欄位', '方式', '改之前', '改之後', '誰說的']); }
    log.appendRow([new Date(), names[row], hdr[col], b.mode === 'replace' ? '取代' : '加在最後', before, after, String(b.who || '').slice(0, 50)]);
    return out({ ok: true, landmark: names[row], field: hdr[col], before: before, after: after });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  } finally { lock.releaseLock(); }
}

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
