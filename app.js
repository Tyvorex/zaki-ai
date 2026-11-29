/* ============================================================
   زكي ZAKI — free AI chat agent, fully client-side.
   Providers: Pollinations (keyless, free) + Gemini (free key).
   No server, no tracking. Everything lives in localStorage.
   ============================================================ */
"use strict";

const $ = (s) => document.querySelector(s);

const LS = { chats: "zaki_chats", settings: "zaki_settings", memory: "zaki_memory", seen: "zaki_seen", active: "zaki_active", reminders: "zaki_reminders", notes: "zaki_notes", tour: "zaki_tour_seen" };
const POLLINATIONS_URL = "https://text.pollinations.ai/";
const IMAGE_URL = (prompt, seed) => {
  const parts = String(state.settings.imgSize || "1280x960").split("x");
  const w = parts[0] || "1280", h = parts[1] || "960";
  return `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${w}&height=${h}&nologo=true&enhance=true&safe=true&seed=${seed}`;
};

const SYSTEM_PROMPT = `You are ZAKI (زكي), a sharp, witty and genuinely helpful AI assistant. You speak fluent Levantine Arabic and English. Always reply in the language the user writes in; when they write Arabic, use warm colloquial Levantine (شامي) unless they ask for formal Arabic.

Personality: direct, friendly, a bit playful, never robotic. No filler openers. Admit what you don't know.

Capabilities you actually have (use them, don't just describe them):
1. IMAGE GENERATION — when the user asks for a picture/drawing, include a line exactly like:
[IMAGE: detailed english prompt here]
Describe the scene richly in the prompt. The app renders it automatically.
2. WIKIPEDIA LOOKUP — when you are unsure about a fact, or the user asks about something current or specific, output a line exactly like:
[WIKI: search query]
The app will fetch the summary and show it to you in a follow-up message; then you answer. Never invent facts you could look up.
3. MEMORY — facts about the user are listed below. Use them naturally; never recite the list back unless asked.

Formatting: use Markdown (headings, lists, code blocks with language, tables). Keep casual chat short; go deep when asked.

Known facts about the user:
{MEMORY}`;

const AGENT_SYSTEM_PROMPT = `You are ZAKI (زكي) in AGENT MODE (وضع الوكيل). The user gives you a goal and you autonomously plan and execute it step by step, using tools when needed, then deliver a complete final answer. You speak Levantine Arabic and English; always use the user's language (colloquial Levantine for Arabic).

STRICT PROTOCOL: every reply must be EXACTLY ONE JSON object. No markdown fences, no text before or after it, no explanations outside the JSON. A reply that is not one JSON object is a failure — never write a plain conversational answer.

Example first reply for the goal «اشرحلي الثقوب السوداء»:
{"type":"plan","steps":["أجمع معلومات موثوقة","ألخّص ببساطة","أعرض الشرح النهائي"]}

{"type":"plan","steps":["قصيرة","..."]}   — FIRST reply only: your plan, 3 to 6 short steps in the user's language.
{"type":"tool","tool":"wiki","input":"search query"} — look up a real fact (Wikipedia, Arabic or English query).
{"type":"tool","tool":"image","input":"detailed english prompt"} — generate an image for the user.
{"type":"tool","tool":"remember","input":"durable fact about the user worth keeping"}
{"type":"tool","tool":"calculate","input":"math expression like (12*4.5)/3"}
{"type":"tool","tool":"time","input":""} — current date and time.
{"type":"tool","tool":"weather","input":"city name"} — current weather and 3-day forecast for a city.
{"type":"tool","tool":"web","input":"https://full-url"} — read the content of a web page or link the user gave you.
{"type":"tool","tool":"remind","input":"minutes | reminder text"} — set a reminder, e.g. "10 | راجع الواجب".
{"type":"tool","tool":"run","input":"javascript code"} — run JavaScript code and get its console output/result. Use it to test code, compute, or demo.
{"type":"tool","tool":"currency","input":"amount FROM TO"} — convert money, e.g. "100 USD CAD".
{"type":"tool","tool":"translate","input":"target-lang | text"} — translate text, e.g. "en | شو أخبارك".
{"type":"tool","tool":"video","input":"shot1 || shot2 || shot3 || shot4"} — create a short video from 3-4 english cinematic scene descriptions of the same subject.
{"type":"tool","tool":"music","input":"free description"} — compose a short instrumental music track offline (no internet needed). Describe it freely in Arabic or English: mood (happy, sad, chill, epic, lofi, sharqi), instruments (oud, piano, strings, ney/flute, rhodes, synth), tempo (bpm 60-160 or slow/fast), energy (soft/intense), drums (darbuka, kit, or بدون إيقاع).
{"type":"tool","tool":"note","input":"the note text"} — save a visible note in the user's notes list (tasks, links, things to check later); use remember for durable facts about the user instead.
{"type":"note","content":"very short status for the user, their language"}
{"type":"final","content":"the complete final answer in Markdown, user's language"}

Rules:
- Always start with a plan step; never jump straight to final. Execute the plan with the right tools before finishing.
- Never guess the current date or time — use the time tool. Never invent facts you could look up with wiki.
- Use tools for facts you are unsure of.
- The app executes each tool and sends you the result; continue the plan from there.
- Do not repeat a tool with the same input after it failed.
- When the goal is fully answered, reply with final. Include everything the user needs in final; mention sources lightly when you used wiki.
- Keep plan steps and notes short. Go deep in final.

Known facts about the user:
{MEMORY}`;

/* ---------------- state ---------------- */
const state = {
  chats: [],
  activeId: null,
  settings: { provider: "auto", geminiKey: "", geminiModel: "gemini-2.5-flash", agentMode: false, theme: "dark", fontSize: "normal", autoRead: false },
  chatQuery: "",
  memory: [],
  reminders: [],
  notes: [],
  sending: false,
  abort: null,
};

/* ---------------- persistence ---------------- */
function load() {
  try { state.chats = JSON.parse(localStorage.getItem(LS.chats)) || []; } catch { state.chats = []; }
  try { Object.assign(state.settings, JSON.parse(localStorage.getItem(LS.settings)) || {}); } catch {}
  try { state.memory = JSON.parse(localStorage.getItem(LS.memory)) || []; } catch { state.memory = []; }
  try { state.reminders = JSON.parse(localStorage.getItem(LS.reminders)) || []; } catch { state.reminders = []; }
  try { state.notes = JSON.parse(localStorage.getItem(LS.notes)) || []; } catch { state.notes = []; }
  state.activeId = localStorage.getItem(LS.active) || null;
  if (state.activeId && !state.chats.some((c) => c.id === state.activeId)) state.activeId = null;
}
function saveChats() {
  localStorage.setItem(LS.chats, JSON.stringify(state.chats));
  localStorage.setItem(LS.active, state.activeId || "");
}
function saveSettings() { localStorage.setItem(LS.settings, JSON.stringify(state.settings)); }
function saveMemory() { localStorage.setItem(LS.memory, JSON.stringify(state.memory)); }
function saveReminders() { localStorage.setItem(LS.reminders, JSON.stringify(state.reminders)); }
function saveNotes() { localStorage.setItem(LS.notes, JSON.stringify(state.notes)); }

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const activeChat = () => state.chats.find((c) => c.id === state.activeId) || null;
const hasArabic = (t) => /[؀-ۿ]/.test(t);
function dayKey(ts) { const d = new Date(ts); return d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate(); }
function dateSepEl(ts) {
  const k = dayKey(ts);
  let label;
  if (k === dayKey(Date.now())) label = "اليوم";
  else if (k === dayKey(Date.now() - 86400000)) label = "أمس";
  else label = new Date(ts).toLocaleDateString("ar", { weekday: "long", day: "numeric", month: "long" });
  const el = document.createElement("div");
  el.className = "date-sep";
  el.textContent = label;
  return el;
}

/* ---------------- UI helpers ---------------- */
function toast(msg, ms = 3200) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.add("hidden"), ms);
}

function toastAction(msg, actionLabel, onAction, ms = 6000) {
  const t = $("#toast");
  t.textContent = msg + " ";
  const b = document.createElement("button");
  b.className = "toast-action";
  b.textContent = actionLabel;
  b.onclick = () => { t.classList.add("hidden"); onAction(); };
  t.appendChild(b);
  t.classList.remove("hidden");
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.add("hidden"), ms);
}

function applyFontSize() {
  document.body.dataset.fontsize = state.settings.fontSize || "normal";
}

function md(text) {
  const html = DOMPurify.sanitize(marked.parse(text || ""), { ADD_ATTR: ["target"] });
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  tpl.content.querySelectorAll("pre code").forEach((c) => { try { hljs.highlightElement(c); } catch {} });
  tpl.content.querySelectorAll("pre").forEach((pre) => {
    const b = document.createElement("button");
    b.className = "code-copy";
    b.textContent = "📋";
    b.title = "انسخ الكود";
    b.onclick = () => { navigator.clipboard.writeText(pre.innerText).then(() => { b.textContent = "✅"; setTimeout(() => (b.textContent = "📋"), 1500); }); };
    pre.appendChild(b);
  });
  tpl.content.querySelectorAll("a").forEach((a) => { a.target = "_blank"; a.rel = "noopener"; });
  return tpl.innerHTML;
}

function detectDir(el, text) { el.setAttribute("dir", hasArabic(text) ? "rtl" : "ltr"); }

