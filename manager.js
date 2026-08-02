const DEFAULTS = { apiKey: "", model: "deepseek-chat", baseUrl: "https://api.deepseek.com", autoClassify: true, semanticSearch: true, dataScope: "title_path", bookmarkFolder: "TabFlow", pinnedUrls: [], categoryCache: {}, customRules: [] };
const state = { tabs: [], settings: { ...DEFAULTS }, selected: new Set(), view: "all", category: null, windowId: null, query: "", semanticIds: null, categories: {}, sort: "recent" };
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const escapeHtml = (v = "") => String(v).replace(/[&<>'"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]));
const domainOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, "") || "本地页面"; } catch { return "浏览器页面"; } };
const relativeTime = (ts) => { const m = Math.max(0, Math.floor((Date.now() - (ts || 0)) / 60000)); return m < 1 ? "刚刚" : m < 60 ? `${m} 分钟前` : m < 1440 ? `${Math.floor(m/60)} 小时前` : `${Math.floor(m/1440)} 天前`; };
const isManager = (tab) => tab.url?.startsWith(chrome.runtime.getURL(""));

async function load() {
  state.settings = { ...DEFAULTS, ...await chrome.storage.local.get(DEFAULTS) };
  state.tabs = (await chrome.tabs.query({})).filter(t => !isManager(t));
  buildCategories();
  bindEvents();
  render();
  if (state.settings.autoClassify) classifyTabs(false);
  else setAiStatus("自动分类已暂停", false);
}

function buildCategories() {
  state.categories = {};
  for (const tab of state.tabs) {
    delete tab.category;
    const cached = state.settings.categoryCache[tab.url];
    if (cached?.category) {
      tab.category = cached.category;
      (state.categories[tab.category] ||= []).push(tab.id);
    }
  }
}

function duplicateGroups() {
  const map = new Map();
  state.tabs.forEach(t => { const a = map.get(t.url) || []; a.push(t); map.set(t.url, a); });
  return [...map.entries()].filter(([, tabs]) => tabs.length > 1).map(([url, tabs]) => ({ url, tabs: tabs.sort((a,b)=>(b.lastAccessed||0)-(a.lastAccessed||0)) }));
}

function fuzzyScore(tab, raw) {
  const query = raw.trim().toLowerCase(); if (!query) return 1;
  const text = `${tab.title || ""} ${tab.url || ""} ${tab.category || ""}`.toLowerCase();
  if (text.includes(query)) return 1000 - text.indexOf(query);
  const compact = query.replace(/\s+/g, ""); let pos = -1, score = 0, streak = 0;
  for (const char of compact) { const next = text.indexOf(char, pos + 1); if (next < 0) return 0; streak = next === pos + 1 ? streak + 1 : 0; score += 12 + streak * 4 - Math.min(8, next - pos); pos = next; }
  const words = query.split(/\s+/).filter(Boolean); const wordHits = words.filter(w => text.includes(w)).length;
  return score + wordHits * 80;
}

function visibleTabs() {
  let tabs = [...state.tabs]; const pinned = new Set(state.settings.pinnedUrls);
  if (state.view === "pinned") tabs = tabs.filter(t => pinned.has(t.url));
  if (state.view === "duplicates") { const ids = new Set(duplicateGroups().flatMap(g => g.tabs.map(t => t.id))); tabs = tabs.filter(t => ids.has(t.id)); }
  if (state.view === "category") tabs = tabs.filter(t => t.category === state.category);
  if (state.view === "window") tabs = tabs.filter(t => t.windowId === state.windowId);
  if (state.semanticIds) tabs = tabs.filter(t => state.semanticIds.has(t.id));
  else if (state.query) tabs = tabs.map(t => ({...t, _score: fuzzyScore(t, state.query)})).filter(t => t._score > 0).sort((a,b)=>b._score-a._score);
  if (!state.query && !state.semanticIds) tabs.sort(state.sort === "title" ? (a,b)=>(a.title||"").localeCompare(b.title||"") : state.sort === "domain" ? (a,b)=>domainOf(a.url).localeCompare(domainOf(b.url)) : (a,b)=>(b.lastAccessed||0)-(a.lastAccessed||0));
  return tabs.sort((a,b) => Number(pinned.has(b.url)) - Number(pinned.has(a.url)));
}

