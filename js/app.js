import { W, H, DESKS, moveAgent, placeAgent, LOUNGE_SPOTS, iso, lookOf, drawAvatar, createIsoRenderer } from './iso-renderer.js';

const DEMO_TASKS = [
  { name: '重構結帳 API', tools: ['edit_file("checkout.ts")', 'read_file("stripe.ts")', 'write_file("schema.ts")'], kind: 'CODE' },
  { name: '整理 SEO 結構化資料', tools: ['grep_search("rank_math")', 'edit_file("seo-meta.php")', 'search_web("Schema.org")'], kind: 'RES' },
  { name: '付款單元測試', tools: ['run_command("vitest run")', 'read_file("cart.test.ts")', 'run_command("tsc --noEmit")'], kind: 'BUG' },
  { name: '競品關鍵字調查', tools: ['search_web("SERP keywords")', 'write_file("serp.json")', 'run_command("analyze.py")'], kind: 'RES' },
  { name: '修正版面格線', tools: ['edit_file("grid.css")', 'read_file("breakpoints.ts")', 'run_command("npm run build")'], kind: 'BUG' },
  { name: '文章自動分類', tools: ['edit_file("classifier.py")', 'run_command("pytest")', 'read_file("prompts.yaml")'], kind: 'CODE' }
];

const agents = [
  {
    id: 'codex', name: 'Codex', role: '主力工程師', model: 'gpt-5-codex', deskIdx: 0,
    status: 'coding', task: '重構結帳 API',
    progress: 68, tool: 'edit_file("checkout.ts")',
    thought: '正在拆開付款通知的流程，加上重試保護。',
    sta: 74, kind: 'CODE', gx: DESKS[0].seatGx, gy: DESKS[0].seatGy
  },
  {
    id: 'claude', name: 'Claude', role: '研究員', model: 'claude-sonnet-4-5', deskIdx: 1,
    status: 'thinking', task: '整理 SEO 結構化資料',
    progress: 42, tool: 'grep_search("rank_math")',
    thought: '先看過每個範本的舊標籤，再統一格式。',
    sta: 88, kind: 'RES', gx: DESKS[1].seatGx, gy: DESKS[1].seatGy
  },
  {
    id: 'gemini', name: 'Gemini', role: '測試員', model: 'gemini-3.1-flash', deskIdx: 2,
    status: 'coding', task: '付款單元測試',
    progress: 84, tool: 'run_command("vitest run")',
    thought: '正在檢查折扣與四捨五入的 28 種情況。',
    sta: 46, kind: 'BUG', gx: DESKS[2].seatGx, gy: DESKS[2].seatGy
  },
  {
    id: 'gpt', name: 'ChatGPT', role: '架構師', model: 'gpt-5', deskIdx: 3,
    status: 'idle', task: '沒有任務',
    progress: 0, tool: '',
    thought: '規格看完了，喝杯可可等下一個任務。',
    sta: 96, kind: 'CODE', gx: LOUNGE_SPOTS[3].gx, gy: LOUNGE_SPOTS[3].gy
  }
];

const state = {
  code: 342,
  res: 185,
  bugs: 27,
  cost: 0.128,
  simEnabled: true,
  liveConnected: false,
  showTags: true,
  selectedId: 'codex',
  tick: 0,
  clock: 0
};
// Must match PROTOCOL in activity.mjs.
const NEED_PROTOCOL = 2;
const NAP = 15*60000;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

let floaters = [];
let logs = [];

let live = false;
let busy = false;
const rooms = [];
const $ = id => document.getElementById(id);
const escapeText = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const roomOf = a => Math.floor(a.seat / DESKS.length);
agents.forEach((a,i)=>a.seat=i);
const roomCount = () => 1+Math.max(0,...agents.map(roomOf));

function syncRooms() {
  const count = roomCount();
  while (rooms.length > count) {
    const room = rooms.pop();
    visibility.unobserve(room.el);
    room.el.remove();
  }
  while (rooms.length < count) {
    const index = rooms.length;
    const el = document.createElement('section');
    el.className = 'office';
    el.innerHTML = `<div class="floor">第 ${index+1} 間辦公室</div><div class="viewport-wrap">
      <canvas width="${W}" height="${H}" aria-label="第 ${index+1} 間辦公室"></canvas>
      <div class="overlay-layer"></div></div>`;
    $('rooms').append(el);
    const canvas = el.querySelector('canvas');
    const room = {el,canvas,renderer:createIsoRenderer(canvas),visible:true,index};
    rooms.push(room);
    visibility.observe(el);
    canvas.addEventListener('click',e=>pickDesk(e,room));
    el.addEventListener('click',e=>{
      const button = e.target.closest('[data-agent]');
      if (button) selectAgent(button.dataset.agent);
    });
  }
  for (const room of rooms) room.members = agents.filter(a=>roomOf(a)===room.index);
}
const visibility = new IntersectionObserver(entries=>{
  for (const entry of entries) {
    const room = rooms.find(r=>r.el===entry.target);
    if (room) room.visible = entry.isIntersecting;
  }
});

