const DEFAULTS = {
  apiKey: "",
  model: "deepseek-chat",
  baseUrl: "https://api.deepseek.com",
  autoClassify: true,
  semanticSearch: true,
  dataScope: "title_path",
  bookmarkFolder: "TabFlow",
  customRules: []
};

const MATCH_TYPE_LABELS = {
  prefix: "网址开头是",
  domain: "域名是",
  contains: "网址包含"
};

const MATCH_TYPE_HINTS = {
  prefix: "示例：https://github.com/",
  domain: "示例：github.com",
  contains: "示例：/pull/"
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const escapeHtml = (value = "") => String(value).replace(/[&<>'"]/g, (char) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  "'": "&#39;",
  '"': "&quot;"
}[char]));

let settings = { ...DEFAULTS };
let rules = [];

function normalizeRules(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((rule) => rule && rule.category && rule.pattern)
    .map((rule, index) => ({
      id: String(rule.id || `rule-${Date.now()}-${index}`),
      category: String(rule.category).trim().slice(0, 20),
      matchType: MATCH_TYPE_LABELS[rule.matchType] ? rule.matchType : "prefix",
      pattern: String(rule.pattern).trim(),
      enabled: rule.enabled !== false
    }));
}

async function load() {
  settings = { ...DEFAULTS, ...await chrome.storage.local.get(DEFAULTS) };
  rules = normalizeRules(settings.customRules);

  for (const key of Object.keys(DEFAULTS)) {
    if (key === "customRules") continue;
    const element = $(`#${key}`);
    if (!element) continue;
    element.type === "checkbox" ? element.checked = Boolean(settings[key]) : element.value = settings[key];
  }

  renderRules();
  bindEvents();
  setupAnchorNav();

  const legacySection = new URLSearchParams(location.search).get("section");
  if (["api", "classification", "privacy"].includes(legacySection)) {
    history.replaceState(null, "", `${location.pathname}#${legacySection}`);
    requestAnimationFrame(() => document.getElementById(legacySection)?.scrollIntoView());
  }
}

function bindEvents() {
  $("#settingsForm").addEventListener("submit", saveSettings);
  $("#toggleKey").addEventListener("click", toggleKeyVisibility);
  $("#clearKey").addEventListener("click", clearKey);
  $("#testKey").addEventListener("click", testConnection);
  $("#addRule").addEventListener("click", () => openRuleDialog());
  $("#closeRuleDialog").addEventListener("click", closeRuleDialog);
  $("#cancelRule").addEventListener("click", closeRuleDialog);
  $("#ruleForm").addEventListener("submit", saveRule);
  $("#ruleMatchType").addEventListener("change", updateRulePatternHint);
  $("#ruleList").addEventListener("click", handleRuleAction);
  $("#ruleList").addEventListener("change", handleRuleToggle);
  $("#ruleDialog").addEventListener("click", (event) => {
    if (event.target === $("#ruleDialog")) closeRuleDialog();
  });
}

function setupAnchorNav() {
  const links = $$("[data-anchor]");
  const sections = $$("[data-settings-section]");

  links.forEach((link) => {
    link.addEventListener("click", () => setActiveAnchor(link.dataset.anchor));
  });

  if (!("IntersectionObserver" in window)) return;
  const observer = new IntersectionObserver((entries) => {
    const visible = entries
      .filter((entry) => entry.isIntersecting)
      .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (visible) setActiveAnchor(visible.target.id);
  }, { rootMargin: "-18% 0px -58% 0px", threshold: [0, 0.2, 0.5] });
  sections.forEach((section) => observer.observe(section));
}

function setActiveAnchor(name) {
  $$("[data-anchor]").forEach((link) => {
    const active = link.dataset.anchor === name;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  });
}

async function saveSettings(event) {
  event.preventDefault();
  const data = {};
  for (const key of Object.keys(DEFAULTS)) {
    if (key === "customRules") continue;
    const element = $(`#${key}`);
    if (!element) continue;
    data[key] = element.type === "checkbox" ? element.checked : element.value.trim();
  }
  await chrome.storage.local.set(data);
  settings = { ...settings, ...data };
  $("#saveState").textContent = "已保存";
  setTimeout(() => { $("#saveState").textContent = ""; }, 1800);
  toast("设置已保存");
}

function toggleKeyVisibility() {
  const input = $("#apiKey");
  input.type = input.type === "password" ? "text" : "password";
  $("#toggleKey").textContent = input.type === "password" ? "显示" : "隐藏";
}

async function clearKey() {
  $("#apiKey").value = "";
  await chrome.storage.local.set({ apiKey: "" });
  settings.apiKey = "";
  toast("密钥已删除");
}

async function testConnection() {
  const key = $("#apiKey").value.trim();
  const base = $("#baseUrl").value.replace(/\/$/, "");
  if (!key) {
    toast("请先填写 API Key");
    return;
  }

  $("#testStatus").textContent = "正在测试连接…";
  try {
    const response = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: $("#model").value,
        messages: [{ role: "user", content: "只回复 OK" }],
        max_tokens: 4
      })
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    $("#testStatus").textContent = "连接成功，API Key 可用。";
    toast("连接成功");
  } catch (error) {
    $("#testStatus").textContent = `连接失败：${error.message}`;
  }
}

