(() => {
  if (!new URLSearchParams(location.search).has("demo")) return;

  const now = Date.now();
  const icon = (letter, color) => `data:image/svg+xml,${encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32">
      <rect width="32" height="32" rx="7" fill="${color}"/>
      <text x="16" y="21" text-anchor="middle" font-family="Arial" font-size="15" font-weight="700" fill="white">${letter}</text>
    </svg>
  `)}`;

  const tabs = [
    { id: 101, windowId: 1, title: "tabflow: Smart tab workspace", url: "https://github.com/QWE38qwe/tabflow", favIconUrl: icon("G", "#24292f"), lastAccessed: now - 2 * 60000 },
    { id: 102, windowId: 1, title: "TabFlow interface exploration", url: "https://www.figma.com/design/tabflow", favIconUrl: icon("F", "#a259ff"), lastAccessed: now - 8 * 60000 },
    { id: 103, windowId: 1, title: "Product launch checklist", url: "https://www.notion.so/tabflow-launch", favIconUrl: icon("N", "#333333"), lastAccessed: now - 18 * 60000 },
    { id: 104, windowId: 1, title: "Chrome Extensions documentation", url: "https://developer.chrome.com/docs/extensions", favIconUrl: icon("C", "#4285f4"), lastAccessed: now - 36 * 60000 },
    { id: 105, windowId: 2, title: "TabFlow user feedback", url: "https://docs.google.com/spreadsheets/d/tabflow-feedback", favIconUrl: icon("S", "#0f9d58"), lastAccessed: now - 65 * 60000 },
    { id: 106, windowId: 2, title: "Inbox - TabFlow beta", url: "https://mail.google.com/mail/u/0/#inbox", favIconUrl: icon("M", "#d34b40"), lastAccessed: now - 92 * 60000 },
    { id: 107, windowId: 2, title: "DeepSeek API documentation", url: "https://api-docs.deepseek.com/", favIconUrl: icon("D", "#5456d6"), lastAccessed: now - 180 * 60000 },
    { id: 108, windowId: 2, title: "Chrome Extensions documentation", url: "https://developer.chrome.com/docs/extensions", favIconUrl: icon("C", "#4285f4"), lastAccessed: now - 260 * 60000 }
  ];

  const customRules = [
    { id: "demo-github", category: "代码与开发", matchType: "prefix", pattern: "https://github.com/", enabled: true },
    { id: "demo-design", category: "设计资料", matchType: "domain", pattern: "figma.com", enabled: true },
    { id: "demo-docs", category: "文档与协作", matchType: "contains", pattern: "docs", enabled: true }
  ];

  const categories = {
    "https://github.com/QWE38qwe/tabflow": ["代码与开发", "rule", "demo-github"],
    "https://www.figma.com/design/tabflow": ["设计资料", "rule", "demo-design"],
    "https://www.notion.so/tabflow-launch": ["文档与协作", "ai"],
    "https://developer.chrome.com/docs/extensions": ["文档与协作", "rule", "demo-docs"],
    "https://docs.google.com/spreadsheets/d/tabflow-feedback": ["文档与协作", "rule", "demo-docs"],
    "https://mail.google.com/mail/u/0/#inbox": ["沟通", "ai"],
    "https://api-docs.deepseek.com/": ["AI 工具", "rule", "demo-docs"]
  };

  const categoryCache = Object.fromEntries(Object.entries(categories).map(([url, [category, source, ruleId]]) => {
    const tab = tabs.find(item => item.url === url);
    return [url, { title: tab?.title || "", category, source, ruleId, updatedAt: now }];
  }));

  const storage = {
    apiKey: "",
    model: "deepseek-chat",
    baseUrl: "https://api.deepseek.com",
    autoClassify: true,
    semanticSearch: true,
    dataScope: "title_path",
    bookmarkFolder: "TabFlow",
    pinnedUrls: [tabs[0].url, tabs[1].url],
    categoryCache,
    customRules
  };

  const storageListeners = [];
  globalThis.chrome = {
    runtime: {
      getURL: (path = "") => `chrome-extension://tabflow-demo/${path}`,
      openOptionsPage: () => { location.href = "options.html?demo=1#classification"; }
    },
    storage: {
      local: {
        get: async defaults => ({ ...(defaults || {}), ...storage }),
        set: async values => {
          const changes = {};
          for (const [key, value] of Object.entries(values)) {
            changes[key] = { oldValue: storage[key], newValue: value };
            storage[key] = value;
          }
          storageListeners.forEach(listener => listener(changes, "local"));
        }
      },
      onChanged: { addListener: listener => storageListeners.push(listener) }
    },
    tabs: {
      query: async () => tabs.map(tab => ({ ...tab })),
      update: async () => ({}),
      remove: async () => {},
      move: async () => ({})
    },
    windows: {
      update: async () => ({}),
      create: async () => ({ id: 3 })
    },
    bookmarks: {
      getTree: async () => [{ id: "0", children: [{ id: "1", title: "Bookmarks", children: [] }] }],
      create: async value => ({ id: String(Date.now()), ...value }),
      getChildren: async () => []
    }
  };
})();