function spawnFloater(agent, text, color) {
  const p = iso(agent.gx, agent.gy, state.showTags ? 66 : 48);
  floaters.push({ room:roomOf(agent), x: p.x, y: p.y, text, color, life: 48 });
}

function addLog(msg, t = null) {
  const time = t || new Date().toLocaleTimeString('en-GB');
  logs.unshift({ t: time, msg });
  if (logs.length > 30) logs.pop();
  renderLogs();
}

function refresh() {
  updateConnectionBadge();
  updateSimButton();
  renderSidebar();
  renderOverlayTags();
}

function enterLive() {
  live = true;
  state.simEnabled = false;
  agents.length = 0;
  floaters = [];
  logs = [];
  $('demoBar').hidden = true;
  $('notice').textContent = '';
}

function connectLiveStream() {
  if (location.protocol === 'file:') return;
  let revision = 0;
  let pending = false;
  let lastUpdate = 0;
  const es = new EventSource('/api/stream');
  es.onerror = () => {
    state.polling = true;
    state.liveConnected = lastUpdate>0 && Date.now()-lastUpdate<9000;
    refresh();
    reconcile();
  };
  function applySnapshot(snap) {
    revision++;
    lastUpdate = Date.now();
    state.liveConnected = true;
    const entries = Object.values(snap.agents).sort((a,b)=>a.seat-b.seat);
    if (entries.length || live || snap.monitor) {
      const previous = new Map(agents.map(a=>[a.id,a]));
      const wasLive = live;
      if (!live) enterLive();
      else agents.length = 0;
      for (const entry of entries) {
        const old = previous.get(entry.id);
        upsertLiveAgent(entry,old);
      }
      if (!wasLive || !entries.some(a=>a.id===state.selectedId)) {
        state.selectedId = (entries.find(a=>a.status!=='idle') || entries[0])?.id;
      }
      state.outdated = (snap.protocol || 1) < NEED_PROTOCOL;
      const problems = {'not found':'還沒有紀錄',unavailable:'讀不到紀錄',partial:'部分紀錄讀不到',scanning:'尋找中'};
      $('monitor').textContent = snap.monitor
        ? '自動偵測：'+Object.entries(snap.monitor).map(([name,health])=>name+' '+(problems[health] || entries.filter(a=>a.observed && a.name===name).length+' 個')).join('、')
        : '自動偵測已關閉，只顯示 API 回報';
      Object.assign(state,snap.metrics);
      if (!wasLive || snap.logs[0]?.msg !== state.lastLog?.msg || snap.logs[0]?.t !== state.lastLog?.t) {
        logs = snap.logs.slice(0,30);
        state.lastLog = snap.logs[0];
        renderLogs();
      }
    }
    refresh();
  }
  es.addEventListener('snapshot',ev=>{
    state.polling = false;
    applySnapshot(JSON.parse(ev.data));
  });

  // Recover a suspended tab or a silent stream. Discard responses overtaken by SSE.
  async function reconcile(force=false) {
    if (pending || document.hidden || (!force && Date.now()-lastUpdate < 4000)) return;
    const before = revision;
    pending = true;
    try {
      const res = await fetch('/api/state',{cache:'no-store',signal:AbortSignal.timeout(4000)});
      if (!res.ok) throw Error('State unavailable');
      const snap = await res.json();
      if (revision === before) {
        state.polling = es.readyState !== EventSource.OPEN;
        applySnapshot(snap);
      }
    } catch {
      if (revision === before) {
        state.liveConnected = false;
        refresh();
      }
    } finally { pending = false; }
  }
  document.addEventListener('visibilitychange',()=>reconcile(true));
  window.addEventListener('pageshow',()=>reconcile(true));
  window.addEventListener('focus',()=>reconcile(true));
  setInterval(reconcile,5000);
  function receive(ev) {
    revision++;
    lastUpdate = Date.now();
    state.liveConnected = true;
    state.polling = false;
    const data = JSON.parse(ev.data);
    if (!live) enterLive();
    const a = upsertLiveAgent(data.agent);
    Object.assign(state,data.metrics);
    if (data.floater) spawnFloater(a,data.floater.text,data.floater.color || '#38bdf8');
    addLog(data.log.msg,data.log.t);
    refresh();
  }
  es.addEventListener('agent_update',receive);
  es.addEventListener('operator_action',receive);
}