function render() {
  renderNav();
  const tabs = visibleTabs(), pinned = new Set(state.settings.pinnedUrls), duplicates = duplicateGroups();
  $("#allCount").textContent = state.tabs.length; $("#pinnedCount").textContent = state.tabs.filter(t=>pinned.has(t.url)).length; $("#duplicateCount").textContent = duplicates.length;
  $("#tabMetric").textContent = state.tabs.length; $("#pinnedMetric").textContent = state.tabs.filter(t=>pinned.has(t.url)).length; $("#duplicateMetric").textContent = duplicates.reduce((n,g)=>n+g.tabs.length-1,0);
  $("#resultSummary").textContent = state.semanticIds ? `AI 找到 ${tabs.length} 个相关页面` : state.query ? `模糊匹配到 ${tabs.length} 个页面` : `${tabs.length} 个页面`;
  $("#viewTitle").textContent = state.semanticIds ? `“${state.query}”的语义结果` : state.view === "category" ? state.category : state.view === "pinned" ? "已置顶" : state.view === "duplicates" ? "重复页面" : state.view === "window" ? `窗口 ${windowIndex(state.windowId)}` : "全部标签";
  $("#viewSubtitle").textContent = state.view === "duplicates" ? "严格按完整 URL 分组，并保留最近访问的页面。" : state.semanticIds ? "DeepSeek 根据搜索意图理解并筛选了当前页面。" : "把散落的注意力，重新整理成清晰的工作流。";
  $("#content").innerHTML = state.view === "duplicates" && !state.query ? renderDuplicates(duplicates) : renderList(tabs, pinned);
  $("#selectionCount").textContent = state.selected.size; $("#selectionBar").classList.toggle("visible", state.selected.size > 0);
  $$(".nav-item").forEach(el => el.classList.toggle("active", el.dataset.view === state.view && (state.view !== "category" || el.dataset.category === state.category) && (state.view !== "window" || Number(el.dataset.window) === state.windowId)));
}

function renderNav() {
  const entries = Object.entries(state.categories).sort((a,b)=>b[1].length-a[1].length);
  const hasRules = Array.isArray(state.settings.customRules) && state.settings.customRules.some(rule => rule?.enabled !== false);
  $("#categoryNav").innerHTML = entries.length ? entries.map(([name, ids], i)=>`<button class="nav-item" data-view="category" data-category="${escapeHtml(name)}"><span class="category-dot c${i%6}"></span><b>${escapeHtml(name)}</b><em>${ids.length}</em><i class="cat-more" data-category-action="${escapeHtml(name)}">⋯</i></button>`).join("") : `<div class="nav-empty">${state.settings.apiKey ? "等待自动分类…" : hasRules ? "暂无规则匹配页面" : "配置规则或 API 后自动整理"}</div>`;
  const windows = [...new Set(state.tabs.map(t=>t.windowId))];
  $("#windowNav").innerHTML = windows.map((id,i)=>`<button class="nav-item" data-view="window" data-window="${id}"><span>▱</span><b>窗口 ${i+1}</b><em>${state.tabs.filter(t=>t.windowId===id).length}</em></button>`).join("");
}

