import { getDefaultLayoutTab, getLayoutTabs } from "../widgets/layoutTabs.js";

export function groupWidgets(widgets) {
  const groups = new Map();
  for (const widget of widgets) {
    const parentId = widget.parentId || null;
    if (!groups.has(parentId)) groups.set(parentId, []);
    groups.get(parentId).push(widget);
  }
  return groups;
}

export function layoutTab(widget, selectedId) {
  return getDefaultLayoutTab(getLayoutTabs(widget.style), selectedId ?? widget.style.activeTabId);
}

export function layoutHeadingHeight(style) {
  if (style.tabsEnabled) return 48;
  return style.showTitle && typeof style.title === "string" && style.title.trim() ? 44 : 0;
}

export function layoutBody(widget) {
  const heading = layoutHeadingHeight(widget.style);
  return { x: widget.x, y: widget.y + heading, w: widget.w, h: Math.max(0, widget.h - heading) };
}

function intersection(a, b) {
  if (!a) return null;
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

/** Stage-relative geometry for the currently shown tabs; children are stored body-relative. */
export function widgetFrames(screen, selectedTabs = {}) {
  const groups = groupWidgets(screen.widgets);
  const frames = new Map();
  function walk(widgets, origin, clip, parentLocked) {
    for (const widget of widgets) {
      if (widget.hidden) continue;
      const box = { x: origin.x + widget.x, y: origin.y + widget.y, w: widget.w, h: widget.h };
      const locked = parentLocked || widget.locked;
      const body = widget.type === "layout" ? layoutBody({ ...widget, ...box }) : null;
      const bodyClip = body && intersection(clip, body);
      const frame = { widget, box, origin, clip: intersection(clip, box), locked, body, bodyClip };
      frames.set(widget.id, frame);
      if (body) {
        const tabId = layoutTab(widget, selectedTabs[widget.id]);
        walk((groups.get(widget.id) ?? []).filter((child) => child.tabId === tabId), body, bodyClip, locked);
      }
    }
  }
  walk(groups.get(null) ?? [], { x: 0, y: 0 }, { x: 0, y: 0, w: screen.width, h: screen.height }, false);
  return frames;
}

export function topLayoutAt(frames, point, excluded = new Set()) {
  return [...frames.values()].reverse().find(({ widget, body, bodyClip: box, locked }) =>
    box && body.w >= 20 && body.h >= 20 && !locked && !excluded.has(widget.id) && point.x >= box.x && point.x < box.x + box.w && point.y >= box.y && point.y < box.y + box.h,
  );
}

export function fitIntoLayout(box, frame) {
  const body = frame.body;
  const scale = Math.min(1, body.w / box.w, body.h / box.h);
  const w = Math.max(20, Math.floor(box.w * scale));
  const h = Math.max(20, Math.floor(box.h * scale));
  return {
    parentId: frame.widget.id,
    tabId: layoutTab(frame.widget),
    x: Math.round(Math.max(0, Math.min(box.x - body.x + (box.w - w) / 2, body.w - w))),
    y: Math.round(Math.max(0, Math.min(box.y - body.y + (box.h - h) / 2, body.h - h))),
    w, h,
  };
}

export function widgetDescendants(widgets, ids) {
  const groups = groupWidgets(widgets);
  const found = new Set();
  const visit = (id) => {
    if (found.has(id)) return;
    found.add(id);
    for (const child of groups.get(id) ?? []) visit(child.id);
  };
  for (const id of ids) visit(id);
  return found;
}

export function selectionRoots(widgets, ids) {
  const index = new Map(widgets.map((widget) => [widget.id, widget]));
  const selected = new Set(ids);
  return widgets.filter((widget) => {
    if (!selected.has(widget.id)) return false;
    for (let parent = index.get(widget.parentId); parent; parent = index.get(parent.parentId)) {
      if (selected.has(parent.id)) return false;
    }
    return true;
  });
}