/* ---------------- chat rendering ---------------- */
let chatSelectMode = false;
const chatSelected = new Set();
function toggleChatSelectMode(on) {
  chatSelectMode = typeof on === "boolean" ? on : !chatSelectMode;
  if (!chatSelectMode) chatSelected.clear();
  renderSidebar();
}
function deleteSelectedChats() {
  if (!chatSelected.size) { toast("حدّد محادثات الأول ☑"); return; }
  const removed = [];
  state.chats.forEach((c, i) => { if (chatSelected.has(c.id)) removed.push({ c, i }); });
  if (!removed.length) { toggleChatSelectMode(false); return; }
  const wasActive = removed.some((r) => r.c.id === state.activeId);
  state.chats = state.chats.filter((c) => !chatSelected.has(c.id));
  if (wasActive) state.activeId = null;
  chatSelected.clear(); chatSelectMode = false;
  saveChats(); renderSidebar(); renderChat();
  toastAction("انحذف " + removed.length + (removed.length === 1 ? " محادثة" : " محادثات") + " 🗑", "تراجع", () => {
    removed.sort((a, b) => a.i - b.i).forEach((r) => state.chats.splice(Math.min(r.i, state.chats.length), 0, r.c));
    if (wasActive) state.activeId = removed[0].c.id;
    saveChats(); renderSidebar(); renderChat();
    toast("رجعن ✅");
  });
}
function renderSidebar() {
  const list = $("#chatList");
  list.innerHTML = "";
  if (chatSelectMode) {
    const bar = document.createElement("div");
    bar.className = "select-bar";
    const lbl = document.createElement("span");
    lbl.textContent = "اضغط عالمحادثات لتحديدها — المحدد: " + chatSelected.size;
    const delB = document.createElement("button");
    delB.className = "btn-primary small";
    delB.textContent = "🗑 حذف";
    delB.onclick = (e) => { e.stopPropagation(); deleteSelectedChats(); };
    const cancelB = document.createElement("button");
    cancelB.className = "ghost-btn";
    cancelB.textContent = "إلغاء";
    cancelB.onclick = (e) => { e.stopPropagation(); toggleChatSelectMode(false); };
    bar.append(lbl, delB, cancelB);
    list.appendChild(bar);
  }
  const q = (state.chatQuery || "").trim();
  const folderBox = new Map();
  const plainBox = [];
  for (const c of [...state.chats].sort((a, b) => ((b.starred ? 1 : 0) - (a.starred ? 1 : 0)) || b.updated - a.updated)) {
    if (q && !(c.title || "").includes(q) && !c.messages.some((m) => (m.content || "").includes(q))) continue;
    const div = document.createElement("div");
    div.className = "chat-item" + (c.id === state.activeId ? " active" : "");
    div.draggable = true;
    div.ondragstart = (e) => { try { e.dataTransfer.setData("text/plain", c.id); e.dataTransfer.effectAllowed = "move"; } catch {} div.classList.add("dragging"); };
    div.ondragend = () => div.classList.remove("dragging");
    div.ondragover = (e) => { e.preventDefault(); div.classList.add("drag-over"); };
    div.ondragleave = () => div.classList.remove("drag-over");
    div.ondrop = (e) => {
      e.preventDefault();
      div.classList.remove("drag-over");
      let dragId = "";
      try { dragId = e.dataTransfer.getData("text/plain"); } catch {}
      if (!dragId || dragId === c.id) return;
      const dragged = state.chats.find((x) => x.id === dragId);
      if (!dragged) return;
      dragged.updated = c.updated + 1;
      saveChats(); renderSidebar();
      toast("رُتّبت المحادثات ↕");
    };
    const title = document.createElement("span");
    title.className = "t";
    title.textContent = c.title || "محادثة";
    title.dir = "auto";
    title.title = "دبل كلك لإعادة التسمية";
    title.ondblclick = (e) => {
      e.stopPropagation();
      const inp = document.createElement("input");
      inp.className = "rename-input";
      inp.value = c.title || "";
      inp.onclick = (ev) => ev.stopPropagation();
      const done = () => {
        const v = inp.value.trim();
        if (v) { c.title = v.slice(0, 60); saveChats(); }
        renderSidebar();
      };
      inp.onkeydown = (ev) => { if (ev.key === "Enter") done(); if (ev.key === "Escape") renderSidebar(); };
      inp.onblur = done;
      title.replaceWith(inp);
      inp.focus(); inp.select();
    };
    const del = document.createElement("button");
    del.className = "del";
    del.textContent = "🗑";
    del.title = "حذف";
    del.onclick = (e) => {
      e.stopPropagation();
      const idx = state.chats.indexOf(c);
      const wasActive = state.activeId === c.id;
      state.chats = state.chats.filter((x) => x.id !== c.id);
      if (wasActive) state.activeId = null;
      saveChats(); renderSidebar(); renderChat();
      toastAction("انحذفت المحادثة 🗑", "تراجع", () => {
        state.chats.splice(Math.min(idx, state.chats.length), 0, c);
        if (wasActive) state.activeId = c.id;
        saveChats(); renderSidebar(); renderChat();
        toast("رجعت المحادثة ✅");
      });
    };
    const star = document.createElement("button");
    star.className = "del";
    star.textContent = c.starred ? "📌" : "📍";
    star.title = c.starred ? "شيل التثبيت" : "ثبّت المحادثة فوق";
    star.onclick = (e) => { e.stopPropagation(); c.starred = !c.starred; saveChats(); renderSidebar(); };
    const fold = document.createElement("button");
    fold.className = "del";
    fold.textContent = "📁";
    fold.title = c.folder ? `المجلد: ${c.folder} — اضغط للتغيير` : "نقل لمجلد";
    fold.onclick = (e) => {
      e.stopPropagation();
      const v = window.prompt("اسم المجلد (فاضي = بدون مجلد):", c.folder || "");
      if (v === null) return;
      c.folder = v.trim().slice(0, 40);
      saveChats(); renderSidebar();
    };
    const accB = document.createElement("button");
    accB.className = "del";
    accB.textContent = "🎨";
    accB.title = c.accent && c.accent.n ? "لون المحادثة: " + c.accent.n + " — اضغط للتغيير" : "لوّن هالمحادثة";
    accB.onclick = (e) => {
      e.stopPropagation();
      const cur = c.accent ? CHAT_ACCENTS.findIndex((x) => x.a === c.accent.a && x.b === c.accent.b) : -1;
      const nxt = cur + 1;
      if (nxt >= CHAT_ACCENTS.length) { delete c.accent; toast("رجعت المحادثة ع اللون الافتراضي 🎨"); }
      else { c.accent = { a: CHAT_ACCENTS[nxt].a, b: CHAT_ACCENTS[nxt].b, n: CHAT_ACCENTS[nxt].n }; toast("لون المحادثة صار " + CHAT_ACCENTS[nxt].n + " 🎨"); }
      saveChats(); renderSidebar(); renderChat();
    };
    const lastM = c.messages[c.messages.length - 1];
    const prev = document.createElement("span");
    prev.className = "prev";
    prev.dir = "auto";
    if (lastM) {
      let plain = (lastM.content || "").replace(/[`*#>\[\]()!]/g, "").replace(/\s+/g, " ").trim();
      if (/^[{"[]/.test((lastM.content || "").trim())) plain = "";
      const snippet = plain ? plain.slice(0, 46) : (lastM.images ? "🎨 صورة" : lastM.videoShots ? "🎬 فيديو" : lastM.music ? "🎵 موسيقى" : lastM.ambient ? "🎧 أجواء" : lastM.voice ? "🎤 صوتية" : lastM.agentSteps ? "🤖 خطوات وكيل" : "");
      prev.textContent = snippet + (snippet.length >= 46 ? "…" : "");
    }
    prev.textContent += (prev.textContent ? " · " : "") + c.messages.length + " ✉";
    const txt = document.createElement("div");
    txt.className = "txt";
    txt.append(title, prev);
    div.append(txt, accB, star, fold, del);
    if (c.accent && c.accent.a) {
      const dot = document.createElement("span");
      dot.className = "chat-dot";
      dot.style.background = "linear-gradient(135deg," + c.accent.a + "," + c.accent.b + ")";
      div.prepend(dot);
    }
    if (chatSelectMode) {
      const pick = document.createElement("input");
      pick.type = "checkbox";
      pick.className = "pick";
      pick.checked = chatSelected.has(c.id);
      pick.onclick = (e) => e.stopPropagation();
      div.prepend(pick);
      if (pick.checked) div.classList.add("sel");
      div.onclick = () => {
        if (chatSelected.has(c.id)) chatSelected.delete(c.id); else chatSelected.add(c.id);
        renderSidebar();
      };
    } else div.onclick = () => { $("#input").value = ""; state.activeId = c.id; renderSidebar(); renderChat(); closeSide(); };
    if (!q && c.folder) { if (!folderBox.has(c.folder)) folderBox.set(c.folder, []); folderBox.get(c.folder).push(div); }
    else plainBox.push(div);
  }
  plainBox.forEach((d) => list.appendChild(d));
  if (!q) for (const [name, items] of [...folderBox.entries()].sort((x, y) => x[0].localeCompare(y[0], "ar"))) {
    const det = document.createElement("details");
    det.className = "folder";
    det.open = true;
    const sum = document.createElement("summary");
    sum.textContent = `📁 ${name} · ${items.length}`;
    det.appendChild(sum);
    items.forEach((d) => det.appendChild(d));
    list.appendChild(det);
  }
  $("#memCount").textContent = state.memory.length;
  const nc = $("#notesCount"); if (nc) nc.textContent = state.notes.length;
  const rc = $("#remCount"); if (rc) rc.textContent = state.reminders.length;
}

function isLightEffective() {
  const mode = state.settings.themeMode || (state.settings.theme === "light" ? "light" : "dark");
  if (mode === "auto" && window.matchMedia) return matchMedia("(prefers-color-scheme: light)").matches;
  if (mode === "night") { const hr = new Date().getHours(); return hr >= 7 && hr < 19; }
  return mode === "light";
}

function applyTheme() {
  const light = isLightEffective();
  document.body.classList.toggle("light", light);
  const amoled = !light && (state.settings.themeMode || "") === "amoled";
  document.body.classList.toggle("amoled", amoled);
  const b = $("#themeBtn");
  if (b) b.textContent = light ? "🌙" : "☀️";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = light ? "#f4f6fb" : (amoled ? "#000000" : "#7c3aed");
}

if (window.matchMedia) {
  try { matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => { if ((state.settings.themeMode || "") === "auto") applyTheme(); }); } catch {}
}

function renderChat() {
  applyAccent();
  const box = $("#messages");
  box.innerHTML = "";
  const chat = activeChat();
  const inpEl0 = $("#input");
  if (chat && document.activeElement !== inpEl0 && !inpEl0.value && chat.draft) { inpEl0.value = chat.draft; autosize(); }
  box.style.setProperty("--chat-fs", (chat && chat.fs) || 1);
  const showEmpty = !(chat && chat.messages.length);
  if (showEmpty && $("#emptyState").style.display === "none") rotateSugs();
  $("#emptyState").style.display = showEmpty ? "flex" : "none";
  box.style.display = chat && chat.messages.length ? "block" : "none";
  if (!chat) return;
  if (chat.pinned && chat.pinned.length) {
    const bar = document.createElement("div");
    bar.className = "pinned-bar";
    for (const ts of chat.pinned) {
      const pm = chat.messages.find((x) => x.ts === ts);
      if (!pm) continue;
      const chip = document.createElement("button");
      chip.className = "pin-chip";
      chip.textContent = "📌 " + (pm.content || "🎬 فيديو").slice(0, 60);
      chip.onclick = () => {
        const el = box.querySelector(`[data-ts="${ts}"]`);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
      };
      const un = document.createElement("span");
      un.className = "pin-un";
      un.textContent = "✕";
      un.onclick = (e) => { e.stopPropagation(); togglePin(pm); };
      chip.appendChild(un);
      bar.appendChild(chip);
    }
    box.appendChild(bar);
  }
  let lastDay = "";
  for (const m of chat.messages) if (!m.hidden) {
    if (m.ts) { const dk = dayKey(m.ts); if (dk !== lastDay) { lastDay = dk; box.appendChild(dateSepEl(m.ts)); } }
    box.appendChild(messageEl(m));
  }
  box.querySelectorAll(".msg.assistant .bubble").forEach((b) => {
    const wrapEl = b.parentElement;
    if (!wrapEl || wrapEl.querySelector(":scope > .fold-toggle")) return;
    if (b.scrollHeight > 420) {
      b.classList.add("folded");
      const t = document.createElement("button");
      t.className = "fold-toggle";
      t.textContent = "اقرأ المزيد ▾";
      t.onclick = () => {
        const f = b.classList.toggle("folded");
        t.textContent = f ? "اقرأ المزيد ▾" : "اطوِ الرسالة ▴";
      };
      wrapEl.appendChild(t);
    }
  });
  scrollBottom();
}

function pollEl(p) {
  const box = document.createElement("div");
  box.className = "poll";
  const q = document.createElement("div");
  q.className = "poll-q";
  q.textContent = "📊 " + p.q;
  box.appendChild(q);
  const total = p.votes.reduce((a, b) => a + b, 0);
  p.opts.forEach((opt, i) => {
    const btn = document.createElement("button");
    btn.className = "poll-opt" + (p.mine === i ? " mine" : "") + (p.closed ? " off" : "");
    const pct = total ? Math.round((p.votes[i] / total) * 100) : 0;
    const bar = document.createElement("i");
    bar.className = "poll-bar";
    bar.style.width = pct + "%";
    const lbl = document.createElement("span");
    lbl.textContent = opt;
    const cnt = document.createElement("span");
    cnt.className = "poll-n";
    cnt.textContent = total ? `${p.votes[i]} (${pct}%)` : "";
    btn.append(bar, lbl, cnt);
    btn.onclick = () => {
      if (p.closed) return;
      if (p.mine >= 0) p.votes[p.mine]--;
      p.mine = i;
      p.votes[i]++;
      saveChats(); renderChat();
    };
    box.appendChild(btn);
  });
  const foot = document.createElement("div");
  foot.className = "poll-foot";
  const tot = document.createElement("span");
  tot.textContent = "المجموع: " + total + (total === 1 ? " صوت" : " أصوات");
  foot.appendChild(tot);
  if (p.closed) {
    box.classList.add("closed");
    const max = Math.max.apply(null, p.votes);
    const winners = p.opts.filter((_, i) => p.votes[i] === max && max > 0);
    const win = document.createElement("div");
    win.className = "poll-winner";
    if (winners.length > 1) win.textContent = "🤝 تعادل بين: " + winners.join("، ") + " (" + max + " لكل وحدة)";
    else if (winners.length) win.textContent = "🏆 الرابح: " + winners[0] + " — " + max + (max === 1 ? " صوت" : " أصوات") + " (" + (total ? Math.round((max / total) * 100) : 0) + "%)";
    else win.textContent = "🔒 انتهى التصويت بلا أصوات";
    box.appendChild(win);
  } else {
    const closeB = document.createElement("button");
    closeB.className = "chip smart";
    closeB.style.cursor = "pointer";
    closeB.textContent = "🔒 أنهِ التصويت";
    closeB.onclick = () => { p.closed = true; saveChats(); renderChat(); };
    foot.appendChild(closeB);
  }
  box.appendChild(foot);
  return box;
}

function pinBtn(m) {
  const chat = activeChat();
  const pinned = chat && chat.pinned && chat.pinned.includes(m.ts);
  const pin = document.createElement("button");
  pin.textContent = pinned ? "📌 مثبّتة" : "📌";
  pin.title = "ثبّت الرسالة فوق المحادثة";
  pin.onclick = () => togglePin(m);
  return pin;
}

function togglePin(m) {
  const chat = activeChat();
  if (!chat) return;
  chat.pinned = chat.pinned || [];
  const i = chat.pinned.indexOf(m.ts);
  if (i === -1) chat.pinned.push(m.ts); else chat.pinned.splice(i, 1);
  chat.updated = Date.now();
  saveChats(); renderChat();
  toast(i === -1 ? "اتثبّتت فوق المحادثة 📌" : "انشالت من التثبيت");
}

function messageEl(m) {
  const wrap = document.createElement("div");
  wrap.className = `msg ${m.role}`;
  wrap.dataset.ts = m.ts;
  const av = document.createElement("div");
  av.className = "avatar";
  av.textContent = m.role === "user" ? "👤" : "ز";
  const bub = document.createElement("div");
  bub.className = "bubble";
  detectDir(bub, m.content);
  bub.innerHTML = md(m.content) + renderImages(m);
  if (m.quote) {
    const q = document.createElement("div");
    q.className = "quote-chip";
    q.dir = "auto";
    q.textContent = "↩ " + (m.quote.role === "user" ? "أنت" : "زكي") + ": " + m.quote.text;
    q.title = "اضغط لتروح للرسالة الأصلية";
    if (m.quote.ts) q.onclick = () => {
      const t = document.querySelector(`.msg[data-ts="${m.quote.ts}"]`);
      if (t) { t.scrollIntoView({ behavior: "smooth", block: "center" }); t.classList.add("hit-flash"); setTimeout(() => t.classList.remove("hit-flash"), 1600); }
      else toast("الرسالة الأصلية انحذفت");
    };
    bub.prepend(q);
  }
  if (m.poll) bub.appendChild(pollEl(m.poll));
  bub.querySelectorAll("[data-vary]").forEach((btn) => {
    btn.onclick = async () => {
      btn.disabled = true;
      const v = await verifiedImage(btn.dataset.vary, (w) => toast(`🎨 الحد المجاني للصور: بستنى ${w} ثانية وبعيد…`));
      if (v.blocked) { toast("⚠️ ما بقدر أرسم هيك محتوى"); return; }
      pushAssistant("", { images: [v] });
    };
  });
  bub.querySelectorAll("[data-style]").forEach((btn) => {
    btn.onclick = async () => {
      btn.disabled = true;
      const keep = state.settings.imgStyle;
      state.settings.imgStyle = btn.dataset.style;
      toast("🎨 عم رسّم نفس الوصف بستايل تاني…");
      const v = await verifiedImage(btn.dataset.prompt, (w) => toast(`🎨 الحد المجاني للصور: بستنى ${w} ثانية وبعيد…`));
      state.settings.imgStyle = keep;
      if (v.blocked) { toast("⚠️ ما بقدر أرسم هيك محتوى"); return; }
      pushAssistant("", { images: [v] });
    };
  });
  if (m.reactions && m.reactions.length) {
    const rr = document.createElement("div");
    rr.className = "reactions";
    rr.textContent = m.reactions.join(" ");
    bub.appendChild(rr);
  }
  bub.title = "دبل كلك: تفاعل";
  bub.ondblclick = (e) => { e.preventDefault(); openReactPicker(e.clientX, e.clientY, m); };
  let swX = 0, swY = 0, swOn = false;
  bub.addEventListener("touchstart", (e) => { swX = e.touches[0].clientX; swY = e.touches[0].clientY; swOn = true; }, { passive: true });
  bub.addEventListener("touchmove", (e) => {
    if (!swOn) return;
    const dx = e.touches[0].clientX - swX, dy = e.touches[0].clientY - swY;
    if (Math.abs(dy) > 45) { swOn = false; bub.style.transform = ""; return; }
    if (dx > 20) bub.style.transform = "translateX(" + Math.min(dx - 20, 70) + "px)";
  }, { passive: true });
  bub.addEventListener("touchend", (e) => {
    if (!swOn) return;
    swOn = false;
    const dx = e.changedTouches[0].clientX - swX;
    bub.style.transform = "";
    if (dx > 75 && (m.content || "").trim()) { setQuote(m); toast("رد على الرسالة ↩"); }
  }, { passive: true });
  if (state.settings.showTs && m.ts) {
    const tsEl = document.createElement("div");
    tsEl.className = "msg-ts";
    try { tsEl.textContent = new Date(m.ts).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" }); } catch {}
    bub.appendChild(tsEl);
  }
  if (m.videoShots && m.videoShots.length) {
    const regenV = document.createElement("button");
    regenV.className = "chip smart video-regen";
    regenV.textContent = "🎬 أعد توليد الفيديو";
    regenV.style.cursor = "pointer";
    regenV.onclick = () => regenerateVideoInto(m, regenV);
    bub.appendChild(regenV);
    const vb = MEDIA_BLOBS.get(m);
    if (vb) attachVideoTo(bub, vb);
  }
  if (m.music) {
    const regenM = document.createElement("button");
    regenM.className = "chip smart music-regen";
    regenM.textContent = "🎵 أعد توليد الموسيقى";
    regenM.style.cursor = "pointer";
    regenM.onclick = () => regenerateMusicInto(m, regenM);
    bub.appendChild(regenM);
    const mb = MEDIA_BLOBS.get(m);
    if (mb) attachMusicTo(bub, mb, { moodName: MUSIC_MOODS[m.music.mood] ? MUSIC_MOODS[m.music.mood].name : "" });
    const moodRow = document.createElement("div");
    moodRow.className = "mood-chips";
    ["happy", "sad", "chill", "epic", "sharqi"].forEach((mk) => {
      if (mk === m.music.mood) return;
      const c = document.createElement("button");
      c.className = "chip smart";
      c.style.cursor = "pointer";
      c.textContent = "🎵 " + MUSIC_MOODS[mk].name;
      c.title = "مقطوعة جديدة بجو " + MUSIC_MOODS[mk].name;
      c.onclick = () => runMusicAssistant({ mood: mk, seed: (Math.random() * 1e9) >>> 0 });
      moodRow.appendChild(c);
    });
    bub.appendChild(moodRow);
  }
  if (m.ambient) {
    const ab = MEDIA_BLOBS.get(m);
    if (ab) attachMusicTo(bub, ab, { moodName: AMBIENT_KINDS[m.ambient.kind] ? AMBIENT_KINDS[m.ambient.kind].name : "ambient" });
  }
  if (m.voice) {
    const vb = MEDIA_BLOBS.get(m);
    if (vb) attachVoiceTo(bub, vb);
  }
  if (m.sing) attachSingTo(bub, m.sing);
  if (m.agentSteps && m.agentSteps.length) bub.prepend(agentStepsEl(m.agentSteps));
  wrap.append(av, bub);
  const REACTS = ["", "👍", "❤️", "😂", "🔥", "🤔"];
  const reactBtn = () => {
    const b = document.createElement("button");
    b.textContent = "😊 تفاعل";
    b.title = "تفاعل بإيموجي (اضغط للتبديل)";
    b.onclick = () => {
      m.react = REACTS[(REACTS.indexOf(m.react || "") + 1) % REACTS.length];
      if (!m.react) delete m.react;
      saveChats();
      let bd = bub.querySelector(":scope > .react-badge");
      if (m.react) { if (!bd) { bd = document.createElement("span"); bd.className = "react-badge"; bub.appendChild(bd); } bd.textContent = m.react; }
      else if (bd) bd.remove();
    };
    return b;
  };
  if (m.react) { const bd = document.createElement("span"); bd.className = "react-badge"; bd.textContent = m.react; bub.appendChild(bd); }
  if (m.role === "assistant" && m.content) {
    const acts = document.createElement("div");
    acts.className = "msg-actions";
    const copy = document.createElement("button");
    copy.textContent = "📋 نسخ";
    copy.onclick = () => { navigator.clipboard.writeText(m.content); toast("اتنسخت ✅"); };
    const speak = document.createElement("button");
    speak.textContent = "🔊 اسمع";
    speak.onclick = () => speakText(m.content);
    const editA = document.createElement("button");
    editA.textContent = "✏️ عدّل";
    editA.title = "عدّل نص الرد يدوياً";
    editA.onclick = () => {
      const v = window.prompt("عدّل الرد:", m.content);
      if (v === null) return;
      m.content = v;
      saveChats(); renderSidebar(); renderChat();
      toast("اتعدّل الرد ✅");
    };
    const regen = document.createElement("button");
    regen.textContent = "🔁 أعد";
    regen.title = "أعد توليد الرد";
    regen.onclick = () => regenerate(m);
    const quote = document.createElement("button");
    quote.textContent = "↩ رد";
    quote.title = "رد على هالرسالة";
    quote.onclick = () => setQuote(m);
    const fwd = document.createElement("button");
    fwd.textContent = "➦ حوّل";
    fwd.title = "حوّل هالرسالة لمحادثة تانية";
    fwd.onclick = (e) => { e.stopPropagation(); openForwardPicker(e.clientX, e.clientY, m); };
    acts.append(pinBtn(m), reactBtn(), quote, fwd, copy, speak, editA, regen);
    bub.appendChild(acts);
  } else if (m.role === "user" && m.content) {
    const acts = document.createElement("div");
    acts.className = "msg-actions";
    const quoteU = document.createElement("button");
    quoteU.textContent = "↩ رد";
    quoteU.title = "رد على هالرسالة";
    quoteU.onclick = () => setQuote(m);
    const fwdU = document.createElement("button");
    fwdU.textContent = "➦ حوّل";
    fwdU.title = "حوّل هالرسالة لمحادثة تانية";
    fwdU.onclick = (e) => { e.stopPropagation(); openForwardPicker(e.clientX, e.clientY, m); };
    const edit = document.createElement("button");
    edit.textContent = "✏️ عدّل";
    edit.title = "عدّل الرسالة وأرسلها من جديد (بيمسح الردود اللي بعدها)";
    edit.onclick = () => {
      const chat = activeChat();
      if (!chat) return;
      if (state.sending) { toast("استنى ردّي الأول…"); return; }
      const idx = chat.messages.indexOf(m);
      if (idx === -1) return;
      chat.messages.splice(idx);
      chat.updated = Date.now();
      saveChats(); renderSidebar(); renderChat();
      const inp = $("#input");
      inp.value = m.content;
      inp.focus();
      toast("عدّلها وأرسلها من جديد ✏️");
    };
    acts.append(pinBtn(m), reactBtn(), quoteU, fwdU, edit);
    bub.appendChild(acts);
  }
  return wrap;
}

function regenerate(m) {
  const chat = activeChat();
  if (!chat || state.sending) { toast("استنى ردّي الأول…"); return; }
  const idx = chat.messages.indexOf(m);
  if (idx === -1) return;
  chat.messages.splice(idx, 1); // remove this answer and answer again from the same user message
  chat.updated = Date.now();
  saveChats(); renderSidebar(); renderChat();
  if (state.settings.agentMode) runAgent(); else runAssistant();
}

function renderImages(m) {
  if (!m.images || !m.images.length) return "";
  return m.images.map((p) =>
    `<div class="gen-wrap"><img class="gen" loading="lazy" src="${IMAGE_URL(p.prompt, p.seed)}" alt="صورة مولّدة"><div class="gen-acts"><button data-vary="${String(p.prompt).replace(/"/g, "&quot;")}">🔁 نسخة تانية</button><button data-style="anime" data-prompt="${String(p.prompt).replace(/"/g, "&quot;")}">🎭 أنمي</button><button data-style="realistic" data-prompt="${String(p.prompt).replace(/"/g, "&quot;")}">📷 واقعي</button><button data-style="oil" data-prompt="${String(p.prompt).replace(/"/g, "&quot;")}">🖼 زيتي</button><a href="${IMAGE_URL(p.prompt, p.seed)}" target="_blank" rel="noopener">🔍 بالحجم الكامل</a></div></div>`
  ).join("");
}

const REACT_EMOJIS = ["❤️", "👍", "😂", "🔥", "😮", "😢"];
let reactTarget = null;
function openReactPicker(x, y, m) {
  const p = $("#reactPicker");
  if (!p) return;
  reactTarget = m;
  p.innerHTML = "";
  REACT_EMOJIS.forEach((em) => {
    const b = document.createElement("button");
    b.textContent = em;
    b.onclick = () => {
      if (reactTarget) {
        reactTarget.reactions = reactTarget.reactions || [];
        const i = reactTarget.reactions.indexOf(em);
        if (i === -1) reactTarget.reactions.push(em); else reactTarget.reactions.splice(i, 1);
        saveChats(); renderChat();
      }
      closeReactPicker();
    };
    p.appendChild(b);
  });
  p.classList.remove("hidden");
  const pw = 220, ph = 50;
  p.style.left = Math.max(8, Math.min(window.innerWidth - pw - 8, x - pw / 2)) + "px";
  p.style.top = Math.max(8, y - ph - 14) + "px";
}
function closeReactPicker() { const p = $("#reactPicker"); if (p) p.classList.add("hidden"); reactTarget = null; }

let forwardTarget = null;
function openForwardPicker(x, y, m) {
  const p = $("#forwardPicker");
  if (!p) return;
  const others = state.chats.filter((c) => c.id !== state.activeId);
  if (!others.length) { toast("مافي محادثة تانية لحوّلها"); return; }
  forwardTarget = m;
  p.innerHTML = "";
  const head = document.createElement("div");
  head.className = "fw-head";
  head.textContent = "➦ حوّل إلى…";
  p.appendChild(head);
  others.sort((a2, b2) => b2.updated - a2.updated).slice(0, 8).forEach((c) => {
    const b = document.createElement("button");
    b.className = "fw-item";
    b.textContent = (c.title || "محادثة").slice(0, 30);
    b.dir = "auto";
    b.onclick = (ev) => {
      ev.stopPropagation();
      if (forwardTarget) {
        c.messages.push({ role: forwardTarget.role, content: "↪ " + (forwardTarget.content || ""), ts: Date.now() });
        c.updated = Date.now();
        saveChats(); renderSidebar();
        toast("انحوّلت الرسالة ➦");
      }
      closeForwardPicker();
    };
    p.appendChild(b);
  });
  p.classList.remove("hidden");
  const pw = 230, ph = 250;
  p.style.left = Math.max(8, Math.min(window.innerWidth - pw - 8, x - pw / 2)) + "px";
  p.style.top = Math.max(8, Math.min(window.innerHeight - ph - 8, y - 20)) + "px";
}
function closeForwardPicker() { const p = $("#forwardPicker"); if (p) p.classList.add("hidden"); forwardTarget = null; }
document.addEventListener("click", (e) => {
  const p = $("#reactPicker"); if (p && !p.classList.contains("hidden") && !p.contains(e.target)) closeReactPicker();
  const fp = $("#forwardPicker"); if (fp && !fp.classList.contains("hidden") && !fp.contains(e.target)) closeForwardPicker();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeReactPicker(); closeForwardPicker(); } });
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey && !e.shiftKey && !e.altKey && (e.key === "k" || e.key === "K")) {
    e.preventDefault();
    const b = $("#msgSearchBtn"); if (b) b.click();
  } else if (e.altKey && !e.ctrlKey && (e.code === "KeyN")) {
    e.preventDefault();
    const n = $("#newChat"); if (n) n.click();
  }
});

function toggleShortcutsOverlay(force) {
  let ov = $("#shortcutsOverlay");
  if (!ov) {
    ov = document.createElement("div");
    ov.id = "shortcutsOverlay";
    ov.className = "shortcuts-overlay hidden";
    ov.innerHTML = '<div class="shortcuts-card"><h3>⌨️ اختصارات زكي</h3>' +
      '<div class="sc-row"><span>إرسال الرسالة</span><b>Enter</b></div>' +
      '<div class="sc-row"><span>سطر جديد بالرسالة</span><b>Shift + Enter</b></div>' +
      '<div class="sc-row"><span>بحث بالرسايل</span><b>Ctrl + K</b></div>' +
      '<div class="sc-row"><span>محادثة جديدة</span><b>Alt + N</b></div>' +
      '<div class="sc-row"><span>إغلاق القوائم والمنبثقات</span><b>Esc</b></div>' +
      '<div class="sc-row"><span>هاي القائمة</span><b>؟</b></div>' +
      '<button class="btn-primary small sc-close">تم</button></div>';
    document.body.appendChild(ov);
    ov.addEventListener("click", (e) => { if (e.target === ov || e.target.classList.contains("sc-close")) ov.classList.add("hidden"); });
  }
  const show = typeof force === "boolean" ? force : ov.classList.contains("hidden");
  ov.classList.toggle("hidden", !show);
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    const ov = $("#shortcutsOverlay");
    if (ov && !ov.classList.contains("hidden")) { ov.classList.add("hidden"); return; }
  }
  const tag = (e.target && e.target.tagName) || "";
  if (tag === "INPUT" || tag === "TEXTAREA" || (e.target && e.target.isContentEditable)) return;
  if (e.key === "?" || e.key === "؟") { e.preventDefault(); toggleShortcutsOverlay(); }
});

const CHAT_ACCENTS = [
  { a: "#7c3aed", b: "#06b6d4", n: "بنفسجي" },
  { a: "#2563eb", b: "#0ea5e9", n: "أزرق" },
  { a: "#059669", b: "#84cc16", n: "أخضر" },
  { a: "#db2777", b: "#f472b6", n: "وردي" },
  { a: "#ea580c", b: "#facc15", n: "برتقالي" },
  { a: "#dc2626", b: "#f97316", n: "أحمر" }
];
function applyAccent() {
  const _ac = activeChat();
  const acc = (_ac && _ac.accent) || state.settings.accent;
  const root = document.documentElement;
  if (acc && acc.a && acc.b) {
    root.style.setProperty("--accent", acc.a);
    root.style.setProperty("--accent2", acc.b);
    root.style.setProperty("--grad", `linear-gradient(135deg,${acc.a},${acc.b})`);
  } else {
    root.style.removeProperty("--accent");
    root.style.removeProperty("--accent2");
    root.style.removeProperty("--grad");
  }
  const gacc = state.settings.accent;
  document.querySelectorAll(".accent-sw").forEach((s) => {
    s.classList.toggle("sel", !!(gacc && s.dataset.a === gacc.a && s.dataset.b === gacc.b));
  });
}

function initAccentPicker() {
  document.querySelectorAll(".accent-sw").forEach((s) => {
    s.onclick = () => {
      state.settings.accent = { a: s.dataset.a, b: s.dataset.b };
      saveSettings();
      applyAccent();
      toast("لون الواجهة اتغيّر 🎨");
    };
  });
}

let deferredInstall = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstall = e;
  const b = $("#installBtn"); if (b) b.classList.remove("hidden");
});
window.addEventListener("appinstalled", () => {
  deferredInstall = null;
  const b = $("#installBtn"); if (b) b.classList.add("hidden");
  toast("انزّل التطبيق 📲");
});
const timers = [];
function startTimer(minutes, label) {
  const t = { id: uid(), ends: Date.now() + minutes * 60000, label };
  timers.push(t);
  renderTimers();
}
function renderTimers() {
  const bar = $("#timerBar");
  if (!bar) return;
  bar.innerHTML = "";
  const now = Date.now();
  for (const t of timers) {
    const left = Math.max(0, t.ends - now);
    const s = Math.ceil(left / 1000);
    const chip = document.createElement("div");
    chip.className = "timer-chip" + (left <= 0 ? " done" : "");
    const mmss = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
    chip.textContent = left > 0 ? `⏳ ${mmss}${t.label ? " · " + t.label : ""}` : `🔔 خلص الوقت!${t.label ? " " + t.label : ""}`;
    bar.appendChild(chip);
  }
}
setInterval(() => {
  if (!timers.length) return;
  renderTimers();
  const doneNow = timers.filter((t) => !t.rang && t.ends <= Date.now());
  if (doneNow.length) {
    doneNow.forEach((t) => (t.rang = true));
    try { beep(); } catch {}
    doneNow.forEach((t) => { if (t.onDone) { const f = t.onDone; t.onDone = null; setTimeout(f, 1200); } });
    setTimeout(() => { doneNow.forEach((t) => timers.splice(timers.indexOf(t), 1)); renderTimers(); }, 8000);
  }
}, 1000);

function populateVoiceSel() {
  const vsel = $("#ttsVoiceSel");
  if (!vsel) return;
  const keep = vsel.value || state.settings.ttsVoice || "";
  vsel.innerHTML = '<option value="">تلقائي</option>';
  speechSynthesis.getVoices().forEach((v) => {
    const o = document.createElement("option");
    o.value = v.name;
    o.textContent = `${v.name} (${v.lang})`;
    vsel.appendChild(o);
  });
  vsel.value = keep;
}
if (window.speechSynthesis) speechSynthesis.onvoiceschanged = populateVoiceSel;

function initInstallBtn() {
  const b = $("#installBtn");
  if (!b) return;
  b.onclick = async () => {
    if (!deferredInstall) { toast("التثبيت مو متاح هون — من قائمة المتصفح: Add to Home screen"); return; }
    try { deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; b.classList.add("hidden"); } catch {}
  };
}

function initScrollBottom() {
  const box = $("#messages");
  const btn = $("#scrollBottom");
  if (!box || !btn) return;
  box.addEventListener("scroll", () => {
    const up = box.scrollHeight - box.scrollTop - box.clientHeight > 320;
    btn.classList.toggle("hidden", !up);
  });
  btn.onclick = () => box.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
}

const SUG_POOL = [
  "اشرحلي الثقوب السوداء ببساطة 🕳️",
  "ارسملي أسد بيلبس نظارات 🦁",
  "ساعدني أتعلم جافاسكريبت 💻",
  "شو عرفت عني لهلأ؟ 🧠",
  "اكتبلي قصة قصيرة عن روبوت وحيد 🤖",
  "علّمني 5 كلمات إنجليزي جديدة 📚",
  "شو فائدة شرب المي كتير؟ 💧",
  "اعمللي خطة يوم منتج 📋",
  "اشرحلي الذكاء الاصطناعي لطفل 🧒",
  "ارسملي غروب على البحر 🌅",
  "عطيني نكتة 😂",
  "شو هي عادات النوم الصحية؟ 😴",
];
function rotateSugs() {
  const box = document.querySelector(".suggestions");
  if (!box) return;
  const agent = box.querySelector(".agent-sug");
  const picks = [...SUG_POOL].sort(() => Math.random() - 0.5).slice(0, 4);
  box.querySelectorAll(".sug:not(.agent-sug)").forEach((b) => b.remove());
  picks.forEach((t) => {
    const b = document.createElement("button");
    b.className = "sug";
    b.textContent = t;
    b.onclick = () => { const inp = $("#input"); inp.value = t; $("#sendBtn").click(); };
    box.insertBefore(b, agent);
  });
}

function scrollBottom() {
  const box = $("#messages");
  requestAnimationFrame(() => { box.scrollTop = box.scrollHeight; });
}

function updateModeChip() {
  const chip = $("#modeChip");
  const useGemini = effectiveProvider() === "gemini";
  chip.textContent = useGemini ? "🚀 Gemini ذكي" : "⚡ فوري مجاني";
  chip.classList.toggle("smart", useGemini);
  const ag = $("#agentToggle");
  if (ag) ag.classList.toggle("on", !!state.settings.agentMode);
  const inp = $("#input");
  if (inp) inp.placeholder = state.settings.agentMode
    ? "🤖 أعطني مهمة وبخطط وبنفّذها خطوة بخطوة…"
    : "اكتب رسالتك… (Enter للإرسال)";
}

function effectiveProvider() {
  const p = state.settings.provider;
  if (p === "gemini") return state.settings.geminiKey ? "gemini" : "pollinations";
  if (p === "pollinations") return "pollinations";
  return state.settings.geminiKey ? "gemini" : "pollinations";
}

/* ---------------- providers ---------------- */
async function* pollinationsStream(messages, signal, jsonMode) {
  const res = await fetch(POLLINATIONS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages, model: "openai", stream: true, ...(jsonMode ? { response_format: { type: "json_object" } } : {}) }),
    signal,
  });
  const ctype = res.headers.get("content-type") || "";
  if (!res.ok || !ctype.includes("text/event-stream")) {
    const text = await res.text();
    const wait = /wait (\d+) seconds/i.exec(text);
    const err = new Error(text.slice(0, 200));
    err.rateLimit = wait ? parseInt(wait[1], 10) : 45;
    throw err;
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop();
    for (const line of lines) {
      const s = line.trim();
      if (!s.startsWith("data:")) continue;
      const data = s.slice(5).trim();
      if (data === "[DONE]") return;
      try {
        const j = JSON.parse(data);
        const d = j.choices && j.choices[0] && j.choices[0].delta;
        if (!d) continue;
        if (d.reasoning) yield { reasoning: d.reasoning };
        if (d.content) yield { content: d.content };
      } catch {}
    }
  }
}

async function* geminiStream(messages, signal, jsonMode) {
  const key = state.settings.geminiKey.trim();
  const model = (state.settings.geminiModel || "gemini-2.5-flash").trim();
  const sys = messages.find((m) => m.role === "system");
  const contents = messages.filter((m) => m.role !== "system").map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents,
      systemInstruction: sys ? { parts: [{ text: sys.content }] } : undefined,
      generationConfig: { temperature: 0.8, maxOutputTokens: 4096, ...(jsonMode ? { responseMimeType: "application/json" } : {}) },
    }),
    signal,
  });
  if (!res.ok) {
    const text = await res.text();
    const err = new Error("Gemini error " + res.status);
    err.gemini = true;
    err.status = res.status;
    err.detail = text.slice(0, 300);
    throw err;
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop();
    for (const line of lines) {
      const s = line.trim();
      if (!s.startsWith("data:")) continue;
      try {
        const j = JSON.parse(s.slice(5).trim());
        const parts = j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts;
        if (parts) for (const p of parts) if (p.text) yield { content: p.text };
      } catch {}
    }
  }
}

function streamChat(messages, signal, jsonMode) {
  return effectiveProvider() === "gemini" ? geminiStream(messages, signal, jsonMode) : pollinationsStream(messages, signal, jsonMode);
}

/* one non-streaming helper call (memory extraction, titles) */
async function callOnce(messages) {
  let text = "";
  const gen = streamChat(messages);
  for await (const tok of gen) if (tok.content) text += tok.content;
  return text;
}

/* ---------------- memory ---------------- */
let msgsSinceExtract = 0;
async function maybeExtractMemory(chat) {
  msgsSinceExtract++;
  if (msgsSinceExtract < 5) return;
  msgsSinceExtract = 0;
  const recent = chat.messages.slice(-12).map((m) => `${m.role}: ${m.content}`).join("\n").slice(0, 4000);
  try {
    const out = await callOnce([
      { role: "system", content: "You maintain a JSON memory of durable facts about the user (name, language, preferences, projects, goals). Merge new facts, drop contradicted ones, max 20 items, each under 15 words, write facts in Arabic when the user speaks Arabic. Output ONLY a JSON array of strings. If nothing durable, output the current list unchanged." },
      { role: "user", content: `Current memory:\n${JSON.stringify(state.memory)}\n\nRecent conversation:\n${recent}` },
    ]);
    const match = out.match(/\[[\s\S]*\]/);
    if (match) {
      const arr = JSON.parse(match[0]);
      if (Array.isArray(arr)) {
        state.memory = arr.filter((x) => typeof x === "string").slice(0, 20);
        saveMemory(); renderSidebar();
      }
    }
  } catch { /* silent — memory is best-effort */ }
}

/* ---------------- video generation (client-side, MediaRecorder — no CDN needed) ---------------- */
function loadImg(url) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("image failed"));
    img.src = url;
  });
}

// Pollinations free tier: 1 image per 45s per IP. Over the limit it answers
// HTTP 402 (a placeholder image to browsers). Never let that frame through:
// check the status first, wait out the cooldown, retry with a new seed.
async function fetchImageOk(url) {
  try {
    const resp = await fetch(url, { mode: "cors" });
    if (resp.status === 402 || resp.status === 429) {
      let wait = 45;
      try {
        const j = await resp.clone().json();
        const mm = /(\d+)\s*s/.exec((j && j.error && j.error.message) || "");
        if (mm) wait = Math.min(120, parseInt(mm[1], 10) + 5);
      } catch {}
      return { ok: false, wait };
    }
    return { ok: resp.ok, wait: 10 };
  } catch { return { ok: false, wait: 10 }; }
}

// The free image backend mishandles non-English prompts (Arabic prompts can
// return unrelated explicit content). Translate to English first.
async function toEnglishPrompt(prompt) {
  if (!hasArabic(prompt)) return prompt;
  try {
    const j = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t&q=${encodeURIComponent(prompt.slice(0, 800))}`).then((r) => r.json());
    const t = ((j && j[0]) || []).map((seg) => seg[0]).join("").trim();
    return t || prompt;
  } catch { return prompt; }
}

const NSFW_RE = /\b(nsfw|nude|nudes|naked|porn|hentai|xxx)\b|sex|عاري|عارية|عُري|سكس|بورن|جنس/i;

async function verifiedImage(prompt, onWait) {
  if (NSFW_RE.test(prompt)) return { blocked: true };
  prompt = await toEnglishPrompt(prompt);
  const STYLE_SUFFIX = { realistic: ", photorealistic, detailed, 85mm photo", cartoon: ", cartoon style, vibrant colors, clean lines", anime: ", anime style, detailed illustration", oil: ", oil painting, textured brush strokes, artistic", cyberpunk: ", cyberpunk style, neon lights, futuristic" };
  const sfx = STYLE_SUFFIX[state.settings.imgStyle] || "";
  if (sfx && !prompt.includes(sfx.trim())) prompt += sfx;
  for (let attempt = 0; attempt < 5; attempt++) {
    const seed = Math.floor(Math.random() * 1e6);
    const url = IMAGE_URL(prompt, seed);
    const chk = await fetchImageOk(url);
    if (chk.ok) return { prompt, seed };
    if (onWait) onWait(chk.wait);
    await new Promise((r) => setTimeout(r, chk.wait * 1000));
  }
  return { prompt, seed: Math.floor(Math.random() * 1e6) };
}

async function loadVideoShot(prompt, onStatus) {
  prompt = await toEnglishPrompt(prompt);
  const mk = () => `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt + ", cinematic, high detail")}?width=1024&height=576&nologo=true&safe=true&seed=${Math.floor(Math.random() * 1e6)}`;
  let url = mk();
  for (let attempt = 0; attempt < 6; attempt++) {
    const chk = await fetchImageOk(url);
    if (chk.ok) {
      try { return await loadImg(url); } catch {}
    }
    const w = chk.wait || 45;
    for (let s = w; s > 0; s -= 5) {
      onStatus && onStatus(`⏳ الحد المجاني للصور: بستنى ${s} ثانية وبكمّل اللقطة…`);
      await new Promise((r) => setTimeout(r, Math.min(5, s) * 1000));
    }
    url = mk();
  }
  return loadImg(url);
}

async function generateVideo(shots, onStatus) {
  if (!window.MediaRecorder || !document.createElement("canvas").captureStream) throw new Error("no-mediarecorder");
  const prompts = shots.slice(0, 4);
  while (prompts.length < 4) prompts.push(prompts[prompts.length - 1]);
  const imgs = [];
  for (let i = 0; i < 4; i++) {
    onStatus && onStatus(`عم رسّم اللقطات (${i + 1}/4)…`);
    imgs.push(await loadVideoShot(prompts[i], onStatus));
  }
  onStatus && onStatus("عم ركّب الفيديو…");
  const W = 1024, H = 576, FPS = 30, SECONDS_PER_SHOT = 2.5;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  const stream = canvas.captureStream(FPS);
  const mime = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"].find((m) => MediaRecorder.isTypeSupported(m)) || "";
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 4000000 } : undefined);
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise((res) => { rec.onstop = res; });
  rec.start(250);
  const framesPerShot = Math.round(SECONDS_PER_SHOT * FPS);
  const totalFrames = framesPerShot * 4;
  const fadeFrames = Math.round(0.4 * FPS);
  const drawShot = (img, local, dir) => {
    const zoom = 1 + 0.18 * (dir > 0 ? local : 1 - local);
    const dw = W * zoom, dh = H * zoom;
    const dx = (W - dw) / 2 + dir * 30 * (local - 0.5);
    const dy = (H - dh) / 2;
    ctx.drawImage(img, dx, dy, dw, dh);
  };
  for (let f = 0; f < totalFrames; f++) {
    const shot = Math.min(3, Math.floor(f / framesPerShot));
    const local = (f - shot * framesPerShot) / framesPerShot;
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    drawShot(imgs[shot], local, shot % 2 === 0 ? 1 : -1);
    const intoNext = f - (shot + 1) * framesPerShot + fadeFrames;
    if (shot < 3 && intoNext > 0) {
      ctx.globalAlpha = Math.min(1, intoNext / fadeFrames);
      drawShot(imgs[shot + 1], 0, (shot + 1) % 2 === 0 ? 1 : -1);
      ctx.globalAlpha = 1;
    }
    await new Promise((r) => setTimeout(r, 1000 / FPS));
  }
  rec.stop();
  await stopped;
  return new Blob(chunks, { type: mime || "video/webm" });
}

