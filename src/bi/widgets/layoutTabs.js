export const DEFAULT_LAYOUT_TABS = [1, 2, 3].map((number) => ({
  id: `tab-${number}`,
  name: `标签页${number}`,
}));

export const LAYOUT_ROTATION_SPEEDS = [0.5, 1, 2];
const ROTATE_INTERVAL = 5000;

export function getLayoutRotationSpeed(speed) {
  return LAYOUT_ROTATION_SPEEDS.includes(speed) ? speed : 1;
}

export function getLayoutRotationInterval(speed) {
  return ROTATE_INTERVAL / getLayoutRotationSpeed(speed);
}

export function getLayoutTabs(style) {
  if (Array.isArray(style.tabs) && style.tabs.length && style.tabs.every((tab) => typeof tab?.id === "string")) return style.tabs;
  return DEFAULT_LAYOUT_TABS;
}

export function getLayoutTabName(tab, index) {
  return typeof tab.name === "string" && tab.name.trim() ? tab.name.trim() : `标签页${index + 1}`;
}

export function getDefaultLayoutTab(tabs, id) {
  return tabs.some((tab) => tab.id === id) ? id : tabs[0].id;
}

export function moveLayoutTab(tabs, sourceId, targetId) {
  const source = tabs.findIndex((tab) => tab.id === sourceId);
  const target = tabs.findIndex((tab) => tab.id === targetId);
  if (source < 0 || target < 0 || source === target) return tabs;
  const ordered = [...tabs];
  ordered.splice(target, 0, ordered.splice(source, 1)[0]);
  return ordered;
}
