import { useState } from "react";
import {
  Leaf,
  Files,
  LibraryBig,
  ChartNoAxesCombined,
  CircleHelp,
  PanelLeftClose,
  PanelLeftOpen,
  Trash2,
} from "lucide-react";

type Workspace = "carbon" | "payment";
const sections = [
  { workspace: "carbon", label: "碳排放审计", href: "/" },
  { workspace: "payment", label: "合同付款核查", href: "/?payment=1" },
] as const;

export function WorkspaceNav({
  workspace,
  onBrand,
  onCurrent,
  onKnowledge,
  onEvaluation,
  onGuide,
  onDelete,
}: {
  workspace: Workspace;
  onBrand: () => void;
  onCurrent: () => void;
  onKnowledge: () => void;
  onEvaluation: () => void;
  onGuide: () => void;
  onDelete?: () => void;
}) {
  const [compact, setCompact] = useState(false);
  const Toggle = compact ? PanelLeftOpen : PanelLeftClose;
  return (
    <header className={compact ? "rail compact" : "rail"}>
      <nav aria-label="主导航">
        <button className="brand" onClick={onBrand} title="审迹 AuditLens">
          <svg
            width="35"
            height="35"
            viewBox="0 0 36 36"
            fill="none"
            aria-hidden="true"
          >
            <path fill="#6DE2BC" d="M1 31 15 4h7L8 31Z" />
            <path fill="#fff" d="m13 31 4-7h7l-5-10 4-7 12 24Z" />
          </svg>
          <span>
            审迹 <b>AuditLens</b>
          </span>
        </button>
        <small>审计工作区</small>
        <div className="links">
          {sections.map((s, i) => {
            const Icon = i ? Files : Leaf;
            const content = (
              <>
                <Icon />
                <span>{s.label}</span>
              </>
            );
            return s.workspace === workspace ? (
              <button
                key={s.workspace}
                title={s.label}
                aria-current="page"
                className="active"
                onClick={onCurrent}
              >
                {content}
              </button>
            ) : (
              <a key={s.workspace} title={s.label} href={s.href}>
                {content}
              </a>
            );
          })}
        </div>
        <small>研究与工具</small>
        <div className="links">
          <button
            title="风险知识库"
            aria-haspopup="dialog"
            onClick={(e) => {
              e.currentTarget.focus({ preventScroll: true });
              onKnowledge();
            }}
          >
            <LibraryBig />
            <span>风险知识库</span>
          </button>
          <button title="技术评测" onClick={onEvaluation}>
            <ChartNoAxesCombined />
            <span>技术评测</span>
          </button>
        </div>
        <div className="nav-tools">
          {onDelete && (
            <button
              className="danger"
              title="删除资料"
              aria-label="删除资料"
              onClick={onDelete}
            >
              <Trash2 />
              <span>删除资料</span>
            </button>
          )}
          <button className="help" title="使用指南" onClick={onGuide}>
            <CircleHelp />
            <span>使用指南</span>
          </button>
          <button
            title={compact ? "展开导航" : "收起导航"}
            aria-expanded={!compact}
            onClick={() => setCompact(!compact)}
          >
            <Toggle />
            <span>{compact ? "展开导航" : "收起导航"}</span>
          </button>
        </div>
      </nav>
    </header>
  );
}
