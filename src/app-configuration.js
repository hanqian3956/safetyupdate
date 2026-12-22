import { INSPECTION_FORM, INSPECTION_FLOW, INSPECTION_RULES } from "./scenario/inspectionStore.js";

const STORAGE_KEY = "workbench-app-configuration-v2";
export const DEFAULT_CONFIGURATION_APP = "a1";
export const PROJECT_CONFIGURATION_APP = "a2";

const builtinApps = [
  { id: "a1", name: "企业OA系统", menus: [
    { id: "am1", name: "人事", type: "folder", children: [
      { id: "am1a", name: "请假申请单", type: "form", refId: "form1", roleIds: null },
      { id: "am1b", name: "请假审批", type: "flow", refId: "p1", roleIds: ["r2"] },
    ] },
    { id: "am2", name: "财务", type: "folder", children: [
      { id: "am2a", name: "报销单", type: "form", refId: "form2", roleIds: null },
      { id: "am2b", name: "报销审批", type: "flow", refId: "p2", roleIds: ["r3"] },
    ] },
  ] },
  { id: "a2", name: "项目管理系统", menus: [
    { id: "bm1", name: "项目看板", type: "folder", children: [
      { id: "bm1a", name: "研发任务", type: "form", refId: "form3", roleIds: null },
      { id: "bm1b", name: "日常巡检任务", type: "task", refId: "TPL001", roleIds: null },
    ] },
  ] },
];

