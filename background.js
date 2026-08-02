const MANAGER_URL = chrome.runtime.getURL("manager.html");

async function openManager() {
  const existing = await chrome.tabs.query({ url: `${MANAGER_URL}*` });
  if (existing[0]) {
    await chrome.windows.update(existing[0].windowId, { focused: true });
    await chrome.tabs.update(existing[0].id, { active: true });
    return;
  }
  await chrome.tabs.create({ url: MANAGER_URL });
}

chrome.action.onClicked.addListener(openManager);
chrome.commands.onCommand.addListener((command) => {
  if (command === "open-manager") openManager();
});
