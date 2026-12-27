import { LoaderCircle, ShieldCheck } from "lucide-react";
import { license } from "./license";
import type { Subject, RequestContext } from "./plans";
export function EvidencePanel({
  s,
  close,
  waiting,
}: {
  s: Subject;
  close: () => void;
  waiting: boolean;
}) {
  return (
    <aside>
      <div className="between">
        <b>本机证据</b>
        <span className="assist-tag">{s.label}</span>
      </div>
      {!s.evidence.length && (
        <p className="assist-missing">
          本项缺少对应原行。请先取得独立凭据，不推定为零。
        </p>
      )}
      {s.evidence.map((e, i) => (
        <button
          key={e.id}
          className="assist-cite"
          onClick={() => {
            close();
            s.jump(e.id);
          }}
          disabled={waiting}
          aria-label={"定位 " + e.id}
        >
          <span>
            <b>{e.id}</b>
            {i === 0 ? "当前" : "定位"} ↗
          </span>
          <small>{e.title}</small>
          <span>{e.fact}</span>
        </button>
      ))}
      {s.omitted > 0 && (
        <small>这里只列部分原行，请回到工作台查看完整明细。</small>
      )}
      <div className="assist-policy">
        <ShieldCheck size={16} />
        <small>只提供建议。原件、规则和审计结论保持不变。</small>
      </div>
      <details>
        <summary>数据和开源说明</summary>
        <p>
          本机建议无需外部服务。
          {s.workspace === "carbon"
            ? "已确认和撤销的意见会进入复核记录、复核包和底稿，对话原文不会写入。"
            : s.workspace === "journal"
              ? "清单与已确认或撤销的操作随总账底稿导出，离开前请保存。"
              : "协作记录仅保留在当前核查中。"}
          仅向 DeepSeek 发送你确认的内容。
        </p>
        <a
          href="https://github.com/danny-avila/LibreChat/blob/7e4744a7e44ca47492ee78a00e381cfd920ab1e7/packages/api/src/files/citations.ts"
          target="_blank"
          rel="noopener noreferrer"
        >
          LibreChat · 证据筛选 ↗
        </a>
        <pre>{license}</pre>
      </details>
    </aside>
  );
}
export function Consent({
  s,
  context,
  approved,
  include,
  waiting,
  attach,
  consent,
  stop,
  reset,
  send,
}: {
  s: Subject;
  context: RequestContext;
  approved: boolean;
  include: boolean;
  waiting: boolean;
  attach: (v: boolean) => void;
  consent: (v: boolean) => void;
  stop: () => void;
  reset: () => void;
  send: () => void;
}) {
  return (
    <section className="assist-box">
      <b>发送预览 · deepseek-flash</b>
      <p>问题　{context.question}</p>
      <small>
        工作台　
        {s.workspace === "bank"
          ? "银行对账"
          : s.workspace === "carbon"
            ? "碳排放审计"
            : "总账凭证"}
        （{context.workspace}）
        {context.previous ? "　上次意图 " + context.previous : ""}
      </small>
      <label>
        <input
          type="checkbox"
          checked={include}
          disabled={waiting || !s.evidence.length}
          onChange={(e) => {
            attach(e.target.checked);
            consent(false);
          }}
        />
        {s.workspace === "carbon"
          ? "附上所列证据索引和线索类型"
          : "附上所列原行索引和线索类型"}
      </label>
      <p>
        {include
          ? context.refs.join(" / ") +
            " · " +
            (s.workspace === "carbon" ? "线索类型" : s.label) +
            "（" +
            context.signal +
            "）"
          : "不附原行或线索"}
      </p>
      <small>
        请检查当前问题中的敏感内容。不会自动附上金额、日期、人员、摘要、原件、备注及历史对话原文。本次调用可能计费，失败不重试。
      </small>
      <label>
        <input
          type="checkbox"
          checked={approved}
          disabled={waiting}
          onChange={(e) => consent(e.target.checked)}
        />
        同意本次将以上内容发送至 DeepSeek
      </label>
      <div className="between">
        <button
          className="outline"
          onClick={() => (waiting ? stop() : reset())}
        >
          {waiting ? "停止等待" : "取消发送"}
        </button>
        <button
          className="primary"
          disabled={!approved || waiting}
          onClick={send}
        >
          {waiting ? (
            <>
              <LoaderCircle className="animate-spin" size={16} />
              等待返回
            </>
          ) : (
            "确认发送一次"
          )}
        </button>
      </div>
    </section>
  );
}