// These are prototype fixtures, not a migration of saved records.
const fixtureOwners = {
  worksheet: { form1: "a1", form2: "a1", form3: "a2", "form-pre-shift-meeting": PROJECT_CONFIGURATION_APP, [INSPECTION_FORM.id]: PROJECT_CONFIGURATION_APP },
  flow: { p1: "a1", p2: "a1", [INSPECTION_FLOW.id]: PROJECT_CONFIGURATION_APP },
};
const formFixtures = [
  ["form1", "a1", "请假申请单", "人事", "已发布", [["leave_type", "请假类型"], ["reason", "请假事由"], ["approver", "审批人"]]],
  ["form2", "a1", "费用报销单", "财务", "草稿", [["exp_type", "报销类型"], ["details", "费用明细"], ["applicant", "报销人"]]],
  ["scope-oa-office-followup", DEFAULT_CONFIGURATION_APP, "办公事项跟进表", "行政", "已发布", [["subject", "事项名称"], ["status", "处理状态"], ["pending_days", "待处理天数", "number"], ["days_to_due", "距到期天数", "number"]]],
  ["form3", "a2", "员工信息登记", "人事", "已发布", [["name", "姓名"], ["dept", "所属部门"], ["contact", "紧急联系人"]]],
  ["form-pre-shift-meeting", PROJECT_CONFIGURATION_APP, "班前会", "安全", "已发布", [["team_name", "班组名称"], ["activity_date", "活动时间"], ["activity_type", "活动类型"], ["attendee_count", "活动人数"]]],
  ["scope-safety-inspection", PROJECT_CONFIGURATION_APP, "安全巡检记录表", "安全", "已发布", [["temperature", "设备温度", "number"], ["co", "CO 浓度", "number"], ["pressure", "管道压力", "number"], ["status", "设备状态"]]],
  ["scope-equipment-inspection", PROJECT_CONFIGURATION_APP, "设备运行日检表", "设备", "已发布", [["temperature", "设备温度", "number"], ["resistance", "接地电阻", "number"], ["due", "截止日期", "datetime"]]],
  ["scope-hazard-treatment", PROJECT_CONFIGURATION_APP, "隐患排查治理表", "安全", "已发布", [["guard", "防护栏状态"]]],
  ["scope-hot-work", PROJECT_CONFIGURATION_APP, "动火作业票", "安全", "已发布", [["height", "堆垛高度", "number"]]],
  ["scope-emergency-drill", PROJECT_CONFIGURATION_APP, "应急演练记录表", "应急", "已发布", [["location", "演练地点"], ["detail", "演练内容", "textarea"]]],
].map(([id, appId, name, cat, status, fields]) => ({
  id, appId, name, cat, status, fields: fields.map(([fieldName, label, type = "text"]) => ({ fieldName, label, type })),
}));
const extraForms = formFixtures.filter((form) => form.id.startsWith("scope-"));
const kinds = new Set(["worksheet", "flow", "task", "warning"]);
const assetKinds = { form: "worksheet", flow: "flow", task: "task", warning: "warning" };
const officeFollowupForm = "scope-oa-office-followup";
const oaTaskFixtures = [
  ["TPL-OA-001", "办公待办跟进模板", officeFollowupForm, "办公事项跟进表", "周洁", "09:15", true],
  ["TPL-OA-002", "请假申请复核模板", "form1", "请假申请单", "陈静", "10:30", true],
  ["TPL-OA-003", "行政事项月度清点模板", officeFollowupForm, "办公事项跟进表", "周洁", "14:05", false],
].map(([id, name, formId, formType, creator, time, enabled]) => ({
  id, name, formType, creator, enabled, appId: DEFAULT_CONFIGURATION_APP, createdAt: `2026-12-18 ${time}`,
  design: { componentState: { execForm: { def: formId, formDefaultId: formId, scopeMode: "forms", formScope: [formId] } } },
}));
const oaWarningFixtures = [
  ["RL-OA-001", "办公事项处理超期提醒", "待处理天数", "大于等于", "3", "三级", "09:40", true],
  ["RL-OA-002", "办公事项临期提醒", "距到期天数", "等于", "1", "四级", "11:20", true],
  ["RL-OA-003", "办公事项到期提醒", "距到期天数", "等于", "0", "三级", "15:00", false],
].map(([id, name, field, logic, value, riskLevel, time, enabled]) => ({
  id, name, enabled, appId: DEFAULT_CONFIGURATION_APP, formId: officeFollowupForm, sheet: "办公事项跟进表",
  creator: "周洁", createdAt: `2026-12-18 ${time}`, triggered: 0,
  conds: [{ content: name, relation: "all", riskLevel, type: "其他", subs: [
    { field: "处理状态", logic: "等于", value: "待处理" }, { field, logic, value },
  ] }],
  plans: [{
    condIdxs: [0], handlers: ["表单提交人"], notifiers: ["表单提交人的部门负责人"],
    mode: "any", deadlineType: "fixed", deadlineUnit: "小时", deadlineValue: 24, deadlineField: "",
    reminders: [], channels: ["系统站内消息"],
  }],
}));
const oaFixtures = { task: oaTaskFixtures, warning: oaWarningFixtures };
const projectFixtures = (rows) => rows.map((row) => ({ ...row, appId: PROJECT_CONFIGURATION_APP }));
const taskFixtures = projectFixtures([
  { id: "TPL001", name: "日常巡检任务模板", enabled: true },
  { id: "TPL002", name: "设备维修任务模板", enabled: true },
  { id: "TPL003", name: "隐患整改任务模板", enabled: true },
  { id: "TPL004", name: "应急演练任务模板", enabled: false },
  { id: "TPL005", name: "班前会记录模板", enabled: false },
]);
const warningFixtures = projectFixtures([
  { id: "RL-20260701-001", name: "安全巡检超限预警规则", enabled: true },
  { id: "RL-20260702-002", name: "设备运行异常预警规则", enabled: true },
  { id: "RL-20260703-003", name: "隐患整改超期预警规则", enabled: false },
  { id: "RL-20260705-004", name: "爆破作业超量预警规则", enabled: false },
  ...INSPECTION_RULES.map(({ id, name }) => ({ id, name, enabled: true })),
]);
const flowFixtures = [
  { id: "p1", name: "请假审批流程", category: "人事", status: "已发布" },
  { id: "p2", name: "报销审批流程", category: "财务", status: "草稿" },
  { id: INSPECTION_FLOW.id, name: INSPECTION_FLOW.name, category: INSPECTION_FLOW.category, status: "已发布" },
];
const assetFixtures = { flow: flowFixtures, task: taskFixtures, warning: warningFixtures };
const copy = (value) => JSON.parse(JSON.stringify(value));
const fixtureOwner = (kind, record) => record.appId ?? fixtureOwners[kind]?.[record.id] ??
  assetFixtures[kind]?.find((fixture) => fixture.id === record.id)?.appId ?? DEFAULT_CONFIGURATION_APP;
