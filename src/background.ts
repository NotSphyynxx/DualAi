/** Clicking the toolbar button opens the panel. Everything else happens in the panel. */
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
