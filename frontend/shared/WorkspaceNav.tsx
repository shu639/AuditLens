import { PracticeBar } from "./practice/Practice";
import { usePractice } from "./practice/context";
import { Shelf } from "./shelf/Shelf";
import { Trash2 } from "lucide-react";

type Workspace = "carbon" | "payment" | "journal" | "reconcile";
const sections = [
  { workspace: "carbon", label: "碳排放审计", href: "/" },
  { workspace: "payment", label: "合同付款核查", href: "/?payment=1" },
  { workspace: "journal", label: "总账凭证核查", href: "/?journal=1" },
  { workspace: "reconcile", label: "银行对账", href: "/?reconcile=1" },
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
  const practice = usePractice();
  if (practice) return <PracticeBar knowledge={onKnowledge} help={onGuide} />;
  return (
    <header>
      <nav aria-label="主导航">
        <button className="brand" onClick={onBrand}>
          审迹 <b>AuditLens</b>
        </button>
        <div className="links">
          {sections.map((s) =>
            s.workspace === workspace ? (
              <button
                key={s.workspace}
                aria-current="page"
                className="active"
                onClick={onCurrent}
              >
                {s.label}
              </button>
            ) : (
              <a key={s.workspace} href={s.href}>
                {s.label}
              </a>
            ),
          )}
          <button
            aria-haspopup="dialog"
            onClick={(e) => {
              e.currentTarget.focus({ preventScroll: true });
              onKnowledge();
            }}
          >
            风险知识库
          </button>
          <button onClick={onEvaluation}>技术评测</button>
        </div>
        <Shelf />
        <button className="help" onClick={onGuide}>
          使用指南
        </button>
        {onDelete && (
          <button className="danger" aria-label="删除资料" onClick={onDelete}>
            <Trash2 size={16} />
            删除资料
          </button>
        )}
      </nav>
    </header>
  );
}
