import { useEffect, useRef, useState } from "react";
import { Add24Regular, ChevronDown24Regular, ChevronRight24Regular, DismissRegular, Flowchart24Regular } from "@fluentui/react-icons";
import { SPACE_LEVELS as LEVELS, SPACE_STRUCTURE_KEY, readSpaceStructure } from "./space-structure-data.js";

const NAME_LIMIT = 40;

function changeNode(nodes, id, change) {
  return nodes.flatMap((node) => node.id === id
    ? change(node)
    : [{ ...node, children: changeNode(node.children, id, change) }]);
}

function countNodes(nodes) {
  return nodes.reduce((count, node) => count + 1 + countNodes(node.children), 0);
}

function SpaceTree({ nodes, level = 0, collapsed, onToggle, onEdit }) {
  return (
    <ul className="space-structure-tree">
      {nodes.map((node) => {
        const expanded = !collapsed.has(node.id);
        const hasChildren = node.children.length > 0;
        return (
          <li key={node.id}>
            <div className="space-structure-row" style={{ "--space-depth": level }}>
              <div className="space-structure-name">
                {hasChildren ? (
                  <button type="button" className="space-structure-toggle" aria-expanded={expanded} aria-label={`${expanded ? "收起" : "展开"} ${node.name}`} onClick={() => onToggle(node.id)}>
                    {expanded ? <ChevronDown24Regular /> : <ChevronRight24Regular />}
                  </button>
                ) : <span className="space-structure-leaf" aria-hidden="true" />}
                <strong>{node.name}</strong>
              </div>
              <span className="space-structure-level">{LEVELS[level]}</span>
              <div className="space-structure-actions">
                {level < LEVELS.length - 1 ? (
                  <button type="button" aria-label={`在 ${node.name} 下新增空间`} onClick={() => onEdit("add", node, level + 1)}>新增下级</button>
                ) : <span aria-hidden="true" />}
                <button type="button" aria-label={`编辑 ${node.name}`} onClick={() => onEdit("edit", node, level)}>编辑</button>
                <button type="button" className="danger" aria-label={`删除 ${node.name}`} onClick={() => onEdit("delete", node, level)}>删除</button>
              </div>
            </div>
            {expanded && hasChildren ? (
              <SpaceTree nodes={node.children} level={level + 1} collapsed={collapsed} onToggle={onToggle} onEdit={onEdit} />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function SpaceModal({ className = "", title, titleId, onClose, children }) {
  const ref = useRef(null);

  useEffect(() => {
    const element = ref.current;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog ref={ref} className={`management-dialog space-structure-dialog ${className}`} aria-labelledby={titleId} onCancel={(event) => {
      event.preventDefault();
      onClose();
    }}>
      <header>
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="management-dialog-close" aria-label={`关闭${title}`} onClick={onClose}><DismissRegular /></button>
      </header>
      {children}
    </dialog>
  );
}

function SpaceStructureDialog({ action, onClose, onSave }) {
  const [name, setName] = useState(action.type === "edit" ? action.node.name : "");
  const [error, setError] = useState("");
  const deleting = action.type === "delete";
  const descendants = deleting ? countNodes(action.node.children) : 0;
  const title = deleting ? "删除空间" : action.type === "edit" ? "编辑空间" : `新增${LEVELS[action.level]}`;

  function submit(event) {
    event.preventDefault();
    if (!deleting && !name.trim()) {
      setError("请输入空间名称");
      return;
    }
    setError(onSave(name.trim()) || "");
  }

  return (
    <SpaceModal title={title} titleId="space-structure-dialog-title" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="management-dialog-body">
          {deleting ? (
            <p>确定删除“{action.node.name}”吗？{descendants ? `其下的 ${descendants} 个下级空间也会一并删除。` : ""}删除后无法恢复。</p>
          ) : (
            <>
              <dl className="space-structure-context">
                <dt>空间层级</dt><dd>{LEVELS[action.level]}</dd>
                {action.type === "add" && action.node ? <><dt>上级空间</dt><dd>{action.node.name}</dd></> : null}
              </dl>
              <label>
                <span>空间名称 <span className="space-structure-required" aria-hidden="true">*</span></span>
                <input autoFocus value={name} maxLength={NAME_LIMIT} aria-required="true" aria-invalid={Boolean(error)} aria-describedby={error ? "space-structure-error" : undefined} placeholder="请输入空间名称" onChange={(event) => {
                  setName(event.target.value);
                  setError("");
                }} />
              </label>
            </>
          )}
          {error ? <p id="space-structure-error" className="space-structure-error" role="alert">{error}</p> : null}
        </div>
        <footer>
          <button type="button" autoFocus={deleting} className="management-dialog-cancel" onClick={onClose}>取消</button>
          <button type="submit" className={deleting ? "logout-confirm-button" : "management-dialog-primary"}>{deleting ? "确认删除" : "保存"}</button>
        </footer>
      </form>
    </SpaceModal>
  );
}

export default function SpaceStructure() {
  const [nodes, setNodes] = useState(readSpaceStructure);
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [managerOpen, setManagerOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [action, setAction] = useState(null);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3000);
    return () => window.clearTimeout(timer);
  }, [notice, nodes]);

  function toggle(id) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function save(name) {
    const { type, node } = action;
    let next;
    if (type === "add") {
      const id = `space-${crypto.getRandomValues(new Uint32Array(4)).join("-")}`;
      const item = { id, name, children: [] };
      next = node
        ? changeNode(nodes, node.id, (parent) => [{ ...parent, children: [...parent.children, item] }])
        : [...nodes, item];
    } else {
      next = changeNode(nodes, node.id, (item) => type === "delete" ? [] : [{ ...item, name }]);
    }

    try {
      localStorage.setItem(SPACE_STRUCTURE_KEY, JSON.stringify(next));
    } catch {
      return "无法保存空间架构，请检查浏览器存储设置后重试。";
    }
    if (type === "add" && node && collapsed.has(node.id)) toggle(node.id);
    setNodes(next);
    setAction(null);
    setNotice({ add: "空间已新增", edit: "空间已更新", delete: "空间已删除" }[type]);
  }

  return (
    <section className="enterprise-setting-card enterprise-icon-card" aria-labelledby="space-structure-title">
      <header><h2 id="space-structure-title">空间架构</h2></header>
      <div className="enterprise-system-icon-preview" aria-hidden="true"><Flowchart24Regular /></div>
      <p>{countNodes(nodes)} 个空间节点</p>
      <div className="enterprise-setting-actions">
        <button type="button" aria-haspopup="dialog" onClick={() => {
          setNotice("");
          setManagerOpen(true);
        }}>管理空间</button>
      </div>
      {managerOpen ? (
        <SpaceModal className="space-structure-manager" title="空间架构" titleId="space-structure-manager-title" onClose={() => setManagerOpen(false)}>
          <div className="space-structure-manager-body">
            <div className="space-structure-toolbar">
              <span>{countNodes(nodes)} 个空间节点</span>
              <button type="button" className="management-dialog-primary" onClick={() => setAction({ type: "add", node: null, level: 0 })}><Add24Regular />新增井田</button>
            </div>
            <div className="space-structure-table">
              <div className="space-structure-row space-structure-table-header" aria-hidden="true">
                <span>空间名称</span><span>空间层级</span><span>操作</span>
              </div>
              {nodes.length ? (
                <SpaceTree nodes={nodes} collapsed={collapsed} onToggle={toggle} onEdit={(type, node, level) => setAction({ type, node, level })} />
              ) : <p className="space-structure-empty">暂无空间，请先新增井田。</p>}
            </div>
          </div>
          <footer>
            <span className="space-structure-notice" role="status">{notice}</span>
            <button type="button" className="management-dialog-cancel" onClick={() => setManagerOpen(false)}>关闭</button>
          </footer>
        </SpaceModal>
      ) : null}
      {action ? <SpaceStructureDialog action={action} onClose={() => setAction(null)} onSave={save} /> : null}
    </section>
  );
}
