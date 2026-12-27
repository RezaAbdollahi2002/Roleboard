// Only the user's toolbar click opens a separate, persistent review page.
// No content script, external messaging, storage permission or background polling.
chrome.action.onClicked.addListener((tab) => {
  if (tab.id) chrome.tabs.create({ url: chrome.runtime.getURL('review.html') + '?source=' + tab.id });
});
