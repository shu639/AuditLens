import { useState, useRef, useLayoutEffect, type ReactNode } from "react";
import { GripVertical, Search, X } from "lucide-react";

export function Split({
  children,
  control,
}: {
  children: [ReactNode, ReactNode];
  control?: { width: number; setWidth: (value: number) => void };
}) {
  const [localWidth, resize] = useState(48);
  const width = control?.width ?? localWidth;
  const setWidth = control?.setWidth ?? resize;
  const clamp = (n: number) =>
    setWidth(Math.max(36, Math.min(64, Math.round(n))));
  return (
    <div
      className="split"
      style={{
        gridTemplateColumns:
          "minmax(0," + width + "fr) 18px minmax(0," + (100 - width) + "fr)",
      }}
    >
      {children[0]}
      <div
        role="separator"
        className="divider"
        aria-label="调整证据栏宽度"
        aria-orientation="vertical"
        aria-valuenow={width}
        aria-valuemin={36}
        aria-valuemax={64}
        tabIndex={0}
        title="拖动或用左右方向键调整栏宽，双击还原"
        onDoubleClick={() => setWidth(48)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            clamp(width + (e.key === "ArrowLeft" ? -2 : 2));
          } else if (e.key === "Enter") setWidth(48);
        }}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const rect = e.currentTarget.parentElement!.getBoundingClientRect();
          clamp((100 * (e.clientX - rect.left - 9)) / (rect.width - 18));
        }}
      >
        <GripVertical size={18} />
      </div>
      {children[1]}
    </div>
  );
}

export function Findings({
  items,
  category,
  children,
}: {
  items: any[];
  category: (x: any) => string;
  children: (item: any) => ReactNode;
}) {
  const [text, query] = useState("");
  const [status, filter] = useState("");
  const found = items.filter(
    (x) =>
      (!status || category(x) === status) &&
      [x.id, x.title, x.fact, x.need, x.dim, x.action, x.impact]
        .join(" ")
        .toLowerCase()
        .includes(text.trim().toLowerCase()),
  );
  if (!items.length) return null;
  return (
    <>
      <div className="filters">
        <label>
          <Search size={16} />
          <input
            type="search"
            aria-label="搜索审计发现"
            placeholder="搜索编号、发现或证据"
            value={text}
            onChange={(e) => query(e.target.value)}
          />
        </label>
        <select
          aria-label="筛选审计发现"
          value={status}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">全部分类</option>
          {[...new Set(items.map(category))].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <small>
          {found.length} / {items.length}
        </small>
      </div>
      {found.length ? (
        found.map(children)
      ) : (
        <div className="between">
          <p>没有符合条件的发现</p>
          <button
            onClick={() => {
              query("");
              filter("");
            }}
          >
            清空筛选
          </button>
        </div>
      )}
    </>
  );
}

export function Modal({
  title,
  dismiss,
  children,
  busy,
}: {
  title: string;
  dismiss: () => void;
  children: ReactNode;
  busy: boolean;
}) {
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const trigger = document.activeElement as HTMLElement;
    const background = document.querySelectorAll<HTMLElement>("header, main");
    background.forEach((el) => (el.inert = true));
    panel.current?.querySelector("button")?.focus();
    return () => {
      background.forEach((el) => (el.inert = false));
      trigger?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div
      className="overlay"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !busy && !e.nativeEvent.isComposing)
          dismiss();
        if (e.key !== "Tab") return;
        const targets = Array.from(
          panel.current!.querySelectorAll<HTMLElement>(
            "button, input, select, textarea, a[href]",
          ),
        ).filter((el) => el.offsetWidth && !el.matches(":disabled"));
        const first = targets[0],
          last = targets[targets.length - 1];
        if (document.activeElement === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first)?.focus();
        }
      }}
    >
      <section
        className="card modal"
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="between">
          <h2>{title}</h2>
          <button aria-label={"关闭" + title} onClick={dismiss} disabled={busy}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
