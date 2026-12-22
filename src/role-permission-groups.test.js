import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createPermissionGroups, selectDataPermissionTree, setDataScopesForGroup,
} from "./role-permission-groups.js";

test("system grouping excludes application trees and configured apps retain independent menu keys", () => {
  const groups = createPermissionGroups([
    { name: "工作台" },
    { name: "应用", children: [{ name: "作业票管理", children: [{ name: "作业申请" }] }] },
  ], Array.from({ length: 20 }, (_, index) => ({
    id: `app-${index}`, name: `应用 ${index}`, menus: [
      { id: "group", name: "业务", type: "folder", children: [{ id: "report", name: "共享名称", type: "form" }] },
      { id: "empty", name: "空分类", type: "folder", children: [] },
    ],
  })));

  assert.deepEqual(groups[0].menus.map(({ name }) => name), ["工作台"]);
  assert.deepEqual(groups[1].parents, ["应用", "作业票管理"]);
  assert.equal(groups.length, 22);
  const keys = groups.slice(2).map(({ menus }) => {
    assert.equal(menus.length, 1);
    return menus[0].children[0].permissionKey;
  });
  assert.equal(new Set(keys).size, 20);
});

test("data permissions retain only granted pages and batch updates stay in the selected group", () => {
  const groupTree = [{ id: "menu:business", name: "业务", type: "menu", children: [
    { id: "page:current", name: "同名页面", type: "page", children: [
      { id: "tab:current:data", name: "数据", type: "tab", children: [{ id: "button:current:export", name: "导出", type: "button" }] },
    ] },
    { id: "page:ungranted", name: "未授权页面", type: "page" },
  ] }];
  const authorized = selectDataPermissionTree(groupTree, new Set(["button:current:export", "page:other-app"]));
  assert.deepEqual(authorized, [{ id: "menu:business", name: "业务", children: [{ id: "page:current", name: "同名页面" }] }]);

  const scopes = { "page:current": "仅自己", "page:other-app": "本公司及以下", "page:ungranted": "仅自己" };
  assert.deepEqual(setDataScopesForGroup(scopes, authorized, "全部"), { ...scopes, "page:current": "全部" });
  assert.equal(scopes["page:current"], "仅自己");
  assert.deepEqual(selectDataPermissionTree(groupTree, new Set()), []);
});