const formsById = new Map(formFixtures.map((form) => [form.id, form]));
formsById.set(INSPECTION_FORM.id, {
  id: INSPECTION_FORM.id, appId: PROJECT_CONFIGURATION_APP, name: INSPECTION_FORM.name, cat: INSPECTION_FORM.category, status: "已发布",
  fields: INSPECTION_FORM.fields.map((field) => ({ ...field, fieldName: field.key })),
});

function readState() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

function updateState(change) {
  const state = readState();
  change(state);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function apps() {
  const configured = readState().apps || [];
  const all = new Map(builtinApps.map((app) => [app.id, app]));
  configured.forEach((app) => all.set(app.id, { ...all.get(app.id), ...app }));
  return copy(Array.from(all.values()));
}

function saveApps(records) {
  updateState((state) => { state.apps = records; });
}

function read(kind, appId, fixtures = []) {
  if (!kinds.has(kind) || !apps().some((app) => app.id === appId)) return [];
  const saved = readState().records?.[appId]?.[kind];
  const defaults = appId === DEFAULT_CONFIGURATION_APP && oaFixtures[kind]
    ? [...oaFixtures[kind], ...fixtures]
    : fixtures;
  return copy(saved ?? defaults.filter((record) => fixtureOwner(kind, record) === appId)
    .map((record) => ({ ...record, appId })));
}

function worksheets(appId) {
  return read("worksheet", appId, Array.from(formsById.values()));
}

function registerWorksheets(fixtures) {
  for (const form of fixtures) {
    formsById.set(form.id, { ...copy(form), appId: fixtureOwner("worksheet", form) });
  }
}

function worksheet(appId, id) {
  return worksheets(appId).find((form) => form.id === id);
}

function assetRecords(type, appId) {
  const kind = assetKinds[type];
  if (kind === "worksheet") return worksheets(appId).map((form) => ({ ...form, views: form.fc?.views ?? [] }));
  return kind ? read(kind, appId, assetFixtures[kind]) : [];
}

function assets(type, appId) {
  return assetRecords(type, appId).filter((record) =>
    type === "form" || type === "flow" ? record.status === "已发布" : record.enabled);
}

function validateMenuAssets(type, appId, ids) {
  const available = new Set(assets(type, appId).map((asset) => asset.id));
  if (ids.some((id) => !available.has(id))) throw new Error("只能挂载当前应用中可用的素材。");
}

function collectWorksheetRefs(value, refs = new Set()) {
  if (!value || typeof value !== "object") return refs;
  for (const [key, child] of Object.entries(value)) {
    if ((key === "formId" || key === "sheetId" || key === "formScope" || key === "formIds") && child) {
      for (const id of Array.isArray(child) ? child : [child]) if (typeof id === "string" && id) refs.add(id);
    } else if (!["versions", "refs"].includes(key)) {
      collectWorksheetRefs(child, refs);
    }
  }
  return refs;
}

function validateWorksheetRefs(appId, ids) {
  const available = new Set(worksheets(appId).map((form) => form.id));
  if (Array.from(ids).some((id) => id && !available.has(id))) {
    throw new Error("只能引用当前应用的工作表，请重新选择。");
  }
}

function validateRecord(kind, appId, record) {
  const refs = collectWorksheetRefs(record);
  if (kind === "task") Object.values(record.design?.componentState ?? {}).forEach((cfg) => {
    if (cfg.formDefaultId) refs.add(cfg.formDefaultId);
  });
  if (kind === "worksheet") {
    const fields = [...(record.fields ?? [])];
    for (const field of fields) {
      if (Array.isArray(field.subFields)) fields.push(...field.subFields);
      if (field.type !== "formref") continue;
      const names = [...(field.pickNames ?? []), ...[field.defaultValue].flat()].filter(Boolean);
      if (names.some((name) => !worksheets(appId).some((form) => form.name === name))) throw new Error("只能引用当前应用的工作表，请重新选择。");
    }
  }
  validateWorksheetRefs(appId, refs);
}

function write(kind, appId, records, changedId) {
  if (!kinds.has(kind) || !apps().some((app) => app.id === appId)) throw new Error("请先选择所属应用。");
  if (records.some((row) => row.appId && row.appId !== appId)) throw new Error("不能保存其他应用的配置。");
  const otherIds = new Set(apps().filter((app) => app.id !== appId).flatMap((app) =>
    (kind === "worksheet" ? worksheets(app.id) : read(kind, app.id, assetFixtures[kind])).map((row) => row.id)));
  if (records.some((row) => otherIds.has(row.id))) throw new Error("配置编号已归属于其他应用。");
  const changed = records.find((row) => row.id === changedId);
  if (changed) validateRecord(kind, appId, changed);
  updateState((state) => {
    state.records ??= {};
    state.records[appId] ??= {};
    state.records[appId][kind] = records.map((record) => ({ ...record, appId }));
  });
}

function clearWorksheetLinks(value) {
  if (!value || typeof value !== "object") return;
  if (value.defaultType === "linkage") value.defaultType = "manual";
  if (value.source === "linkage") value.source = "static";
  if (value.source === "worksheet") value.source = "static";
  for (const [key, child] of Object.entries(value)) {
    if (["linkage", "sourceLinkage", "formId", "sheetId", "formScope", "formIds", "pickIds", "pickNames"].includes(key)) {
      if (["pickIds", "pickNames"].includes(key) && value.type !== "formref") continue;
      delete value[key];
    } else {
      clearWorksheetLinks(child);
    }
  }
  if (value.type === "formref") {
    value.defaultValue = "";
    value.range = "all";
  }
}

function copyWorksheet(sourceAppId, formId, targetAppId, name) {
  const source = worksheet(sourceAppId, formId);
  if (!source) throw new Error("找不到当前应用的工作表。");
  if (!apps().some((app) => app.id === targetAppId)) throw new Error("请选择有效的目标应用。");
  const targetForms = worksheets(targetAppId);
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 20) throw new Error("请输入工作表名称（最多 20 个字符）。");
  if (targetForms.some((form) => form.name.trim() === trimmed)) throw new Error("目标应用已存在同名工作表。");
  const { fc = {}, fields, cat, creator } = copy(source);
  if (sourceAppId !== targetAppId) clearWorksheetLinks(fields);
  const draft = {
    id: newId("form"), appId: targetAppId, name: trimmed, status: "草稿", version: 0, hasUnpublished: false,
    updatedAt: new Date().toISOString().slice(0, 10), createdAt: new Date().toISOString().slice(0, 10),
    cat, creator, refs: [], versions: [], fc: { ...fc, name: trimmed }, fields,
  };
  write("worksheet", targetAppId, [draft, ...targetForms], draft.id);
  return copy(draft);
}

function newId(prefix) {
  return prefix + "-" + Array.from(globalThis.crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16).padStart(8, "0")).join("");
}

export const appConfiguration = {
  apps, saveApps, read, write, newId, worksheets, worksheet, assets, assetRecords, registerWorksheets, extraForms: () => copy(extraForms),
  validateMenuAssets, validateWorksheetRefs, validateRecord, copyWorksheet,
};

if (typeof window !== "undefined") window.__workbenchAppConfiguration = appConfiguration;