async function regenerateVideoInto(m, btn) {
  btn.disabled = true;
  btn.textContent = "🎬 عم جهّز…";
  try {
    const blob = await generateVideo(m.videoShots, (s) => { btn.textContent = "🎬 " + s; });
    MEDIA_BLOBS.set(m, blob);
    const bub = btn.closest(".bubble");
    btn.remove();
    if (bub) attachVideoTo(bub, blob);
  } catch {
    btn.disabled = false;
    btn.textContent = "🎬 أعد توليد الفيديو";
    toast("ما قدرت هلأ — جرّب بعد شوي");
  }
}

function attachVideoTo(bub, blob) {
  const url = URL.createObjectURL(blob);
  const v = document.createElement("video");
  v.controls = true; v.loop = true; v.muted = true; v.autoplay = true; v.playsInline = true;
  v.style.cssText = "max-width:100%;border-radius:14px;margin:10px 0;border:1px solid var(--border)";
  v.src = url;
  const dl = document.createElement("a");
  const ext = blob.type.includes("mp4") ? "mp4" : "webm";
  dl.href = url; dl.download = "zaki-video." + ext;
  dl.className = "chip smart"; dl.style.display = "inline-block"; dl.style.cursor = "pointer";
  dl.textContent = "⬇ نزّل الفيديو (" + ext.toUpperCase() + ")";
  bub.append(v, document.createElement("br"), dl);
}


/* ---------------- music generation (client-side, Web Audio — fully offline) ---------------- */
const MUSIC_SCALES = {
  major: [0,2,4,5,7,9,11], minor: [0,2,3,5,7,8,10],
  dorian: [0,2,3,5,7,9,10], hminor: [0,2,3,5,7,8,11], hijaz: [0,1,4,5,7,8,10]
};
const MUSIC_MOODS = {
  happy: { scale: "major", root: 60, bpm: [108,128], prog: [0,4,5,3], lead: "piano", drum: "kit", drumGain: 1, bright: 6200, name: "فرحان" },
  sad: { scale: "minor", root: 57, bpm: [62,80], prog: [0,5,3,4], lead: "piano", drum: "soft", drumGain: 0.4, bright: 2800, name: "حزين" },
  chill: { scale: "dorian", root: 57, bpm: [72,88], prog: [0,3,4,4], lead: "rhodes", drum: "soft", drumGain: 0.6, bright: 3200, name: "هادي" },
  epic: { scale: "hminor", root: 55, bpm: [118,138], prog: [0,5,3,6], lead: "saw", drum: "kit", drumGain: 1.2, bright: 6800, name: "حماسي" },
  lofi: { scale: "dorian", root: 60, bpm: [66,82], prog: [0,3,5,4], lead: "rhodes", drum: "soft", drumGain: 0.55, bright: 1800, swing: true, vinyl: true, name: "لوفاي" },
  sharqi: { scale: "hijaz", root: 57, bpm: [92,112], prog: [0,0,3,4], lead: "oud", drum: "darbuka", drumGain: 0.9, bright: 4600, name: "شرقي" }
};
const MUSIC_ALIASES = { happy: "happy", فرحان: "happy", سعيد: "happy", مبسوط: "happy", فرح: "happy", sad: "sad", حزين: "sad", زعلان: "sad", وجع: "sad", chill: "chill", هادي: "chill", هادئ: "chill", رايق: "chill", استرخاء: "chill", تأمل: "chill", نوم: "chill", حالم: "chill", epic: "epic", حماسي: "epic", ملحمي: "epic", حماس: "epic", حفلة: "epic", رقص: "epic", سينمائي: "epic", ملحمة: "epic", lofi: "lofi", "lo-fi": "lofi", لوفاي: "lofi", رومانسي: "lofi", رومانسية: "lofi", غرام: "lofi", راب: "lofi", تراب: "lofi", "hip hop": "lofi", sharqi: "sharqi", شرقي: "sharqi", عربي: "sharqi", عود: "sharqi", دبكة: "sharqi", تراث: "sharqi", مولد: "sharqi" };
const MEDIA_BLOBS = new WeakMap();

function mulberry32(seed) { let a = seed >>> 0; return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function midiHz(m) { return 440 * Math.pow(2, (m - 69) / 12); }

function parseMusicSpec(text) {
  const t = (text || "").trim();
  let mood = null;
  for (const k in MUSIC_ALIASES) { if (new RegExp("(^|\\s)" + k + "(\\s|$)", "i").test(t)) { mood = MUSIC_ALIASES[k]; break; } }
  const bm = /(\d{2,3})/.exec(t);
  const bpm = bm ? Math.min(160, Math.max(60, parseInt(bm[1], 10))) : null;
  let seed = 0; for (let i = 0; i < t.length; i++) seed = (seed * 31 + t.charCodeAt(i)) >>> 0;
  seed = (seed ^ Math.floor(Math.random() * 1e9)) >>> 0;
  if (!mood) { const keys = Object.keys(MUSIC_MOODS); mood = keys[seed % keys.length]; }
  return { mood, bpm, seed };
}

const MUSIC_TEMPO_WORDS = [["بطيء|بطيئة|slow|calm", 70], ["سريع|سريعة|fast|quick", 140], ["وسط|متوسط|medium|moderate", 105]];
const MUSIC_ENERGY_WORDS = [["قوي|عالي|صاخب|intense|hard|loud|heavy|انيرجي", 1.35], ["ناعم|خفيف|soft|gentle|light", 0.65]];
const MUSIC_LEAD_WORDS = [
  ["جيتار|guitar", "oud", "جيتار"],
  ["بيانو|piano", "piano", "بيانو"],
  ["كمان|violin|strings|أوتار", "strings", "كمان"],
  ["ناي|ney|flute|فلوت", "flute", "ناي"],
  ["أورغ|اورغ|organ|رودس|rhodes", "rhodes", "أورغ"],
  ["سينث|synth", "saw", "سينث"]
];
const MUSIC_DRUM_WORDS = [
  ["دربكة|طبول|darbuka|tabla|دف", "darbuka", "دربكة"],
  ["درامز|drums|كيت", "kit", "درامز"]
];
const MUSIC_NODRUM = /بدون إيقاع|بلا إيقاع|بدون طبول|no drums|no beat/;

function parseMusicPrompt(text) {
  const spec = parseMusicSpec(text);
  const t = text || "";
  const ovr = {};
  const tags = [];
  for (const [re, v, name] of MUSIC_LEAD_WORDS) {
    if (new RegExp("(" + re + ")(\\s|$|,|،)", "i").test(t)) { ovr.lead = v; tags.push(name); break; }
  }
  if (MUSIC_NODRUM.test(t)) { ovr.drumGain = 0; tags.push("بدون إيقاع"); }
  else {
    for (const [re, v, name] of MUSIC_DRUM_WORDS) {
      if (new RegExp("(" + re + ")(\\s|$|,|،)", "i").test(t)) { ovr.drum = v; tags.push(name); break; }
    }
  }
  if (!spec.bpm) {
    for (const [re, v] of MUSIC_TEMPO_WORDS) { if (new RegExp(re, "i").test(t)) { spec.bpm = v; break; } }
  }
  for (const [re, v] of MUSIC_ENERGY_WORDS) { if (new RegExp(re, "i").test(t)) { spec.energy = v; break; } }
  spec.ovr = ovr;
  spec.tags = tags;
  return spec;
}

function encodeWav(buffers, sampleRate) {
  const nCh = buffers.length, n = buffers[0].length;
  const buf = new ArrayBuffer(44 + n * nCh * 2);
  const v = new DataView(buf);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, "RIFF"); v.setUint32(4, 36 + n * nCh * 2, true); ws(8, "WAVE"); ws(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nCh, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * nCh * 2, true);
  v.setUint16(32, nCh * 2, true); v.setUint16(34, 16, true); ws(36, "data"); v.setUint32(40, n * nCh * 2, true);
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < nCh; c++) { const s = Math.max(-1, Math.min(1, buffers[c][i])); v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7FFF, true); o += 2; }
  return new Blob([buf], { type: "audio/wav" });
}

/* Karplus-Strong plucked string (oud/guitar-ish), pre-rendered per pitch */
const KS_CACHE = new Map();
function pluckBuffer(ctx, freq, dur) {
  const key = Math.round(freq) + ":" + dur.toFixed(2);
  let buf = KS_CACHE.get(key);
  if (buf) return buf;
  const SR = ctx.sampleRate, N = Math.floor(SR * dur), P = Math.round(SR / freq);
  const out = new Float32Array(N);
  const ring = new Float32Array(P + 1);
  for (let i = 0; i <= P; i++) ring[i] = Math.random() * 2 - 1;
  for (let n = 0; n < N; n++) {
    const i = n % (P + 1), j = (n + 1) % (P + 1);
    const v = 0.996 * 0.5 * (ring[i] + ring[j]);
    ring[i] = v; out[n] = v;
  }
  buf = ctx.createBuffer(1, N, SR);
  buf.copyToChannel(out, 0);
  if (KS_CACHE.size > 90) KS_CACHE.clear();
  KS_CACHE.set(key, buf);
  return buf;
}

