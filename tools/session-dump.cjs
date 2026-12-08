// 老師維護用（只讀）：把某段時間內的對話紀錄解壓成純文字，方便檢查課堂 bug
// 用法：node session-dump.cjs <開始ISO> <結束ISO> <輸出資料夾>
const fs = require('fs'), z = require('zlib'), path = require('path');
const [from, to, outDir] = process.argv.slice(2);
const root = path.join(process.env.DSH_HOME || '/home/dsh/dsh-home', 'sessions');
fs.mkdirSync(outDir, { recursive: true });
const pick = [];
for (const ws of fs.readdirSync(root)) for (const s of fs.readdirSync(path.join(root, ws))) {
  const f = path.join(root, ws, s, 'session.v4.jsonl.zstd'); if (!fs.existsSync(f)) continue;
  const lines = z.zstdDecompressSync(fs.readFileSync(f)).toString().split('\n').filter(Boolean);
  let first = null; for (const l of lines) { const m = l.match(/"(?:ts|time|timestamp|createdAt)":"([^"]+)"/); if (m) { first = m[1]; break; } }
  const t = new Date(first || fs.statSync(f).mtime);
  if (t >= new Date(from) && t <= new Date(to)) { pick.push([t, s]); fs.writeFileSync(path.join(outDir, s + '.jsonl'), lines.join('\n')); }
}
pick.sort((a, b) => a[0] - b[0]);
console.log('sessions', pick.length); for (const [t, s] of pick) console.log(t.toISOString(), s);
