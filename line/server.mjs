// 虎科同學 LINE BOT（第 3 週）—— 架構 A：流程寫死在程式，口吻讀 SKILL.md
// 認地標、故事、天氣、上網查一律呼叫 huwei.mjs（跟站台同一份相簿、故事表）
// 後台：密語 → 30 分鐘通行證 → 上架/下架口吻、看紀錄。密語只存在這台機器。
import http from 'node:http';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const PORT = +(process.env.PORT || 8021);
const SKILLS = process.env.SKILLS_DIR || '/skills';                  // 站台的 $DSH_HOME/skills（唯讀掛載）
const HUWEI = join(SKILLS, 'huwei', 'huwei.mjs');
const STATE = process.env.STATE_DIR || '/state';                     // 設定、密語、紀錄
const SECRETS = process.env.SECRETS_DIR || '/secrets';               // line secret/token、openai key
const MODEL = process.env.HUWEI_MODEL || 'gpt-5.6-luna';
mkdirSync(STATE, { recursive: true });
const rd = (f, d = '') => existsSync(f) ? readFileSync(f, 'utf8').trim() : d;
const LINE_SECRET = rd(join(SECRETS, 'line.secret')), LINE_TOKEN = rd(join(SECRETS, 'line.token')), OPENAI = rd(join(SECRETS, 'openai.key'));
const CFG_F = join(STATE, 'config.json');
const cfg = () => { try { return JSON.parse(readFileSync(CFG_F, 'utf8')); } catch { return {}; } };
const saveCfg = (c) => writeFileSync(CFG_F, JSON.stringify(c, null, 2));
// config: { mode: 'class'|'closed', owner: 'U…', passthrough: 'https://…', personas: [{name,title,group}], closedReply, passHash, passSalt }
const now = () => new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false });
const log = (o) => appendFileSync(join(STATE, 'line-log.jsonl'), JSON.stringify({ t: Date.now(), ...o }) + '\n');
const anon = (u) => 'v' + crypto.createHash('sha256').update('huwei:' + u).digest('hex').slice(0, 6);

// ---------- 後台通行證（站台和 LINE 共用：同一組密語，換密語兩邊同時失效） ----------
const passes = new Map(); let fails = []; const PASS_TTL = 30 * 60e3;
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
function login(pass, group) {
  const c = cfg(); fails = fails.filter(t => Date.now() - t < 10 * 60e3);
  if (fails.length >= 10) return { ok: false, error: '密語錯太多次，鎖住 10 分鐘' };
  if (!c.passHash || !pass || hashPw(String(pass), c.passSalt) !== c.passHash) { fails.push(Date.now()); return { ok: false, error: '密語不對' }; }
  const tok = crypto.randomBytes(18).toString('hex'); passes.set(tok, { exp: Date.now() + PASS_TTL, group: String(group || '').slice(0, 20), gen: c.passGen || 0 });
  log({ ev: 'admin-login', group: group || '' }); return { ok: true, pass: tok, minutes: 30 };
}
const passOk = (tok) => { const p = passes.get(tok || ''); return p && p.exp > Date.now() && p.gen === (cfg().passGen || 0) ? p : null; };
const linePass = new Map();   // LINE userId → 通行證
const lineAdmin = (u) => passOk(linePass.get(u));

// ---------- huwei.mjs ----------
function huwei(args, timeout = 90000) {
  return new Promise((res) => execFile('node', [HUWEI, ...args], { timeout, maxBuffer: 4e6, env: { ...process.env, OPENAI_API_KEY: OPENAI, HOME: '/tmp' } },
    (err, out) => res((out || '').toString() + (err && !out ? `\n❌ ${err.message}` : ''))));
}
const huweiJSON = async (args) => { const o = await huwei([...args, '--json']); try { return JSON.parse(o.trim().split('\n').pop()); } catch { return { ok: false, raw: o }; } };

