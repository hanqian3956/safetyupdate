import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { appConfiguration as config } from "./app-configuration.js";

beforeEach(() => {
  const storage = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
  });
});

test("configurations are scoped to an application", () => {
  const apps = config.apps();
  config.saveApps([...apps, { id: "test-app", name: "配置测试" }]);
  assert.equal(config.apps().at(-1).id, "test-app");
  for (const kind of ["worksheet", "flow", "task", "warning"]) {
    const record = { id: `private-${kind}`, appId: "test-app", name: "私有配置" };
    config.write(kind, "test-app", [record], record.id);
    assert.deepEqual(config.read(kind, "test-app"), [record]);
    assert.equal(config.read(kind, "a2").some((row) => row.id === record.id), false);
    assert.throws(() => config.write(kind, "a2", [record], record.id), /其他应用/);
  }
});

test("references to worksheets from another application are rejected", () => {
  for (const [kind, reference] of [
    ["flow", { formId: "form1" }],
    ["warning", { formId: "form1" }],
    ["task", { design: { componentState: { execForm: { formDefaultId: "form1" } } } }],
    ["worksheet", { fields: [{ linkage: { formId: "form1" } }] }],
  ]) {
    const row = { id: "invalid", ...reference };
    assert.throws(() => config.write(kind, "a2", [row], row.id), /当前应用的工作表/);
  }
  config.write("flow", "a1", [{ id: "valid", formId: "form1" }], "valid");
  assert.equal(config.read("flow", "a1")[0].appId, "a1");
});

test("a copy to another application is an independent draft without cross-app links", () => {
  const source = {
    id: "source", name: "复制测试", status: "已发布", version: 3,
    fields: [{ label: "读数", type: "number", linkage: { formId: "form1" }, alertSpaceBinding: { enabled: true, spaceIds: ["space-1"] } }],
    fc: { name: "复制测试", labelPos: "left", views: [{ id: "default", name: "默认视图" }] },
    refs: [{ type: "应用菜单" }], versions: [{ version: 3 }], submissions: [{ id: "hidden" }],
  };
  config.write("worksheet", "a1", [config.worksheet("a1", "form1"), source], source.id);
  const draft = config.copyWorksheet("a1", source.id, "a2", "复制测试副本");
  assert.notEqual(draft.id, source.id);
  assert.equal(draft.appId, "a2");
  assert.equal(draft.status, "草稿");
  assert.equal(draft.version, 0);
  assert.deepEqual(draft.versions, []);
  assert.deepEqual(draft.refs, []);
  assert.equal(draft.submissions, undefined);
  assert.equal(draft.fields[0].linkage, undefined);
  assert.deepEqual(draft.fields[0].alertSpaceBinding, source.fields[0].alertSpaceBinding);
  assert.equal(draft.fc.labelPos, "left");
  assert.deepEqual(draft.fc.views, source.fc.views);
  assert.equal(config.worksheet("a1", source.id).fields[0].linkage.formId, "form1");
  assert.equal(config.worksheet("a2", source.id), undefined);
  assert.throws(() => config.copyWorksheet("a1", source.id, "a2", draft.name), /同名/);
  assert.throws(() => config.write("worksheet", "a1", [{ ...draft, appId: "a1" }], draft.id), /其他应用/);
  assert.equal(config.assets("form", "a2").some((item) => item.id === draft.id), false);
});

test("a copy within the current application retains local links but not data or history", () => {
  const source = {
    id: "source", name: "本应用工作表", status: "已发布", version: 3,
    fields: [{ type: "text", defaultType: "linkage", linkage: { formId: "form1" } }],
    fc: { name: "本应用工作表" }, refs: [{ type: "应用菜单" }],
    versions: [{ version: 3 }], submissions: [{ id: "previous-submission" }],
  };
  const original = config.worksheet("a1", "form1");
  config.write("worksheet", "a1", [original, source], source.id);

  const draft = config.copyWorksheet("a1", source.id, "a1", "  本应用副本  ");
  assert.notEqual(draft.id, source.id);
  assert.equal(draft.appId, "a1");
  assert.equal(draft.name, "本应用副本");
  assert.equal(draft.fc.name, draft.name);
  assert.equal(draft.status, "草稿");
  assert.equal(draft.version, 0);
  assert.deepEqual(draft.fields, source.fields);
  assert.deepEqual(draft.refs, []);
  assert.deepEqual(draft.versions, []);
  assert.equal(draft.submissions, undefined);
  assert.deepEqual(config.worksheets("a1"), [draft, original, { ...source, appId: "a1" }]);
  assert.equal(config.worksheet("a2", draft.id), undefined);
  assert.throws(() => config.copyWorksheet("a1", source.id, "a1", source.name), /同名/);
  assert.throws(() => config.copyWorksheet("a1", source.id, "missing-app", "副本"), /目标应用/);
});

test("menu assets only include usable records from the owning application", () => {
  for (const [type, owner, id] of [
    ["form", "a1", "form1"], ["flow", "a1", "p1"], ["task", "a2", "TPL001"], ["warning", "a2", "RL-20260701-001"],
  ]) {
    const other = owner === "a1" ? "a2" : "a1";
    assert.ok(config.assets(type, owner).some((row) => row.id === id));
    assert.ok(config.assets(type, other).every((row) => row.id !== id));
    config.validateMenuAssets(type, owner, [id]);
    assert.throws(() => config.validateMenuAssets(type, other, [id]), /只能挂载当前应用/);
  }
  assert.throws(() => config.validateMenuAssets("warning", "a2", ["RL-20260703-003"]), /可用/);
  assert.throws(() => config.validateMenuAssets("form", "a1", ["form2"]), /可用/);
  config.write("task", "a2", [{ id: "TPL001", enabled: false }], "TPL001");
  assert.throws(() => config.validateMenuAssets("task", "a2", ["TPL001"]), /可用/);
});

test("OA demo tasks and warnings are editable, scoped, and use its own worksheets", () => {
  for (const [kind, prefix] of [["task", "TPL-OA-"], ["warning", "RL-OA-"]]) {
    const demos = config.read(kind, "a1");
    assert.equal(demos.length, 3);
    assert.equal(demos.filter((row) => row.enabled).length, 2);
    assert.ok(demos.every((row) => row.id.startsWith(prefix) && row.appId === "a1"));
    assert.ok(config.read(kind, "a2").every((row) => !row.id.startsWith(prefix)));
    for (const row of demos) {
      config.validateRecord(kind, "a1", row);
      if (kind === "warning") {
        const form = config.worksheet("a1", row.formId);
        assert.equal(form.status, "已发布");
        assert.ok(row.conds.every((group) => group.subs.every((condition) =>
          form.fields.some((field) => field.label === condition.field))));
      }
    }
    config.write(kind, "a1", [{ ...demos[0], name: "已修改样例" }], demos[0].id);
    assert.deepEqual(config.read(kind, "a1").map((row) => row.name), ["已修改样例"]);
  }
});
