import { useRef, useState } from "react";
import { Add16Regular, ChevronDown16Regular, Delete16Regular, ReOrderDotsVertical20Regular } from "@fluentui/react-icons";
import { uid } from "../screen/model.js";
import { Button, IconButton, Menu, notify, Switch } from "../ui.jsx";
import { LayoutTabStrip } from "../widgets/LayoutContainer.jsx";
import { getDefaultLayoutTab, getLayoutRotationSpeed, getLayoutTabName, getLayoutTabs, LAYOUT_ROTATION_SPEEDS, moveLayoutTab } from "../widgets/layoutTabs.js";
import { Section } from "./DataPanel.jsx";

export function LayoutProperties({ widget, editor }) {
  const { style } = widget;
  const tabs = getLayoutTabs(style);
  const activeId = getDefaultLayoutTab(tabs, style.activeTabId);
  const dragSource = useRef(null);
  const [dragTarget, setDragTarget] = useState(null);

  const update = (patch, key) => editor.updateStyle(widget.id, patch, key ? `layout:${widget.id}:${key}` : undefined);
  const selectTab = (id) => update({ activeTabId: id });
  const addTab = () => {
    let number = tabs.length + 1;
    while (tabs.some((tab) => tab.name === `标签页${number}`)) number += 1;
    update({ tabs: [...tabs, { id: uid("tab"), name: `标签页${number}` }] });
  };
  const removeTab = (id) => {
    if (tabs.length < 2) return;
    const next = tabs.filter((tab) => tab.id !== id);
    const nextId = getDefaultLayoutTab(next, activeId);
    const hasChildren = editor.screen.widgets.some((entry) => entry.parentId === widget.id && entry.tabId === id);
    editor.apply((screen) => ({
      ...screen,
      widgets: screen.widgets.map((entry) => entry.id === widget.id
        ? { ...entry, style: { ...entry.style, tabs: next, activeTabId: nextId } }
        : entry.parentId === widget.id && entry.tabId === id ? { ...entry, tabId: nextId } : entry),
    }));
    if (hasChildren) notify(`已将此页组件移至「${getLayoutTabName(next.find((tab) => tab.id === nextId), next.findIndex((tab) => tab.id === nextId))}」`);
  };
  const moveTab = (source, target) => {
    const next = moveLayoutTab(tabs, source, target);
    if (next !== tabs) update({ tabs: next });
  };
  const endDrag = () => {
    dragSource.current = null;
    setDragTarget(null);
  };

  return (
    <Section title="布局">
      <div className="bi-layout-settings">
        <label className="bi-field">
          <span className="bi-field__label">标题</span>
          <input className="bi-input" placeholder="请输入标题" maxLength={60} value={style.title ?? ""} onChange={(event) => update({ title: event.target.value }, "title")} />
        </label>
        <label className="bi-layout-check">
          <span>是否显示标题</span>
          <input type="checkbox" checked={!style.tabsEnabled && Boolean(style.showTitle)} disabled={Boolean(style.tabsEnabled)} onChange={(event) => update({ showTitle: event.target.checked })} />
        </label>
        <Switch
          label="标签页"
          checked={style.tabsEnabled}
          onChange={(enabled) => update(enabled ? { tabsEnabled: true, showTitle: false } : { tabsEnabled: false })}
        />
        {style.tabsEnabled ? (
          <>
            <div className="bi-layout-settings__tab-preview">
              <LayoutTabStrip tabs={tabs} activeId={activeId} onSelect={selectTab} />
              <Menu
                trigger={({ toggle, open }) => (
                  <IconButton label="选择默认标签页" aria-expanded={open} aria-haspopup="menu" onClick={toggle}><ChevronDown16Regular /></IconButton>
                )}
                items={tabs.map((tab, index) => ({ id: tab.id, label: getLayoutTabName(tab, index), onSelect: () => selectTab(tab.id) }))}
              />
            </div>
            <Switch label="自动轮播" checked={style.autoRotate} disabled={tabs.length < 2} onChange={(autoRotate) => update({ autoRotate })} />
            {style.autoRotate ? (
              <label className="bi-field bi-field--inline">
                <span className="bi-field__label">轮播速度</span>
                <select className="bi-input bi-input--narrow" value={getLayoutRotationSpeed(style.rotateSpeed)} onChange={(event) => update({ rotateSpeed: Number(event.target.value) })}>
                  {LAYOUT_ROTATION_SPEEDS.map((speed) => <option key={speed} value={speed}>{speed}x</option>)}
                </select>
              </label>
            ) : null}
            <div className="bi-layout-settings__list" aria-label="标签页顺序">
              {tabs.map((tab, index) => {
                const name = getLayoutTabName(tab, index);
                return (
                  <div
                    key={tab.id}
                    className={dragTarget === tab.id ? "bi-layout-settings__row is-drop-target" : "bi-layout-settings__row"}
                    onDragOver={(event) => {
                      if (!dragSource.current) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                      setDragTarget(tab.id);
                    }}
                    onDrop={(event) => {
                      if (!dragSource.current) return;
                      event.preventDefault();
                      moveTab(dragSource.current, tab.id);
                      endDrag();
                    }}
                  >
                    <IconButton
                      label={`排序 ${name}`}
                      title="拖拽排序，或按上下方向键"
                      className="bi-layout-settings__handle"
                      draggable
                      onDragStart={(event) => {
                        dragSource.current = tab.id;
                        event.dataTransfer.setData("text/plain", tab.id);
                        event.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={endDrag}
                      onKeyDown={(event) => {
                        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                        event.preventDefault();
                        event.stopPropagation();
                        moveTab(tab.id, tabs[index + (event.key === "ArrowUp" ? -1 : 1)]?.id);
                      }}
                    ><ReOrderDotsVertical20Regular /></IconButton>
                    <input
                      aria-label={`第 ${index + 1} 个标签页名称`}
                      className="bi-input"
                      placeholder={`标签页${index + 1}`}
                      value={tab.name ?? ""}
                      maxLength={30}
                      onChange={(event) => update({ tabs: tabs.map((entry) => entry.id === tab.id ? { ...entry, name: event.target.value } : entry) }, tab.id)}
                    />
                    <IconButton label={`删除 ${name}`} disabled={tabs.length <= 1} onClick={() => removeTab(tab.id)}><Delete16Regular /></IconButton>
                  </div>
                );
              })}
            </div>
            <Button className="bi-layout-settings__add" icon={<Add16Regular />} onClick={addTab}>添加</Button>
          </>
        ) : null}
      </div>
    </Section>
  );
}