function upsertLiveAgent(incoming, old = agents.find(a=>a.id===incoming.id)) {
  const moved = !old || old.seat !== incoming.seat;
  const slot = Object.assign(old || {},incoming,{deskIdx:incoming.seat % DESKS.length});
  if (!('requestId' in incoming)) delete slot.requestId;
  // Newcomers appear where they belong. Only later changes are walked.
  if (moved) placeAgent(slot);
  if (!agents.includes(slot)) agents.push(slot);
  return slot;
}

async function sendOperatorAction(bound,action,extra={}) {
  if (busy || !state.liveConnected) return;
  busy = true;
  $('notice').textContent = '傳送中…';
  renderSidebar();
  try {
    const res = await fetch('/api/action',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({agentId:bound.id,action,requestId:bound.requestId,...extra}),
      signal:AbortSignal.timeout(8000)
    });
    const result = await res.json();
    if (!res.ok) throw Error(result.error);
    $('notice').textContent = '';
  } catch (err) {
    $('notice').textContent = '沒有送出，請確認目前狀態：'+err.message;
  } finally {
    busy = false;
    renderSidebar();
  }
}

function tick() {
  // Demo progress has its own clock. Reduced motion only freezes the drawing.
  state.clock++;
  if (!calm.matches) state.tick++;
  let uiDirty = false;

  agents.forEach((a, idx) => {
    a.napping = a.status==='idle' && !!a.updatedAt && Date.now()-a.updatedAt > NAP;
    if (calm.matches) placeAgent(a);
    const arrived = moveAgent(a);
    if (!state.simEnabled || !arrived) return;

    if (a.status === 'idle') {
      if (a.sta < 100 && state.clock % 24 === 0) {
        a.sta = Math.min(100, a.sta + 1);
        uiDirty = true;
      }
      return;
    }

    if (a.status === 'approval' || a.status === 'error') return;

    if (state.clock % 20 === (a.deskIdx * 5 + Math.floor(a.deskIdx / 4)*2) % 20) {
      a.progress += a.status === 'coding' ? 2.5 : 1.0;
      a.sta = Math.max(8, a.sta - 0.65);
      state.cost += 0.0004;
      uiDirty = true;

      if (a.status === 'coding' && Math.random() < 0.5) {
        const pts = 3 + Math.floor(Math.random() * 7);
        if (a.kind === 'CODE') {
          state.code += pts;
          spawnFloater(a, `+${pts} CODE`, '#38bdf8');
        } else if (a.kind === 'RES') {
          state.res += pts;
          spawnFloater(a, `+${pts} RES`, '#4ade80');
        } else {
          state.bugs += 1;
          spawnFloater(a, '+1 BUG', '#fb923c');
        }
      }

      if (Math.random() < 0.14) {
        a.status = a.status === 'coding' ? 'thinking' : 'coding';
        const spec = DEMO_TASKS.find((t) => t.name === a.task) || DEMO_TASKS[0];
        a.tool = spec.tools[Math.floor(Math.random() * spec.tools.length)];
      }

      if (a.progress >= 100) {
        spawnFloater(a, '完成！', '#facc15');
        addLog(`${a.name} 完成了「${a.task}」`);
        if (Math.random() < 0.35) {
          a.status = 'idle';
          a.task = '沒有任務';
          a.progress = 0;
          a.tool = '';
          a.thought = '任務完成，休息一下。';
        } else {
          assignDemoTask(a);
        }
        uiDirty = true;
      }
    }
  });

  if (uiDirty) {
    renderSidebar();
    renderOverlayTags();
  }

  floaters = floaters.filter((f) => {
    if (!calm.matches) f.y -= 0.35;
    f.life--;
    return f.life > 0;
  });
}

const LABELS = {
  coding:['動手做','working','✎'], thinking:['思考中','working','…'], approval:['等你回覆','waiting','!'],
  error:['出錯了','error','×'], unknown:['沒訊號','lost','?'], idle:['休息中','resting','♨']
};
function badgeInfo(a) {
  const [label,tone,mark] = LABELS[a.status] || LABELS.unknown;
  if (a.status==='idle' && a.observed && a.open===false) return {label:'收工了',tone,mark:'✓'};
  if (a.status==='idle' && a.updatedAt && Date.now()-a.updatedAt > NAP) return {label:'打瞌睡',tone,mark:'z'};
  return {label,tone,mark};
}
const groupOf = a => ({approval:'waiting',error:'waiting',idle:'resting',unknown:'lost'}[a.status] || 'working');