function renderList(tabs, pinned) {
  if (!tabs.length) return `<div class="empty"><div class="empty-art">⌕</div><h2>没有找到页面</h2><p>${state.query && state.settings.apiKey ? "按 Enter 让 AI 理解你的搜索意图。" : "换个关键词，或返回全部标签。"}</p></div>`;
  return `<div class="tab-list">${tabs.map(tab => `<article class="tab-row ${state.selected.has(tab.id)?"selected":""}" data-id="${tab.id}">
    <button class="row-check" data-action="select" aria-label="选择">${state.selected.has(tab.id)?"✓":""}</button>
    <img class="favicon" src="${escapeHtml(tab.favIconUrl || "")}" alt="" data-fallback="${escapeHtml(domainOf(tab.url)[0]?.toUpperCase() || "T")}">
    <button class="tab-copy" data-action="activate"><strong>${escapeHtml(tab.title || "未命名页面")}</strong><span>${escapeHtml(domainOf(tab.url))}<i>·</i>${escapeHtml(tab.category || `窗口 ${windowIndex(tab.windowId)}`)}</span></button>
    <time>${relativeTime(tab.lastAccessed)}</time>
    <button class="row-action pin ${pinned.has(tab.url)?"active":""}" data-action="pin" title="${pinned.has(tab.url)?"取消置顶":"置顶"}">↑</button>
    <button class="row-action" data-action="bookmark" title="收藏">☆</button>
    <button class="row-action" data-action="close" title="关闭">×</button>
  </article>`).join("")}</div>`;
}

function renderDuplicates(groups) {
  if (!groups.length) return `<div class="empty"><div class="empty-art success">✓</div><h2>没有重复页面</h2><p>你的工作区很整洁。</p></div>`;
  return `<div class="duplicate-list">${groups.map((g,i)=>`<section class="duplicate-group"><header><div><span>重复组 ${i+1}</span><strong>${escapeHtml(domainOf(g.url))}</strong><small title="${escapeHtml(g.url)}">${escapeHtml(g.url)}</small></div><button data-clean-group="${i}">清理这一组</button></header>${g.tabs.map((t,n)=>`<div class="duplicate-row ${n===0?"keep":""}"><b>${n===0?"✓ 保留":"× 关闭"}</b><span>${escapeHtml(t.title || "未命名页面")}</span><em>窗口 ${windowIndex(t.windowId)} · ${relativeTime(t.lastAccessed)}</em></div>`).join("")}</section>`).join("")}</div>`;
}

function windowIndex(id) { return [...new Set(state.tabs.map(t=>t.windowId))].indexOf(id)+1; }

function bindEvents() {
  $("#settingsButton").onclick = () => chrome.runtime.openOptionsPage(); $("#brandButton").onclick = () => switchView("all"); $("#refreshButton").onclick = refresh;
  $("#searchInput").addEventListener("input", e => { state.query=e.target.value; state.semanticIds=null; render(); });
  $("#searchInput").addEventListener("keydown", e => { if(e.key==="Enter" && state.query) semanticSearch(); });
  document.addEventListener("keydown", e => { if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){e.preventDefault();$("#searchInput").focus();} if(e.key==="Escape"){state.selected.clear();render();} });
  document.addEventListener("click", handleClick); $("#sortSelect").onchange=e=>{state.sort=e.target.value;render();};
  $("#dedupeButton").onclick = () => confirmDedupe(); $("#classifyButton").onclick = () => classifyTabs(true); $("#selectAllButton").onclick = toggleSelectAll;
}

async function handleClick(e) {
  const nav=e.target.closest(".nav-item"); if(nav && !e.target.closest(".cat-more")){ switchView(nav.dataset.view, nav); return; }
  const row=e.target.closest(".tab-row"), action=e.target.closest("[data-action]")?.dataset.action;
  if(row&&action){ const tab=state.tabs.find(t=>t.id===Number(row.dataset.id)); await rowAction(action,tab); return; }
  const bulk=e.target.closest("[data-bulk]")?.dataset.bulk; if(bulk){await bulkAction(bulk);return;}
  const metric=e.target.closest("[data-metric]")?.dataset.metric; if(metric) switchView(metric==="tabs"?"all":metric);
  if(e.target.dataset.cleanGroup!==undefined) confirmDedupe(Number(e.target.dataset.cleanGroup));
  if(e.target.closest(".cat-more")){ e.stopPropagation(); confirmCategoryClose(e.target.closest(".cat-more").dataset.categoryAction); }
}

