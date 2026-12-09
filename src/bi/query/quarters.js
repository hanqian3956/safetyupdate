const QUARTER_NAMES = ["一", "二", "三", "四"];

export const QUARTER_PRESETS = [-3, -2, -1, 0, 1, 2].map((offset) => ({
  id: `quarter:${offset}`,
  offset,
  label: `当前季度${offset > 0 ? `+${offset}` : offset < 0 ? offset : ""}`,
}));

export const DEFAULT_QUARTER_OPTIONS = QUARTER_PRESETS.slice(0, 4).map(({ id }) => id);

export function getQuarterOptions(ids = DEFAULT_QUARTER_OPTIONS) {
  const selected = Array.isArray(ids) ? ids : DEFAULT_QUARTER_OPTIONS;
  return QUARTER_PRESETS.filter(({ id }) => selected.includes(id));
}

export function getDefaultQuarter(style) {
  return getQuarterOptions(style.quarterOptions).find(({ id }) => id === style.defaultQuarter)?.id ?? "";
}

export function resolveQuarter(id, now = Date.now()) {
  const preset = QUARTER_PRESETS.find((entry) => entry.id === id);
  if (!preset) return null;
  const date = new Date(now);
  const month = (Math.floor(date.getMonth() / 3) + preset.offset) * 3;
  const start = new Date(date.getFullYear(), month, 1);
  const end = new Date(date.getFullYear(), month + 3, 1);
  const year = String(start.getFullYear()).slice(-2);
  return {
    label: `${year}年${QUARTER_NAMES[start.getMonth() / 3]}季度`,
    range: [start.getTime(), end.getTime()],
  };
}