const TOOLS = [[/^(read|view|notebookread)/i,'讀檔案'],[/^(edit|write|multiedit|notebookedit|apply_patch)/i,'改檔案'],[/^(bash|exec|shell|local_shell|write_stdin)/i,'跑指令'],
  [/^(grep|glob|ls$)/i,'找檔案'],[/^web/i,'查網路'],[/^(agent|task$|spawn)/i,'找幫手'],[/browser|chrome/i,'看網頁'],[/^(askuser|exitplan|request_user)/i,'等你回答'],[/^mcp__/i,'用外部工具']];
const toolName = tool => TOOLS.find(([re])=>re.test(tool))?.[1];

function ago(time) {
  const min = Math.floor((Date.now()-time)/60000);
  if (min<1) return '剛剛';
  if (min<60) return min+' 分鐘前';
  if (min<1440) return Math.floor(min/60)+' 小時前';
  return Math.floor(min/1440)+' 天前';
}
function doing(a) {
  if (!a.observed) return a.task+(a.status!=='idle' && a.progress ? ` ${Math.floor(a.progress)}%` : '');
  const when = ago(a.updatedAt);
  if (a.quiet) return `${when.replace('前','')}沒動靜，視窗還開著`;
  if (a.status==='coding') return (toolName(a.tool) || a.tool || '使用工具')+'，'+when;
  return when+(a.status==='idle' ? '做完' : '有動作');
}
const title = a => a.observed ? a.role : a.name;
const seatNo = a => a.deskIdx+1;
const seatText = a => (roomCount()>1 ? `第 ${roomOf(a)+1} 間 ` : '')+`${seatNo(a)} 號`;

function updateConnectionBadge() {
  const offline = !state.liveConnected;
  $('connDot').style.background = live && !offline ? '#4fd39a' : live ? '#ff7b86' : '#ffbf00';
  $('connLabel').textContent = live ? (offline ? '連線中斷' : '即時監控中') : '示範';
  const bar = $('alertBar');
  bar.hidden = !(live && (offline || state.outdated));
  bar.textContent = offline ? '連不上本機服務，畫面停在最後一次的狀態。請確認 Agent Dev 的終端機視窗還開著。'
    : '背景執行的還是舊版程式，監控結果會不準。請到 Agent Dev 的終端機視窗按 Control+C，再重新開啟。';
}

function updateSimButton() {
  $('btnSim').textContent = state.simEnabled ? '暫停示範' : '繼續示範';
}

// Work in CSS pixels so names stay readable at any canvas scale.
function positionTags(room) {
  if (!room.labels.length || !room.visible) return;
  const width = room.canvas.clientWidth;
  if (!width) return;
  const scale = width / W;
  const heads = room.members.map(a=>{
    const p = iso(a.gx,a.gy,/gemini/i.test(a.name+a.model) ? 46 : 40);
    return {x:Math.round(p.x*scale),y:Math.round(p.y*scale)};
  });
  // The outer cushion row has free floor in front, so its names go below.
  const below = room.members.map(a=>a.status==='idle' && !a.walk && LOUNGE_SPOTS[a.deskIdx].gx>9);
  const layout = JSON.stringify([width,heads,below]);
  if (room.lastLayout === layout) return;
  room.lastLayout = layout;
  const occupied = heads.map(({x,y})=>({l:x-9*scale,r:x+9*scale,t:y,b:y+20*scale}));
  const sizes = room.labels.map(el=>[el.offsetWidth,el.offsetHeight]);
  // Place from the back row forward. Offset crowded labels and point to their owner.
  const order = heads.map((_,i)=>i).sort((i,j)=>heads[i].y-heads[j].y);
  for (const i of order) {
    if (!below[i]) continue;
    const a = room.members[i], {x} = heads[i], [w,h] = sizes[i];
    const l = Math.max(2,Math.min(width-w-2,x-w/2)), r = l+w;
    let t = Math.round(iso(a.gx,a.gy).y*scale+7*scale);
    const hits = () => occupied.some(o=>o.l-2<r && o.r+2>l && o.t-2<t+h && o.b+2>t);
    while (hits() && t+h+4<room.canvas.clientHeight) t += 4;
    if (hits()) { below[i] = false; continue; }
    occupied.push({l,r,t,b:t+h});
    room.labels[i].style.transform = `translate(${l}px,${t}px)`;
    room.labels[i].style.setProperty('--length','0px');
  }
  for (const i of order) {
    if (below[i]) continue;
    const el = room.labels[i], {x,y} = heads[i], [w,h] = sizes[i];
    let best, score = Infinity;
    for (let rise=0;rise<=y-h-2;rise+=4) {
      const t=y-3-h-rise, b=t+h;
      if (rise*1.3>=score) break;
      const row = occupied.filter(o=>o.b+2>t && o.t-2<b);
      const lefts = [x-w/2,...row.flatMap(o=>[o.l-w-3,o.r+3])];
      for (const left of lefts) {
        const l=Math.max(2,Math.min(width-w-2,left)), r=l+w;
        const cost=Math.abs(l+w/2-x)+rise*1.3;
        if (cost>=score || row.some(o=>o.l-2<r && o.r+2>l)) continue;
        score=cost;
        best={l,r,t,b};
      }
    }
    const box=best || {l:x-w/2,r:x+w/2,t:1,b:h+1};
    occupied.push(box);
    const anchor=Math.max(4,Math.min(w-4,x-box.l));
    const dx=x-box.l-anchor, dy=y-box.b;
    el.style.transform=`translate(${box.l}px,${box.t}px)`;
    el.style.setProperty('--anchor',anchor+'px');
    el.style.setProperty('--length',Math.hypot(dx,dy)+'px');
    el.style.setProperty('--angle',Math.atan2(dy,dx)+'rad');
  }
}