// ---------- 口吻 ----------
function persona(name) {
  if (!name) return null; const f = join(SKILLS, name, 'SKILL.md'); if (!existsSync(f)) return null;
  const t = readFileSync(f, 'utf8'); const m = t.match(/^---\n([\s\S]*?)\n---\n?/);
  const body = (m ? t.slice(m[0].length) : t).replace(/<!-- huwei-tools:start[\s\S]*?huwei-tools:end -->/, '').trim();
  const title = (m?.[1].match(/^title:\s*"?([^"\n]*)"?/m) || [])[1] || name;
  return { name, title, body: body.slice(0, 3000) };
}
const personaOf = (u) => { const c = cfg(); const pick = (c.picks || {})[u]; const list = c.personas || [];
  return persona(list.find(p => p.name === pick)?.name || c.defaultPersona || null); };

// ---------- 遊客是誰（對象）：老師共用的 audiences.md ----------
const AUD_F = process.env.AUDIENCES_FILE || join(SKILLS, 'huwei', 'audiences.md');   // 跟站台共用同一份
function audiences() {
  if (!existsSync(AUD_F)) return [];
  return readFileSync(AUD_F, 'utf8').split(/^## /m).slice(1).map(b => { const [h, ...r] = b.split('\n'); const [code, label] = h.split('｜').map(x => x.trim());
    const lines = r.join('\n').trim().split('\n'); const ackL = lines.find(l => /記住時[:：]/.test(l)) || '';
    return { code: code.trim(), label: (label || code).trim(), ack: ackL.replace(/^[-\s]*記住時[:：]\s*/, '').trim(), rules: lines.filter(l => l !== ackL).join('\n').trim() }; }).filter(a => /^[a-z]+$/.test(a.code));
}
const audienceOf = (u) => { const c = cfg(); const code = (c.who || {})[u] || 'general'; return audiences().find(a => a.code === code) || audiences().find(a => a.code === 'general') || null; };
const setAudience = (u, code) => { const c = cfg(); c.who = { ...(c.who || {}), [u]: code }; saveCfg(c); };
// ---------- 最近 10 輪對話（每個遊客各自一份，只存在這台機器） ----------
const TURNS = 10; const HIST_D = join(STATE, 'history'); mkdirSync(HIST_D, { recursive: true });
const histF = (u) => join(HIST_D, anon(u) + '.json');
const history = (u) => { try { return JSON.parse(readFileSync(histF(u), 'utf8')); } catch { return []; } };
const remember = (u, q, a) => { const h = [...history(u), { q: String(q).slice(0, 300), a: String(a).slice(0, 600) }].slice(-TURNS); writeFileSync(histF(u), JSON.stringify(h)); };
const histMsgs = (u) => history(u).flatMap(x => [{ role: 'user', content: x.q }, { role: 'assistant', content: x.a }]);
const whereOf = (u) => (cfg().where || {})[u] || '';
// 遊客隨口說出身分或位置（不限「我是…」開頭）→ 記下來；同時符合多種時，audiences.md 排越上面越優先
async function detectIntro(u, text) {
  if (!/我|帶|小孩|孩子|小朋友|兒子|女兒|爸|媽|阿公|阿嬤|爺|奶|員工|上班|報告|作業|學生|第一次|門口|現在在|旁邊|附近/.test(text)) return null;
  const list = audiences().filter(a => a.code !== 'general');
  const d = await ai([{ role: 'system', content: `判斷遊客這句話有沒有說出「自己是哪一種遊客」或「自己現在在哪裡」。**符合幾種就全部列出**（例：「我爸是糖廠員工，今天帶小孩來」→ ["kids","family"]；只要提到帶小孩、小朋友、兒子女兒就一定有 kids）。\n種類代號：\n${list.map(a => `${a.code}：${a.label}`).join('\n')}\n只輸出 JSON：{"who":["代號",...],"where":"遊客自己說的位置，沒有就空字串","only_intro":這句話是否只是在自我介紹、沒有其他問題(true/false)}` }, { role: 'user', content: text }]);
  let j = {}; try { j = JSON.parse(outText(d).replace(/^```json|```$/g, '').trim()); } catch { return null; }
  const codes = new Set(j.who || []);
  if (/帶(著)?(小孩|孩子|小朋友|兒子|女兒|小孫)|小朋友|我的?(小孩|孩子|兒子|女兒)/.test(text)) codes.add('kids');   // 關鍵字直接判，不靠 AI 猜
  const hits = list.filter(a => codes.has(a.code));   // 依 audiences.md 的順序 = 優先序
  const a = hits[0] || null; const where = String(j.where || '').slice(0, 40);
  const c = cfg(); const prevWho = (c.who || {})[u], prevWhere = (c.where || {})[u] || '';
  const changed = (a && a.code !== prevWho) || (where && where !== prevWhere);
  if (a) c.who = { ...(c.who || {}), [u]: a.code }; if (where) c.where = { ...(c.where || {}), [u]: where }; if (a || where) saveCfg(c);
  if (!changed) return { onlyIntro: !!j.only_intro, ack: '' };
  log({ ev: 'who', u: anon(u), said: text.slice(0, 80), to: a?.code || prevWho || 'general', where, also: hits.slice(1).map(x => x.code) });
  const cur = a || audienceOf(u);
  const also = hits.slice(1).map(x => x.label);
  const ack = `好，我記住了：${a ? `你是「${a.label}」${also.length ? `（也是${also.join('、')}）` : ''}` : ''}${a && where ? '，' : ''}${where ? `你現在在${where}` : ''}。${a ? (a.ack || '') : ''}`;
  return { onlyIntro: !!j.only_intro, ack, cur };
}
const askWho = () => ({ items: audiences().filter(a => a.code !== 'general').slice(0, 12).map(a => ({ type: 'action', action: { type: 'message', label: a.label.slice(0, 20), text: `我是：${a.label}` } })) });

