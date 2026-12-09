export const SPACE_LEVELS = ["井田", "水平/阶段", "采区（盘区）", "区段", "工作面"];
export const SPACE_STRUCTURE_KEY = "enterprise-space-structure";

const spaceNode = (id, name, children = []) => ({ id, name, children });
const DEFAULT_TREE = [
  spaceNode("seed-bajiaojing", "八角井矿", [
    spaceNode("seed-level-1", "一水平", [
      spaceNode("seed-district-1", "一采区（盘区）", [
        spaceNode("seed-section-150", "150m区段", [
          spaceNode("seed-section-150-face-1", "1#工作面"),
          spaceNode("seed-section-150-face-2", "2#工作面"),
        ]),
      ]),
      spaceNode("seed-district-2", "二采区", [
        spaceNode("seed-section-200", "200区段", [
          spaceNode("seed-section-200-face-1", "1#工作面"),
        ]),
      ]),
    ]),
    spaceNode("seed-level-2", "二水平", [
      spaceNode("seed-district-3", "三采区（盘区）", [
        spaceNode("seed-section-300", "300m区段", [
          spaceNode("seed-section-300-face-1", "301工作面"),
        ]),
      ]),
    ]),
  ]),
];

// 新增演示节点时合并到已保存的默认树，避免本地已编辑的空间架构被重置。
function mergeMissingNodes(nodes, defaults) {
  const current = Array.isArray(nodes) ? nodes : [];
  return [
    ...current.map((node) => {
      const fallback = defaults.find((item) => item.id === node.id);
      return fallback
        ? { ...node, children: mergeMissingNodes(node.children, fallback.children) }
        : { ...node, children: mergeMissingNodes(node.children, []) };
    }),
    ...defaults
      .filter((item) => !current.some((node) => node.id === item.id))
      .map((item) => structuredClone(item)),
  ];
}

function isLegacyDefaultTree(nodes, level = 0) {
  if (!Array.isArray(nodes)) return false;
  if (level === SPACE_LEVELS.length) return nodes.length === 0;
  const node = nodes[0];
  return nodes.length === 1 && node?.id === `default-space-${level}`
    && node.name === SPACE_LEVELS[level] && isLegacyDefaultTree(node.children, level + 1);
}

export function readSpaceStructure() {
  try {
    const saved = JSON.parse(localStorage.getItem(SPACE_STRUCTURE_KEY));
    if (Array.isArray(saved) && !isLegacyDefaultTree(saved)) return mergeMissingNodes(saved, DEFAULT_TREE);
  } catch {
    // Use the default structure if browser storage is unavailable.
  }
  return DEFAULT_TREE;
}

export function sendSpaceStructure(frame) {
  frame?.contentWindow?.postMessage({
    source: "workbench",
    type: "space-structure",
    nodes: readSpaceStructure(),
  }, window.location.origin);
}
