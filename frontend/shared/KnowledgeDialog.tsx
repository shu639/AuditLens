import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";

interface RiskEntry {
  code: string;
  title: string;
  hypothesis: string;
  signal: string;
  test: string;
  action: string;
  need: string;
}

function RiskArticle({ a }: { a: RiskEntry }) {
  return (
    <article>
      <strong>
        {a.code}　{a.title}
      </strong>
      {[
        ["研究推演", a.hypothesis],
        ["异常特征", a.signal],
        ["核查方式", a.test],
        ["追加程序", a.action],
        ["所需证据", a.need],
      ].map(([k, v]) => (
        <div className="knowledge" key={k}>
          <small>{k}</small>
          {v}
        </div>
      ))}
    </article>
  );
}

export function KnowledgeDialog({
  children,
  library,
  program = 0,
  onDismiss,
}: {
  children?: React.ReactNode;
  library?: RiskEntry[];
  program?: number;
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [selected, select] = useState(program);
  const [loaded, setLoaded] = useState<RiskEntry[]>();
  const [failed, setFailed] = useState(false);
  const [search, query] = useState("");
  const entries = library?.length ? library : loaded;
  const matches = entries?.filter(
    (entry, i) =>
      (!selected || i + 1 === selected) &&
      Object.values(entry)
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    if (entries) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/carbon/info", {
          signal: controller.signal,
        });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!Array.isArray(data.library)) throw Error();
        setLoaded(data.library);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    load();
    return () => controller.abort();
  }, [entries]);
  return (
    <dialog
      ref={ref}
      className="card modal knowledge-dialog"
      aria-labelledby="knowledge-title"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.nativeEvent.isComposing) {
          e.preventDefault();
          onDismiss();
        }
      }}
      onCancel={(e) => {
        e.preventDefault();
        onDismiss();
      }}
    >
      <div className="between">
        <h2 id="knowledge-title">碳排放风险知识库</h2>
        <button autoFocus aria-label="关闭知识库" onClick={onDismiss}>
          <X />
        </button>
      </div>
      <p>
        公开案例 · 生态环境部于 2022 年 3 月 14
        日通报了检测报告造假、煤样失实等问题。下列 AI
        变体均为研究推演，不能据此推断涉事企业使用 AI。
      </p>
      <a
        target="_blank"
        rel="noreferrer"
        href="https://www.mee.gov.cn/ywgz/ydqhbh/wsqtkz/202203/t20220314_971398.shtml"
      >
        查看生态环境部原始通报 ↗
      </a>
      {children}
      <div className="filters">
        <input
          type="search"
          aria-label="搜索风险知识库"
          placeholder="搜索风险编号、异常特征或审计程序"
          value={search}
          onChange={(e) => query(e.target.value)}
        />
        {matches && <small>{matches.length} 类风险</small>}
        {selected > 0 && entries && (
          <button
            onClick={() => {
              select(0);
              query("");
            }}
          >
            显示全部 {entries.length} 类风险
          </button>
        )}
      </div>
      {matches ? (
        <div className="knowledge-results">
          {matches.length ? (
            matches.map((a) => <RiskArticle key={a.code} a={a} />)
          ) : (
            <p>未找到匹配的风险，请更换关键词。</p>
          )}
        </div>
      ) : (
        <p role="status">
          {failed ? "知识库加载失败，请关闭后重试。" : "正在加载知识库…"}
        </p>
      )}
    </dialog>
  );
}
