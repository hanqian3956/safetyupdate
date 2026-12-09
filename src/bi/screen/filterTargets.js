import { getDataset, getField } from "../data/datasets.js";

const SHARED_FIELDS = new Set(["department", "app", "shift", "location"]);

const isTimeFilter = (kind) => kind === "time" || kind === "quarter";

export function filterDimension(widget, filter, dataset = getDataset(widget.data?.datasetId)) {
  if (!dataset) return null;

  const dimensions = widget.data?.dimensions ?? [];
  const fields = dimensions.map((dimension) => getField(dataset, dimension.field)).filter(Boolean);
  if (isTimeFilter(filter.kind)) {
    const times = fields.filter((field) => field.type === "datetime");
    return times.find((field) => field.key === dataset.timeField) ?? times[0] ?? null;
  }
  if (filter.kind === "department" || filter.kind === "app") {
    return fields.find((field) => field.key === filter.kind) ?? null;
  }
  if (filter.kind === "field" && (dataset.id === filter.datasetId || SHARED_FIELDS.has(filter.field))) {
    return fields.find((field) => field.key === filter.field) ?? null;
  }
  return null;
}

export function isFilterTarget(filter, widgetId) {
  // Missing ids mean automatic matching; an empty list means explicitly no targets.
  return !Array.isArray(filter.targetIds) || filter.targetIds.includes(widgetId);
}

function hasValue(value) {
  if (Array.isArray(value)) return value.length > 0;
  if (value && typeof value === "object") return Boolean(value.start || value.end);
  return value !== null && value !== undefined && value !== "";
}

export function filtersForWidget(widget, dataset, filters) {
  if (widget.data?.ignoreGlobal) return [];
  return filters.flatMap((filter) => {
    if (!isFilterTarget(filter, widget.id) || !hasValue(filter.value)) return [];
    const field = filterDimension(widget, filter, dataset);
    return field ? [{ field: field.key, op: isTimeFilter(filter.kind) ? "range" : "in", value: filter.value }] : [];
  });
}