function renderOverlayTags() {
  syncRooms();
  for (const room of rooms) {
    room.el.querySelector('.floor').hidden = rooms.length===1;
    const tags = room.el.querySelector('.overlay-layer');
    const markup = state.showTags ? room.members.map(a=>{
      const b = badgeInfo(a);
      const chosen = a.id===state.selectedId;
      // Resting people keep a short tag. Selecting one brings the project back.
      const place = a.observed && (chosen || a.status!=='idle') ? `<small class="place truncate">${escapeText(a.role)}</small>` : '';
      return `<button class="agent-tag ${chosen?'is-selected':''}" data-agent="${escapeText(a.id)}" data-tone="${b.tone}"
        title="${seatText(a)}，${escapeText(a.name)}，${escapeText(a.observed ? a.role : a.task)}，${b.label}"><b>${seatNo(a)}</b><span class="who"><span class="truncate">${escapeText(a.name)}</span>${place}</span><i>${b.mark}</i></button>`;
    }).join('') : '';
    if (room.markup !== markup) {
      tags.innerHTML = markup;
      room.markup = markup;
      room.labels = [...tags.children];
      room.lastLayout = null;
    }
    positionTags(room);
  }
}

// Faces are drawn once per costume and mood, then reused.
const faces = new Map();
function faceOf(a) {
  const mood = {error:'error',approval:'ask',thinking:'think'}[a.status] || (badgeInfo(a).label==='打瞌睡' ? 'sleep' : 'type');
  const look = lookOf(a), key = look.kind+mood;
  if (!faces.has(key)) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 150;
    drawAvatar(canvas,look,mood);
    faces.set(key,canvas.toDataURL());
  }
  return faces.get(key);
}

