// Build a readable phone layout from the desktop canvas without changing the saved screen.
// Widgets remain bound to the same data and keep their ids, so runtime interactions still work.

import { getLayoutTabs } from "../widgets/layoutTabs.js";
import { layoutHeadingHeight } from "../screen/widgetLayout.js";

const MOBILE_WIDTH = { portrait: 390, landscape: 844 };
const GAP = 10;
const PADDING = { portrait: 14, landscape: 18 };

const CHART_TYPES = new Set(["bar", "line", "pie", "radar", "funnel", "gauge"]);
const SHORT_TYPES = new Set(["metric", "progress"]);

function estimatedHeight(widget, width, orientation) {
  if (SHORT_TYPES.has(widget.type)) return widget.type === "metric" ? 118 : 180;
  if (widget.type === "filter") return 42;
  if (widget.type === "title") return 76;
  if (widget.type === "clock") return 36;
  if (widget.type === "text") return 72;
  if (widget.type === "table") return 290;
  if (widget.type === "ticker") return 245;
  if (widget.type === "image" || widget.type === "space") return Math.round(width * .58);
  if (CHART_TYPES.has(widget.type)) return orientation === "portrait" ? 246 : 224;
  if (widget.type === "rank") return 228;
  return Math.max(100, Math.min(widget.h ?? 180, Math.round(width * .62)));
}

function ordered(widgets) {
  return [...widgets].sort((left, right) => left.y - right.y || left.x - right.x || left.id.localeCompare(right.id));
}

/**
 * Reflows each sibling group, including every layout tab. Child coordinates stay body-relative,
 * matching the existing canvas model.
 */
export function createMobileScreen(screen, orientation = "portrait") {
  const width = MOBILE_WIDTH[orientation] ?? MOBILE_WIDTH.portrait;
  const padding = PADDING[orientation] ?? PADDING.portrait;
  const widgets = screen.widgets.map((widget) => ({ ...widget, style: { ...widget.style }, data: { ...widget.data } }));
  const byId = new Map(widgets.map((widget) => [widget.id, widget]));
  const children = new Map();
  for (const widget of widgets) {
    const parentId = widget.parentId || null;
    if (!children.has(parentId)) children.set(parentId, []);
    children.get(parentId).push(widget);
  }

  const reflow = (parentId, availableWidth, nested = false) => {
    const all = children.get(parentId) ?? [];
    const parent = parentId ? byId.get(parentId) : null;
    const groups = parent?.type === "layout"
      ? getLayoutTabs(parent.style).map((tab) => all.filter((widget) => (widget.tabId || getLayoutTabs(parent.style)[0]?.id) === tab.id))
      : [all];
    let greatest = 0;

    for (const siblings of groups) {
      let y = nested ? 8 : padding;
      const list = ordered(siblings);
      const columns = orientation === "portrait" ? 2 : 4;
      for (let index = 0; index < list.length;) {
        const widget = list[index];
        if (SHORT_TYPES.has(widget.type)) {
          const row = [];
          while (index < list.length && SHORT_TYPES.has(list[index].type) && row.length < columns) row.push(list[index++]);
          const itemWidth = (availableWidth - GAP * (row.length - 1)) / row.length;
          const rowHeight = Math.max(...row.map((item) => estimatedHeight(item, itemWidth, orientation)));
          row.forEach((item, itemIndex) => {
            item.x = Math.round(itemIndex * (itemWidth + GAP));
            item.y = Math.round(y);
            item.w = Math.round(itemWidth);
            item.h = rowHeight;
          });
          y += rowHeight + GAP;
          continue;
        }

        index += 1;
        widget.x = 0;
        widget.y = Math.round(y);
        widget.w = availableWidth;
        if (widget.type === "layout") {
          const heading = layoutHeadingHeight(widget.style);
          const childWidth = Math.max(160, availableWidth - 16);
          const childHeight = reflow(widget.id, childWidth, true);
          widget.h = Math.max(heading + childHeight + 8, 116);
        } else {
          widget.h = estimatedHeight(widget, availableWidth, orientation);
        }
        y += widget.h + GAP;
      }
      greatest = Math.max(greatest, y - GAP + (nested ? 8 : padding));
    }
    return greatest;
  };

  const contentHeight = reflow(null, width - padding * 2);
  return {
    ...screen,
    width,
    height: Math.max(orientation === "portrait" ? 844 : 430, Math.ceil(contentHeight + padding)),
    widgets,
  };
}