function switchView(view, el={}) { state.view=view; state.category=el.dataset?.category||null; state.windowId=el.dataset?.window?Number(el.dataset.window):null; state.query="";state.semanticIds=null;$("#searchInput").value="";render(); }
async function refresh(){state.tabs=(await chrome.tabs.query({})).filter(t=>!isManager(t));buildCategories();render();toast("标签页已刷新");}

async function rowAction(action, tab) {
  if(action==="select"){state.selected.has(tab.id)?state.selected.delete(tab.id):state.selected.add(tab.id);render();}
  if(action==="activate"){await chrome.windows.update(tab.windowId,{focused:true});await chrome.tabs.update(tab.id,{active:true});}
  if(action==="pin") await togglePin([tab]);
  if(action==="bookmark") await bookmarkTabs([tab]);
  if(action==="close") await closeTabs([tab.id]);
}
async function togglePin(tabs){const set=new Set(state.settings.pinnedUrls);const shouldPin=tabs.some(t=>!set.has(t.url));tabs.forEach(t=>shouldPin?set.add(t.url):set.delete(t.url));state.settings.pinnedUrls=[...set];await chrome.storage.local.set({pinnedUrls:state.settings.pinnedUrls});render();toast(shouldPin?"已置顶":"已取消置顶");}
async function closeTabs(ids){await chrome.tabs.remove(ids);state.tabs=state.tabs.filter(t=>!ids.includes(t.id));ids.forEach(id=>state.selected.delete(id));buildCategories();render();toast(`已关闭 ${ids.length} 个页面`);}

async function bulkAction(action){const tabs=state.tabs.filter(t=>state.selected.has(t.id));if(action==="pin")await togglePin(tabs);if(action==="bookmark")await bookmarkTabs(tabs);if(action==="close")await confirmAction(`关闭 ${tabs.length} 个页面？`,`此操作会关闭选中的页面。`,()=>closeTabs(tabs.map(t=>t.id)));if(action==="window"&&tabs.length){const first=tabs[0];const win=await chrome.windows.create({tabId:first.id});for(const t of tabs.slice(1))await chrome.tabs.move(t.id,{windowId:win.id,index:-1});state.selected.clear();await refresh();}}
function toggleSelectAll(){const tabs=visibleTabs();const all=tabs.every(t=>state.selected.has(t.id));tabs.forEach(t=>all?state.selected.delete(t.id):state.selected.add(t.id));render();}

async function getBookmarkFolder() { const tree=await chrome.bookmarks.getTree();const target=state.settings.bookmarkFolder||"TabFlow";let found;const walk=nodes=>nodes.some(n=>{if(n.url)return false;if(n.title===target){found=n;return true;}return walk(n.children||[]);});walk(tree);return found||chrome.bookmarks.create({parentId:"1",title:target}); }
async function bookmarkTabs(tabs){const folder=await getBookmarkFolder();const children=await chrome.bookmarks.getChildren(folder.id);const urls=new Set(children.map(x=>x.url));let count=0;for(const tab of tabs){if(!urls.has(tab.url)){await chrome.bookmarks.create({parentId:folder.id,title:tab.title||tab.url,url:tab.url});urls.add(tab.url);count++;}}toast(`已收藏 ${count} 个页面${count<tabs.length?`，跳过 ${tabs.length-count} 个重复项`:""}`);}