function renderSidebar() {
  if (!agents.some(a=>a.id===state.selectedId)) state.selectedId = agents[0]?.id;
  $('inspector').hidden = !agents.length;
  document.querySelector('.kpi-strip').hidden = live && agents.every(a=>a.observed);
  $('hudCode').textContent = state.code;
  $('hudRes').textContent = state.res;
  $('hudBugs').textContent = state.bugs;
  $('hudCost').textContent = '$'+state.cost.toFixed(3);

  const groups = {waiting:[],working:[],resting:[],lost:[]};
  for (const a of agents) groups[groupOf(a)].push(a);
  for (const [key,el] of [['working','numWorking'],['waiting','numWaiting'],['resting','numResting'],['lost','numLost']]) {
    $(el).textContent = groups[key].length;
    $(el).parentElement.classList.toggle('zero',!groups[key].length);
  }
  $('lostCount').hidden = !groups.lost.length;

  const names = {waiting:'需要你',working:'工作中',resting:'休息中',lost:'沒訊號'};
  const markup = Object.entries(groups).filter(([,list])=>list.length).map(([key,list])=>
    `<div class="group-title">${names[key]}</div>`+list.sort((a,b)=>live ? b.updatedAt-a.updatedAt : a.seat-b.seat).map(a=>{
      const b = badgeInfo(a);
      return `<button class="roster-row ${a.id===state.selectedId ? 'selected' : ''}" data-agent="${escapeText(a.id)}" data-tone="${b.tone}">
        <img src="${faceOf(a)}" alt="${escapeText(a.name)}">
        <span style="min-width:0"><strong class="truncate">${escapeText(title(a))}</strong>
        <small class="truncate">${seatText(a)}，${a.observed ? escapeText(a.name)+(a.helper ? ' 小幫手' : '')+'，' : ''}${escapeText(doing(a))}</small></span>
        <span class="badge">${b.label}</span></button>`;
    }).join('')).join('') || '<p class="empty">辦公室還沒有人。打開 Codex 或 Claude Code，夥伴就會進來。</p>';
  if (state.roster !== markup) $('rosterList').innerHTML = state.roster = markup;

  const cur = agents.find(a=>a.id===state.selectedId);
  if (!cur) return;
  const b = badgeInfo(cur);
  $('inspName').textContent = cur.observed ? `${cur.name}：${cur.role}` : `${cur.name}（${cur.role}）`;
  $('inspBadge').textContent = b.label;
  $('inspector').dataset.tone = b.tone;
  $('inspTask').textContent = cur.observed ? doing(cur) : cur.task;
  $('inspTool').textContent = cur.tool || '無';
  $('inspModel').textContent = cur.model==='Unknown' ? '還沒回報' : cur.model;
  $('inspMeta').textContent = seatText(cur);
  $('inspThought').textContent = !cur.observed ? cur.thought
    : cur.status==='approval' ? '它停下來等你了，回到那個視窗看看。'
    : cur.quiet ? '超過 5 分鐘沒有新紀錄。可能指令跑得久，也可能在等你核准。'
    : cur.status==='unknown' ? '超過 5 分鐘沒有新紀錄，也找不到對應的視窗。' : '';
  $('actionHint').textContent = cur.observed ? '自動偵測的夥伴只能看，不能從這裡操作。' : live ? '只有串接了 API 的程式會收到這些操作。' : '';

  renderActions(cur);
}
$('rosterList').addEventListener('click',e=>{
  const row = e.target.closest('[data-agent]');
  if (row) selectAgent(row.dataset.agent,true);
});

function renderLogs() {
  const el = document.getElementById('logFeed');
  if (!logs.length) {
    el.innerHTML = '<div class="muted">有人開工或休息時，會記在這裡。</div>';
    return;
  }
  el.innerHTML = logs.map(l=>`<div class="log-item"><time>${escapeText(l.t)}</time><span>${escapeText(
    l.who ? `${l.who}（${l.role}）${{coding:'動手做事',thinking:'開始思考',approval:'在等你回覆',error:'出錯了',idle:'去休息了',unknown:'沒訊號了'}[l.status] || ''}` : l.msg.replace(' ()','')
  )}</span></div>`).join('');
}

function selectAgent(id, locate=false) {
  if (locate) rooms[roomOf(agents.find(a=>a.id===id))].el.scrollIntoView({block:'nearest'});
  $('notice').textContent = '';
  state.selectedId = id;
  renderSidebar();
  renderOverlayTags();
}

function assignDemoTask(a) {
  const pick = DEMO_TASKS[Math.floor(Math.random() * DEMO_TASKS.length)];
  a.task = pick.name;
  a.progress = 6;
  a.tool = pick.tools[0];
  a.kind = pick.kind;
  a.status = 'coding';
  a.thought = `接下「${pick.name}」，走回${DESKS[a.deskIdx].label}。`;
  addLog(`${a.name} 接下「${pick.name}」`);
}

// Wire up UI controls
function pickDesk(e,{canvas,members}) {
  const rect = canvas.getBoundingClientRect();
  const mx = (e.clientX - rect.left) * (W / rect.width);
  const my = (e.clientY - rect.top) * (H / rect.height);
  let best = null, bestDist = 28;
  members.forEach((a) => {
    const p = iso(a.gx, a.gy, 18);
    const d = Math.hypot(mx - p.x, my - p.y);
    if (d < bestDist) { bestDist = d; best = a; }
    const dp = iso(DESKS[a.deskIdx].gx, DESKS[a.deskIdx].gy, 12);
    const dd = Math.hypot(mx - dp.x, my - dp.y);
    if (dd < bestDist) { bestDist = dd; best = a; }
  });
  if (best) selectAgent(best.id);
}

