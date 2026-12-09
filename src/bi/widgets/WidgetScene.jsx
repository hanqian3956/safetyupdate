import { LayoutContainer } from "./LayoutContainer.jsx";
import { WidgetBody } from "./WidgetBody.jsx";

export function WidgetScene({ widgets, groups, onDesignTabChange, dropLayoutId, riskTicker = false, screenWidth, lockedAncestor = false }) {
  return widgets.map((widget) => {
    if (widget.hidden) return null;
    const locked = lockedAncestor || widget.locked;
    const isTicker = riskTicker && widget.type === "ticker" && widget.x >= screenWidth * 0.7 && widget.y < 160;
    return (
      <div
        key={widget.id}
        data-widget-id={onDesignTabChange && !locked ? widget.id : undefined}
        className={`bi-item bi-item--${widget.type}${onDesignTabChange && locked ? " is-locked" : ""}`}
        style={{ left: widget.x, top: isTicker ? widget.y + 136 : widget.y, width: widget.w, height: isTicker ? Math.max(160, widget.h - 136) : widget.h }}
      >
        {widget.type === "layout" ? (
          <LayoutContainer
            widget={widget}
            onDesignTabChange={onDesignTabChange && !locked ? (tabId) => onDesignTabChange(widget.id, tabId) : undefined}
            dropTarget={widget.id === dropLayoutId}
            renderChildren={(tabId) => (
              <WidgetScene
                widgets={(groups.get(widget.id) ?? []).filter((child) => child.tabId === tabId)}
                groups={groups}
                onDesignTabChange={onDesignTabChange}
                dropLayoutId={dropLayoutId}
                lockedAncestor={locked}
              />
            )}
          />
        ) : <WidgetBody widget={widget} />}
      </div>
    );
  });
}