function renderRules() {
  const enabledCount = rules.filter((rule) => rule.enabled).length;
  $("#ruleSummary").textContent = `${rules.length} 条 · ${enabledCount} 启用`;

  if (!rules.length) {
    $("#ruleList").innerHTML = `
      <div class="rules-empty">
        <span>暂无规则</span>
        <button type="button" class="button" data-rule-action="add">新增规则</button>
      </div>`;
    return;
  }

  $("#ruleList").innerHTML = rules.map((rule, index) => `
    <article class="rule-card ${rule.enabled ? "" : "disabled"}" data-rule-id="${escapeHtml(rule.id)}">
      <div class="rule-priority"><span>${String(index + 1).padStart(2, "0")}</span></div>
      <div class="rule-copy">
        <div class="rule-title">
          <strong>${escapeHtml(rule.category)}</strong>
          <span class="rule-type">${MATCH_TYPE_LABELS[rule.matchType]}</span>
        </div>
        <code title="${escapeHtml(rule.pattern)}">${escapeHtml(rule.pattern)}</code>
      </div>
      <label class="compact-switch" title="${rule.enabled ? "停用规则" : "启用规则"}">
        <input type="checkbox" data-rule-toggle ${rule.enabled ? "checked" : ""}>
        <span></span>
      </label>
      <div class="rule-order-actions">
        <button type="button" data-rule-action="up" aria-label="提高优先级" title="提高优先级" ${index === 0 ? "disabled" : ""}>上移</button>
        <button type="button" data-rule-action="down" aria-label="降低优先级" title="降低优先级" ${index === rules.length - 1 ? "disabled" : ""}>下移</button>
      </div>
      <div class="rule-actions">
        <button type="button" data-rule-action="edit">编辑</button>
        <button type="button" class="delete" data-rule-action="delete">删除</button>
      </div>
    </article>`).join("");
}

function openRuleDialog(rule = null) {
  $("#ruleDialogTitle").textContent = rule ? "编辑匹配规则" : "新增匹配规则";
  $("#ruleId").value = rule?.id || "";
  $("#ruleCategory").value = rule?.category || "";
  $("#ruleMatchType").value = rule?.matchType || "prefix";
  $("#rulePattern").value = rule?.pattern || "";
  $("#ruleEnabled").checked = rule?.enabled !== false;
  updateRulePatternHint();
  $("#ruleDialog").showModal();
  requestAnimationFrame(() => $("#ruleCategory").focus());
}

function closeRuleDialog() {
  $("#ruleDialog").close();
  $("#ruleForm").reset();
  $("#ruleId").value = "";
}

function updateRulePatternHint() {
  const matchType = $("#ruleMatchType").value;
  $("#rulePatternHint").textContent = MATCH_TYPE_HINTS[matchType];
  $("#rulePattern").placeholder = matchType === "domain" ? "github.com" : matchType === "contains" ? "/pull/" : "https://github.com/";
}

async function saveRule(event) {
  event.preventDefault();
  const id = $("#ruleId").value;
  const category = $("#ruleCategory").value.trim();
  const matchType = $("#ruleMatchType").value;
  const pattern = $("#rulePattern").value.trim();

  if (!category || !pattern) {
    toast("请填写分类名称和匹配内容");
    return;
  }

  const duplicate = rules.some((rule) =>
    rule.id !== id &&
    rule.matchType === matchType &&
    rule.pattern.toLowerCase() === pattern.toLowerCase()
  );
  if (duplicate) {
    toast("已存在相同的匹配条件");
    return;
  }

  const nextRule = {
    id: id || (crypto.randomUUID ? crypto.randomUUID() : `rule-${Date.now()}`),
    category: category.slice(0, 20),
    matchType,
    pattern,
    enabled: $("#ruleEnabled").checked
  };

  if (id) {
    rules = rules.map((rule) => rule.id === id ? nextRule : rule);
  } else {
    rules = [...rules, nextRule];
  }

  await persistRules();
  closeRuleDialog();
  toast(id ? "规则已更新" : "规则已创建");
}

async function handleRuleAction(event) {
  const actionButton = event.target.closest("[data-rule-action]");
  if (!actionButton) return;
  const action = actionButton.dataset.ruleAction;
  if (action === "add") {
    openRuleDialog();
    return;
  }

  const card = actionButton.closest("[data-rule-id]");
  const id = card?.dataset.ruleId;
  const index = rules.findIndex((rule) => rule.id === id);
  if (index < 0) return;

  if (action === "edit") {
    openRuleDialog(rules[index]);
    return;
  }

  if (action === "delete") {
    if (!confirm(`删除“${rules[index].category}”匹配规则？`)) return;
    rules = rules.filter((rule) => rule.id !== id);
    await persistRules();
    toast("规则已删除");
    return;
  }

  const targetIndex = action === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= rules.length) return;
  [rules[index], rules[targetIndex]] = [rules[targetIndex], rules[index]];
  await persistRules();
  toast("规则优先级已更新");
}

async function handleRuleToggle(event) {
  if (!event.target.matches("[data-rule-toggle]")) return;
  const id = event.target.closest("[data-rule-id]")?.dataset.ruleId;
  rules = rules.map((rule) => rule.id === id ? { ...rule, enabled: event.target.checked } : rule);
  await persistRules();
  toast(event.target.checked ? "规则已启用" : "规则已停用");
}

async function persistRules() {
  rules = normalizeRules(rules);
  settings.customRules = rules;
  const { categoryCache = {} } = await chrome.storage.local.get({ categoryCache: {} });
  const nextCache = Object.fromEntries(
    Object.entries(categoryCache).filter(([, entry]) => entry?.source !== "rule")
  );
  await chrome.storage.local.set({ customRules: rules, categoryCache: nextCache });
  renderRules();
}

function toast(text) {
  const element = document.createElement("div");
  element.className = "toast";
  element.textContent = text;
  $("#toastRegion").append(element);
  setTimeout(() => element.remove(), 2800);
}

load();