document.getElementById('tabBtnStudio')?.addEventListener('click', () => {
  document.getElementById('viewStudio').classList.remove('hidden');
  document.getElementById('viewApi').classList.add('hidden');
  document.getElementById('tabBtnStudio').classList.add('is-on');
  document.getElementById('tabBtnApi').classList.remove('is-on');
});

document.getElementById('tabBtnApi')?.addEventListener('click', () => {
  document.getElementById('viewStudio').classList.add('hidden');
  document.getElementById('viewApi').classList.remove('hidden');
  document.getElementById('tabBtnApi').classList.add('is-on');
  document.getElementById('tabBtnStudio').classList.remove('is-on');
});

function setNight(on) {
  state.night = on;
  document.documentElement.dataset.theme = on ? 'night' : 'light';
  $('btnTheme').textContent = on ? '白天模式' : '夜晚模式';
  try { localStorage.setItem('agent-dev-night',on ? '1' : ''); } catch { /* Private window */ }
}
$('btnTheme').addEventListener('click',()=>setNight(!state.night));
try { setNight(!!localStorage.getItem('agent-dev-night')); } catch { /* Private window */ }

document.getElementById('btnLabels').addEventListener('click', () => {
  state.showTags = !state.showTags;
  document.getElementById('btnLabels').textContent = state.showTags ? '隱藏名牌' : '顯示名牌';
  renderOverlayTags();
});

document.getElementById('btnSim').addEventListener('click', () => {
  state.simEnabled = !state.simEnabled;
  updateSimButton();
});

$('btnMore').addEventListener('click',()=>{
  const seat = agents.length;
  const deskIdx = seat % DESKS.length;
  const source = agents[seat % 4];
  const desk = DESKS[deskIdx];
  const a = {...source,seat,deskIdx,id:'demo-'+seat,distance:0,gx:desk.seatGx,gy:desk.seatGy,
    name:source.name+' '+(Math.floor(seat/4)+1)};
  agents.push(a);
  assignDemoTask(a);
  refresh();
  selectAgent(a.id,true);
});

document.getElementById('btnPrompt').addEventListener('click', () => {
  const target = agents.find((a) => a.status === 'coding' || a.status === 'thinking') || agents[0];
  if (target.status === 'idle') assignDemoTask(target);
  target.status = 'approval';
  target.tool = 'run_command("wp plugin update --all")';
  target.thought = '想更新外掛，等你點頭。';
  addLog(`${target.name} 舉手等你回覆`);
  selectAgent(target.id);
});

document.getElementById('btnError').addEventListener('click', () => {
  const target = agents.find((a) => a.status !== 'idle' && a.status !== 'error') || agents[0];
  if (target.status === 'idle') assignDemoTask(target);
  target.status = 'error';
  target.tool = 'HTTP 429';
  target.thought = '用量超過上限，等你重試。';
  addLog(`${target.name} 出錯了`);
  selectAgent(target.id);
});

document.getElementById('btnAssign').addEventListener('click', () => {
  const target = agents.find((a) => a.status === 'idle') || agents[0];
  assignDemoTask(target);
  selectAgent(target.id);
});

// Every button belongs to the exact agent, request and state it was drawn for.
// When any of those change the buttons are replaced, so a press that began on
// the old ones can never land on something the person has not read yet.
const SETTLE = 600;
let bound = null;
function renderActions(cur) {
  const box = document.querySelector('.action-grid');
  box.hidden = !!cur.observed;
  const phase = ['approval','error','idle'].includes(cur.status) ? cur.status : 'busy';
  if (!bound || bound.id!==cur.id || bound.requestId!==cur.requestId || bound.phase!==phase) {
    if (bound?.id===cur.id && phase==='approval' && bound.phase==='approval') $('notice').textContent = '請求換成新的了，請重新看過內容再決定。';
    bound = Object.freeze({id:cur.id,requestId:cur.requestId,phase,task:cur.task,since:performance.now()});
    const keys = phase==='approval' ? ['approve','reject'] : [...(phase==='error' ? ['retry'] : []),'compact',phase==='idle' ? 'assign' : 'break'];
    const names = {approve:'核准',reject:'拒絕',retry:'重試',compact:'整理記憶',assign:'派任務',break:'去休息'};
    box.replaceChildren(...keys.map(key=>{
      const button = document.createElement('button');
      const target = bound;
      button.className = key==='approve' ? 'btn btn-main' : 'btn';
      button.textContent = names[key];
      button.dataset.action = key;
      button.addEventListener('click',()=>act(target,key));
      return button;
    }));
  }
  const blocked = busy || (live && !state.liveConnected);
  for (const button of box.children) button.disabled = blocked;
}

