import { useEffect, useId, useState } from "react";
import { useRuntime } from "../runtime/runtime.jsx";
import { layoutHeadingHeight } from "../screen/widgetLayout.js";
import { getDefaultLayoutTab, getLayoutRotationInterval, getLayoutTabName, getLayoutTabs } from "./layoutTabs.js";

export function LayoutTabStrip({ tabs, activeId, onSelect, idPrefix, panelId }) {
  const onKeyDown = (event, index) => {
    const next = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    onSelect(tabs[next].id);
    event.currentTarget.parentElement.children[next]?.focus();
  };
  return (
    <div className="bi-layout-tabs" role={onSelect ? "tablist" : undefined} aria-label={onSelect ? "布局标签页" : undefined}>
      {tabs.map((tab, index) => {
        const selected = tab.id === activeId;
        const name = getLayoutTabName(tab, index);
        const className = selected ? "bi-layout-tab is-active" : "bi-layout-tab";
        return onSelect ? (
          <button
            key={tab.id}
            id={idPrefix ? `${idPrefix}-${tab.id}` : undefined}
            type="button"
            className={className}
            role="tab"
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            title={name}
            onClick={() => onSelect(tab.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >{name}</button>
        ) : <span key={tab.id} className={className} title={name}>{name}</span>;
      })}
    </div>
  );
}

export function LayoutContainer({ widget, renderChildren, onDesignTabChange, dropTarget }) {
  const { interactive, layoutSelections, setLayoutSelection, detail } = useRuntime();
  const { style } = widget;
  const title = typeof style.title === "string" ? style.title.trim() : "";
  const tabs = getLayoutTabs(style);
  const defaultId = getDefaultLayoutTab(tabs, style.activeTabId);
  const selected = interactive ? layoutSelections[widget.id] : null;
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const id = useId();
  const activeId = interactive && selected ? getDefaultLayoutTab(tabs, selected) : defaultId;
  const autoRotate = interactive && style.tabsEnabled && style.autoRotate && tabs.length > 1 && !detail;
  const rotateInterval = getLayoutRotationInterval(style.rotateSpeed);

  useEffect(() => {
    if (!autoRotate || hovered || focused) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setLayoutSelection(widget.id, (previous) => {
        const index = tabs.findIndex((tab) => tab.id === getDefaultLayoutTab(tabs, previous ?? defaultId));
        return tabs[(index + 1) % tabs.length].id;
      });
    }, rotateInterval);
    return () => window.clearInterval(timer);
  }, [autoRotate, defaultId, focused, hovered, rotateInterval, setLayoutSelection, tabs, widget.id]);

  return (
    <div
      className="bi-layout-container"
      style={{ "--bi-layout-heading-height": `${layoutHeadingHeight(style)}px` }}
      onMouseEnter={autoRotate ? () => setHovered(true) : undefined}
      onMouseLeave={autoRotate ? () => setHovered(false) : undefined}
      onFocus={autoRotate ? () => setFocused(true) : undefined}
      onBlur={autoRotate ? (event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); } : undefined}
    >
      {style.tabsEnabled ? (
        <LayoutTabStrip tabs={tabs} activeId={activeId} onSelect={interactive ? (tabId) => setLayoutSelection(widget.id, tabId) : onDesignTabChange} idPrefix={id} panelId={`${id}-panel`} />
      ) : style.showTitle && title ? <div className="bi-layout-container__title">{title}</div> : null}
      <div id={`${id}-panel`} className={`bi-layout-container__body${dropTarget ? " is-drop-target" : ""}`} role={style.tabsEnabled ? "tabpanel" : undefined} aria-labelledby={style.tabsEnabled && (interactive || onDesignTabChange) ? `${id}-${activeId}` : undefined}>
        {renderChildren?.(activeId)}
      </div>
    </div>
  );
}
