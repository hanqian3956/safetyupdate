import { useEffect, useRef } from "react";
import { SPACE_STRUCTURE_KEY, sendSpaceStructure } from "../../space-structure-data.js";

export function SpaceDialog({ widget, onClose }) {
  const frameRef = useRef(null);
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== "Escape" || document.fullscreenElement) return;
      event.stopPropagation();
      onClose();
    };
    const onMessage = (event) => {
      if (event.origin !== window.location.origin || event.source !== frameRef.current?.contentWindow) return;
      if (event.data?.source === "mine-space" && event.data?.type === "close-editor") onClose();
    };
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("message", onMessage);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("message", onMessage);
    };
  }, [onClose]);
  useEffect(() => {
    const onStorage = (event) => {
      if (event.storageArea === window.localStorage && (event.key === SPACE_STRUCTURE_KEY || event.key === null)) {
        sendSpaceStructure(frameRef.current);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  if (!widget) return null;
  return (
    <div className="bi-space-dialog-layer" role="presentation">
      <section className="bi-space-dialog" role="dialog" aria-modal="true" aria-label={`${widget.style?.title || "矿山安全空间"}预览`}>
        <iframe
          ref={frameRef}
          className="bi-space-dialog__frame"
          title="矿山安全空间编辑器"
          src={`${import.meta.env.BASE_URL}mine-space/index.html?embedded=1&open=entry&v=space-props-v2${widget.style?.displayMode === "flat" ? "#view=flat" : ""}`}
          allowFullScreen
          onLoad={(event) => sendSpaceStructure(event.currentTarget)}
        />
      </section>
    </div>
  );
}