function act(target,action) {
  const a = agents.find(a=>a.id===target.id);
  if (!a || a.observed || busy) return;
  const deciding = action==='approve' || action==='reject';
  // A held or repeated key can hit a request the moment it appears.
  if (target!==bound || a.requestId!==target.requestId || (deciding && (a.status!=='approval' || performance.now()-target.since<SETTLE))) {
    $('notice').textContent = '內容剛更新，這次沒有送出。請看過再按一次。';
    return;
  }
  if (live) {
    if (action!=='assign') return sendOperatorAction(target,action);
    const task = prompt('要派什麼任務給 '+a.name+'？')?.trim();
    if (task) sendOperatorAction(target,action,{task});
    return;
  }
  if (action==='assign') assignDemoTask(a);
  else {
    const [changes,log,floater] = {
      approve:[{status:'coding',thought:'收到核准，繼續動工。'},`你核准了 ${a.name}`,['OK!','#4ade80']],
      reject:[{status:'error',thought:'這次被拒絕了。'},`你拒絕了 ${a.name}`],
      retry:[{status:'coding',thought:'重新來過。'},`${a.name} 重新開工`,['再來一次','#4ade80']],
      compact:[{sta:100},`${a.name} 整理好記憶`,['充飽電！','#38bdf8']],
      break:[{status:'idle',task:'沒有任務',progress:0,tool:'',thought:'去休息區坐坐。'},`${a.name} 去休息了`]
    }[action];
    Object.assign(a,changes);
    if (floater) spawnFloater(a,...floater);
    addLog(log);
  }
  refresh();
}

document.getElementById('btnClearLogs').addEventListener('click', () => {
  logs = [];
  renderLogs();
});

let lastFrame = 0;
function mainLoop(now) {
  requestAnimationFrame(mainLoop);
  if (now-lastFrame < 1000/30-1 || $('viewStudio').classList.contains('hidden')) return;
  // Animation stops in a background tab. Catch up instead of replaying old walks.
  if (now-lastFrame > 2000) agents.forEach(placeAgent);
  lastFrame = now;
  tick();
  for (const room of rooms) {
    if (!room.visible) continue;
    room.renderer.render(room.members,floaters.filter(f=>f.room===room.index),state.selectedId,state.tick,state.night);
    if (state.showTags) positionTags(room);
  }
}

// The hosted build accepts only anonymous seats. Never pass a remote object
// directly to the operator UI or connect it to this site's /api routes.
function showOffice(view) {
  const first = !live;
  if (first) enterLive();
  const previous = new Map(agents.map(a=>[a.id,a]));
  agents.length=0;
  for (const row of view.agents) {
    const {name,seat,status,updatedAt}=row;
    if (!Number.isSafeInteger(seat) || seat<0 || seat>4095 || !['Claude','Codex'].includes(name)) continue;
    const id=name+'-'+seat;
    const role=`${name} · ${seat+1} 號`;
    const old=previous.get(id);
    if (!old || old.status!==status) addLog(role+' · '+(LABELS[status] || LABELS.unknown)[0]);
    upsertLiveAgent({id,name,seat,status,updatedAt,role,observed:true,model:'Unknown',
      task:'',tool:'',thought:'',progress:null,sta:null},old);
  }
  if (first || !agents.some(a=>a.id===state.selectedId)) {
    state.selectedId=(agents.find(a=>a.status!=='idle') || agents[0])?.id;
  }
  const health={partial:'部分紀錄讀不到',unavailable:'讀不到紀錄','not found':'沒有紀錄',scanning:'尋找中'};
  $('monitor').textContent='本機唯讀 · '+['Codex','Claude'].map(name=>
    name+' '+(health[view.monitor[name]] || agents.filter(a=>a.name===name).length+' 位')).join('、');
  state.liveConnected=true;
  renderLogs();
  refresh();
}

function startDashboard() {
  if (document.documentElement.dataset.online==='true') {
    import('./online.js').then(({startOffice})=>startOffice({
      show:showOffice,offline:()=>{state.liveConnected=false;refresh();}
    })).catch(()=>{
      $('pairStatus').hidden=false;
      $('pairStatus').textContent='連接模組無法載入，請由網站開啟。';
    });
  } else {
    connectLiveStream();
  }
}

// Boot
addLog('辦公室開門了');
startDashboard();
updateConnectionBadge();
renderSidebar();
renderOverlayTags();
requestAnimationFrame(mainLoop);
// Relative times and naps move on even when nothing is reported.
setInterval(()=>{ if (!document.hidden) { renderSidebar(); renderOverlayTags(); } },20000);