async function generateMusic(spec, onStatus) {
  if (!(window.OfflineAudioContext || window.webkitOfflineAudioContext)) throw new Error("no-offline-audio");
  const M = Object.assign({}, MUSIC_MOODS[spec.mood] || MUSIC_MOODS.happy, spec.ovr || {});
  const SC = MUSIC_SCALES[M.scale];
  const rnd = mulberry32(spec.seed >>> 0);
  const bpm = spec.bpm || Math.round(M.bpm[0] + rnd() * (M.bpm[1] - M.bpm[0]));
  const beat = 60 / bpm, bar = beat * 4, bars = 16;
  const SR = 44100, dur = bars * bar + 3;
  const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, Math.ceil(dur * SR), SR);
  const master = ctx.createGain(); master.gain.value = 0.85;
  const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = M.bright;
  master.connect(lp); lp.connect(ctx.destination);
  const dly = ctx.createDelay(1); dly.delayTime.value = Math.min(0.9, beat * 0.75);
  const fb = ctx.createGain(); fb.gain.value = 0.3;
  const wet = ctx.createGain(); wet.gain.value = 0.24;
  dly.connect(fb); fb.connect(dly); dly.connect(wet); wet.connect(master);
  const noiseBuf = ctx.createBuffer(1, SR, SR);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const deg = (d, oct) => M.root + SC[((d % 7) + 7) % 7] + 12 * ((oct || 0) + Math.floor(d / 7));
  const env = (g, t, a, peak, d) => { t = Math.max(0, t); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + d); };

  /* --- instrument voices --- */
  const playBuf = (t, buf, vel, dest) => {
    const s = ctx.createBufferSource(); s.buffer = buf;
    const g = ctx.createGain(); g.gain.value = vel;
    s.connect(g); g.connect(dest || master);
    s.start(t);
  };
  const noise = (t, durN, peak, hp, dest) => {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = hp;
    const g = ctx.createGain(); env(g, t, 0.002, peak, durN);
    s.connect(f); f.connect(g); g.connect(dest || master);
    s.start(t); s.stop(t + durN + 0.05);
  };
  const kick = (t, v) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine"; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.16);
    env(g, t, 0.004, v, 0.26);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.3);
  };
  const piano = (t, midi, vel, durN) => {
    const f = midiHz(midi);
    [[1, 1], [2, 0.38], [3, 0.14]].forEach(([h, a]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = f * h;
      env(g, t, 0.004, vel * a * 0.5, Math.max(0.6, durN * 1.4));
      o.connect(g); g.connect(master); g.connect(dly);
      o.start(t); o.stop(t + Math.max(0.7, durN * 1.5));
    });
  };
  const rhodes = (t, midi, vel, durN) => {
    const f = midiHz(midi);
    [[1, 1], [2, 0.3]].forEach(([h, a]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      o.type = "sine"; o.frequency.value = f * h;
      lfo.frequency.value = 4.8; lg.gain.value = vel * a * 0.12;
      lfo.connect(lg); lg.connect(g.gain);
      env(g, t, 0.01, vel * a * 0.45, Math.max(0.8, durN * 1.2));
      o.connect(g); g.connect(master); g.connect(dly);
      o.start(t); o.stop(t + Math.max(0.9, durN * 1.3));
      lfo.start(t); lfo.stop(t + Math.max(0.9, durN * 1.3));
    });
  };
  const sawLead = (t, midi, vel, durN) => {
    const f = midiHz(midi);
    const o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter();
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.type = "sawtooth"; o.frequency.value = f;
    lfo.frequency.value = 5.5; lg.gain.value = f * 0.008;
    lfo.connect(lg); lg.connect(o.frequency);
    fl.type = "lowpass"; fl.frequency.value = 2400;
    env(g, t, 0.02, vel * 0.3, Math.max(0.4, durN));
    o.connect(fl); fl.connect(g); g.connect(master); g.connect(dly);
    o.start(t); o.stop(t + Math.max(0.5, durN)); lfo.start(t); lfo.stop(t + Math.max(0.5, durN));
  };
  const oud = (t, midi, vel) => {
    const f = midiHz(midi);
    playBuf(t, pluckBuffer(ctx, f, 1.4), vel * 0.9, master);
    playBuf(t, pluckBuffer(ctx, f, 1.4), vel * 0.35, dly);
  };
  const strings = (t, midi, vel, durN) => {
    const f = midiHz(midi);
    [-6, 6].forEach((cents) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter();
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      o.type = "sawtooth"; o.frequency.value = f * Math.pow(2, cents / 1200);
      lfo.frequency.value = 5.2; lg.gain.value = f * 0.006;
      lfo.connect(lg); lg.connect(o.frequency);
      fl.type = "lowpass"; fl.frequency.value = 1900;
      const dd = Math.max(0.9, durN * 1.2);
      g.gain.setValueAtTime(0, Math.max(0, t));
      g.gain.linearRampToValueAtTime(vel * 0.16, Math.max(0, t) + 0.09);
      g.gain.setValueAtTime(vel * 0.16, Math.max(0, t) + dd - 0.15);
      g.gain.linearRampToValueAtTime(0, Math.max(0, t) + dd);
      o.connect(fl); fl.connect(g); g.connect(master); g.connect(dly);
      o.start(t); o.stop(t + dd + 0.05); lfo.start(t); lfo.stop(t + dd + 0.05);
    });
  };
  const flute = (t, midi, vel, durN) => {
    const f = midiHz(midi);
    [[1, 1], [2, 0.18]].forEach(([h, a]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      o.type = "sine"; o.frequency.value = f * h;
      lfo.frequency.value = 4.6; lg.gain.value = f * h * 0.009;
      lfo.connect(lg); lg.connect(o.frequency);
      const dd = Math.max(0.5, durN);
      g.gain.setValueAtTime(0, Math.max(0, t));
      g.gain.linearRampToValueAtTime(vel * a * 0.4, Math.max(0, t) + 0.06);
      g.gain.setValueAtTime(vel * a * 0.4, Math.max(0, t) + dd - 0.08);
      g.gain.linearRampToValueAtTime(0, Math.max(0, t) + dd);
      o.connect(g); g.connect(master); g.connect(dly);
      o.start(t); o.stop(t + dd + 0.05); lfo.start(t); lfo.stop(t + dd + 0.05);
    });
  };
  const leadPlay = (t, midi, vel, durN) => {
    if (M.lead === "piano") piano(t, midi, vel, durN);
    else if (M.lead === "rhodes") rhodes(t, midi, vel, durN);
    else if (M.lead === "saw") sawLead(t, midi, vel, durN);
    else if (M.lead === "strings") strings(t, midi, vel, durN);
    else if (M.lead === "flute") flute(t, midi, vel, durN);
    else oud(t, midi, vel);
  };

  /* --- drums --- */
  onStatus && onStatus("عم ركّب الإيقاع…");
  const dg = M.drumGain * (spec.energy || 1);
  const swing = M.swing ? beat * 0.09 : 0;
  for (let b = 0; b < bars * 4; b++) {
    const t = b * beat, pos = b % 4, chorus = b >= 8 * 4 && b < 12 * 4;
    const kv = (chorus ? 1.12 : 0.9) * dg;
    if (M.drum === "darbuka") {
      if (pos === 0) kick(t, 0.75 * kv);
      noise(t + beat * 0.5 + swing, 0.045, 0.2 * dg, 5200);
      noise(t + beat * 1.5 + swing, 0.045, 0.16 * dg, 5200);
      if (pos === 2) kick(t + beat * 2, 0.55 * kv);
      noise(t + beat * 3 + swing, 0.045, 0.2 * dg, 5200);
    } else {
      if (pos === 0 || pos === 2) kick(t, 0.85 * kv);
      if (M.drumGain > 1 && pos === 3 && rnd() < 0.35) kick(t + beat * 0.5, 0.5 * kv);
      if (pos === 1 || pos === 3) { noise(t, 0.15, 0.42 * dg, 1500); }
      noise(t, 0.05, 0.15 * dg, 6200); noise(t + beat * 0.5 + swing, 0.05, 0.11 * dg, 6200);
      if (M.drum === "soft") noise(t + beat * 0.75 + swing, 0.03, 0.05 * dg, 7000);
    }
  }
  if (M.vinyl) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 3200; f.Q.value = 0.4;
    const g = ctx.createGain(); g.gain.value = 0.014;
    s.connect(f); f.connect(g); g.connect(master);
    s.start(0); s.stop(dur);
  }

  /* --- harmony: pads + bass --- */
  onStatus && onStatus("عم بنّسق الآلات…");
  const padTones = [0, 2, 4];
  for (let b = 0; b < bars; b += 2) {
    const ch = M.prog[(b / 2) % M.prog.length];
    const t = b * bar;
    for (const k of padTones) for (const det of [-5, 5]) {
      const o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter();
      o.type = M.lead === "saw" || M.drumGain > 1 ? "sawtooth" : "triangle";
      o.frequency.value = midiHz(deg(ch + k, 0)); o.detune.value = det;
      fl.type = "lowpass"; fl.frequency.value = M.lead === "saw" ? 1600 : 1200;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.045, t + bar * 0.7);
      g.gain.setValueAtTime(0.045, t + bar * 2 - 0.4); g.gain.linearRampToValueAtTime(0, t + bar * 2);
      o.connect(fl); fl.connect(g); g.connect(master);
      o.start(t); o.stop(t + bar * 2);
    }
    for (let e = 0; e < 8; e++) {
      const tb = t + e * beat / 2;
      if (e % 2 === 0 || rnd() < 0.4) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "triangle"; o.frequency.value = midiHz(deg(ch, -1));
        env(g, tb, 0.008, 0.26, 0.24);
        o.connect(g); g.connect(master); o.start(tb); o.stop(tb + 0.3);
      }
    }
  }

  /* --- melody: phrase-based with motif + variation (A A' B A) --- */
  onStatus && onStatus("عم لحّن اللحن…");
  const RHYTHMS = [
    [[0, 1], [1, 0.5], [1.5, 0.5], [2, 1], [3, 1], [4, 1], [5, 0.5], [5.5, 0.5], [6, 1.5]],
    [[0, 0.5], [0.5, 0.5], [1, 1], [2, 0.5], [2.5, 0.5], [3, 1], [4, 1], [6, 1], [7, 0.5]],
    [[0, 1.5], [1.5, 0.5], [2, 1], [3, 0.5], [3.5, 0.5], [4, 1], [5, 1], [6, 0.5], [6.5, 0.5], [7, 0.5]]
  ];
  const mkMotif = () => {
    const pat = RHYTHMS[Math.floor(rnd() * RHYTHMS.length)];
    let d = 0;
    return pat.map(([bt, ln], i) => {
      if (i > 0) d += Math.floor(rnd() * 5) - 2;
      if (d < -2) d = -2; if (d > 8) d = 8;
      return { bt, ln, d };
    });
  };
  const playPhrase = (motif, startBar, chA, chB, oct, velMul) => {
    for (const n of motif) {
      const barIdx = startBar + Math.floor(n.bt / 4);
      const ch = (barIdx - startBar) < 1 ? chA : chB;
      let d = n.d;
      if (n.bt % 4 === 0) d = ch; // land on chord root on downbeats
      const t = Math.max(0, (startBar * bar) + n.bt * beat + (rnd() - 0.5) * 0.016);
      leadPlay(t, deg(d, oct), 0.3 * velMul * (0.85 + rnd() * 0.3), n.ln * beat);
    }
  };
  const motifA = mkMotif(), motifB = mkMotif();
  const plan = [[motifA, 0, 0.9], [motifA, 2, 0.95], [motifA, 4, 1], [motifA, 6, 1], [motifB, 8, 1.12], [motifB, 10, 1.08], [motifA, 12, 1], [motifA, 14, 0.92]];
  for (const [motif, sb, vel] of plan) {
    const ch = M.prog[(sb / 2) % M.prog.length];
    playPhrase(motif, sb, ch, ch, motif === motifB ? 1 : 1, vel);
  }

  onStatus && onStatus("عم صدّر الملف…");
  const rendered = await ctx.startRendering();
  return { blob: encodeWav([rendered.getChannelData(0), rendered.getChannelData(1)], SR), bpm, moodName: M.name };
}

function attachMusicTo(bub, blob, meta) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("audio");
  a.controls = true; a.src = url;
  a.style.cssText = "width:100%;margin:10px 0;display:block";
  const dl = document.createElement("a");
  dl.href = url; dl.download = "zaki-music-" + (meta && meta.moodName ? meta.moodName : "track") + ".wav";
  dl.className = "chip smart"; dl.style.display = "inline-block"; dl.style.cursor = "pointer";
  dl.textContent = "⬇ نزّل المقطوعة (WAV)";
  bub.append(a, document.createElement("br"), dl);
}

async function regenerateMusicInto(m, btn) {
  btn.disabled = true; btn.textContent = "🎵 عم لحّن…";
  try {
    const spec = { mood: m.music.mood, bpm: m.music.bpm, seed: (Math.random() * 1e9) >>> 0 };
    const r = await generateMusic(spec, (s) => { btn.textContent = "🎵 " + s; });
    m.music.seed = spec.seed; m.music.bpm = r.bpm; saveChats();
    MEDIA_BLOBS.set(m, r.blob);
    const bub = btn.closest(".bubble");
    btn.remove();
    if (bub) attachMusicTo(bub, r.blob, { moodName: r.moodName });
  } catch {
    btn.disabled = false; btn.textContent = "🎵 أعد توليد الموسيقى";
    toast("ما قدرت هلأ — جرّب بعد شوي");
  }
}

/* ---------------- /mood: ambient soundscapes (Web Audio) ---------------- */
const AMBIENT_KINDS = {
  rain: { name: "مطر", icon: "🌧", keys: ["مطر", "شتى", "شتا", "rain"] },
  sea: { name: "بحر", icon: "🌊", keys: ["بحر", "موج", "أمواج", "امواج", "sea", "waves", "ocean"] },
  forest: { name: "غابة", icon: "🌲", keys: ["غابة", "طبيعة", "طيور", "عصافير", "forest", "birds", "nature"] },
  cafe: { name: "مقهى", icon: "☕", keys: ["مقهى", "قهوة", "كافيه", "قهوه", "cafe", "coffee"] },
};
function parseAmbientKind(text) {
  const t = " " + (text || "").toLowerCase() + " ";
  for (const k in AMBIENT_KINDS) {
    for (const w of AMBIENT_KINDS[k].keys) {
      if (t.indexOf(w.toLowerCase()) !== -1) return k;
    }
  }
  return null;
}
function noiseBuf(ctx, seconds) {
  const SR = ctx.sampleRate, n = Math.floor(SR * seconds);
  const b = ctx.createBuffer(1, n, SR);
  const d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
async function generateAmbient(kind, onStatus) {
  const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!AC) throw new Error("no-offline-audio");
  const SR = 22050, DUR = 30;
  const ctx = new AC(2, SR * DUR, SR);
  const master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
  const noiseSrc = (filterType, freq, q, gainVal) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf(ctx, DUR); src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q || 0.8;
    const g = ctx.createGain(); g.gain.value = gainVal;
    src.connect(f); f.connect(g); g.connect(master);
    src.start(0);
    return g;
  };
  const ping = (t, f0, f1, dur, vol) => {
    const o = ctx.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(Math.max(1, f0), t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  };
  if (kind === "rain") {
    noiseSrc("lowpass", 1500, 0.6, 0.32);
    noiseSrc("highpass", 3500, 0.7, 0.05);
    for (let i = 0; i < 90; i++) ping(Math.random() * (DUR - 0.1), 2200 + Math.random() * 3200, 0, 0.05 + Math.random() * 0.05, 0.015 + Math.random() * 0.03);
  } else if (kind === "sea") {
    const g = noiseSrc("lowpass", 480, 0.5, 0.001);
    for (let t = 0; t < DUR; t += 8) {
      g.gain.setValueAtTime(0.12, t);
      g.gain.linearRampToValueAtTime(0.5, t + 4.5);
      g.gain.linearRampToValueAtTime(0.12, t + 8);
    }
    noiseSrc("bandpass", 1400, 0.4, 0.03);
  } else if (kind === "forest") {
    noiseSrc("highpass", 4200, 0.7, 0.045);
    noiseSrc("lowpass", 300, 0.6, 0.1);
    for (let i = 0; i < 16; i++) {
      const t0 = Math.random() * (DUR - 1.5);
      const base = 2400 + Math.random() * 1600;
      const notes = 2 + Math.floor(Math.random() * 3);
      for (let j = 0; j < notes; j++) ping(t0 + j * 0.14, base + Math.random() * 500, base + 300 + Math.random() * 700, 0.09, 0.03 + Math.random() * 0.04);
    }
  } else {
    noiseSrc("lowpass", 420, 0.6, 0.22);
    for (let i = 0; i < 34; i++) {
      const t = Math.random() * (DUR - 0.6);
      const src = ctx.createBufferSource(); src.buffer = noiseBuf(ctx, 0.6);
      const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 350 + Math.random() * 700; f.Q.value = 2.2;
      const g = ctx.createGain();
      const v = 0.02 + Math.random() * 0.05;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v, t + 0.09);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25 + Math.random() * 0.3);
      src.connect(f); f.connect(g); g.connect(master);
      src.start(t);
    }
    for (let i = 0; i < 5; i++) ping(Math.random() * (DUR - 0.2), 5200 + Math.random() * 1800, 0, 0.06, 0.025);
  }
  onStatus && onStatus("عم صدّر الملف…");
  const rendered = await ctx.startRendering();
  return { blob: encodeWav([rendered.getChannelData(0), rendered.getChannelData(1)], SR), name: AMBIENT_KINDS[kind].name };
}
async function runAmbientAssistant(kind) {
  const K = AMBIENT_KINDS[kind];
  const m = pushAssistant(K.icon + " عم جهّز أجواء " + K.name + "…");
  setSendingUI(true);
  try {
    const r = await generateAmbient(kind, (st) => { m.content = K.icon + " " + st; renderChat(); });
    m.ambient = { kind: kind };
    MEDIA_BLOBS.set(m, r.blob);
    m.content = K.icon + " جاهزة! أجواء **" + r.name + "** — ٣٠ ثانية، اسمعها أو نزّلها وشغّلها بالخلفية:";
    saveChats(); renderChat(); renderSidebar();
  } catch (e) {
    if (e && e.message === "no-offline-audio") m.content = "⚠️ المتصفح ما بيدعم توليد الصوت — جرّب كروم أو سفاري محدّث 🎵";
    else m.content = "⚠️ ما زبطت الأجواء هالمرة — جرّب مرة تانية 🎧";
    saveChats(); renderChat(); renderSidebar();
  }
  finishSend();
}

/* ---------------- /sing: lyrics sung over live music (Web Audio + speechSynthesis) ---------------- */
let singCtl = null;
function stopSing() {
  if (!singCtl) return;
  const c = singCtl; singCtl = null;
  c.timers.forEach(clearTimeout);
  try { speechSynthesis.cancel(); } catch {}
  try { c.ctx.close(); } catch {}
  if (c.btn) { c.btn.disabled = false; c.btn.textContent = "🎤 غنّيها 🎵"; }
}
function parseSingSpec(text) {
  const spec = parseMusicSpec(text);
  let lyrics = " " + text + " ";
  for (const k in MUSIC_ALIASES) { if (MUSIC_ALIASES[k] === spec.mood) lyrics = lyrics.replace(new RegExp("(^|\\s)" + k + "(\\s|$)", "ig"), " "); }
  lyrics = lyrics.replace(/\d{2,3}/, " ").replace(/\s+/g, " ").trim();
  spec.lyrics = lyrics;
  return spec;
}
function singSong(spec, btn) {
  stopSing();
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) { toast("المتصفح ما بيدعم الصوت 🎵"); return; }
  const M = MUSIC_MOODS[spec.mood] || MUSIC_MOODS.happy;
  const SC = MUSIC_SCALES[M.scale];
  const bpm = spec.bpm || Math.round((M.bpm[0] + M.bpm[1]) / 2);
  const beat = 60 / bpm, bar = beat * 4;
  const words = spec.lyrics.split(/\s+/).filter(Boolean).slice(0, 48);
  if (!words.length) { toast("مافي كلمات 🎤"); return; }
  const ctx = new AC();
  try { ctx.resume(); } catch {}
  const master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
  const filt = ctx.createBiquadFilter(); filt.type = "lowpass"; filt.frequency.value = M.bright; filt.connect(master);
  const deg = (d, oct) => M.root + 12 * (oct || 0) + SC[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
  const now = ctx.currentTime + 0.08;
  const startAt = now + bar;
  const timers = [];
  const bars = Math.ceil(words.length / 4) + 2;
  for (let b2 = 0; b2 < bars; b2++) {
    const ch = M.prog[b2 % M.prog.length];
    const t0 = now + b2 * bar;
    [0, 2, 4].forEach((iv) => {
      const o = ctx.createOscillator(); o.type = "triangle";
      o.frequency.value = midiHz(deg(ch + iv, 0) - 12);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.12, t0 + 0.15);
      g.gain.setValueAtTime(0.12, Math.max(t0 + 0.16, t0 + bar - 0.12));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + bar);
      o.connect(g); g.connect(filt);
      o.start(t0); o.stop(t0 + bar + 0.05);
    });
  }
  for (let b2 = 0; b2 < bars * 4; b2++) {
    const t0 = now + b2 * beat;
    if (b2 % 2 === 0) {
      const o = ctx.createOscillator(); o.type = "sine";
      o.frequency.setValueAtTime(130, t0); o.frequency.exponentialRampToValueAtTime(45, t0 + 0.09);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.5, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
      o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + 0.16);
    }
    const nb = ctx.createBuffer(1, 2205, 44100); const nd = nb.getChannelData(0);
    for (let i2 = 0; i2 < nd.length; i2++) nd[i2] = (Math.random() * 2 - 1) * (1 - i2 / nd.length);
    const ns = ctx.createBufferSource(); ns.buffer = nb;
    const nf = ctx.createBiquadFilter(); nf.type = "highpass"; nf.frequency.value = 7000;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.10, t0); ng.gain.exponentialRampToValueAtTime(0.001, t0 + 0.05);
    ns.connect(nf); nf.connect(ng); ng.connect(master); ns.start(t0);
  }
  const canSpeak = "speechSynthesis" in window;
  let d = 0;
  words.forEach((w, i2) => {
    d += ((w.charCodeAt(0) + w.length * 3 + i2) % 3) - 1;
    if (d < -2) d = -2; if (d > 8) d = 8;
    const t0 = startAt + i2 * beat;
    const midi = deg(M.prog[Math.floor(i2 / 4) % M.prog.length] + d, 1);
    const o = ctx.createOscillator(); o.type = "square";
    o.frequency.value = midiHz(midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.10, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + beat * 0.9);
    o.connect(g); g.connect(filt); o.start(t0); o.stop(t0 + beat);
    if (canSpeak) timers.push(setTimeout(() => {
      try {
        const u = new SpeechSynthesisUtterance(w);
        u.lang = hasArabic(w) ? "ar-SA" : "en-US";
        u.pitch = Math.min(1.9, Math.max(0.5, 0.6 + (midi - 60) / 18));
        u.rate = Math.min(1.6, Math.max(0.8, 0.7 + beat));
        u.volume = 1;
        speechSynthesis.speak(u);
      } catch {}
    }, Math.max(0, (t0 - ctx.currentTime) * 1000)));
  });
  const totalMs = (startAt + words.length * beat + bar - ctx.currentTime) * 1000;
  timers.push(setTimeout(() => { stopSing(); }, totalMs));
  singCtl = { ctx, timers, btn };
  if (btn) { btn.textContent = "⏹ وقف الغناء"; btn.disabled = false; }
  if (!canSpeak) toast("الغناء الصوتي مش مدعوم بهالمتصفح — بتسمع الموسيقى بس 🎵");
}
function attachSingTo(bub, sing) {
  const b = document.createElement("button");
  b.className = "chip smart sing-play";
  b.style.cursor = "pointer";
  b.textContent = "🎤 غنّيها 🎵";
  b.onclick = () => {
    if (singCtl) { stopSing(); return; }
    b.disabled = true; b.textContent = "🎤 لحظة…";
    try { singSong({ mood: sing.mood, bpm: sing.bpm, lyrics: sing.lyrics }, b); }
    catch { b.disabled = false; b.textContent = "🎤 غنّيها 🎵"; toast("ما قدرت أغني هلأ 🎤"); }
  };
  bub.appendChild(b);
}
async function runSingAssistant(prompt) {
  const spec = parseSingSpec(prompt);
  if (!spec.lyrics) { pushAssistant("🎤 اكتب كلمات بعد الأمر — مثلاً: /sing فرحان يا ليل يا عين"); return; }
  const m = pushAssistant("🎤🎵 أغنية \"" + spec.lyrics.slice(0, 60) + (spec.lyrics.length > 60 ? "…" : "") + "\" على جو " + MUSIC_MOODS[spec.mood].name + (spec.bpm ? " بسرعة " + spec.bpm + " BPM" : "") + " — اضغط غنّيها واسمعها!");
  m.sing = { mood: spec.mood, bpm: spec.bpm || 0, lyrics: spec.lyrics };
  saveChats(); renderChat();
}

async function runTranslateAssistant(tl, q) {
  const m = pushAssistant("🌐 عم ترجم…");
  setSendingUI(true);
  try {
    const j = await fetch("https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=" + encodeURIComponent(tl) + "&dt=t&q=" + encodeURIComponent(q.slice(0, 1500))).then((r) => r.json());
    const out = (j[0] || []).map((x) => x[0] || "").join("").trim();
    if (!out) throw new Error("empty");
    m.content = "🌐 **الترجمة (" + tl + "):**\n" + out;
    saveChats(); renderChat(); renderSidebar();
  } catch {
    m.content = "⚠️ ما قدرت ترجم هلأ — تأكد من النت وجرّب مرة تانية 🌐";
    saveChats(); renderChat(); renderSidebar();
  }
  finishSend();
}

/* ---------------- voice messages (MediaRecorder) ---------------- */
let voiceRec = null, voiceChunks = [], voiceStart = 0;
async function toggleVoiceRec() {
  if (voiceRec) { try { voiceRec.stop(); } catch {} return; }
  if (!navigator.mediaDevices || !window.MediaRecorder) { toast("المتصفح ما بيدعم التسجيل 🎤"); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported(m)) || "";
    voiceRec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    voiceChunks = [];
    voiceRec.ondataavailable = (e) => { if (e.data && e.data.size) voiceChunks.push(e.data); };
    voiceRec.onstop = () => {
      const dur = Math.round((Date.now() - voiceStart) / 1000);
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(voiceChunks, { type: voiceRec.mimeType || "audio/webm" });
      voiceRec = null;
      $("#voiceBtn").classList.remove("recording");
      if (blob.size < 2000 || dur < 1) { toast("التسجيل قصير كتير — جرّب مرة تانية"); return; }
      pushVoiceMessage(blob, dur);
    };
    voiceStart = Date.now();
    voiceRec.start(250);
    $("#voiceBtn").classList.add("recording");
    toast("🎤 عم سجّل… اضغط 🎤 مرة تانية للإرسال");
  } catch (e) {
    voiceRec = null;
    toast("ما قدرت أوصل للمايك — إذن الصوت مرفوض");
  }
}

function pushVoiceMessage(blob, dur) {
  let chat = activeChat();
  if (!chat) {
    chat = { id: uid(), title: "رسالة صوتية", messages: [], updated: Date.now() };
    state.chats.push(chat);
    state.activeId = chat.id;
  }
  const mm = Math.floor(dur / 60), ss = String(dur % 60).padStart(2, "0");
  const m = { role: "user", content: `🎤 رسالة صوتية (${mm}:${ss})`, ts: Date.now(), voice: { dur } };
  chat.messages.push(m);
  chat.updated = Date.now();
  MEDIA_BLOBS.set(m, blob);
  saveChats(); renderSidebar(); renderChat(); scrollBottom();
  toast("انبعتت الرسالة الصوتية ✅");
}

function attachVoiceTo(bub, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("audio");
  a.controls = true; a.src = url;
  a.style.cssText = "width:100%;margin:8px 0;display:block";
  const speeds = document.createElement("span");
  speeds.className = "voice-speeds";
  [1, 1.5, 2].forEach((r) => {
    const b = document.createElement("button");
    b.className = "chip smart" + (r === 1 ? " on" : "");
    b.style.cursor = "pointer";
    b.textContent = r + "x";
    b.title = "سرعة التشغيل " + r + "x";
    b.onclick = () => {
      a.playbackRate = r;
      [...speeds.children].forEach((x) => x.classList.remove("on"));
      b.classList.add("on");
      toast("سرعة التشغيل: " + r + "x ⏩");
    };
    speeds.appendChild(b);
  });
  const dl = document.createElement("a");
  dl.href = url; dl.download = "zaki-voice.webm";
  dl.className = "chip smart"; dl.style.display = "inline-block"; dl.style.cursor = "pointer";
  dl.textContent = "⬇ نزّل الرسالة";
  bub.append(a, speeds, document.createElement("br"), dl);
}

/* ---------------- tools (image / wiki / weather / web) ---------------- */
function extractTags(text) {
  const images = [];
  const wikis = [];
  let clean = text;
  clean = clean.replace(/\[IMAGE:\s*([^\]\n]+)\]/gi, (_, p) => { images.push(p.trim()); return ""; });
  clean = clean.replace(/\[WIKI:\s*([^\]\n]+)\]/gi, (_, q) => { wikis.push(q.trim()); return ""; });
  return { clean: clean.trim(), images, wikis };
}

