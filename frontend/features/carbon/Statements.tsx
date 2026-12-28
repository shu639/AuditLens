import { scoped } from "../../shared/practice/context";
import { useState, useEffect } from "react";

export async function readCase(
  c: { id: string; practice?: boolean },
  path: string,
  signal?: AbortSignal,
) {
  const response = await fetch(scoped("/api/carbon/" + path, c.practice), {
    headers: { "x-case": c.id },
    signal,
  });
  const value = await response.json();
  if (!response.ok) throw Error(value.detail || "请求失败");
  return value;
}

export function Statements({ c, focus, save, openFinding }: any) {
  const [filters, setFilters] = useState({
    q: "",
    category: "",
    level: "",
    outcome: "",
    sort: "risk",
    heading: "",
  });
  const [page, go] = useState(1);
  const [data, load] = useState<any>();
  const [id, select] = useState("");
  const [item, show] = useState<any>();
  const [error, fail] = useState("");
  const [opinion, note] = useState("");
  const [decision, mark] = useState("待补证");
  const [link, associate] = useState("");
  const params = new URLSearchParams({
    ...filters,
    page: String(page),
    size: "12",
  }).toString();
  function change(updates: Partial<typeof filters>) {
    setFilters({ ...filters, ...updates });
    go(1);
    select("");
    show(null);
  }
  useEffect(() => {
    const ctrl = new AbortController();
    fail("");
    const timer = setTimeout(
      () =>
        readCase(c, "statements?" + params, ctrl.signal)
          .then(load)
          .catch((e) => {
            if (!ctrl.signal.aborted) fail(e.message);
          }),
      150,
    );
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [params, c]);
  useEffect(() => {
    if (!id) return;
    const ctrl = new AbortController();
    fail("");
    readCase(c, "statements/" + id, ctrl.signal)
      .then((s) => {
        show(s);
        note(s.review?.opinion || "");
        mark(s.review?.decision || "待补证");
        associate(s.review?.link ?? s.matches[0] ?? "");
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) fail(e.message);
      });
    return () => ctrl.abort();
  }, [id, c]);
  const pages = Math.max(1, Math.ceil((data?.total || 0) / 12));
  function refs(numbers: number[]) {
    return numbers.map((i) => (
      <button key={i} onClick={() => focus({ refs: [i] })}>
        P{c.chunks[i].page} · E{i + 1}
      </button>
    ));
  }
  return (
    <div className="statements">
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <div className="between summary">
            <button
              onClick={() =>
                change({
                  q: "",
                  category: "",
                  level: "",
                  outcome: "",
                  heading: "",
                })
              }
            >
              全部声明 {data.count}
            </button>
            <button onClick={() => change({ level: "重点复核", outcome: "" })}>
              重点复核 {data.priority}
            </button>
            {["矛盾", "缺证"].map((o) => (
              <button key={o} onClick={() => change({ outcome: o, level: "" })}>
                {o} {data.counts[o] || 0}
              </button>
            ))}
          </div>
          <details>
            <summary>章节风险热力图与核验分布 {filters.heading}</summary>
            <div className="actions">
              {["支持", "部分支持", "矛盾", "缺证"].map((o) => (
                <button
                  key={o}
                  onClick={() =>
                    change({
                      outcome: o,
                      heading: "",
                      level: "",
                      q: "",
                      category: "",
                    })
                  }
                >
                  {o} · {data.counts[o] || 0}
                </button>
              ))}
            </div>
            {Object.keys(data.sections).map((heading) => (
              <article key={heading}>
                {heading}
                <div className="actions">
                  {["低", "中", "高", "重点复核"].map((level) => {
                    const n = data.sections[heading][level] || 0;
                    return (
                      <button
                        key={level}
                        disabled={!n}
                        style={{
                          background:
                            "rgba(0,0,0," + Math.min(0.35, n * 0.06) + ")",
                        }}
                        onClick={() =>
                          change({
                            heading,
                            level,
                            outcome: "",
                            q: "",
                            category: "",
                          })
                        }
                      >
                        {level} · {n}
                      </button>
                    );
                  })}
                </div>
              </article>
            ))}
          </details>
          <div className="statement-filter">
            <input
              type="search"
              aria-label="搜索声明"
              placeholder="搜索声明"
              value={filters.q}
              onChange={(e) => change({ q: e.target.value })}
            />
            <select
              aria-label="风险类别"
              value={filters.category}
              onChange={(e) => change({ category: e.target.value })}
            >
              <option value="">全部类别</option>
              {Object.entries(data.categories).map(([k, v]) => (
                <option key={k} value={k}>
                  {String(v)}
                </option>
              ))}
            </select>
            <select
              aria-label="风险等级"
              value={filters.level}
              onChange={(e) => change({ level: e.target.value })}
            >
              <option value="">等级</option>
              {["低", "中", "高", "重点复核"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            <select
              aria-label="核验结论"
              value={filters.outcome}
              onChange={(e) => change({ outcome: e.target.value })}
            >
              <option value="">结论</option>
              {["支持", "部分支持", "矛盾", "缺证"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            <select
              aria-label="声明排序"
              value={filters.sort}
              onChange={(e) => change({ sort: e.target.value })}
            >
              <option value="risk">高分优先</option>
              <option value="score">低分优先</option>
              <option value="page">页码</option>
            </select>
          </div>
          <small>
            研究性规则评分仅供确定复核顺序，不代表舞弊概率或鉴证结论。
          </small>
          {!data.total && <p>未找到符合条件的声明。</p>}
          {data.items.map((s: any) => (
            <div className="statement" key={s.id}>
              <button
                className="statement-row"
                aria-expanded={id === s.id}
                onClick={() => {
                  focus(s);
                  select(id === s.id ? "" : s.id);
                  show(null);
                }}
              >
                <small>P{s.page}</small>
                <span>
                  {s.text}
                  {s.review && <small> · {s.review.decision}</small>}
                </span>
                <b className={s.score >= 60 ? "hot" : ""}>{s.score} 分</b>
                <span>{s.outcome}</span>
              </button>
              {id === s.id && item?.id === id && (
                <section className="statement-detail">
                  <small>
                    {item.id} · {item.heading} · {item.level} ·{" "}
                    {item.ruleVersion}
                  </small>
                  <p>{item.raw}</p>
                  <div className="chips">{refs(item.refs)}</div>
                  <h4>评分依据</h4>
                  {item.hits.map((h: any) => (
                    <div key={h.code}>
                      {h.code}　{data.categories[h.code]}　
                      {[
                        ...new Set([...h.terms, h.pattern].filter(Boolean)),
                      ].join("、")}
                      （权重 {h.weight}）
                    </div>
                  ))}
                  <p>
                    {Object.entries(item.breakdown)
                      .map(([k, v]) => k + " " + v)
                      .join("　")}
                  </p>
                  <h4>核验依据</h4>
                  {item.checks.map((a: any, i: number) => (
                    <div key={i}>
                      <p>
                        {a.outcome} · {a.formula}
                      </p>
                      {a.claimed && (
                        <p>
                          声明值 {a.claimed}　证据值 {a.value} {a.unit}
                          {a.difference != null && (
                            <>
                              　绝对差 {a.difference}　相对偏差{" "}
                              {a.relative ?? "不适用（证据值为零）"}　容差{" "}
                              {a.tolerance}
                            </>
                          )}
                        </p>
                      )}
                      <div className="chips">
                        {refs(a.refs)}
                        {a.rows.length > 0 && (
                          <button onClick={() => focus({ rows: a.rows })}>
                            台账 · {a.rows.length} 行
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {!!item.related.length && (
                    <>
                      <p>检索参考 · 未直接用于计算</p>
                      <div className="chips">{refs(item.related)}</div>
                    </>
                  )}
                  <h4>人工判断</h4>
                  <div className="inline">
                    <select
                      aria-label="人工判断"
                      value={decision}
                      onChange={(e) => mark(e.target.value)}
                    >
                      {["待补证", "确认风险", "误报"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                    {decision === "确认风险" && (
                      <select
                        aria-label="关联发现"
                        value={link}
                        onChange={(e) => associate(e.target.value)}
                      >
                        {item.matches.map((k: string) => (
                          <option key={k} value={k}>
                            关联 {k}
                          </option>
                        ))}
                        <option value="">新建审计发现</option>
                      </select>
                    )}
                  </div>
                  <textarea
                    aria-label="判断依据"
                    value={opinion}
                    maxLength={1000}
                    onChange={(e) => note(e.target.value)}
                    placeholder="填写判断依据或误报原因"
                  />
                  <div className="between">
                    <button
                      className="outline"
                      disabled={!opinion.trim()}
                      onClick={() =>
                        save({
                          id,
                          decision,
                          opinion,
                          link: decision === "确认风险" ? link : "",
                          version: c.version,
                          ruleVersion: item.ruleVersion,
                        })
                      }
                    >
                      保存判断
                    </button>
                    {item.review?.finding && (
                      <button onClick={() => openFinding(item.review.finding)}>
                        查看发现 {item.review.finding}
                      </button>
                    )}
                  </div>
                  {item.history.map((v: any, i: number) => (
                    <p key={i}>
                      {v.decision} · {v.opinion}　{v.ruleVersion}
                    </p>
                  ))}
                </section>
              )}
            </div>
          ))}
          <div className="pager">
            <button disabled={page <= 1} onClick={() => go(page - 1)}>
              上一页
            </button>
            {page} / {pages} · {data.total} 条
            <button disabled={page >= pages} onClick={() => go(page + 1)}>
              下一页
            </button>
          </div>
        </>
      )}
    </div>
  );
}
