export const SYSTEM_PERMISSION_GROUP_ID = "system";
export const DATA_PERMISSION_SCOPES = ["全部", "本公司及以下", "本部门及以下", "仅自己"];

function configuredMenuNodes(appId, menus) {
  return (menus ?? []).flatMap((menu) => {
    const node = {
      name: menu.name,
      permissionKey: `app-config:${encodeURIComponent(appId)}:${encodeURIComponent(menu.id)}`,
    };
    if (menu.type !== "folder") return [node];
    const children = configuredMenuNodes(appId, menu.children);
    return children.length ? [{ ...node, children }] : [];
  });
}

export function createPermissionGroups(menuTree, configuredApps) {
  const applicationRoot = menuTree.find((node) => node.name === "应用");
  return [
    { id: SYSTEM_PERMISSION_GROUP_ID, name: "系统菜单", menus: menuTree.filter((node) => node !== applicationRoot) },
    ...(applicationRoot?.children ?? []).map((node) => ({
      id: `legacy:${node.name}`, name: node.name, parents: [applicationRoot.name, node.name], menus: node.children ?? [],
    })),
    ...configuredApps.map((app) => ({
      id: `app:${app.id}`, name: app.name, menus: configuredMenuNodes(app.id, app.menus),
    })),
  ];
}

export function permissionLeafIds(node) {
  return node.children?.length ? node.children.flatMap(permissionLeafIds) : [node.id];
}

export function selectDataPermissionTree(nodes, grants) {
  return nodes.flatMap((node) => {
    if (node.type === "page") {
      if (!grants.has(node.id) && !permissionLeafIds(node).some((id) => grants.has(id))) return [];
      return [{ id: node.id, name: node.name }];
    }
    if (node.type !== "menu") return [];
    const children = selectDataPermissionTree(node.children ?? [], grants);
    return children.length ? [{ id: node.id, name: node.name, children }] : [];
  });
}

export function setDataScopesForGroup(scopes, authorizedTree, scope) {
  return {
    ...scopes,
    ...Object.fromEntries(authorizedTree.flatMap(permissionLeafIds).map((id) => [id, scope])),
  };
}