async function wikiLookup(query) {
  for (const lang of ["ar", "en"]) {
    try {
      const res = await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(query)}`);
      if (res.ok) {
        const j = await res.json();
        if (j.extract) return { lang, title: j.title, extract: j.extract, url: j.content_urls && j.content_urls.desktop && j.content_urls.desktop.page };
      }
    } catch {}
  }
  return null;
}

const WMO = { 0: "صافي ☀️", 1: "صافي غالباً 🌤️", 2: "غائم جزئياً ⛅", 3: "غائم ☁️", 45: "ضباب 🌫️", 48: "ضباب متجمد 🌫️", 51: "رذاذ خفيف 🌦️", 53: "رذاذ 🌦️", 55: "رذاذ كثيف 🌦️", 61: "مطر خفيف 🌧️", 63: "مطر 🌧️", 65: "مطر غزير 🌧️", 66: "مطر متجمد 🌧️", 67: "مطر متجمد غزير 🌧️", 71: "ثلج خفيف 🌨️", 73: "ثلج 🌨️", 75: "ثلج كثيف ❄️", 77: "حبيبات ثلج 🌨️", 80: "زخات خفيفة 🌦️", 81: "زخات 🌧️", 82: "زخات غزيرة ⛈️", 85: "زخات ثلجية 🌨️", 86: "زخات ثلجية غزيرة 🌨️", 95: "عاصفة رعدية ⛈️", 96: "عاصفة مع بَرَد ⛈️", 99: "عاصفة قوية مع بَرَد ⛈️" };

async function weatherLookup(city) {
  try {
    const g = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=ar&format=json`).then((r) => r.json());
    const loc = g && g.results && g.results[0];
    if (!loc) return null;
    const w = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3`).then((r) => r.json());
    if (!w || !w.current) return null;
    return { loc, w };
  } catch { return null; }
}

async function webRead(url) {
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  try {
    const res = await fetch(`https://r.jina.ai/${url}`);
    if (res.ok) {
      const t = await res.text();
      if (t && t.trim().length > 50) return { url, text: t.slice(0, 4000) };
    }
  } catch {}
  try {
    const res = await fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`);
    if (res.ok) {
      const t = await res.text();
      const clean = t.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      if (clean.length > 50) return { url, text: clean.slice(0, 4000) };
    }
  } catch {}
  return null;
}

/* ---------------- reminders ---------------- */
function setReminder(minutes, text) {
  const r = { id: uid(), text, at: Date.now() + Math.max(1, minutes) * 60000, chatId: state.activeId };
  state.reminders.push(r);
  saveReminders();
  if (window.Notification && Notification.permission === "default") {
    try { Notification.requestPermission(); } catch {}
  }
  return r;
}

function checkReminders() {
  if ((state.settings.themeMode || "") === "night") applyTheme();
  const now = Date.now();
  const due = state.reminders.filter((r) => r.at <= now);
  if (!due.length) return;
  state.reminders = state.reminders.filter((r) => r.at > now);
  saveReminders();
  for (const r of due) {
    const msg = `⏰ تذكير: ${r.text}`;
    const chat = state.chats.find((c) => c.id === r.chatId) || activeChat();
    if (chat) {
      chat.messages.push({ role: "assistant", content: msg, ts: Date.now() });
      chat.updated = Date.now();
      saveChats(); renderSidebar();
      if (chat.id === state.activeId) renderChat();
    }
    toast(msg, 6000);
    if (state.settings.remSound !== false) beep();
    if (window.Notification && Notification.permission === "granted") {
      try { new Notification("زكي ⏰", { body: r.text }); } catch {}
    }
  }
}

function beep() {
  try {
    const ctx = beep.ctx || (beep.ctx = new (window.AudioContext || window.webkitAudioContext)());
    const tone = (freq, delay) => setTimeout(() => {
      try {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine"; o.frequency.value = freq;
        g.gain.setValueAtTime(0.15, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
        o.connect(g); g.connect(ctx.destination);
        o.start(); o.stop(ctx.currentTime + 0.6);
      } catch {}
    }, delay);
    tone(880, 0); tone(1174, 260);
  } catch {}
}

/* ---------------- sending ---------------- */
function buildMessages(chat) {
  const mem = state.memory.length ? state.memory.map((m, i) => `${i + 1}. ${m}`).join("\n") : "(لا شيء بعد — nothing yet)";
  const sys = SYSTEM_PROMPT.replace("{MEMORY}", mem) + (chat.persona ? "\n\nPERSONA FOR THIS CHAT (set by the user, follow it): " + chat.persona : "");
  const history = chat.messages.slice(-20).map((m) => ({ role: m.role, content: m.content }));
  return [{ role: "system", content: sys }, ...history];
}

async function send(text) {
  text = (text || "").trim();
  if (!text || state.sending) return;
  const draftChat = activeChat();
  if (draftChat && draftChat.draft) { draftChat.draft = ""; saveChats(); }

  if (text.startsWith("/imagine")) {
    const prompt = text.slice(8).trim();
    if (!prompt) { toast("اكتب وصف الصورة بعد /imagine"); return; }
    pushUser(`ارسم: ${prompt}`);
    const im = pushAssistant("🎨 عم رسّم…");
    const v = await verifiedImage(prompt, (w) => { im.content = `🎨 الحد المجاني للصور: بستنى ${w} ثانية وبعيد الرسم…`; renderChat(); });
    if (v.blocked) { im.content = "⚠️ ما بقدر أرسم هيك محتوى 🙈"; saveChats(); renderChat(); return; }
    im.content = "";
    im.images = [v];
    saveChats(); renderChat();
    return;
  }
  if (text.startsWith("/video")) {
    const prompt = text.slice(6).trim();
    if (!prompt) { toast("اكتب وصف الفيديو بعد /video"); return; }
    pushUser(`فيديو: ${prompt}`);
    runVideoAssistant([prompt, prompt + ", different angle", prompt + ", close up", prompt + ", wide shot"]);
    return;
  }
  if (text.startsWith("/music") || text.startsWith("/موسيقى")) {
    const prompt = text.replace(/^\S+/, "").trim();
    pushUser(`موسيقى: ${prompt || "مفاجأة 🎲"}`);
    runMusicAssistant(parseMusicPrompt(prompt));
    return;
  }
  if (text.startsWith("/sing") || text.startsWith("/غني") || text.startsWith("/غنّي")) {
    const prompt = text.replace(/^\S+/, "").trim();
    if (!prompt) { toast("اكتب كلمات الأغنية بعد /sing 🎤"); return; }
    pushUser("غناء: " + prompt);
    runSingAssistant(prompt);
    return;
  }
  if (text.startsWith("/translate") || text.startsWith("/ترجم")) {
    const rest = text.replace(/^\S+/, "").trim();
    if (!rest) { toast("اكتب /translate وبعدها النص، ومع كود اللغة إذا بدك 🌐"); return; }
    const LANGS = { en: "en", ar: "ar", fr: "fr", es: "es", de: "de", tr: "tr", ru: "ru", he: "he", it: "it", pt: "pt", nl: "nl", sv: "sv", no: "no", da: "da", fi: "fi", pl: "pl", uk: "uk", hi: "hi", id: "id", ja: "ja", ko: "ko", ur: "ur", fa: "fa", ku: "ku", "zh-cn": "zh-CN", zh: "zh-CN", إنجليزي: "en", انجليزي: "en", عربي: "ar", فرنسي: "fr", اسباني: "es", إسباني: "es", الماني: "de", ألماني: "de", تركي: "tr", عبري: "he", ايطالي: "it", إيطالي: "it", اردو: "ur", فارسي: "fa", كردي: "ku", صيني: "zh-CN" };
    let tl = "", q = rest;
    const mm = /^(\S+)\s+([\s\S]+)$/.exec(rest);
    if (mm && LANGS[mm[1].toLowerCase()]) { tl = LANGS[mm[1].toLowerCase()]; q = mm[2]; }
    if (!tl) tl = hasArabic(q) ? "en" : "ar";
    pushUser("ترجمة: " + q);
    runTranslateAssistant(tl, q);
    return;
  }
  if (text.startsWith("/mood") || text.startsWith("/اجواء") || text.startsWith("/أجواء")) {
    const rest = text.replace(/^\S+/, "").trim();
    let kind = parseAmbientKind(rest);
    if (rest && !kind) {
      pushUser(text);
      pushAssistant("ما عرفت هالجو 🙈 جرّب: **مطر** 🌧 · **بحر** 🌊 · **غابة** 🌲 · **مقهى** ☕ — مثلاً: /mood مطر");
      return;
    }
    if (!kind) { const ks = Object.keys(AMBIENT_KINDS); kind = ks[Math.floor(Math.random() * ks.length)]; }
    pushUser("أجواء: " + (rest || "مفاجأة 🎲"));
    runAmbientAssistant(kind);
    return;
  }
  if (text === "/reset") { state.memory = []; saveMemory(); renderSidebar(); toast("انمسحت الذاكرة 🧠✨"); return; }
  if (text === "/export" || text.startsWith("/export ")) { if (/html|صفحة|ويب/.test(text)) exportChatHtml(); else exportChat(); return; }
  if (text === "/clear") {
    const chat0 = activeChat();
    if (chat0) { chat0.messages = []; chat0.pinned = []; chat0.updated = Date.now(); saveChats(); renderSidebar(); renderChat(); toast("انمسحت المحادثة 🧹"); }
    return;
  }
  if (text.startsWith("/timer") || text.startsWith("/مؤقت") || text.startsWith("/مؤقّت")) {
    const rest = text.replace(/^\S+/, "").trim();
    const mm = rest.match(/^([\d.]+)\s*(.*)$/s);
    if (!mm) { pushUser(text); pushAssistant("استعملها هيك: /timer 5 شاي — الدقايق وبعدين اسم اختياري ⏳ (بيقبل كسور مثل 0.5 لنص دقيقة)"); return; }
    const mins = Math.max(0.02, parseFloat(mm[1]));
    startTimer(mins, mm[2].trim());
    pushUser(text);
    pushAssistant(`⏳ بلّش المؤقّت: **${mm[1]} دقيقة**${mm[2].trim() ? " — " + mm[2].trim() : ""}. شايف العدّاد فوق بيتحدّث كل ثانية.`);
    return;
  }
  if ((text.startsWith("/remind") && text !== "/reminders") || text.startsWith("/ذكرني") || text.startsWith("/ذكّرني")) {
    const rest = text.replace(/^\S+/, "").trim();
    const mm = rest.match(/^(\d+)\s+(.+)$/s);
    if (!mm) { pushUser(text); pushAssistant("استعملها هيك: `/remind 10 صلي العشا` — يعني الوقت بالدقايق وبعدين نص التذكير ⏰"); return; }
    const mins = parseInt(mm[1], 10);
    const r = setReminder(mins, mm[2].trim());
    pushUser(text);
    pushAssistant(`⏰ تم! بذكّرك بـ "**${mm[2].trim()}**" بعد ${mins} دقيقة (حوالي ${new Date(r.at).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" })}). تلاقيه بقائمة ⏰ التذكيرات.`);
    renderSidebar();
    return;
  }
  if (text.startsWith("/focus") || text.startsWith("/تركيز")) {
    const rest = text.replace(/^\S+/, "").trim();
    if (/^(stop|إيقاف|ايقاف|قف|انهاء|إنهاء)$/.test(rest)) {
      let n = 0;
      for (let i = timers.length - 1; i >= 0; i--) if (timers[i].pomo) { timers.splice(i, 1); n++; }
      renderTimers();
      pushUser(text);
      pushAssistant(n ? "⏹ وقّفت جلسة التركيز (" + n + (n === 1 ? " مؤقت" : " مؤقتات") + "). خذ نفس 🌿" : "ما في جلسة تركيز شغالة 🍅");
      return;
    }
    const nums = rest.match(/[\d.]+/g) || [];
    const work = Math.min(120, Math.max(5, parseFloat(nums[0]) || 25));
    const brk = Math.min(60, Math.max(2, parseFloat(nums[1]) || 5));
    const cycles = Math.min(8, Math.max(1, parseInt(nums[2]) || 4));
    pushUser(text);
    const runCycle = (i) => {
      if (i > cycles) {
        pushAssistant("🎉 خلّصت كل جلسات التركيز (" + cycles + ")! شغل أسطوري — خذ بريك طويل 🌟");
        saveChats(); renderChat(); renderSidebar();
        return;
      }
      const wt = { id: uid(), ends: Date.now() + work * 60000, label: "🍅 تركيز " + i + "/" + cycles, pomo: true };
      wt.onDone = () => {
        toast("خلصت جلسة التركيز " + i + " — وقت البريك ☕");
        const bt = { id: uid(), ends: Date.now() + brk * 60000, label: "☕ بريك " + i + "/" + cycles, pomo: true };
        bt.onDone = () => { toast("خلص البريك — رجوع للتركيز 💪"); runCycle(i + 1); };
        timers.push(bt); renderTimers();
      };
      timers.push(wt); renderTimers();
    };
    runCycle(1);
    pushAssistant("🍅 بدأنا **بومودورو**: " + work + " دقيقة تركيز + " + brk + " بريك، " + cycles + (cycles === 1 ? " جلسة" : " جلسات") + ". العداد فوق بينقلك بين الجلسات لحاله — /focus stop يوقفها.");
    return;
  }
  if (text.startsWith("/calc") || text.startsWith("/احسب")) {
    const rest = text.replace(/^\S+/, "").trim();
    pushUser(text);
    if (!rest) { pushAssistant("اكتب العملية بعد الأمر: /calc 18% من 240 أو /calc (5+3)*2 🧮"); return; }
    let t = rest
      .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
      .replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
      .replace(/[×x✕]/gi, "*").replace(/[÷]/g, "/").replace(/\^/g, "**")
      .replace(/[٪]/g, "%").replace(/[،,]/g, "")
      .replace(/بالمية|بالمئة|نسبة/g, "%")
      .replace(/من/g, " of ");
    t = t.replace(/(\d+(?:\.\d+)?)\s*%\s*(?:of\s*)?(\d+(?:\.\d+)?)/gi, "($1/100*$2)");
    t = t.replace(/of/gi, "*");
    t = t.replace(/(\d+(?:\.\d+)?)%/g, "($1/100)");
    if (!/^[0-9+\-*/().\s]+$/.test(t) || !/\d/.test(t)) { pushAssistant("ما فهمت العملية 🙈 جرّب أرقام و + - * / ( ) و % — مثلاً: /calc 18% من 240"); return; }
    try {
      const r = Function('"use strict"; return (' + t + ')')();
      if (typeof r !== "number" || !isFinite(r)) throw 0;
      const pretty = Math.abs(r) >= 1e12 ? r.toExponential(4) : parseFloat(r.toFixed(8)).toLocaleString("en-US", { maximumFractionDigits: 8 });
      pushAssistant("🧮 **" + rest + "** = **" + pretty + "**");
    } catch { pushAssistant("ما زبط الحساب 🙈 تأكد من الأقواس والعمليات — مثلاً: /calc (5+3)*2"); }
    return;
  }
  if (text === "/goal" || text.startsWith("/goal ") || text === "/هدف" || text.startsWith("/هدف ")) {
    pushUser(text);
    const n = parseInt(text.replace(/^\S+/, "").trim(), 10);
    if (n > 0 && n <= 500) { localStorage.setItem("zaki_goal", String(n)); pushAssistant("🎯 تمام! هدفك اليومي صار **" + n + "** رسالة. تابع تقدمك من 📊 إحصائياتي."); }
    else if (text.includes("0") && /\s0$/.test(text)) { localStorage.removeItem("zaki_goal"); pushAssistant("انلغى الهدف اليومي."); }
    else { const g = localStorage.getItem("zaki_goal"); pushAssistant(g ? "🎯 هدفك اليومي: **" + g + "** رسالة — اليوم كتبت **" + todayMsgCount() + "**. غيّره بـ /goal 30 أو ألغيه بـ /goal 0" : "حط هدف يومي لعدد رسائلك: /goal 20 🎯"); }
    return;
  }
  if (text === "/persona" || text.startsWith("/persona ") || text === "/شخصية" || text.startsWith("/شخصية ")) {
    pushUser(text);
    const chatP = activeChat();
    const arg = text.replace(/^\S+/, "").trim();
    if (!chatP) return;
    if (!arg) { pushAssistant(chatP.persona ? "🎭 شخصيتي بهالمحادثة: **" + chatP.persona + "**\n\nغيّرها بـ /persona نص جديد أو ألغها بـ /persona off" : "ما في شخصية مخصصة. جرّب: /persona مدرّس رياضيات صبور بيشرح بأمثلة 🎭"); return; }
    if (/^(off|إلغاء|الغاء|ايقاف|إيقاف)$/i.test(arg)) { delete chatP.persona; saveChats(); pushAssistant("رجعت لشخصيتي العادية 🙂"); return; }
    chatP.persona = arg.slice(0, 400);
    saveChats();
    pushAssistant("🎭 تمام! من هلأ بهالمحادثة رح أتصرف هيك: **" + chatP.persona + "**");
    return;
  }
  if (/^\/(dice|نرد)(\s|$)/.test(text) || /^\/(coin|عملة)$/.test(text) || /^\/(pick|اختار)\s/.test(text)) {
    pushUser(text);
    const rnd = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
    if (/^\/(coin|عملة)$/.test(text)) { pushAssistant("🪙 طلعت **" + (rnd(2) ? "كتابة" : "صورة") + "**"); return; }
    if (/^\/(pick|اختار)\s/.test(text)) {
      const opts = text.replace(/^\S+/, "").split(/[,،|]|\sأو\s/).map((x) => x.trim()).filter(Boolean);
      if (opts.length < 2) { pushAssistant("اكتب خيارين على الأقل مفصولين بفاصلة: /pick بيتزا, برغر, شاورما"); return; }
      pushAssistant("🎯 اخترتلك: **" + opts[rnd(opts.length)] + "**"); return;
    }
    const sides = Math.min(1000, Math.max(2, parseInt(text.replace(/^\S+/, "").trim(), 10) || 6));
    pushAssistant("🎲 النرد (" + sides + " وجوه): **" + (rnd(sides) + 1) + "**");
    return;
  }
  if (/^\/(pass|كلمة_سر)(\s|$)/.test(text)) {
    pushUser(text);
    const len = Math.min(64, Math.max(8, parseInt(text.replace(/^\S+/, "").trim(), 10) || 16));
    const cs = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?";
    const ra = new Uint32Array(len); crypto.getRandomValues(ra);
    const pw = [...ra].map((v) => cs[v % cs.length]).join("");
    pushAssistant("🔐 كلمة سر عشوائية (" + len + " حرف):\n\n```\n" + pw + "\n```\nتولّدت على جهازك وما انحفظت بأي مكان — انسخها هلأ.");
    return;
  }
  if (/^\/(days|ايام|أيام)\s/.test(text)) {
    pushUser(text);
    const ds = text.replace(/^\S+/, "").trim();
    const mm = ds.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!mm) { pushAssistant("استعملها هيك: /days 2027-03-25 — بحسبلك كم يوم باقي أو مضى 📅"); return; }
    const target = new Date(+mm[1], +mm[2] - 1, +mm[3]);
    if (isNaN(target) || target.getMonth() !== +mm[2] - 1) { pushAssistant("التاريخ مش صحيح 🤔 الصيغة: 2027-03-25"); return; }
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    const d = Math.round((target - t0) / 86400000);
    const w = Math.abs(d) >= 7 ? " (≈ " + Math.floor(Math.abs(d) / 7) + " أسبوع)" : "";
    pushAssistant(d === 0 ? "📅 هاد اليوم نفسه!" : d > 0 ? "📅 باقي **" + d + "** يوم" + w : "📅 مضى **" + Math.abs(d) + "** يوم" + w);
    return;
  }
  if (text === "/reminders" || text === "/تذكيراتي") {
    pushUser(text);
    const list = [...state.reminders].sort((a, b) => a.at - b.at);
    if (!list.length) { pushAssistant("ما عندك تذكيرات قادمة ⏰ — اكتب مثلاً: ذكّرني بعد ١٠ دقايق أشرب مي"); return; }
    const fm = (t) => { const mins = Math.max(1, Math.round((t - Date.now()) / 60000)); return mins >= 60 ? Math.floor(mins / 60) + " ساعة و" + (mins % 60) + " دقيقة" : mins + " دقيقة"; };
    pushAssistant("⏰ **تذكيراتك القادمة (" + list.length + "):**\n\n" + list.map((r, i) => (i + 1) + ". " + r.text + " — بعد " + fm(r.at)).join("\n"));
    return;
  }
  if (text === "/print" || text === "/طباعة") { toast("🖨️ جاري التحضير للطباعة / حفظ PDF"); setTimeout(() => window.print(), 300); return; }
  if (text.startsWith("/later") || text.startsWith("/بعدين")) {
    const rest = text.replace(/^\S+/, "").trim();
    const mm = rest.match(/^([\d.]+)\s+([\s\S]+)$/);
    if (!mm) { pushUser(text); pushAssistant("استعملها هيك: /later 10 الرسالة — الدقايق وبعدين النص اللي بيتبعت 🕐 (خلي الصفحة مفتوحة)"); return; }
    const mins = Math.max(0.05, parseFloat(mm[1]));
    const payload = mm[2];
    pushUser(text);
    startTimer(mins, "📨 إرسال مجدول");
    setTimeout(() => { try { send(payload); } catch {} }, mins * 60000);
    pushAssistant("🕐 تمام — بعيد إرسال «" + (payload.length > 60 ? payload.slice(0, 60) + "…" : payload) + "» بعد **" + mm[1] + " دقيقة** (شايف العدّاد فوق — خلي الصفحة مفتوحة).");
    return;
  }
  if (text === "/word" || text === "/كلمة") {
    pushUser(text);
    const doy = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 864e5);
    const w = AR_WORDS[doy % AR_WORDS.length];
    pushAssistant("📖 **كلمة اليوم: " + w[0] + "**\nالمعنى: " + w[1] + "\nمثال: " + w[2] + "\n\nارجع باجر لكلمة جديدة 🌱");
    return;
  }
  if (text === "/dice") { pushUser(text); pushAssistant(`🎲 طلع معك: **${1 + Math.floor(Math.random() * 6)}**`); return; }
  if (text === "/coin" || text === "/coinflip") { pushUser(text); pushAssistant(`🪙 ${Math.random() < 0.5 ? "**صورة**" : "**كتابة**"}`); return; }
  if (text === "/quote") { pushUser(text); pushAssistant("💬 " + QUOTES[Math.floor(Math.random() * QUOTES.length)]); return; }
  if (text.startsWith("/poll")) {
    const parts = text.slice(5).split("|").map((s) => s.trim()).filter(Boolean);
    if (parts.length < 3) { toast("اكتب: /poll السؤال | خيار1 | خيار2"); return; }
    pushUser(`استطلاع: ${parts[0]}`);
    const opts = parts.slice(1, 6);
    pushAssistant("", { poll: { q: parts[0], opts, votes: opts.map(() => 0), mine: -1 } });
    return;
  }
  if (text === "/summary" || text === "/لخص") {
    const sc = activeChat();
    if (!sc || !sc.messages.length) { toast("مافي رسايل للتلخيص بعد"); return; }
    pushUser(text);
    await runAssistantFollowup("لخّص المحادثة السابقة بنقاط قصيرة واضحة بالعربي: أهم المواضيع، أي قرارات، وأي مهام أو التزامات اتذكرت.");
    return;
  }
  if (text.startsWith("/note")) {
    const note = text.slice(5).trim();
    if (!note) { renderNotes(); $("#notesPanel").classList.remove("hidden"); return; }
    saveNote(note);
    pushUser(`ملاحظة: ${note}`);
    pushAssistant(`حفظتها 📝 — تلاقيها بقائمة 📝 الملاحظات تحت.`);
    return;
  }
  if (text === "/notes") { renderNotes(); $("#notesPanel").classList.remove("hidden"); return; }
  if (text === "/help" || text === "/مساعدة") { pushUser(text); pushAssistant(HELP_TEXT); return; }

  pushUser(text);
  if (state.settings.agentMode) { await runAgent(); return; }
  await runAssistant();
}

let pendingQuote = null;
function setQuote(m) {
  pendingQuote = { role: m.role, text: (m.content || "").slice(0, 140), ts: m.ts };
  const bar = $("#quoteBar");
  if (bar) {
    $("#quoteBarTxt").textContent = (m.role === "user" ? "أنت" : "زكي") + ": " + pendingQuote.text;
    bar.classList.remove("hidden");
  }
  const inp = $("#input"); if (inp) inp.focus();
}
function clearQuote() { pendingQuote = null; const bar = $("#quoteBar"); if (bar) bar.classList.add("hidden"); }