function confirmDedupe(index=null){const groups=duplicateGroups();const target=index===null?groups:groups[index]?[groups[index]]:[];const ids=target.flatMap(g=>g.tabs.slice(1).map(t=>t.id));if(!ids.length){toast("没有可清理的重复页面");return;}confirmAction(`关闭 ${ids.length} 个重复页面？`,`每组将保留最近访问的一页，严格按完整 URL 判断。`,()=>closeTabs(ids),"清理重复页");}
function confirmCategoryClose(category){const tabs=state.tabs.filter(t=>t.category===category),pinned=new Set(state.settings.pinnedUrls),ids=tabs.filter(t=>!pinned.has(t.url)).map(t=>t.id);confirmAction(`关闭“${category}”中的页面？`,`将关闭 ${ids.length} 个页面，并保留其中 ${tabs.length-ids.length} 个置顶页面。`,()=>closeTabs(ids),`关闭 ${ids.length} 个页面`);}
function confirmAction(title,desc,onConfirm,label="确认关闭"){const d=$("#dialog");$("#dialogBody").innerHTML=`<div class="dialog-icon">!</div><h2>${escapeHtml(title)}</h2><p>${escapeHtml(desc)}</p><div class="dialog-actions"><button value="cancel">取消</button><button value="confirm" class="danger">${escapeHtml(label)}</button></div>`;d.showModal();d.addEventListener("close",()=>{if(d.returnValue==="confirm")onConfirm();},{once:true});}