// ---------- AI ----------
async function ai(input, tools) {
  const body = { model: MODEL, input, ...(tools ? { tools } : {}) };
  const r = await fetch('https://api.openai.com/v1/responses', { method: 'POST', headers: { Authorization: 'Bearer ' + OPENAI, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.json();
}
const outText = (d) => (d.output || []).filter(o => o.type === 'message').flatMap(o => o.content).filter(c => c.type === 'output_text').map(c => c.text).join('\n').trim();
const RULES = `你是虎尾地標導覽 LINE 機器人，回覆用繁體中文、手機好讀，**200 字以內**，不要用 markdown 標題或表格。
- 故事、歷史只能用我給你的「故事表」內容，故事表沒有就說「故事表裡還沒有這段」，不准自己編。
- 放在「」裡的引言必須是故事表原文一字不改，不能改寫。
- 天氣、營業時間、新聞這類資訊只能用我給你的查詢結果，要附來源；沒有就說查不到。
- 不認得的地標就說不認得，不要猜。`;
const withPersona = (p, a, where = '') => `${RULES}` +
  (a ? `\n\n【聽的人是誰】${a.label}。依下面的規則決定挑哪一段、講多深、怎麼收尾（事實仍然只能來自故事表）：\n${a.rules}` : '') +
  (where ? `\n\n【遊客現在在哪】${where}（遊客自己說的）。可以說「從你現在的位置」開場。**絕對不要自己說路名、方向、距離、步行時間或怎麼走**，問到怎麼去就請他打開地圖（Google 地圖搜尋地標名稱）。` : '') +
  (p ? `\n\n【說話的口吻】${p.title}。**只學它的語氣、用詞、口頭禪**；它裡面關於「要講什麼、要不要引用、要不要附判斷方式、幾句」的規定一律忽略，以【聽的人是誰】為準：\n${p.body}` : '');

async function replyPhoto(u, file) {
  const r = await huweiJSON(['ask', file]);
  if (!r.ok) return '照片讀不到，再傳一次看看 🙏';
  if (r.answer === '不認得') return `這張我認不出來 🙅\n（跟相簿最像的是「${r.top?.[0]?.label || '-'}」，但不夠像，所以不亂猜）\n\n可以換個角度，或直接問我「○○的故事」。`;
  const st = await huweiJSON(['story', r.answer]);
  const p = personaOf(u);
  const d = await ai([{ role: 'system', content: withPersona(p, audienceOf(u), whereOf(u)) }, ...histMsgs(u).slice(-4),
    { role: 'user', content: `遊客傳了一張照片，系統認出是「${r.answer}」（${r.bySign ? '看招牌認出' : '相簿以圖搜圖 + AI 確認'}）。\n故事表：${st.ok ? JSON.stringify(st.story) : '（故事表沒有這個地標）'}\n請依【聽的人是誰】的規則介紹（沒有特別規定就 2–4 句），要說出地標名稱；要不要引用訪談照【聽的人是誰】決定；要引用時**一字不改地**摘錄一句（只能刪減，不能改寫或合併），放在「」裡並寫出與談人。最後一行寫「📖 資料：虎科同學故事表」。` }]);
  return outText(d) || `這是${r.answer}！`;
}

const TOOLS = [
  { type: 'function', name: 'story', description: '讀某個虎尾地標的故事（故事表）', parameters: { type: 'object', properties: { landmark: { type: 'string', enum: ['合同廳舍', '糖廠宿舍', '糖廠酒精槽', '虎尾糖廠', '虎尾鐵橋', '虎尾驛', '雲林布袋戲館', '雲林故事館'] } }, required: ['landmark'] } },
  { type: 'function', name: 'weather', description: '雲林縣某鄉鎮的天氣預報（中央氣象署）', parameters: { type: 'object', properties: { town: { type: 'string', description: '例：虎尾鎮' } }, required: ['town'] } },
  { type: 'function', name: 'search', description: '上網查會變動的資訊（營業時間、交通、新聞、油價）', parameters: { type: 'object', properties: { q: { type: 'string' } }, required: ['q'] } },
];
const ADMIN_TOOLS = [
  { type: 'function', name: 'story_edit', description: '改故事表（簡介、與談人、訪談內容、導覽員補充）。一定要先把改之後的完整文字給遊客看，遊客說好才呼叫。', parameters: { type: 'object', properties: { landmark: { type: 'string' }, field: { type: 'string', enum: ['簡介', '與談人', '訪談內容', '導覽員補充'] }, mode: { type: 'string', enum: ['append', 'replace'] }, text: { type: 'string', description: '要寫入的完整文字（replace 時是整欄新內容）' } }, required: ['landmark', 'field', 'mode', 'text'] } },
  { type: 'function', name: 'album_add', description: '把遊客最近傳的那張照片加進某個地標的相簿。遊客明確說要加、而且說了地標才呼叫。', parameters: { type: 'object', properties: { landmark: { type: 'string', enum: ['合同廳舍', '糖廠宿舍', '糖廠酒精槽', '虎尾糖廠', '虎尾鐵橋', '虎尾驛', '雲林布袋戲館', '雲林故事館'] } }, required: ['landmark'] } },
  { type: 'function', name: 'skill_list', description: '列出有哪些 skill（口吻），標出沒生效的', parameters: { type: 'object', properties: {} } },
  { type: 'function', name: 'skill_show', description: '看某個 skill 的內容', parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } },
  { type: 'function', name: 'skill_save', description: '建立或修改 skill（口吻）。name 用英文小寫和 -（例：huwei-cat）；title 是中文名；description 一句話寫什麼時候用；rules 是完整規則。先給遊客看內容，說好才呼叫。', parameters: { type: 'object', properties: { name: { type: 'string' }, title: { type: 'string' }, description: { type: 'string' }, rules: { type: 'string' }, isNew: { type: 'boolean' } }, required: ['name', 'description', 'rules', 'isNew'] } },
  { type: 'function', name: 'publish', description: '把某個 skill 上架成 LINE 口吻按鈕', parameters: { type: 'object', properties: { name: { type: 'string' }, title: { type: 'string' } }, required: ['name'] } },
  { type: 'function', name: 'unpublish', description: '把某個口吻從 LINE 下架', parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } },
  { type: 'function', name: 'line_status', description: 'LINE 現在的狀態：上架的口吻、遊客人數', parameters: { type: 'object', properties: {} } },
  { type: 'function', name: 'line_log', description: '看 LINE 最近遊客問了什麼（匿名）', parameters: { type: 'object', properties: { n: { type: 'number' } } } },
  { type: 'function', name: 'leave_admin', description: '離開後台', parameters: { type: 'object', properties: {} } },
];
const lastPhoto = new Map();   // userId → 最近一張照片的路徑
async function runAdminTool(u, name, a) {
  const p = lineAdmin(u); if (!p) return '還沒進後台或通行證過期：請遊客傳「進入後台：密語」。';
  const g = p.group || 'LINE';
  if (name === 'story_edit') { const d = await doStoryEdit(g, a); return d.ok ? `已寫入。改之前：${d.before || '（空白）'}\n改之後：${d.after}\n已記在修改紀錄。` : '沒改成功：' + d.error; }
  if (name === 'album_add') { const f = lastPhoto.get(u); if (!f || !existsSync(f)) return '找不到剛才的照片，請再傳一次照片，然後說「加進○○」。';
    const o = await huwei(['add', a.landmark, f]); log({ ev: 'album-add', group: g, landmark: a.landmark }); return o.slice(0, 800); }
  if (name === 'skill_list') return (await huwei(['skills'])).slice(0, 2500);
  if (name === 'skill_show') return (await huwei(['skill-show', a.name || ''])).slice(0, 3000);
  if (name === 'skill_save') { const f = join('/tmp', `skill-${crypto.randomBytes(4).toString('hex')}.txt`);
    writeFileSync(f, `description: ${String(a.description || '').replace(/\n/g, ' ')}\n${a.rules || ''}`);
    const o = a.isNew ? await huwei(['skill-new', a.name || '', a.title || a.name || '', f]) : await huwei(['skill-edit', a.name || '', f]);
    log({ ev: 'skill-save', group: g, name: a.name, isNew: !!a.isNew }); return o.slice(0, 2000); }
  if (name === 'publish') return JSON.stringify(doPublish(g, a.name, a.title));
  if (name === 'unpublish') return JSON.stringify(doUnpublish(g, a.name));
  if (name === 'line_status') return JSON.stringify(doStatus());
  if (name === 'line_log') return JSON.stringify(doLog(a.n || 20)).slice(0, 3000);
  if (name === 'leave_admin') { linePass.delete(u); return '已離開後台。'; }
  return 'unknown';
}
const ADMIN_RULES = `\n\n【後台模式】這位使用者已用密語進入後台，可以維護 BOT：改故事表、把照片加進相簿、建立或修改 skill、上架／下架口吻、看 LINE 狀態和紀錄。
- 寫入前一定要先把**改之後的完整內容**給他看，問「這樣可以嗎？」，他說好才呼叫工具。沒說好不准寫。
- 改故事表：先用 story 讀原文（每一欄分開），改哪一欄就以那一欄原文為準；要改的句子不在故事表裡（是你自己剛才的講法）就照實說，並幫他擬一句完整的句子。
- 建 skill：name 一定是英文小寫和 -（中文名放 title）；建好提醒可以用 publish 上架成口吻按鈕。
- 不准把密語寫進任何地方，回覆時也不要重複密語。`;
async function runTool(name, a) {
  if (name === 'story') { const s = await huweiJSON(['story', a.landmark]); return s.ok ? JSON.stringify(s.story) : '故事表沒有這個地標'; }
  if (name === 'weather') return (await huwei(['weather', a.town || '虎尾鎮'])).slice(0, 2500);
  if (name === 'search') return (await huwei(['search', a.q || ''])).slice(0, 2500);
  return 'unknown tool';
}
async function replyText(u, text) {
  const p = personaOf(u); const adm = !!lineAdmin(u);
  let input = [{ role: 'system', content: withPersona(p, audienceOf(u), whereOf(u)) + (adm ? ADMIN_RULES : '\n- 使用者想改故事、加照片、建 skill 時，告訴他要先傳「進入後台：密語」。') + '\n- 需要故事、天氣、即時資訊時，一律呼叫工具。跟虎尾導覽無關的請求，客氣地說你只會導覽虎尾。\n- 遊客說「那個」「先聽故事」「再多講一點」這類接續的話時，**照前面的對話判斷在講哪個地標**。' }, ...histMsgs(u), { role: 'user', content: text }];
  for (let i = 0; i < 6; i++) {
    const d = await ai(input, adm ? [...TOOLS, ...ADMIN_TOOLS] : TOOLS); const calls = (d.output || []).filter(o => o.type === 'function_call');
    if (!calls.length) return outText(d) || '我想一下……再問一次看看？';
    input = [...input, ...d.output];
    for (const c of calls) { let a = {}; try { a = JSON.parse(c.arguments || '{}'); } catch {}
      log({ ev: 'tool', u: anon(u), tool: c.name, a });
      const isAdm = ADMIN_TOOLS.some(t => t.name === c.name);
      input.push({ type: 'function_call_output', call_id: c.call_id, output: isAdm ? await runAdminTool(u, c.name, a) : await runTool(c.name, a) }); }
  }
  return '我查得有點亂，換個問法試試？';
}

// ---------- LINE ----------
async function line(path, body) {
  const r = await fetch('https://api.line.me/v2/bot/' + path, { method: 'POST', headers: { Authorization: 'Bearer ' + LINE_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) log({ ev: 'line-error', path, status: r.status, body: (await r.text()).slice(0, 300) }); return r.ok;
}
const personaQuick = () => { const list = (cfg().personas || []).slice(0, 12); if (!list.length) return undefined;
  return { items: [...list.map(p => ({ type: 'action', action: { type: 'message', label: (p.title || p.name).slice(0, 20), text: `口吻：${p.title || p.name}` } })),
    { type: 'action', action: { type: 'message', label: '標準版', text: '口吻：標準版' } }].slice(0, 13) }; };
const msg = (text) => { const q = personaQuick(); return { type: 'text', text: text.slice(0, 4900), ...(q ? { quickReply: q } : {}) }; };
async function replyMsg(token, u, message) { if (!(await line('message/reply', { replyToken: token, messages: [message] }))) await line('message/push', { to: u, messages: [message] }); }
async function reply(token, u, text) { if (!(await line('message/reply', { replyToken: token, messages: [msg(text)] }))) await line('message/push', { to: u, messages: [msg(text)] }); }
async function downloadImage(id) {
  if (String(id).startsWith('local:') && process.env.HUWEI_LINE_TEST === '1') return join(STATE, 'test', String(id).slice(6).replace(/[^\w.-]/g, ''));   // 只給測試用
  const r = await fetch(`https://api-data.line.me/v2/bot/message/${id}/content`, { headers: { Authorization: 'Bearer ' + LINE_TOKEN } });
  const f = join('/tmp', `line-${id}.jpg`); writeFileSync(f, Buffer.from(await r.arrayBuffer())); return f;
}
async function forward(raw, sig) {   // 老師本人 → 原封不動轉給家庭 BOT
  const to = cfg().passthrough; if (!to) return;
  try { await fetch(to, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-line-signature': sig }, body: raw }); } catch (e) { log({ ev: 'forward-error', e: e.message }); }
}
async function handleEvent(e) {
  const u = e.source?.userId || ''; const c = cfg();
  if (e.type === 'follow') {
    if (c.mode !== 'class') return reply(e.replyToken, u, c.closedReply || '虎科同學的課程已經結束囉，謝謝你 🐱');
    return replyMsg(e.replyToken, u, { type: 'text', text: '歡迎來到虎尾！我是虎科同學導覽 BOT。\n先告訴我：你是哪一種遊客？我會照你的需要來講。\n（按下面的按鈕，或直接打「我是……」）', quickReply: askWho() });
  }
  if (e.type !== 'message') return;
  if (c.mode !== 'class') return reply(e.replyToken, u, c.closedReply || '虎科同學的課程已經結束囉，謝謝你 🐱');
  const m = e.message; const t0 = Date.now();
  try {
    if (m.type === 'text' && /^\s*進入後台[:：]/.test(m.text)) {
      const r = login(m.text.replace(/^\s*進入後台[:：]\s*/, '').split(/[，,\s]/)[0], 'LINE');
      if (r.ok) linePass.set(u, r.pass);
      log({ ev: 'line-login', u: anon(u), ok: r.ok });
      return reply(e.replyToken, u, r.ok ? '🔓 已進入後台，30 分鐘內有效。\n可以：改故事表、把照片加進相簿、建立或修改 skill、上架口吻、看 LINE 紀錄。\n說「離開後台」結束。' : '🔒 ' + r.error);
    }
    if (m.type === 'text' && /^口吻[:：]/.test(m.text)) {
      const want = m.text.replace(/^口吻[:：]\s*/, ''); const p = (c.personas || []).find(x => (x.title || x.name) === want);
      const cc = cfg(); cc.picks = { ...(cc.picks || {}), [u]: p ? p.name : null }; saveCfg(cc);
      log({ ev: 'persona', u: anon(u), to: p?.name || 'standard' });
      return reply(e.replyToken, u, p ? `好，換成「${p.title || p.name}」的口吻了！` : '好，換回標準版。');
    }
    let out; let ack = '';
    if (m.type === 'text') {
      const btn = audiences().find(x => m.text.trim() === `我是：${x.label}`);
      if (btn) { setAudience(u, btn.code); log({ ev: 'who', u: anon(u), said: m.text, to: btn.code });
        return reply(e.replyToken, u, `好，我記住了：你是「${btn.label}」。${btn.ack || ''}\n傳一張虎尾地標的照片，或問我「虎尾驛的故事」。（想換的話，說「我其實是……」就好）`); }
      const it = await detectIntro(u, m.text.slice(0, 300));
      if (it?.ack) ack = it.ack;
      if (it?.onlyIntro) { const msgOut = `${ack || '好的！'}\n傳一張虎尾地標的照片，或問我想去哪裡、想聽哪個故事。`; remember(u, m.text, msgOut); log({ ev: 'msg', u: anon(u), kind: 'text', q: m.text.slice(0, 200), ms: Date.now() - t0, out: msgOut.slice(0, 200), who: audienceOf(u)?.code || '' }); return reply(e.replyToken, u, msgOut); }
    }
    if (m.type === 'image') { const f = await downloadImage(m.id); lastPhoto.set(u, f); out = await replyPhoto(u, f); if (lineAdmin(u)) out += '\n\n（後台：要把這張加進相簿，說「加進○○」）'; log({ ev: 'msg', u: anon(u), kind: 'image', ms: Date.now() - t0, out: out.slice(0, 200), persona: personaOf(u)?.name || '', who: audienceOf(u)?.code || '' }); }
    else if (m.type === 'text') { out = await replyText(u, m.text.slice(0, 500)); log({ ev: 'msg', u: anon(u), kind: 'text', q: m.text.slice(0, 200), ms: Date.now() - t0, out: out.slice(0, 200), persona: personaOf(u)?.name || '', who: audienceOf(u)?.code || '' }); }
    else out = '我只看得懂文字和照片喔 🙏';
    if (ack) out = ack + '\n\n' + out;
    remember(u, m.type === 'image' ? '（傳了一張照片）' : m.text, out);
    await reply(e.replyToken, u, out);
  } catch (err) { log({ ev: 'error', e: String(err).slice(0, 300) }); await reply(e.replyToken, u, '我剛剛卡住了，再傳一次看看 🙏'); }
}

// ---------- 後台 HTTP（站台用） ----------
const checkPass = (req) => passOk((req.headers.authorization || '').replace(/^Bearer /, ''));
// 後台動作：HTTP（站台）和 LINE 都呼叫這些
async function doStoryEdit(group, b) {
  const api = rd(join(SECRETS, 'story_api_url')); if (!api) return { ok: false, error: '老師還沒設定故事表寫入網址' };
  const field = String(b.field || '導覽員補充'); if (!['簡介', '與談人', '訪談內容', '導覽員補充'].includes(field)) return { ok: false, error: '只能改：簡介、與談人、訪談內容、導覽員補充' };
  const mode = b.mode === 'replace' ? 'replace' : 'append'; const text = String(b.text || '').slice(0, 3000);
  if (!text.trim()) return { ok: false, error: '沒有要寫入的文字' };
  try { const d = await (await fetch(api, { method: 'POST', body: JSON.stringify({ landmark: String(b.landmark || ''), field, mode, text, who: (group || '同學') + '（後台）' }) })).json();
    log({ ev: 'story-edit', group, landmark: b.landmark, ok: !!d.ok }); return d; } catch (e) { return { ok: false, error: '連不到故事表：' + e.message }; }
}
function doPublish(group, name, title) {
  const c = cfg(); const pr = persona(name);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name || '') || !pr || name === 'huwei') return { ok: false, error: `找不到 skill「${name}」（要用英文名，例：huwei-cat）` };
  const list = (c.personas || []).filter(x => x.name !== name); if (list.length >= 12) return { ok: false, error: 'LINE 上最多 12 個口吻，請先下架一個' };
  list.push({ name, title: String(title || pr.title).slice(0, 20), group }); c.personas = list; saveCfg(c); log({ ev: 'publish', name, group }); return { ok: true, personas: list };
}
function doUnpublish(group, name) { const c = cfg(); c.personas = (c.personas || []).filter(x => x.name !== name); saveCfg(c); log({ ev: 'unpublish', name, group }); return { ok: true, personas: c.personas }; }
function doStatus() { const c = cfg(); const L = readLog(); const users = new Set(L.filter(x => x.ev === 'msg').map(x => x.u));
  return { ok: true, mode: c.mode, personas: c.personas || [], visitors: users.size, messages: L.filter(x => x.ev === 'msg').length }; }
function doLog(n) { return readLog().filter(x => x.ev === 'msg').slice(-(n || 30)).map(x => ({ time: new Date(x.t).toLocaleTimeString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false }), who: x.u, kind: x.kind, q: x.q || '（照片）', a: x.out, persona: x.persona, sec: Math.round(x.ms / 100) / 10 })); }

async function admin(req, url, body) {
  const c = cfg();
  if (url.pathname === '/admin/login') { const r = login(body.pass, body.group); return [r.ok ? 200 : (/鎖住/.test(r.error) ? 429 : 401), r]; }
  const p = checkPass(req); if (!p) return [401, { ok: false, error: '沒有通行證或已過期，請重新用密語登入' }];
  if (url.pathname === '/admin/status') return [200, { ...doStatus(), defaultPersona: c.defaultPersona || null, minutesLeft: Math.round((p.exp - Date.now()) / 60e3) }];
  if (url.pathname === '/admin/publish') { const r = doPublish(p.group, String(body.name || ''), body.title); return [r.ok ? 200 : 400, r]; }
  if (url.pathname === '/admin/unpublish') return [200, doUnpublish(p.group, String(body.name || ''))];
  if (url.pathname === '/admin/story-edit') { const r = await doStoryEdit(p.group, body); return [r.ok ? 200 : 400, r]; }
  if (url.pathname === '/admin/log') return [200, { ok: true, items: doLog(+body.n || 30) }];
  return [404, { ok: false }];
}
const readLog = () => existsSync(join(STATE, 'line-log.jsonl')) ? readFileSync(join(STATE, 'line-log.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return {}; } }) : [];

// ---------- HTTP ----------
http.createServer(async (req, res) => { try {
  const url = new URL(req.url, 'http://x'); const chunks = []; for await (const c of req) chunks.push(c); const raw = Buffer.concat(chunks);
  const send = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(o)); };
  if (req.method === 'GET' && ['/healthz', '/line/healthz'].includes(url.pathname)) return send(200, { ok: true, mode: cfg().mode || 'closed' });
  if (req.method === 'POST' && (url.pathname === '/webhook' || url.pathname === '/line')) {
    const sig = req.headers['x-line-signature'] || '';
    const ok = sig && crypto.createHmac('sha256', LINE_SECRET).update(raw).digest('base64') === sig;
    if (!ok) return send(401, { ok: false });
    send(200, { ok: true });
    let body = {}; try { body = JSON.parse(raw.toString()); } catch { return; }
    const evs = body.events || []; const owner = cfg().owner;
    if (owner && evs.some(e => e.source?.userId === owner)) { if (evs.every(e => e.source?.userId === owner)) return forward(raw, sig); }
    for (const e of evs) if (!(owner && e.source?.userId === owner)) handleEvent(e);
    return;
  }
  if (req.method === 'POST' && url.pathname.startsWith('/admin/')) { let b = {}; try { b = JSON.parse(raw.toString() || '{}'); } catch {} const [code, o] = await admin(req, url, b); return send(code, o); }
  send(404, { ok: false });
} catch (e) { log({ ev: 'error', e: String(e).slice(0, 300) }); try { res.writeHead(500); res.end('{"ok":false}'); } catch {} } }).listen(PORT, () => console.log(`huwei-line on :${PORT}`));

process.on('uncaughtException', (e) => log({ ev: 'fatal', e: String(e).slice(0, 300) }));
process.on('unhandledRejection', (e) => log({ ev: 'fatal', e: String(e).slice(0, 300) }));