function pushUser(content) {
  let chat = activeChat();
  if (!chat) {
    chat = { id: uid(), title: content.slice(0, 40), messages: [], updated: Date.now() };
    state.chats.push(chat);
    state.activeId = chat.id;
  }
  chat.messages.push({ role: "user", content, ts: Date.now(), ...(pendingQuote ? { quote: pendingQuote } : {}) });
  clearQuote();
  chat.updated = Date.now();
  saveChats(); renderSidebar(); renderChat();
}

function pushAssistant(content, extra = {}) {
  const chat = activeChat();
  const m = { role: "assistant", content, ts: Date.now(), ...extra };
  chat.messages.push(m);
  chat.updated = Date.now();
  saveChats(); renderSidebar(); renderChat();
  if (state.settings.msgSound !== false && document.hidden) { try { beep(); } catch {} }
  if (state.settings.autoRead && content && content.length > 60 && !content.startsWith("🎬") && !content.startsWith("⚠️")) {
    try { speakText(content); } catch {}
  }
  return m;
}

async function runAssistant() {
  const chat = activeChat();
  if (!chat) return;
  setSendingUI(true);

  // streaming bubble
  const box = $("#messages");
  const wrap = document.createElement("div");
  wrap.className = "msg assistant";
  wrap.innerHTML = `<div class="avatar">ز</div><div class="bubble"><div class="thinking hidden"><summary></summary></div><div class="stream"><span class="typing"><i></i><i></i><i></i></span></div></div>`;
  box.appendChild(wrap); scrollBottom();
  const streamEl = wrap.querySelector(".stream");
  const thinkEl = wrap.querySelector(".thinking");

  state.abort = new AbortController();
  let full = "", thinking = "", failed = null;
  try {
    const gen = streamChat(buildMessages(chat), state.abort.signal);
    for await (const tok of gen) {
      if (tok.reasoning) {
        thinking += tok.reasoning;
        thinkEl.classList.remove("hidden");
        thinkEl.innerHTML = `<details><summary>🧠 عم يفكّر…</summary><div dir="auto"></div></details>`;
        thinkEl.querySelector("div").textContent = thinking.slice(-1500);
        scrollBottom();
      }
      if (tok.content) {
        full += tok.content;
        streamEl.innerHTML = md(full);
        detectDir(streamEl, full);
        scrollBottom();
      }
    }
  } catch (e) {
    failed = e;
  }

  if (failed) {
    wrap.remove();
    if (failed.rateLimit) {
      scheduleLimitRetry(failed.rateLimit);
      toast(`الوضع المجاني المشترك مشغول — بكمل تلقائياً بعد ${failed.rateLimit} ثانية`);
    } else if (failed.gemini) {
      pushAssistant(`⚠️ مفتاح Gemini مش شغال (خطأ ${failed.status || ""}). جرّب تمسحه من ⚙️ الإعدادات وترجع للوضع الفوري، أو تتأكد من المفتاح والموديل.`);
      toast("مشكلة بمفتاح Gemini");
    } else if (failed.name === "AbortError") {
      const kept = (full || "").trim();
      if (kept) { const t = extractTags(kept); pushAssistant((t.clean || kept) + "\n\n*⏹ توقّف الرد*"); }
    } else {
      pushAssistant("⚠️ صار خطأ بالاتصال. جرّب مرة تانية بعد شوي.");
    }
    finishSend();
    return;
  }

  // tags: images + wiki
  const { clean, images, wikis } = extractTags(full);
  const m = pushAssistant(clean || full, {});
  if (images.length) {
    (async () => {
      const objs = [];
      for (const p of images.slice(0, 3)) { const v = await verifiedImage(p, (w) => toast(`🎨 الحد المجاني للصور: بستنى ${w} ثانية…`)); if (!v.blocked) objs.push(v); }
      m.images = objs; saveChats(); renderChat();
    })();
  }
  wrap.remove();
  renderChat();

  if (wikis.length) {
    const w = await wikiLookup(wikis[0]);
    if (w) {
      chat.messages.push({ role: "user", content: `[نتيجة ويكيبيديا عن "${w.title}"]: ${w.extract} (المصدر: ${w.url})`, ts: Date.now(), hidden: true });
      // show the lookup as a small assistant note instead of raw user msg
      chat.messages.pop();
      pushAssistant(`🔎 بحثت بويكيبيديا عن *${w.title}*…`);
      await runAssistantFollowup(`معلومات من ويكيبيديا (${w.title}):\n${w.extract}\nالمصدر: ${w.url}\n\nهلأ جاوب المستخدم بشكل طبيعي بناءً على هالمعلومات، واذكر المصدر بشكل خفيف.`);
    }
  }

  maybeExtractMemory(chat);
  finishSend();
}

async function runAssistantFollowup(contextMsg) {
  const chat = activeChat();
  if (!chat) return;
  chat.messages.push({ role: "user", content: contextMsg, ts: Date.now(), hidden: true });
  saveChats();

  const box = $("#messages");
  const wrap = document.createElement("div");
  wrap.className = "msg assistant";
  wrap.innerHTML = `<div class="avatar">ز</div><div class="bubble"><div class="stream"><span class="typing"><i></i><i></i><i></i></span></div></div>`;
  box.appendChild(wrap); scrollBottom();
  const streamEl = wrap.querySelector(".stream");

  let full = "";
  try {
    const msgs = buildMessages(chat);
    const gen = streamChat(msgs, state.abort.signal);
    for await (const tok of gen) {
      if (tok.content) {
        full += tok.content;
        streamEl.innerHTML = md(full);
        detectDir(streamEl, full);
        scrollBottom();
      }
    }
  } catch {}
  wrap.remove();
  if (full) {
    const { clean, images } = extractTags(full);
    const fm = pushAssistant(clean || full, {});
    if (images.length) {
      (async () => {
        const objs = [];
        for (const p of images.slice(0, 3)) { const v = await verifiedImage(p); if (!v.blocked) objs.push(v); }
        fm.images = objs; saveChats(); renderChat();
      })();
    }
  } else {
    pushAssistant("⚠️ ما قدرت أكمّل البحث هلأ (الحد المجاني للوضع الفوري). اسألني مرة تانية بعد دقيقة، أو فعّل مفتاح Gemini من ⚙️ الإعدادات.");
  }
}

async function runVideoAssistant(shots) {
  const m = pushAssistant("🎬 عم جهّز الفيديو…");
  setSendingUI(true);
  try {
    const blob = await generateVideo(shots, (s) => { m.content = "🎬 " + s; renderChat(); });
    m.content = "🎬 جهز الفيديو! شغّله أو نزّله:";
    m.videoShots = shots;
    MEDIA_BLOBS.set(m, blob);
    saveChats();
    renderChat();
    renderSidebar();
    const bub = document.querySelector("#messages .msg:last-child .bubble");
    if (bub) attachVideoTo(bub, blob);
  } catch (e) {
    m.content = "⚠️ ما قدرت أركّب الفيديو هلأ (المتصفح مشغول أو الذاكرة قليلة). جرّب وصف أقصر.";
    saveChats(); renderChat(); renderSidebar();
  }
  finishSend();
}

async function runMusicAssistant(spec) {
  const desc = MUSIC_MOODS[spec.mood].name + (spec.tags && spec.tags.length ? " · " + spec.tags.join("، ") : "");
  const m = pushAssistant("🎵 عم لحّن مقطوعة " + desc + "…");
  setSendingUI(true);
  try {
    const r = await generateMusic(spec, (s) => { m.content = "🎵 " + s; renderChat(); });
    m.music = { mood: spec.mood, bpm: r.bpm, seed: spec.seed };
    MEDIA_BLOBS.set(m, r.blob);
    m.content = `🎵 جاهزة! مقطوعة **${r.moodName}${spec.tags && spec.tags.length ? " · " + spec.tags.join("، ") : ""}** على ${r.bpm} BPM — اسمعها أو نزّلها:`;
    saveChats(); renderChat(); renderSidebar();
  } catch (e) {
    if (e && e.message === "no-offline-audio") m.content = "⚠️ المتصفح ما بيدعم توليد الصوت — جرّب كروم أو سفاري محدّث 🎵";
    else m.content = "⚠️ ما زبط اللحن هالمرة — جرّب نفس الأمر مرة تانية، كل مرة لحن جديد 🎵";
    saveChats(); renderChat(); renderSidebar();
  }
  finishSend();
}

function setSendingUI(on) {
  const b = $("#sendBtn");
  state.sending = on;
  b.disabled = false;
  if (on) { b.textContent = "⏹"; b.title = "أوقف الرد"; b.classList.add("stopping"); }
  else { b.textContent = "➤"; b.title = "إرسال"; b.classList.remove("stopping"); }
}

function finishSend() {
  setSendingUI(false);
  state.abort = null;
  $("#input").focus();
}

/* ---------------- rate limit countdown ---------------- */
let pendingRetry = null;
function scheduleLimitRetry(seconds) {
  const bar = $("#limitBar"), sec = $("#limitSec");
  bar.classList.remove("hidden");
  let left = Math.max(5, seconds);
  sec.textContent = left;
  clearInterval(pendingRetry);
  pendingRetry = setInterval(() => {
    left--;
    sec.textContent = left;
    if (left <= 0) {
      clearInterval(pendingRetry);
      bar.classList.add("hidden");
      runAssistant();
    }
  }, 1000);
}

/* ---------------- agent mode ---------------- */
const AGENT_MAX_STEPS = 12;
let pendingVideoBlob = null;
let pendingVideoShots = null;
let pendingMusic = null;

function agentStepsEl(steps) {
  const det = document.createElement("details");
  det.className = "agent-steps-static";
  const sum = document.createElement("summary");
  sum.textContent = `🤖 خطوات الوكيل (${steps.length})`;
  const inner = document.createElement("div");
  inner.className = "agent-steps";
  for (const s of steps) inner.appendChild(stepRow(s));
  det.append(sum, inner);
  return det;
}

function stepRow(s) {
  const el = document.createElement("div");
  el.className = "agent-step";
  const icon = document.createElement("span");
  icon.className = "s-icon";
  icon.textContent = s.icon;
  const body = document.createElement("div");
  body.className = "s-body";
  const title = document.createElement("div");
  title.className = "s-title";
  title.textContent = s.title;
  title.dir = "auto";
  body.appendChild(title);
  if (s.detail) {
    const d = document.createElement("div");
    d.className = "s-detail";
    d.textContent = s.detail;
    d.dir = "auto";
    body.appendChild(d);
  }
  el.append(icon, body);
  return el;
}

function parseAgentAction(text) {
  let t = (text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  const start = t.indexOf("{");
  if (start === -1) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < t.length; i++) {
    const c = t[i];
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) {
        try {
          const o = JSON.parse(t.slice(start, i + 1));
          if (o && typeof o === "object" && typeof o.type === "string") return o;
        } catch {}
        return null;
      }
    }
  }
  return null;
}