async function deepseek(messages, temperature=0.1) { const base=state.settings.baseUrl.replace(/\/$/,"");const r=await fetch(`${base}/chat/completions`,{method:"POST",headers:{"Content-Type":"application/json","Authorization":`Bearer ${state.settings.apiKey}`},body:JSON.stringify({model:state.settings.model,messages,temperature,response_format:{type:"json_object"}})});if(!r.ok)throw new Error(`API ${r.status}`);const data=await r.json();return JSON.parse(data.choices[0].message.content); }
function aiTabPayload(t){if(state.settings.dataScope==="title")return{id:t.id,title:t.title};if(state.settings.dataScope==="domain")return{id:t.id,domain:domainOf(t.url)};try{const u=new URL(t.url);return{id:t.id,title:t.title,url:`${u.hostname}${u.pathname}`};}catch{return{id:t.id,title:t.title,url:t.url};}}
function normalizedRules(){return Array.isArray(state.settings.customRules)?state.settings.customRules.filter(rule=>rule&&rule.enabled!==false&&rule.category&&rule.pattern):[];}
function matchingRule(tab){const url=String(tab.url||""),lowerUrl=url.toLowerCase();for(const rule of normalizedRules()){const pattern=String(rule.pattern).trim().toLowerCase();if(!pattern)continue;if(rule.matchType==="contains"&&lowerUrl.includes(pattern))return rule;if(rule.matchType==="domain"){try{const host=new URL(url).hostname.toLowerCase().replace(/^www\./,"");let expected=pattern;try{expected=new URL(pattern.includes("://")?pattern:`https://${pattern}`).hostname.toLowerCase();}catch{}expected=expected.replace(/^www\./,"").replace(/^\.+|\.+$/g,"");if(host===expected||host.endsWith(`.${expected}`))return rule;}catch{}}if((!rule.matchType||rule.matchType==="prefix")&&lowerUrl.startsWith(pattern))return rule;}return null;}
function applyCustomRules(cache){const matchedIds=new Set();let changed=false;for(const tab of state.tabs){const rule=matchingRule(tab),current=cache[tab.url];if(rule){matchedIds.add(tab.id);const category=String(rule.category).trim().slice(0,20);if(!current||current.title!==tab.title||current.category!==category||current.source!=="rule"||current.ruleId!==rule.id){cache[tab.url]={title:tab.title,category,source:"rule",ruleId:rule.id,updatedAt:Date.now()};changed=true;}}else if(current?.source==="rule"){delete cache[tab.url];changed=true;}}return{matchedIds,changed};}
async function classifyTabs(force){const cache={...state.settings.categoryCache};const ruleResult=applyCustomRules(cache);state.settings.categoryCache=cache;if(ruleResult.changed){await chrome.storage.local.set({categoryCache:cache});buildCategories();render();}const unmatched=state.tabs.filter(tab=>!ruleResult.matchedIds.has(tab.id));const targets=force?unmatched:unmatched.filter(tab=>!cache[tab.url]||cache[tab.url].title!==tab.title);if(!targets.length){setAiStatus(ruleResult.matchedIds.size?`规则已匹配 ${ruleResult.matchedIds.size} 个页面`:"分类已是最新",false);if(force)toast(ruleResult.matchedIds.size?`规则已整理 ${ruleResult.matchedIds.size} 个页面`:"分类已是最新");return;}if(!state.settings.apiKey){buildCategories();render();setAiStatus(ruleResult.matchedIds.size?`规则已匹配 ${ruleResult.matchedIds.size} 个页面`:"未配置 AI",false);if(force)toast(ruleResult.matchedIds.size?`规则已整理 ${ruleResult.matchedIds.size} 个页面，其他页面需配置 API Key`:"请先配置匹配规则或 DeepSeek API Key");return;}setAiStatus(`正在整理 ${targets.length} 个页面`,true);try{const out=await deepseek([{role:"system",content:"你是标签页分类器。根据输入生成6-10个简洁、互斥的中文类目，并为每项分配类目。只返回JSON：{assignments:[{id:number,category:string}]}。无法判断归入其他。"},{role:"user",content:JSON.stringify(targets.map(aiTabPayload))}]);for(const a of out.assignments||[]){const tab=state.tabs.find(t=>t.id===a.id);if(tab&&a.category)cache[tab.url]={title:tab.title,category:String(a.category).slice(0,12),source:"ai",updatedAt:Date.now()};}state.settings.categoryCache=cache;await chrome.storage.local.set({categoryCache:cache});buildCategories();render();setAiStatus("自动分类完成",false);toast(`已整理 ${targets.length+ruleResult.matchedIds.size} 个页面`);}catch(e){setAiStatus("AI 分类失败",false);toast(`分类失败：${e.message}`);}}
async function semanticSearch(){if(!state.settings.apiKey||!state.settings.semanticSearch){toast("AI 语义搜索未启用");return;}setAiStatus("正在理解搜索意图",true);try{const out=await deepseek([{role:"system",content:"你是浏览器标签页语义搜索器。选出与用户意图相关的页面，只返回JSON：{ids:[number]}。宁缺毋滥。"},{role:"user",content:JSON.stringify({query:state.query,tabs:state.tabs.map(aiTabPayload)})}]);state.semanticIds=new Set((out.ids||[]).map(Number));render();setAiStatus("语义搜索完成",false);}catch(e){setAiStatus("语义搜索失败",false);toast(`语义搜索失败：${e.message}`);}}
function setAiStatus(text,loading){$("#aiStatus span:last-child").textContent=text;$("#aiStatus").classList.toggle("loading",loading);}
function toast(message){const el=document.createElement("div");el.className="toast";el.textContent=message;$("#toastRegion").append(el);setTimeout(()=>el.remove(),3200);}
document.addEventListener("error",e=>{if(e.target?.classList?.contains("favicon")){const span=document.createElement("span");span.className="favicon fallback";span.textContent=e.target.dataset.fallback;e.target.replaceWith(span);}},true);
chrome.storage.onChanged.addListener((changes,area)=>{if(area!=="local")return;for(const key of ["apiKey","model","baseUrl","autoClassify","semanticSearch","dataScope","bookmarkFolder","customRules"]){if(changes[key])state.settings[key]=changes[key].newValue??DEFAULTS[key];}if(changes.customRules||(changes.autoClassify&&state.settings.autoClassify))classifyTabs(false);if(changes.autoClassify&&!state.settings.autoClassify)setAiStatus("自动分类已暂停",false);});
load();