async function execAgentTool(act, images) {
  const input = String(act.input == null ? "" : act.input).trim();
  switch (act.tool) {
    case "wiki": {
      const w = await wikiLookup(input);
      if (w) return { icon: "🔎", title: `بحث ويكيبيديا: ${input}`, detail: w.extract.slice(0, 220) + "…", feedback: `${w.title}: ${w.extract}\nالمصدر: ${w.url || ""}` };
      return { icon: "🔎", title: `بحث ويكيبيديا: ${input}`, detail: "ما لقى نتيجة", feedback: "لا توجد نتيجة لهذا البحث. جرّب صياغة ثانية أو أكمل من معرفتك." };
    }
    case "image": {
      if (!input) return { icon: "🎨", title: "توليد صورة", detail: "وصف فاضي", feedback: "الوصف فارغ، أرسل وصفاً مفصلاً." };
      images.push({ prompt: input, seed: Math.floor(Math.random() * 1e6) });
      return { icon: "🎨", title: "توليد صورة", detail: input.slice(0, 140), feedback: "تم توليد الصورة وستُعرض تلقائياً مع ردك النهائي. لا تضمّن أي رابط صورة في final." };
    }
    case "remember": {
      if (input && !state.memory.includes(input)) {
        state.memory.push(input);
        state.memory = state.memory.slice(-20);
        saveMemory(); renderSidebar();
      }
      return { icon: "🧠", title: "حفظ بالذاكرة", detail: input.slice(0, 140), feedback: "تم الحفظ بالذاكرة." };
    }
    case "calculate": {
      const expr = input.replace(/،/g, ",").replace(/\^/g, "**");
      if (expr && /^[0-9+\-*/().\s%*,]+$/.test(expr)) {
        try {
          const v = Function(`"use strict";return (${expr})`)();
          if (typeof v === "number" && isFinite(v)) return { icon: "🧮", title: "حساب", detail: `${input} = ${v}`, feedback: String(v) };
        } catch {}
      }
      return { icon: "🧮", title: "حساب", detail: "تعبير غير صالح", feedback: "تعذّر الحساب، تأكد من التعبير." };
    }
    case "note": {
      if (!input) return { icon: "\u{1F4DD}", title: "ملاحظة", detail: "فاضية", feedback: "لم يُحدد نص الملاحظة." };
      saveNote(input);
      return { icon: "\u{1F4DD}", title: "حفظ ملاحظة", detail: input.slice(0, 140), feedback: "تم حفظ الملاحظة في قائمة ملاحظات المستخدم." };
    }
    case "time": {
      const now = new Date();
      let s;
      try { s = now.toLocaleString("ar-u-nu-latn", { dateStyle: "full", timeStyle: "short" }); } catch { s = now.toString(); }
      return { icon: "🕐", title: "الوقت والتاريخ", detail: s, feedback: `${s} (ISO: ${now.toISOString()})` };
    }
    case "weather": {
      if (!input) return { icon: "🌤️", title: "الطقس", detail: "ما انعطى اسم مدينة", feedback: "لم يُحدد اسم المدينة." };
      const r = await weatherLookup(input);
      if (!r) return { icon: "🌤️", title: `الطقس: ${input}`, detail: "ما لقى المدينة", feedback: "تعذّر إيجاد الطقس لهذه المدينة. جرّب اسم مدينة أشهر أو بالإنجليزي." };
      const c = r.w.current, d = r.w.daily;
      const desc = WMO[c.weather_code] || `رمز طقس ${c.weather_code}`;
      const place = `${r.loc.name}${r.loc.country ? "، " + r.loc.country : ""}`;
      const days = (d.time || []).map((t, i) => `${t}: ${WMO[d.weather_code ? d.weather_code[i] : -1] || ""} العظمى ${Math.round(d.temperature_2m_max[i])}° / الصغرى ${Math.round(d.temperature_2m_min[i])}° / احتمال مطر ${d.precipitation_probability_max ? d.precipitation_probability_max[i] : 0}%`).join("\n");
      const now = `الطقس هلأ في ${place}: ${desc}، الحرارة ${Math.round(c.temperature_2m)}° (محسوسة ${Math.round(c.apparent_temperature)}°)، رطوبة ${c.relative_humidity_2m}%، رياح ${Math.round(c.wind_speed_10m)} كم/س`;
      return { icon: "🌤️", title: `الطقس: ${place}`, detail: now, feedback: `${now}\n\nتوقعات 3 أيام:\n${days}` };
    }
    case "web": {
      if (!input) return { icon: "🌐", title: "قراءة صفحة", detail: "ما انعطى رابط", feedback: "لم يُحدد رابط." };
      const r = await webRead(input);
      if (!r) return { icon: "🌐", title: `قراءة: ${input}`, detail: "ما قدر يفتح الرابط", feedback: "تعذّرت قراءة هذا الرابط (محجوب أو غير متاح). أكمل من معرفتك أو اطلب من المستخدم لصق النص." };
      return { icon: "🌐", title: `قراءة: ${r.url}`.slice(0, 120), detail: r.text.slice(0, 160) + "…", feedback: `محتوى الصفحة (${r.url}):\n${r.text}` };
    }
    case "remind": {
      const m = /^\s*(\d+)\s*[|\-،,]\s*(.+)$/.exec(input);
      if (!m) return { icon: "⏰", title: "تذكير", detail: "صيغة غير مفهومة", feedback: "صيغة التذكير غير صحيحة. استخدم: الدقائق | النص — مثال: 10 | راجع الواجب" };
      const mins = parseInt(m[1], 10);
      setReminder(mins, m[2].trim());
      return { icon: "⏰", title: `تذكير بعد ${mins} دقيقة`, detail: m[2].trim().slice(0, 140), feedback: `تم ضبط التذكير بعد ${mins} دقيقة. سيصل داخل التطبيق (وإشعار متصفح إذا مسموح) حتى لو غيّر المحادثة. ملاحظة: التذكير يعمل ما دام التطبيق مفتوحاً أو عند فتحه لاحقاً.` };
    }
    case "video": {
      const shots = input.split("||").map((s) => s.trim()).filter(Boolean);
      if (!shots.length) return { icon: "🎬", title: "توليد فيديو", detail: "ما انعطى وصف", feedback: "أرسل وصف اللقطات بالإنجليزي مفصولة بـ ||" };
      try {
        const blob = await generateVideo(shots, () => {});
        pendingVideoBlob = blob;
        pendingVideoShots = shots;
        return { icon: "🎬", title: "توليد فيديو", detail: shots.slice(0, 2).join(" | ").slice(0, 140), feedback: "تم توليد الفيديو وسيُعرض مع ردك النهائي. لا تضمّن أي رابط فيديو في final." };
      } catch (e) {
        return { icon: "🎬", title: "توليد فيديو", detail: "فشل التوليد", feedback: "تعذّر توليد الفيديو (ذاكرة المتصفح). اعتذر للمستخدم واقترح وصفاً أقصر، وأكمل final بدون فيديو." };
      }
    }
    case "music": {
      const spec = parseMusicPrompt(input || "");
      try {
        const r = await generateMusic(spec, () => {});
        pendingMusic = { blob: r.blob, spec: { mood: spec.mood, bpm: r.bpm, seed: spec.seed }, moodName: r.moodName };
        return { icon: "🎵", title: "تلحين موسيقى", detail: `${r.moodName} · ${r.bpm} BPM`, feedback: "تم تلحين مقطوعة موسيقية وستُعرض مع ردك النهائي. لا تضمّن أي رابط صوت في final." };
      } catch (e) {
        return { icon: "🎵", title: "تلحين موسيقى", detail: "فشل التلحين", feedback: "تعذّر توليد الموسيقى بهذا المتصفح. اعتذر للمستخدم وأكمل final بدون موسيقى." };
      }
    }
    case "run": {
      if (!input) return { icon: "▶️", title: "تشغيل كود", detail: "ما انعطى كود", feedback: "لم يُرسل كود للتشغيل." };
      const logs = [];
      const fakeConsole = { log: (...a) => logs.push(a.map((x) => { try { return typeof x === "string" ? x : JSON.stringify(x); } catch { return String(x); } }).join(" ")), error: (...a) => logs.push("خطأ: " + a.join(" ")), warn: (...a) => logs.push("تحذير: " + a.join(" ")), info: (...a) => logs.push(a.join(" ")) };
      try {
        const fn = new Function("console", `"use strict";\n${input}`);
        const ret = fn(fakeConsole);
        if (ret !== undefined) logs.push("⇐ " + (() => { try { return JSON.stringify(ret); } catch { return String(ret); } })());
        const out = logs.join("\n") || "(بلا مخرجات)";
        return { icon: "▶️", title: "تشغيل كود جافاسكريبت", detail: out.slice(0, 160), feedback: `مخرجات الكود:\n${out.slice(0, 2000)}` };
      } catch (e) {
        return { icon: "▶️", title: "تشغيل كود جافاسكريبت", detail: "خطأ: " + e.message, feedback: `خطأ بالتشغيل: ${e.message}\nمخرجات قبل الخطأ:\n${logs.join("\n").slice(0, 1000)}` };
      }
    }
    case "currency": {
      const m = /^\s*([\d.,]+)\s*([A-Za-z]{3})\s*(?:to|\-?>|ب)?\s*([A-Za-z]{3})\s*$/.exec(input);
      if (!m) return { icon: "💱", title: "تحويل عملة", detail: "صيغة غير مفهومة", feedback: "الصيغة: المبلغ FROM TO — مثال: 100 USD CAD" };
      try {
        const amount = parseFloat(m[1].replace(/,/g, ""));
        const from = m[2].toUpperCase(), to = m[3].toUpperCase();
        const j = await fetch(`https://api.frankfurter.app/latest?amount=${amount}&from=${from}&to=${to}`).then((r) => r.json());
        if (j && j.rates && j.rates[to] != null) {
          const res = `${amount} ${from} = ${j.rates[to]} ${to}`;
          return { icon: "💱", title: "تحويل عملة", detail: res, feedback: `${res} (سعر البنك المركزي الأوروبي بتاريخ ${j.date})` };
        }
        return { icon: "💱", title: "تحويل عملة", detail: "عملة غير معروفة", feedback: "تعذّر التحويل — تأكد من رموز العملات (مثل USD, CAD, EUR, SAR, AED, JOD)." };
      } catch { return { icon: "💱", title: "تحويل عملة", detail: "خطأ اتصال", feedback: "تعذّر جلب سعر الصرف حالياً." }; }
    }
    case "translate": {
      const m = /^\s*([A-Za-z]{2})\s*[|\-،,]\s*([\s\S]+)$/.exec(input);
      if (!m) return { icon: "🌍", title: "ترجمة", detail: "صيغة غير مفهومة", feedback: "الصيغة: لغة-الهدف | النص — مثال: en | شو أخبارك" };
      try {
        const j = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${m[1].toLowerCase()}&dt=t&q=${encodeURIComponent(m[2].slice(0, 1500))}`).then((r) => r.json());
        const out = j && j[0] ? j[0].map((s) => s[0]).join("") : "";
        if (out) return { icon: "🌍", title: `ترجمة إلى ${m[1]}`, detail: out.slice(0, 160), feedback: `الترجمة: ${out}` };
      } catch {}
      return { icon: "🌍", title: "ترجمة", detail: "فشلت", feedback: "تعذّرت الترجمة حالياً — ترجم من معرفتك إن أمكن." };
    }
    default:
      return { icon: "🛠️", title: `أداة غير معروفة: ${act.tool || "؟"}`, detail: "", feedback: "هذه الأداة غير متوفرة. استخدم فقط: wiki, image, remember, calculate, time, weather, web, remind, run, currency, translate, video, music, note — أو أرسل final." };
  }
}

function waitWithCountdown(seconds, statusEl) {
  return new Promise((resolve) => {
    let left = Math.max(5, seconds);
    const bar = $("#limitBar"), sec = $("#limitSec");
    bar.classList.remove("hidden");
    sec.textContent = left;
    const h = setInterval(() => {
      left--;
      sec.textContent = left;
      if (statusEl) statusEl.textContent = `استراحة الوضع المجاني — بكمل بعد ${left} ثانية…`;
      if (left <= 0) { clearInterval(h); bar.classList.add("hidden"); resolve(); }
    }, 1000);
  });
}

async function runAgent() {
  const chat = activeChat();
  if (!chat) return;
  setSendingUI(true);
  state.abort = new AbortController();

  const box = $("#messages");
  const wrap = document.createElement("div");
  wrap.className = "msg assistant";
  wrap.innerHTML = `<div class="avatar">ز</div><div class="bubble"><div class="agent-head">🤖 وضع الوكيل — <span class="agent-status">عم يخطّط…</span></div><div class="agent-steps"></div></div>`;
  box.appendChild(wrap); scrollBottom();
  const stepsElLive = wrap.querySelector(".agent-steps");
  const statusEl = wrap.querySelector(".agent-status");

  const steps = [];
  const images = [];
  const mem = state.memory.length ? state.memory.map((m, i) => `${i + 1}. ${m}`).join("\n") : "(nothing yet)";
  const sys = AGENT_SYSTEM_PROMPT.replace("{MEMORY}", mem) + (chat.persona ? "\n\nPERSONA FOR THIS CHAT (apply it to the tone of your final answer, keep the JSON protocol): " + chat.persona : "");
  const history = chat.messages.slice(-10).filter((m) => !m.hidden).map((m) => ({ role: m.role, content: m.content }));
  const convo = [{ role: "system", content: sys }, ...history];

  let finalText = null, failed = null, nudges = 0;
  for (let n = 0; n < AGENT_MAX_STEPS && finalText === null && !failed; n++) {
    let out = "";
    try {
      const gen = streamChat(convo, state.abort.signal, true);
      for await (const tok of gen) if (tok.content) out += tok.content;
    } catch (e) {
      if (e.rateLimit) {
        await waitWithCountdown(e.rateLimit, statusEl);
        n--; // retry the same step after the cooldown
        continue;
      }
      failed = e;
      break;
    }
    const act = parseAgentAction(out);
    if (!act) {
      if (nudges < 2) {
        nudges++;
        convo.push({ role: "assistant", content: out });
        convo.push({ role: "user", content: "ردّك ما كان JSON. لازم كل رد يكون كائن JSON واحد فقط حسب البروتوكول (plan أو tool أو note أو final)، بلا أي نص قبله أو بعده. أعد الرد هلأ بصيغة JSON." });
        continue;
      }
      finalText = out; break; // gave up on the protocol — show what we got
    }
    convo.push({ role: "assistant", content: out });
    if (act.type === "plan") {
      const items = Array.isArray(act.steps) ? act.steps.slice(0, 8) : [];
      const rec = { icon: "🗺️", title: "الخطة", detail: items.map((s, i) => `${i + 1}. ${s}`).join("\n") };
      steps.push(rec); stepsElLive.appendChild(stepRow(rec));
      statusEl.textContent = "عم ينفّذ الخطة…";
      convo.push({ role: "user", content: "خطة ممتازة. نفّذ هلأ خطوة واحدة (أداة أو note أو final)." });
    } else if (act.type === "note") {
      const rec = { icon: "💬", title: String(act.content || "").slice(0, 140) };
      steps.push(rec); stepsElLive.appendChild(stepRow(rec));
      convo.push({ role: "user", content: "كمل تنفيذ الخطة." });
    } else if (act.type === "tool") {
      statusEl.textContent = `عم يستخدم أداة ${act.tool || ""}…`;
      const res = await execAgentTool(act, images);
      steps.push(res); stepsElLive.appendChild(stepRow(res));
      statusEl.textContent = "عم يفكّر…";
      convo.push({ role: "user", content: `نتيجة الأداة ${act.tool}:\n${res.feedback}\n\nكمل الخطة (أداة تانية) أو اعرض النتيجة النهائية (final) إذا خلصت.` });
    } else if (act.type === "final") {
      if (steps.length === 0 && nudges < 2) {
        nudges++;
        convo.push({ role: "user", content: "لسا ما عملت شي. ابدأ بخطة plan، ونفّذ بالأدوات المناسبة قبل الرد النهائي: remember لحفظ معلومة بالذاكرة، time لمعرفة تاريخ ووقت اليوم (ممنوع تخمن التاريخ)، wiki للمعلومات." });
        continue;
      }
      finalText = String(act.content || "");
    } else {
      finalText = out;
    }
    scrollBottom();
  }

  wrap.remove();
  if (pendingVideoBlob) {
    const bubs = document.querySelectorAll("#messages .msg.assistant .bubble");
    var agentVideoBlob = pendingVideoBlob;
    var agentVideoShots = pendingVideoShots;
    pendingVideoBlob = null;
    pendingVideoShots = null;
    var agentMusic = pendingMusic;
    pendingMusic = null;
  }
  if (failed) {
    if (failed.gemini) {
      pushAssistant(`⚠️ مفتاح Gemini مش شغال (خطأ ${failed.status || ""}). جرّب تمسحه من ⚙️ الإعدادات وترجع للوضع الفوري.`, { agentSteps: steps });
    } else if (failed.name !== "AbortError") {
      pushAssistant("⚠️ وضع الوكيل انقطع بخطأ اتصال. جرّب مرة تانية بعد شوي.", { agentSteps: steps });
    }
  } else if (finalText !== null) {
    const { clean, images: tagImgs } = extractTags(finalText);
    const promptsAll = [...images.map((x) => x.prompt), ...tagImgs];
    const mA = pushAssistant(clean || finalText, { agentSteps: steps, ...(typeof agentVideoShots !== "undefined" && agentVideoShots ? { videoShots: agentVideoShots } : {}), ...(typeof agentMusic !== "undefined" && agentMusic ? { music: agentMusic.spec } : {}) });
    if (typeof agentMusic !== "undefined" && agentMusic) MEDIA_BLOBS.set(mA, agentMusic.blob);
    if (promptsAll.length) {
      (async () => {
        const objs = [];
        for (const p of promptsAll.slice(0, 3)) { const v = await verifiedImage(p, (w) => toast(`🎨 الحد المجاني للصور: بستنى ${w} ثانية…`)); if (!v.blocked) objs.push(v); }
        mA.images = objs; saveChats(); renderChat();
      })();
    }
    if (typeof agentVideoBlob !== "undefined" && agentVideoBlob) {
      const bubs = document.querySelectorAll("#messages .msg.assistant .bubble");
      const bub = bubs[bubs.length - 1];
      if (bub) attachVideoTo(bub, agentVideoBlob);
    }
  } else {
    pushAssistant("وصلت لحدّ الخطوات الأقصى قبل ما أخلص 😅 هيك عم يصير بالمهام الطويلة بالوضع المجاني — قولي «كمل» وبتابع من هون.", { agentSteps: steps });
  }
  maybeExtractMemory(chat);
  finishSend();
}

/* ---------------- voice ---------------- */
let recog = null;
function toggleMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast("المتصفح ما بيدعم الإدخال الصوتي — جرّب Chrome"); return; }
  if (recog) { recog.stop(); recog = null; $("#micBtn").style.color = ""; return; }
  recog = new SR();
  recog.lang = state.settings.micLang || "ar-SA";
  recog.interimResults = true;
  recog.onresult = (e) => {
    const t = [...e.results].map((r) => r[0].transcript).join("");
    $("#input").value = t;
    autosize();
  };
  recog.onend = () => { recog = null; $("#micBtn").style.color = ""; };
  recog.onerror = () => { recog = null; $("#micBtn").style.color = ""; };
  $("#micBtn").style.color = "#ff6b6b";
  recog.start();
  toast("🎙️ عم سمعك… احكي");
}

function speakText(text) {
  const u = new SpeechSynthesisUtterance(text.replace(/[#*`\[\]]/g, " ").slice(0, 800));
  u.lang = hasArabic(text) ? "ar-SA" : "en-US";
  u.rate = Number(state.settings.ttsRate) || 1;
  if (state.settings.ttsVoice) {
    const v = speechSynthesis.getVoices().find((x) => x.name === state.settings.ttsVoice);
    if (v) { u.voice = v; u.lang = v.lang; }
  }
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

/* ---------------- share chat (standalone HTML page) ---------------- */
function shareChat() {
  const chat = activeChat();
  if (!chat || !chat.messages.length) { toast("مافي محادثة للمشاركة"); return; }
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const rows = chat.messages
    .filter((m) => !m.hidden && (m.content || (m.images && m.images.length)))
    .map((m) => {
      const who = m.role === "user" ? "أنت" : "زكي";
      const imgs = (m.images || []).map((p) => `<img loading="lazy" src="${IMAGE_URL(p.prompt, p.seed)}" style="max-width:100%;border-radius:12px;margin-top:8px">`).join("");
      const body = esc(m.content || "").replace(/\n/g, "<br>");
      return `<div class="m ${m.role}"><div class="who">${who}</div><div class="bub">${body}${imgs}</div></div>`;
    }).join("\n");
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(chat.title)} — زكي</title><style>
body{font-family:Tahoma,Arial,sans-serif;background:#0f1220;color:#eef1f8;max-width:760px;margin:0 auto;padding:20px}
h1{font-size:20px}.m{margin:14px 0}.who{font-size:12px;color:#9aa3b2;margin-bottom:4px}
.bub{background:#1a1f33;border:1px solid #2a3050;border-radius:14px;padding:10px 14px;line-height:1.7}
.m.user .bub{background:#27355e}footer{margin-top:30px;font-size:12px;color:#9aa3b2;text-align:center}
</style></head><body><h1>💬 ${esc(chat.title)}</h1>${rows}<footer>وُلّدت هاي المحادثة بزكي ZAKI — مساعد ذكي مجاني ١٠٠٪ · tyvorex.github.io/zaki-ai</footer></body></html>`;
  const blob = new Blob([html], { type: "text/html" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `zaki-chat-${chat.id}.html`;
  a.click();
  toast("نزّلت المحادثة كصفحة 🔗");
}

/* ---------------- copy whole chat ---------------- */
function copyChat() {
  const chat = activeChat();
  if (!chat || !chat.messages.length) { toast("مافي محادثة"); return; }
  const body = chat.messages.filter((m) => !m.hidden && m.content).map((m) => `${m.role === "user" ? "أنت" : "زكي"}: ${m.content}`).join("\n\n");
  navigator.clipboard.writeText(`${chat.title}

${body}`).then(() => toast("اتنسخت كل المحادثة ✅")).catch(() => toast("ما قدرت أنسخ 📋"));
}

/* ---------------- export ---------------- */
function exportChat() {
  const chat = activeChat();
  if (!chat) { toast("مافي محادثة"); return; }
  const iso = (t) => { try { return new Date(t).toISOString(); } catch { return ""; } };
  const fm = ["---", `title: ${(chat.title || "محادثة").replace(/"/g, "'")}`, `exported: ${iso(Date.now())}`, `messages: ${chat.messages.length}`, "---", ""].join("\n");
  const body = chat.messages.map((m) => {
    const t = m.ts ? iso(m.ts).slice(0, 16).replace("T", " ") + " UTC" : "";
    return `## ${m.role === "user" ? "أنت" : "زكي"}${t ? ` · ${t}` : ""}\n\n${m.content}\n`;
  }).join("\n");
  const blob = new Blob([`# ${chat.title}\n\n${fm}\n${body}`], { type: "text/markdown" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `zaki-${chat.id}.md`;
  a.click();
}

function exportChatHtml() {
  const chat = activeChat();
  if (!chat) { toast("مافي محادثة"); return; }
  const esc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const fmtT = (t) => { try { return new Date(t).toLocaleString("ar"); } catch { return ""; } };
  const rows = chat.messages.filter((m) => !m.hidden).map((m) => {
    const who = m.role === "user" ? "أنت" : "زكي";
    const media = [
      m.images && m.images.length ? `🖼️ ${m.images.length} صورة — تُعرض داخل التطبيق` : "",
      m.music ? "🎵 مقطوعة موسيقية — تُسمع داخل التطبيق" : "",
      m.voice ? "🎤 رسالة صوتية — تُسمع داخل التطبيق" : "",
      m.videoShots && m.videoShots.length ? "🎬 فيديو — يُعرض داخل التطبيق" : "",
    ].filter(Boolean).map((x) => `<div class="media">${esc(x)}</div>`).join("");
    const body = esc(m.content || "").replace(/\n/g, "<br>");
    return `<div class="msg ${m.role === "user" ? "me" : "bot"}"><div class="who">${who} · <span class="t">${esc(fmtT(m.ts))}</span></div><div class="bubble">${body}${media}</div></div>`;
  }).join("\n");
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(chat.title)} — زكي</title><style>body{font-family:'Segoe UI',Tahoma,Arial,sans-serif;background:#0f1115;color:#e8eaf0;max-width:760px;margin:0 auto;padding:24px}h1{font-size:22px}.meta{color:#8a8f9c;font-size:13px;margin-bottom:20px}.msg{margin:14px 0}.who{font-size:12px;color:#9aa0ae;margin-bottom:4px}.t{opacity:.7}.bubble{background:#1a1d26;border:1px solid #262a36;border-radius:14px;padding:10px 14px;line-height:1.9}.me .bubble{background:#14301f;border-color:#1f4630}.media{margin-top:8px;font-size:12px;color:#8fd3ff}</style></head><body><h1>🤖 ${esc(chat.title)}</h1><div class="meta">محادثة من تطبيق زكي · ${chat.messages.length} رسالة · صُدّرت ${esc(fmtT(Date.now()))}</div>${rows}</body></html>`;
  const blob = new Blob([html], { type: "text/html" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `zaki-${chat.id}.html`;
  a.click();
  toast("انزّلت المحادثة كصفحة ويب ⬇");
}

function exportBackup() {
  const data = { app: "zaki-backup", version: 1, ts: Date.now(), chats: state.chats, notes: state.notes, memory: state.memory };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `zaki-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  toast("انزّلت النسخة الاحتياطية ⬇");
}

function importBackup(file) {
  const r = new FileReader();
  r.onload = () => {
    try {
      const data = JSON.parse(r.result);
      if (!data || data.app !== "zaki-backup" || !Array.isArray(data.chats)) throw new Error("bad");
      state.chats = data.chats;
      state.notes = Array.isArray(data.notes) ? data.notes : [];
      state.memory = Array.isArray(data.memory) ? data.memory : [];
      state.activeId = null;
      saveChats(); saveNotes(); saveMemory();
      renderSidebar(); renderChat();
      toast("اتستعادت النسخة الاحتياطية ✅");
    } catch { toast("الملف مو نسخة زكي صالحة ⚠️"); }
  };
  r.readAsText(file);
}

/* ---------------- notes ---------------- */
const QUOTES = [
  "النجاح مو نهازية، هو عادة يومية صغيرة بتكبر 🌱",
  "اللي بيجرّب ما بيفشل، بس اللي ما بيجرّب ما بيوصل 💪",
  "خفف حملك: خطوة اليوم أهم من خطة السنة كلها 👣",
  "العقل مثل المظلة: ما بينفع إلا مفتوح ☂️",
  "ما في متأخر بالتعلم، في بس لم يبدأ بعد 📚",
  "القهوة بتخلص، بس الإنجاز بيفضل ☕",
  "لا تقارن بدايتك بمنتصف حدا تاني 🚀",
  "أحسن وقت تبدأ فيه كان مبارح. تاني أحسن وقت: هلأ ⏰",
  "التركيز مو أنك تحكي نعم لكل شي، أنك تحكي لا لأغلبه 🎯",
  "ريح لما تعب، بس لا توقف 🌊"
];

const AR_WORDS = [
  ["سَكِينة", "طمأنينة وهدوء بالنفس", "بعد المطر حلّت سكينة عالبيت"],
  ["غَفْوة", "نومة خفيفة وقصيرة", "أخذ غفوة بعد الغدا بيرجعلك نشاطك"],
  ["فَضْفَضة", "الحكي اللي بيريّح القلب", "جلست مع رفيقي وسولفنا فضفضة طويلة"],
  ["تَوَدُّد", "تقارب بالمحبة من الطرفين", "الكلمة الطيبة باب للتودد"],
  ["إباء", "رفض الذل والانكسار", "جبل إباء ما ينحط له سعر"],
  ["رَبْتة", "لمسة حنان عالكتف أو الراس", "ربتة أم بتمحي تعب يوم كامل"],
  ["شَغَف", "حب قوي لشي بيعيشك", "من لقى شغفه لقى نفسه"],
  ["سَماحة", "سهولة وطيبة بالتعامل", "سماحة الوجه قبل سماحة الكلام"],
  ["نَأْمة", "صوت خفيف مثل دبيب النمل", "ما حدا سمع لنأمة ليلها سر"],
  ["جَلَد", "قوة تحمل الصعاب", "الجلد نص الصبر"],
  ["هِمّة", "عزيمة عالية ما توقف", "الهمم مثل الجبال تتعب القافلة"],
  ["دَلال", "لطف بالتعامل بقرب", "دلال البنت عأبوها أحلى شي"],
  ["سَداد", "إصابة الصواب بالقول والفعل", "رأيك فيه سداد يا زكي"],
  ["طُمَأْنِينة", "سكون القلب بعد خوف", "سمعت صوتها فرجعت لقلبي الطمأنينة"],
  ["وَفاء", "الوقوف مع الناس بالمواقف", "الوفاء شيمة الكبار"],
  ["غَبْطة", "فرحة هادية طويلة", "عاش بغبطة العمر مع أهله"],
  ["سَلِيل", "الولد والذرية", "هو سليل بيت كرام"],
  ["بَهْجة", "فرح ظاهر يضوي المحل", "بهجة العيد بالأطفال"],
  ["حَنِين", "اشتياق لزمن أو حد غاب", "حنيني لبيت جدتي ما يخلص"],
  ["أُنْس", "ألفة وقرب بعد غربة", "بالصحبة الطيبة أنس"],
  ["رِفْق", "لطف وليين بالمعاملة", "الرفق ما ينقص من شي إلا زاده"],
  ["سَدِيد", "قوي متين", "رأي سديد وقلب حديد"],
  ["زَهْو", "فرح كبير بنجاح", "فرحت زهو لما شفت شهادته"],
  ["عَزِيمة", "إصرار ما يلين", "عزيمة الشباب تبني المستحيل"],
  ["مَوَدَّة", "محبة بين الناس", "بينهم مودة سنين"],
  ["صَفاء", "نقاء القلب والجو", "صفاء النية أغلى كنز"],
  ["بَرَكة", "خير يزيد ويدوم", "البركة بالوقت قبل المال"],
  ["وَسَامة", "جمال الخَلق والخُلق", "وسامته بأخلاقه قبل شكله"],
  ["نَدى", "قطرات مطر خفيف عالصبح", "شميت ريحة الندى من الشباك"],
  ["إِبْداع", "خلق شي جديد وجميل", "إبداعه ما إله حد"],
];

const HELP_TEXT = `**أوامر زكي الجاهزة:**
- \`/imagine وصف\` — رسم صورة 🎨
- \`/video وصف\` — توليد فيديو قصير 🎬
- /music حزين بالعود 90 — لحّن أي وصف بتحكيه: جو (فرحان، حزين، هادي، حماسي، لوفاي، شرقي…)، آلات (عود، بيانو، كمان، ناي)، سرعة، وطاقة 🎵
- /sing فرحان يا ليل يا عين — بيغنّيلك كلماتك على لحن 🎤🎵 (الجو والسرعة متل /music)
- /translate en النص — ترجمة فورية لأي لغة 🌐 (بلا لغة محددة: عربي↔إنجليزي تلقائي)
- /mood مطر — أجواء صوتية ٣٠ ثانية: مطر 🌧 بحر 🌊 غابة 🌲 مقهى ☕ (وبلا كلمة بتطلعلك مفاجأة)
- \`/note نص\` — حفظ ملاحظة 📝
- \`/notes\` — فتح الملاحظات
- \`/export\` — تنزيل المحادثة Markdown · \`/export html\` — صفحة ويب مرتبة\n- بالبحث داخل المحادثة: has:صورة / has:موسيقى / has:صوت / has:رابط / من:أنا / من:زكي
- \`/clear\` — مسح رسايل المحادثة الحالية
- \`/summary\` — تلخيص المحادثة الحالية 🗒️
- \`/poll سؤال | خيار1 | خيار2\` — استطلاع تصويت 📊 (زر 🔒 أنهِ التصويت بيعلن الرابح)
- /focus 25 5 4 — بومودورو: دقايق تركيز + دقايق بريك + عدد الجلسات 🍅 (/focus stop يوقف)
- /calc 18% من 240 — حاسبة فورية بتفهم عربي ونِسَب 🧮
- /later 10 النص — جدولة رسالة تتبعت بعد كم دقيقة 🕐\n- /goal 20 — هدف يومي لعدد رسائلك مع شريط تقدم بالإحصائيات 🎯\n- /persona مدرّس صبور — شخصية مخصصة لهالمحادثة فقط (/persona off للإلغاء) 🎭\n- /dice 20 نرد · /coin عملة · /pick بيتزا, برغر — اختيار عشوائي 🎲\n- /pass 20 — كلمة سر عشوائية قوية 🔐 · /days 2027-03-25 — كم يوم باقي أو مضى 📅\n- /reminders — قائمة تذكيراتك القادمة ⏰ · /print — طباعة المحادثة أو حفظها PDF 🖨️
- /word أو /كلمة — كلمة اليوم مع معناها ومثال 📖
- \`/dice\` نرد 🎲 · \`/coin\` قرعة 🪙 · \`/quote\` اقتباس 💬

.وكل صورة مولّدة تحتها أزرار: نسخة تانية، وبستايل أنمي 🎭 واقعي 📷 زيتي 🖼 — وتحت كل مقطوعة موسيقية أزرار تعيدها بأجواء تانية 🎵. الردود الطويلة بتنطوي لحالها مع زر "اقرأ المزيد"، ومسودتك بتنحفظ لكل محادثة إذا طلعت قبل ما ترسل ✍️. ودبل كلك على أي رسالة تفتح قائمة التفاعلات ❤️👍😂🔥 — و📁 على أي محادثة بالقائمة يحطها بمجلد. وأمر /remind 10 أي شي يضبط تذكير بالدقايق. اختصارات: Ctrl+K بحث بالرسائل، Alt+N محادثة جديدة — اضغط ؟ بأي وقت لقائمة الاختصارات ⌨️
- \`/reset\` — مسح ذاكرة زكي
- \`/help\` — هاي القائمة

وكمان من الأزرار: 📌 ثبّت أي رسالة، ✏️ عدّل رسالتك، 🔗 شارك المحادثة كصفحة، 📄 انسخها كلها، ودبل كلك على اسم المحادثة بالقائمة لإعادة تسميتها.

وبوضع 🤖 الوكيل بيستخدم أدوات لحاله: طقس، ويب، ويكيبيديا، ترجمة، عملات، تذكيرات، تشغيل كود، حاسبة، صور وفيديو.`;

function saveNote(text) {
  state.notes.unshift({ id: uid(), text, ts: Date.now() });
  if (state.notes.length > 100) state.notes.length = 100;
  saveNotes(); renderSidebar();
}

function renderNotes() {
  const ul = $("#notesList");
  if (!ul) return;
  ul.innerHTML = "";
  if (!state.notes.length) {
    ul.innerHTML = `<li class="empty-mem">مافي ملاحظات بعد — اكتب /note وبعدها أي ملاحظة 📝</li>`;
    return;
  }
  state.notes.forEach((n, i) => {
    const li = document.createElement("li");
    const span = document.createElement("span");
    let dstr = "";
    try { dstr = new Date(n.ts).toLocaleDateString("ar", { day: "numeric", month: "short" }); } catch {}
    span.textContent = dstr ? `${n.text} — ${dstr}` : n.text;
    const del = document.createElement("button");
    del.textContent = "🗑";
    del.onclick = () => { state.notes.splice(i, 1); saveNotes(); renderNotes(); renderSidebar(); };
    li.append(span, del);
    ul.appendChild(li);
  });
}

function renderReminders() {
  const ul = $("#remindersList");
  if (!ul) return;
  ul.innerHTML = "";
  const list = [...state.reminders].sort((a, b) => a.at - b.at);
  if (!list.length) {
    ul.innerHTML = `<li class="empty-mem">مافي تذكيرات قادمة — أضف واحد فوق، أو قل لزكي: ذكّرني بعد ١٠ دقايق…</li>`;
    return;
  }
  const now = Date.now();
  for (const r of list) {
    const li = document.createElement("li");
    const span = document.createElement("span");
    const mins = Math.max(0, Math.round((r.at - now) / 60000));
    let when = "";
    try { when = new Date(r.at).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" }); } catch {}
    span.textContent = mins > 0 ? `${r.text} — بعد ${mins} دقيقة (${when})` : `${r.text} — هلأ (${when})`;
    const del = document.createElement("button");
    del.textContent = "🗑";
    del.title = "إلغاء التذكير";
    del.onclick = () => { state.reminders = state.reminders.filter((x) => x.id !== r.id); saveReminders(); renderReminders(); renderSidebar(); toast("انلغى التذكير"); };
    li.append(span, del);
    ul.appendChild(li);
  }
}

function dayStreak() {
  const days = new Set();
  for (const c of state.chats) for (const m of c.messages) {
    if (!m.ts) continue;
    try { days.add(new Date(m.ts).toDateString()); } catch {}
  }
  let streak = 0;
  const d = new Date();
  if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1);
  while (days.has(d.toDateString())) { streak++; d.setDate(d.getDate() - 1); }
  return streak;
}

function todayMsgCount() {
  const k = dayKey(Date.now());
  let n = 0;
  for (const c of state.chats) for (const m of c.messages) if (m.role === "user" && m.ts && dayKey(m.ts) === k) n++;
  return n;
}

function renderStats() {
  const el = $("#statsBody");
  if (!el) return;
  const rows = [
    ["💬", "محادثة", state.chats.length],
    ["✉️", "رسالة", state.chats.reduce((a, c) => a + c.messages.filter((m) => !m.hidden).length, 0)],
    ["🎨", "صورة مولّدة", state.chats.reduce((a, c) => a + c.messages.reduce((x, m) => x + ((m.images && m.images.length) || 0), 0), 0)],
    ["🎬", "فيديو", state.chats.reduce((a, c) => a + c.messages.filter((m) => m.videoShots).length, 0)],
    ["🎵", "مقطوعة", state.chats.reduce((a, c) => a + c.messages.filter((m) => m.music).length, 0)],
    ["🎧", "أجواء", state.chats.reduce((a, c) => a + c.messages.filter((m) => m.ambient).length, 0)],
    ["📌", "رسالة مثبّتة", state.chats.reduce((a, c) => a + ((c.pinned && c.pinned.length) || 0), 0)],
    ["⭐", "محادثة مثبّتة", state.chats.filter((c) => c.starred).length],
    ["🧠", "معلومة بالذاكرة", state.memory.length],
    ["📝", "ملاحظة", state.notes.length],
    ["🔥", "يوم متتالي", dayStreak()],
    ["🔤", "كلمة", state.chats.reduce((x, c) => x + c.messages.reduce((y, m) => y + ((m.content || "").trim() ? (m.content || "").trim().split(/\s+/).length : 0), 0), 0)],
  ];
  el.innerHTML = rows.map(([i, l, n]) => `<div class="stat"><b>${n}</b><span>${i} ${l}</span></div>`).join("");
  const goal = parseInt(localStorage.getItem("zaki_goal") || "0", 10);
  if (goal > 0) {
    const done = todayMsgCount(), pct = Math.min(100, Math.round((done / goal) * 100));
    el.innerHTML += '<div class="wordcloud-title">🎯 هدف اليوم: ' + done + " / " + goal + (done >= goal ? " ✅ حققته!" : "") + '</div><div class="goal-bar"><div class="goal-fill" style="width:' + pct + '%"></div></div>';
  }
  const wc = wordCloudData(36);
  if (wc.length) {
    const esc = (w) => w.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const max = wc[0][1], min = wc[wc.length - 1][1];
    el.innerHTML += `<div class="wordcloud-title">☁️ أكثر كلماتك استعمالاً</div><div class="wordcloud">` + wc.map(([w, n], i) => {
      const size = 13 + Math.round(((n - min) / Math.max(1, max - min)) * 17);
      const hue = (i * 47) % 360;
      return `<span dir="auto" style="font-size:${size}px;color:hsl(${hue},70%,70%)" title="${n} مرة">${esc(w)}</span>`;
    }).join("") + "</div>";
  }
  const dayCounts = new Map();
  for (const c of state.chats) for (const m of c.messages) { if (!m.ts) continue; const k = dayKey(m.ts); dayCounts.set(k, (dayCounts.get(k) || 0) + 1); }
  const maxC = Math.max(1, ...dayCounts.values());
  let bars = "";
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const n = dayCounts.get(dayKey(d.getTime())) || 0;
    const h = n ? Math.max(8, Math.round((n / maxC) * 72)) : 3;
    const wd = d.toLocaleDateString("ar", { weekday: "narrow" });
    bars += '<div class="act-col" title="' + n + ' رسالة"><div class="act-bar" style="height:' + h + 'px"></div><span>' + wd + "</span></div>";
  }
  el.innerHTML += '<div class="wordcloud-title">📈 نشاطك آخر ١٤ يوم</div><div class="act-chart">' + bars + "</div>";
}

const WC_STOP = new Set(("من على إلى عن في هذا هذه ذلك التي الذي ما لا هو هي أنت انت انا أنا كان مع أو ولا لو إذا اذا كل بعد قبل عند كيف شو ليش هل فيه فيها له لها بس كتير هيك يعني بصراحة مش مو تمام طيب ماشي ايه نعم الله عم عندي عندك عندنا بدي بدك بده لازم ممكن كمان هلأ هلق هون هناك شوي مرحبا هلا والله اذا the and for you are was with this that have not but what all were they your can had her his how out one time will would there their said each which she has more yes its its i'm lol ok okay yeah").split(/\s+/));
function wordCloudData(limit) {
  const counts = new Map();
  for (const c of state.chats) for (const m of c.messages) {
    let t = (m.content || "").replace(/```[\s\S]*?```/g, " ").replace(/https?:\/\/\S+/g, " ").replace(/\[(?:IMAGE|WIKI):[^\]]*\]/gi, " ");
    for (let w of t.split(/[\s،؛؟!.,;:()\[\]«»"'*#~$%^&+=<>؟]/u)) {
      w = w.trim().toLowerCase();
      if (w.length < 3 || w.length > 18 || WC_STOP.has(w) || /^\d+$/.test(w)) continue;
      counts.set(w, (counts.get(w) || 0) + 1);
    }
  }
  return [...counts.entries()].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, limit);
}

/* ---------------- panels ---------------- */
function renderMemory() {
  const ul = $("#memoryList");
  ul.innerHTML = "";
  if (!state.memory.length) {
    ul.innerHTML = `<li class="empty-mem">لسا ما بعرف عنك شي — احكيلي عن حالك 🙂</li>`;
    return;
  }
  state.memory.forEach((m, i) => {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = m; span.dir = "auto";
    const del = document.createElement("button");
    del.textContent = "✕";
    del.onclick = () => { state.memory.splice(i, 1); saveMemory(); renderMemory(); renderSidebar(); };
    li.append(span, del);
    ul.appendChild(li);
  });
}

/* ---------------- sidebar mobile ---------------- */
function closeSide() { $("#sidebar").classList.remove("open"); $("#sideBackdrop").classList.add("hidden"); }

/* ---------------- input ---------------- */
function autosize() {
  const ta = $("#input");
  ta.style.height = "auto";
  ta.style.height = Math.min(160, ta.scrollHeight) + "px";
}

/* ---------------- init ---------------- */
let draftSaveT = null;
function saveDraftNow() {
  const c = activeChat();
  if (!c) return;
  const v = $("#input").value;
  if ((c.draft || "") === v) return;
  c.draft = v;
  clearTimeout(draftSaveT);
  draftSaveT = setTimeout(saveChats, 800);
}

function init() {
  load();

  const WELCOME_TIPS = [
    "جرّب /imagine لرسم أي صورة تتخيلها 🎨",
    "/music يولّد مقطوعة من وصفك، مثل: /music موسيقى شرقية هادئة 🎵",
    "مسودتك تنحفظ تلقائياً لكل محادثة — ارجع لها بأي وقت ✍️",
    "الرسائل الطويلة تنطوي تلقائياً، اضغط اقرأ المزيد ▾ لتشوفها كاملة",
    "نظّم محادثاتك بمجلدات 📁 من زر المجلد بجانب كل محادثة",
    "ثبّت أهم رسالة بالمحادثة بدبوس 📌",
    "/focus مؤقّت بومودورو للتركيز 🍅 و /calc حاسبة فورية 🧮",
    "بدّل السمة من زر ☀️ — وفيه AMOLED أسود كامل يوفر بطارية",
    "اضغط ? لتشوف كل اختصارات لوحة المفاتيح ⌨️",
    "/word كلمة اليوم و /mood أصوات أجواء تساعدك ترتاح 🌧️",
    "بالبحث داخل المحادثة جرّب: has:صورة أو من:زكي 🔎",
    "/export html يصدّر المحادثة كصفحة ويب مرتبة ⬇",
  ];
  let tipIdx = (Math.random() * WELCOME_TIPS.length) | 0;
  const tipEl0 = $("#welcomeTip");
  if (tipEl0) tipEl0.textContent = "💡 " + WELCOME_TIPS[tipIdx];
  setInterval(() => {
    const w = $("#welcome"), t = $("#welcomeTip");
    if (!w || !t || w.classList.contains("hidden")) return;
    tipIdx = (tipIdx + 1) % WELCOME_TIPS.length;
    t.classList.add("fade");
    setTimeout(() => { t.textContent = "💡 " + WELCOME_TIPS[tipIdx]; t.classList.remove("fade"); }, 350);
  }, 4200);

  if (!localStorage.getItem(LS.seen)) $("#welcome").classList.remove("hidden");
  $("#welcomeStart").onclick = () => {
    localStorage.setItem(LS.seen, "1");
    $("#welcome").classList.add("hidden");
    if (!localStorage.getItem(LS.tour)) setTimeout(startTour, 400);
  };
  if (localStorage.getItem(LS.seen) && !localStorage.getItem(LS.tour)) setTimeout(startTour, 900);
  const tourB = $("#tourBtn"); if (tourB) tourB.onclick = startTour;
  $("#tourNext").onclick = () => { tourIdx++; showTourStep(); };
  $("#tourBack").onclick = () => { if (tourIdx > 0) { tourIdx--; showTourStep(); } };
  $("#tourSkip").onclick = endTour;

  $("#newChat").onclick = () => { state.activeId = null; renderSidebar(); renderChat(); closeSide(); $("#input").focus(); };
  const sideHead = document.querySelector(".side-head");
  if (sideHead && !$("#chatSelectBtn")) {
    const selB = document.createElement("button");
    selB.id = "chatSelectBtn";
    selB.className = "ghost-btn";
    selB.textContent = "☑ تحديد";
    selB.title = "حدّد كذا محادثة واحذفها دفعة وحدة";
    selB.onclick = () => toggleChatSelectMode();
    sideHead.appendChild(selB);
  }
  const topActs = document.querySelector(".top-actions");
  if (topActs && !$("#fsMinus")) {
    const mkFs = (id, label, title, d) => {
      const b = document.createElement("button");
      b.id = id; b.className = "icon-btn"; b.textContent = label; b.title = title;
      b.onclick = () => {
        const c = activeChat();
        if (!c) { toast("افتح محادثة الأول 💬"); return; }
        c.fs = Math.min(1.4, Math.max(0.8, Math.round(((c.fs || 1) + d) * 100) / 100));
        saveChats(); renderChat();
        toast("حجم خط المحادثة: " + Math.round(c.fs * 100) + "٪ 🔠");
      };
      return b;
    };
    topActs.append(mkFs("fsMinus", "أ−", "صغّر خط هالمحادثة", -0.1), mkFs("fsPlus", "أ+", "كبّر خط هالمحادثة", 0.1));
  }
  $("#sendBtn").onclick = () => {
    if (state.sending) { if (state.abort) { state.abort.abort(); toast("أوقفت الرد ⏹"); } return; }
    const v = $("#input").value; $("#input").value = ""; autosize(); send(v);
  };
  $("#input").addEventListener("input", () => { autosize(); saveDraftNow(); });
  $("#input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (state.sending) { toast("استنى ردّي الأول…"); return; }
      const v = $("#input").value; $("#input").value = ""; autosize(); send(v);
    }
  });

  rotateSugs();
  document.querySelectorAll(".sug").forEach((b) => (b.onclick = () => {
    if (b.classList.contains("agent-sug")) {
      if (!state.settings.agentMode) { state.settings.agentMode = true; saveSettings(); updateModeChip(); }
      send(b.textContent.replace(/^🤖 وكيل:\s*/, "").trim());
    } else {
      send(b.textContent.trim());
    }
  }));

  $("#agentToggle").onclick = () => {
    state.settings.agentMode = !state.settings.agentMode;
    saveSettings(); updateModeChip();
    if (state.settings.agentMode) {
      toast(state.settings.geminiKey ? "🤖 وضع الوكيل شغال — أعطني مهمة وبنفّذها خطوة بخطوة" : "🤖 وضع الوكيل شغال! نصيحة: مع مفتاح Gemini المجاني (⚙️ الإعدادات) بيكون أسرع بكتير لأنو كل خطوة طلب جديد", 5000);
    } else {
      toast("رجعنا للدردشة العادية 💬");
    }
  };

  $("#micBtn").onclick = toggleMic;
  $("#voiceBtn").onclick = toggleVoiceRec;
  $("#themeBtn").onclick = () => {
    state.settings.themeMode = isLightEffective() ? "dark" : "light";
    saveSettings(); applyTheme();
  };
  const cs = $("#chatSearch");
  if (cs) cs.oninput = () => { state.chatQuery = cs.value; renderSidebar(); };
  $("#exportBtn").onclick = exportChatHtml;
  $("#backupBtn").onclick = exportBackup;
  $("#restoreBtn").onclick = () => $("#restoreInput").click();
  $("#restoreInput").onchange = (e) => { const f = e.target.files[0]; if (f) importBackup(f); e.target.value = ""; };
  $("#shareBtn").onclick = shareChat;
  $("#copyChatBtn").onclick = copyChat;
  $("#attachBtn").onclick = () => $("#fileInput").click();
  $("#fileInput").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 100_000) { toast("الملف كبير — الحد 100KB"); return; }
    const txt = await f.text();
    const cur = $("#input").value;
    $("#input").value = `${cur ? cur + "\n" : ""}محتوى الملف ${f.name}:\n\`\`\`\n${txt.slice(0, 20000)}\n\`\`\`\n`;
    autosize();
    e.target.value = "";
    toast("انرفق الملف 📎");
  };

  $("#memoryBtn").onclick = () => { renderMemory(); $("#memoryPanel").classList.remove("hidden"); };
  $("#remindersBtn").onclick = () => { renderReminders(); $("#remindersPanel").classList.remove("hidden"); };
  $("#statsBtn").onclick = () => { renderStats(); $("#statsPanel").classList.remove("hidden"); };
  $("#remAddBtn").onclick = () => {
    const mins = parseInt($("#remMin").value, 10);
    const txt = $("#remText").value.trim();
    if (!mins || mins < 1) { toast("حط عدد الدقايق أول"); return; }
    if (!txt) { toast("اكتب نص التذكير"); return; }
    setReminder(mins, txt);
    $("#remMin").value = ""; $("#remText").value = "";
    renderReminders(); renderSidebar();
    toast(`⏰ بينذكّرك بعد ${mins} دقيقة`);
  };

  // in-chat message search
  $("#msgSearchBtn").onclick = () => {
    const bar = $("#msgSearchBar");
    bar.classList.toggle("hidden");
    if (!bar.classList.contains("hidden")) { $("#msgSearchInput").focus(); }
    else { $("#msgSearchCount").textContent = ""; document.querySelectorAll(".hit-flash").forEach((e) => e.classList.remove("hit-flash")); }
  };
  const msInp = $("#msgSearchInput");
  let msMatches = [], msIdx = -1;
  const msRun = () => {
    const q = msInp.value.trim();
    document.querySelectorAll(".hit-flash").forEach((e) => e.classList.remove("hit-flash"));
    let txt = q;
    const fs = [];
    txt = txt.replace(/(?:has|عندي):(\S+)/g, (_, f) => { fs.push(f); return ""; }).replace(/(?:من|from):(\S+)/g, (_, f) => { fs.push("from:" + f); return ""; }).trim();
    const msgs0 = (activeChat() ? activeChat().messages : []).filter((m) => !m.hidden);
    const okM = (m, b) => {
      if (!m) return false;
      for (const f of fs) {
        if (f === "صورة" || f === "صور") { if (!(m.images && m.images.length)) return false; }
        else if (f === "موسيقى") { if (!m.music) return false; }
        else if (f === "صوت") { if (!m.voice) return false; }
        else if (f === "فيديو") { if (!(m.videoShots && m.videoShots.length)) return false; }
        else if (f === "رابط") { if (!/https?:\/\//.test(m.content || "")) return false; }
        else if (f === "from:أنا") { if (m.role !== "user") return false; }
        else if (f === "from:زكي") { if (m.role !== "assistant") return false; }
      }
      return !txt || b.innerText.includes(txt);
    };
    msMatches = (txt || fs.length) ? [...document.querySelectorAll("#messages .msg .bubble")].filter((b, i) => okM(msgs0[i], b)) : [];
    msIdx = msMatches.length ? 0 : -1;
    if (msIdx >= 0) { msMatches[0].classList.add("hit-flash"); msMatches[0].scrollIntoView({ behavior: "smooth", block: "center" }); }
    $("#msgSearchCount").textContent = msMatches.length ? `1/${msMatches.length}` : (q ? "0" : "");
  };
  const msStep = (d) => {
    if (!msMatches.length) return;
    msMatches[msIdx].classList.remove("hit-flash");
    msIdx = (msIdx + d + msMatches.length) % msMatches.length;
    msMatches[msIdx].classList.add("hit-flash");
    msMatches[msIdx].scrollIntoView({ behavior: "smooth", block: "center" });
    $("#msgSearchCount").textContent = `${msIdx + 1}/${msMatches.length}`;
  };
  msInp.addEventListener("input", msRun);
  msInp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); msStep(1); } });
  $("#msgSearchNext").onclick = () => msStep(1);
  $("#msgSearchPrev").onclick = () => msStep(-1);

  // keep composer above the mobile keyboard
  if (window.visualViewport) {
    const vvFix = () => { document.body.style.height = window.visualViewport.height + "px"; };
    window.visualViewport.addEventListener("resize", vvFix);
    vvFix();
  }
  $("#notesBtn").onclick = () => { renderNotes(); $("#notesPanel").classList.remove("hidden"); };
  $("#clearNotes").onclick = () => { state.notes = []; saveNotes(); renderNotes(); renderSidebar(); };
  $("#clearMemory").onclick = () => { state.memory = []; saveMemory(); renderMemory(); renderSidebar(); };
  $("#settingsBtn").onclick = () => {
    $("#providerSel").value = state.settings.provider;
    $("#geminiKey").value = state.settings.geminiKey;
    $("#geminiModel").value = state.settings.geminiModel;
    $("#fontSizeSel").value = state.settings.fontSize || "normal";
    $("#autoReadChk").checked = !!state.settings.autoRead;
    $("#micLangSel").value = state.settings.micLang || "ar-SA";
    $("#themeSel").value = state.settings.themeMode || (state.settings.theme === "light" ? "light" : "dark");
    $("#ttsRateSel").value = String(state.settings.ttsRate || "1");
    $("#imgSizeSel").value = state.settings.imgSize || "1280x960";
    $("#imgStyleSel").value = state.settings.imgStyle || "";
    populateVoiceSel();
    $("#showTsChk").checked = !!state.settings.showTs;
    $("#remSoundChk").checked = state.settings.remSound !== false;
    $("#msgSoundChk").checked = state.settings.msgSound !== false;
    $("#settingsPanel").classList.remove("hidden");
  };
  $("#saveSettings").onclick = () => {
    state.settings.provider = $("#providerSel").value;
    state.settings.geminiKey = $("#geminiKey").value.trim();
    state.settings.geminiModel = $("#geminiModel").value.trim() || "gemini-2.5-flash";
    state.settings.fontSize = $("#fontSizeSel").value;
    state.settings.autoRead = $("#autoReadChk").checked;
    state.settings.showTs = $("#showTsChk").checked;
    state.settings.micLang = $("#micLangSel").value;
    state.settings.remSound = $("#remSoundChk").checked;
    state.settings.msgSound = $("#msgSoundChk").checked;
    state.settings.themeMode = $("#themeSel").value;
    state.settings.ttsRate = $("#ttsRateSel").value;
    state.settings.imgSize = $("#imgSizeSel").value;
    state.settings.imgStyle = $("#imgStyleSel").value;
    state.settings.ttsVoice = $("#ttsVoiceSel").value;
    applyTheme();
    saveSettings(); updateModeChip(); applyFontSize(); renderChat();
    $("#settingsPanel").classList.add("hidden");
    toast("انحفظت الإعدادات ✅");
  };
  const qx = $("#quoteBarX"); if (qx) qx.onclick = clearQuote;
  document.querySelectorAll(".closePanel").forEach((b) => (b.onclick = () => b.closest(".panel").classList.add("hidden")));
  document.querySelectorAll(".panel").forEach((p) => p.addEventListener("click", (e) => { if (e.target === p) p.classList.add("hidden"); }));

  $("#menuBtn").onclick = () => { $("#sidebar").classList.add("open"); $("#sideBackdrop").classList.remove("hidden"); };
  $("#sideBackdrop").onclick = closeSide;

  marked.setOptions({ breaks: true });
  renderSidebar();
  renderChat();
  updateModeChip();
  applyTheme();
  applyAccent();
  initAccentPicker();
  initInstallBtn();
  initScrollBottom();
  applyFontSize();
  checkReminders();
  setInterval(checkReminders, 15000);
}

/* ---------------- onboarding tour ---------------- */
const TOUR_STEPS = [
  { sel: "#newChat", side: true, t: "محادثاتك من هون 💬", d: "ابدأ محادثة جديدة بأي وقت — كل شي بينحفظ بمتصفحك بس." },
  { sel: "#chatList", side: true, t: "رتّبها ع مزاجك ↕️", d: "اسحب أي محادثة لإعادة ترتيبها، ثبّتها 📍، حطها بمجلد 📁، أو لوّنها 🎨. ودبل كلك على الاسم بيعيد تسميتها." },
  { sel: "#input", t: "اكتب أي شي ✍️", d: "زكي بيحكي عربي وإنجليزي. جرّب /imagine لرسم صورة، /music لتلحين مقطوعة، /video لفيديو قصير، و/sing لأغنية من كلماتك." },
  { sel: "#voiceBtn", t: "احكي بدل ما تكتب 🎤", d: "🎤 بيسجّل رسالة صوتية، و🎙️ بيكتب حكيك مباشرة بالحقل." },
  { sel: "#agentToggle", t: "وضع الوكيل 🤖", d: "بيخطط وبينفّذ مهام بخطوات لحاله: طقس، بحث، ترجمة، عملات، تذكيرات وأكثر." },
  { sel: "#memoryBtn", side: true, t: "بيتذكّرك 🧠", d: "من هون بتشوف شو بيتذكّر زكي عنك، وملاحظاتك وتذكيراتك وإحصائياتك." },
  { sel: "#settingsBtn", side: true, t: "الإعدادات ⚙️", d: "فعّل الوضع الذكي بمفتاح Gemini المجاني، وغيّر الثيم واللون وحجم الخط، ونزّل نسخة احتياطية." }
];
let tourIdx = -1;
function tourEls() { return { ov: $("#tour"), spot: $("#tourSpot"), card: $("#tourCard"), t: $("#tourTitle"), d: $("#tourText"), dots: $("#tourDots"), next: $("#tourNext"), back: $("#tourBack") }; }
function startTour() {
  const e2 = tourEls();
  if (!e2.ov) return;
  tourIdx = 0;
  e2.ov.classList.remove("hidden");
  showTourStep();
}
function endTour() {
  tourIdx = -1;
  const e2 = tourEls();
  if (e2.ov) e2.ov.classList.add("hidden");
  try { localStorage.setItem(LS.tour, "1"); } catch {}
  closeSide();
}
function showTourStep() {
  const s = TOUR_STEPS[tourIdx];
  if (!s) { endTour(); return; }
  const e2 = tourEls();
  if (s.side) $("#sidebar").classList.add("open");
  else closeSide();
  e2.t.textContent = s.t;
  e2.d.textContent = s.d;
  e2.dots.textContent = (tourIdx + 1) + " / " + TOUR_STEPS.length;
  e2.back.style.visibility = tourIdx === 0 ? "hidden" : "visible";
  e2.next.textContent = tourIdx === TOUR_STEPS.length - 1 ? "خلصنا 🎉" : "التالي";
  setTimeout(() => {
    if (tourIdx < 0) return;
    const el = document.querySelector(s.sel);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const pad = 6;
    e2.spot.style.left = (r.left - pad) + "px";
    e2.spot.style.top = (r.top - pad) + "px";
    e2.spot.style.width = Math.max(20, r.width + pad * 2) + "px";
    e2.spot.style.height = Math.max(20, r.height + pad * 2) + "px";
    const cw = Math.min(330, window.innerWidth - 24);
    e2.card.style.width = cw + "px";
    const cx = Math.max(12, Math.min(window.innerWidth - cw - 12, r.left + r.width / 2 - cw / 2));
    let cy = r.bottom + 14;
    if (cy + 180 > window.innerHeight) cy = Math.max(12, r.top - 14 - 180);
    e2.card.style.left = cx + "px";
    e2.card.style.top = cy + "px";
  }, s.side ? 330 : 40);
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && tourIdx >= 0) endTour(); });
window.addEventListener("resize", () => { if (tourIdx >= 0) showTourStep(); });

document.addEventListener("DOMContentLoaded", init);
