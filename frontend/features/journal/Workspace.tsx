"use client";

import { useEffect, useState } from "react";
import { ChevronRight, Download, LoaderCircle } from "lucide-react";
import { WorkspaceNav } from "../../shared/WorkspaceNav";
import { Drop } from "../../shared/StartPage";
import { Modal } from "../../shared/Desk";
import {
  base,
  controlKeys,
  controls,
  label,
  requestData,
  send,
  statuses,
  type Info,
  type Result,
  type Reviews,
} from "./data";
import { afterReview, emptyTrail } from "./assistant";
import { Results, Scope } from "./Results";
import "./journal.css";

const empty = {
  threshold: "",
  sourceRows: "",
  sourceDebit: "",
  sourceCredit: "",
};
const formFields = {
  rows: "sourceRows",
  debit: "sourceDebit",
  credit: "sourceCredit",
} as const;

export default function JournalWorkspace() {
  const [info, setInfo] = useState<Info>();
  const [file, pick] = useState<File>();
  const [example, sample] = useState<number>();
  const [options, configure] = useState(empty);
  const [result, load] = useState<Result>();
  const [trail, setTrail] = useState(emptyTrail);
  const [reviews, record] = useState<Reviews>({});
  const [reviewId, editId] = useState("");
  const [draft, change] = useState({ status: statuses[0], note: "" });
  const [modal, show] = useState("");
  const [busy, wait] = useState("");
  const [error, fail] = useState("");
  const [unsaved, mark] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch(base + "info", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error();
        setInfo(await response.json());
      })
      .catch(() => {
        if (!controller.signal.aborted)
          fail("无法加载凭证核查配置，请刷新后重试");
      });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!unsaved && modal !== "复核凭证") return;
    function protect(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [unsaved, modal]);
  async function job(name: string, action: () => Promise<void>) {
    if (busy) return;
    wait(name);
    fail("");
    try {
      await action();
    } catch (e) {
      fail(e instanceof Error ? e.message : "操作未完成，请重试");
    } finally {
      wait("");
    }
  }
  function run(index?: number) {
    if (!info) return;
    void job("正在核查序时账", async () => {
      const response = await send("check", requestData(file, index, options));
      const next: Result = await response.json();
      if (next.version !== info.version)
        throw Error("规则版本已更新，请刷新页面后重试");
      sample(index);
      load(next);
      record({});
      setTrail(emptyTrail());
      mark(false);
      window.scrollTo(0, 0);
    });
  }
  function exportBook() {
    if (!result) return;
    void job("正在生成底稿", async () => {
      const data = requestData(file, example, options);
      data.append("revision", result.revision);
      data.append(
        "reviews",
        new Blob([JSON.stringify(reviews)], { type: "application/json" }),
        "reviews.json",
      );
      if (trail.events.length) {
        data.append(
          "collaboration",
          new Blob(
            [
              JSON.stringify({
                digest: result.digest,
                revision: result.revision,
                events: trail.events,
              }),
            ],
            { type: "application/json" },
          ),
          "supplements.json",
        );
      }
      const response = await send("export", data);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await response.blob());
      a.download = "审迹_总账凭证核查_" + result.digest.slice(0, 8) + ".xlsx";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      mark(false);
    });
  }
  function reset(clear: boolean) {
    load(undefined);
    sample(undefined);
    show("");
    record({});
    setTrail(emptyTrail());
    mark(false);
    fail("");
    editId("");
    change({ status: statuses[0], note: "" });
    if (clear) {
      pick(undefined);
      configure(empty);
    }
  }
  function back() {
    if (result && !busy) {
      if (unsaved) show("返回上传页");
      else reset(false);
    }
  }
  function edit(id: string) {
    editId(id);
    change(reviews[id] || { status: statuses[0], note: "" });
    show("复核凭证");
  }
  function save(remove = false) {
    const next = { ...reviews };
    if (remove) delete next[reviewId];
    else next[reviewId] = { status: draft.status, note: draft.note.trim() };
    record(next);
    setTrail(afterReview(trail, reviewId));
    mark(true);
    show("");
  }
  const editing = result?.entries.find((v) => v.id === reviewId);
  return (
    <div className="journal">
      <WorkspaceNav
        workspace="journal"
        onBrand={back}
        onCurrent={back}
        onGuide={() => show("使用指南")}
        onKnowledge={() => show("总账风险知识库")}
        onEvaluation={() => show("技术评测")}
        onDelete={result || file ? () => show("删除资料") : undefined}
      />
      {result && info ? (
        <Results
          info={info}
          result={result}
          reviews={reviews}
          trail={trail}
          write={(next) => {
            setTrail(next);
            mark(true);
          }}
          edit={edit}
          show={show}
          back={back}
          exportBook={exportBook}
          busy={!!busy}
        />
      ) : (
        <main className="home">
          <div className="intro">
            <h1>总账凭证核查</h1>
            <p>
              上传一份人民币序时账，逐张核对借贷、筛查重复分录和异常记账，追溯到原表行号。
            </p>
          </div>
          <div className="start-grid">
            <section className="card upload">
              <div className="between">
                <h2>上传序时账</h2>
                <a href={base + "template"}>
                  <Download size={16} />
                  下载序时账模板
                </a>
              </div>
              <Drop
                title="总账分录明细"
                carbon={false}
                file={file}
                onInvalid={() => pick(undefined)}
                change={(next) => {
                  pick(next);
                  fail("");
                }}
              />
              <div className="between submit">
                <button onClick={() => show("核查参数")}>
                  核查参数 ·{" "}
                  {options.threshold
                    ? "门槛 " + options.threshold + " 元"
                    : "大额门槛选填"}
                  <ChevronRight size={15} />
                </button>
                <button
                  className="primary"
                  disabled={!file || !info || !!busy}
                  onClick={() => run()}
                >
                  开始核查
                </button>
              </div>
              <small>
                首表需含记账日期、凭证号、科目、借方金额和贷方金额。可在核查参数中填写源账控制数。
              </small>
            </section>
            <section className="card samples">
              <div className="between">
                <h2>体验示例</h2>
                <small>内置模拟资料</small>
              </div>
              {info?.samples.map(([title, detail], i) => (
                <button
                  className="sample"
                  key={title}
                  disabled={!!busy}
                  onClick={() => run(i)}
                >
                  <div>
                    <strong>{title}</strong>
                    <small>{detail}</small>
                  </div>
                  <ChevronRight size={18} />
                </button>
              ))}
            </section>
          </div>
          <footer>
            核查与导出分别读取原表，默认不调用模型。复核意见和补证清单保留在当前页面，离开前请导出底稿。
          </footer>
        </main>
      )}
      {modal && (
        <Modal title={modal} dismiss={() => show("")} busy={!!busy}>
          {modal === "核查参数" && (
            <Options
              initial={options}
              apply={(v) => {
                configure(v);
                fail("");
                show("");
              }}
            />
          )}
          {modal === "核对范围" && result && <Scope result={result} />}
          {modal === "总账风险知识库" && info && (
            <>
              <p>
                规则 {info.version} ·
                同一凭证可以命中多项，线索须由审计人员复核，不能叠加为损失。
              </p>
              {Object.entries(info.rules).map(([k, rule]) => (
                <article key={k}>
                  <strong>{rule.name}</strong>
                  <p>{rule.test}</p>
                  <small>{rule.next}</small>
                </article>
              ))}
            </>
          )}
          {modal === "技术评测" && (
            <>
              <h3>如何复核模拟案例</h3>
              <p>
                使用默认参数运行三个示例。以下是人工可复算的预期结果，不能代表真实账套的准确率。
              </p>
              <p>
                第一例借贷各 2,000 元，两张凭证分别相差 +200 和 −200
                元。两张均应列出。
              </p>
              <p>
                第二例有 3 张凭证，003 和 004
                分录顺序不同但内容相同，均为周六。004 另有制审同人，005
                缺审核标识。8 行中有 6 行可以比对制审标识。
              </p>
              <p>
                第三例同号跨月，冲回金额为 −1,600.25
                元。结果应保留两张独立凭证，均借贷平衡。
              </p>
            </>
          )}
          {modal === "使用指南" && (
            <>
              <h3>准备序时账</h3>
              <p>
                请替换模板里的全部模拟行。首表第一行为表头，每行填全日期、凭证号、科目及金额。日期用
                YYYY-MM-DD，金额以人民币元为单位，最多两位小数。每行只填一侧非零金额，红字在原方向填负数。
              </p>
              <p>
                仅支持一套自然月编号规则。多账簿或多凭证字请逐行填全，编号和科目编码用文本保留前导零。去掉小计、合计和合并单元格，公式先粘贴为值。请核对导出范围，包含隐藏行。
              </p>
              <h3>核对并复核</h3>
              <p>
                开始前可填写独立源账控制数和大额门槛。参数也适用于模拟案例。检查核对范围，再按规则筛选并查看原始分录。缺少制单或审核标识的行不作同人判断。
              </p>
              <p>
                逐张保存复核依据。「审迹助手」可按所选凭证起草并撤销补证清单，点击索引回看原行。清单与复核意见分别保存，导出包含全部凭证，不限于当前筛选。刷新、离开或清除页面会丢失尚未导出的记录。
              </p>
            </>
          )}
          {modal === "复核凭证" && editing && (
            <>
              <p>
                {editing.book}　{editing.date}　{label(editing)}　{editing.id}
              </p>
              <label>
                复核状态
                <select
                  value={draft.status}
                  onChange={(e) => change({ ...draft, status: e.target.value })}
                >
                  {statuses.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="jr-note">
                复核依据
                <textarea
                  rows={4}
                  maxLength={300}
                  placeholder="填写已核对的资料、解释或待补证事项"
                  value={draft.note}
                  onChange={(e) => change({ ...draft, note: e.target.value })}
                />
              </label>
              <p>意见保存在当前页面。离开前请导出底稿。</p>
              <div className="between">
                {reviews[reviewId] ? (
                  <button onClick={() => save(true)}>清除本条意见</button>
                ) : (
                  <small>最多 300 字</small>
                )}
                <button
                  className="primary"
                  disabled={!draft.note.trim()}
                  onClick={() => save()}
                >
                  保存复核
                </button>
              </div>
            </>
          )}
          {(modal === "返回上传页" || modal === "删除资料") && (
            <>
              <p>
                {modal === "删除资料"
                  ? "文件、参数和当前结果将从此页面清除。如有本机暂存副本，请在「资料暂存」单独移除。"
                  : "返回后当前核查结果将被清除，保留已选文件和参数。"}
                {unsaved && "还有尚未导出的复核变更。"}
              </p>
              <div className="between">
                <button className="outline" onClick={() => show("")}>
                  取消
                </button>
                <button
                  className="primary"
                  onClick={() => reset(modal === "删除资料")}
                >
                  {modal === "删除资料" ? "确认删除" : "确认返回"}
                </button>
              </div>
            </>
          )}
        </Modal>
      )}
      {error && (
        <button className="toast" role="alert" onClick={() => fail("")}>
          {error}　×
        </button>
      )}
      {busy && (
        <div className="overlay">
          <div className="busy" role="status">
            <LoaderCircle size={18} className="spin" />
            {busy}
          </div>
        </div>
      )}
    </div>
  );
}

function Options({
  initial,
  apply,
}: {
  initial: typeof empty;
  apply: (value: typeof empty) => void;
}) {
  const [values, set] = useState(initial);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        apply(values);
      }}
    >
      <h3>大额筛查</h3>
      <label>
        大额门槛（元）
        <input
          inputMode="decimal"
          maxLength={20}
          placeholder="留空则不启用"
          value={values.threshold}
          onChange={(e) => set({ ...values, threshold: e.target.value })}
        />
      </label>
      <p>借方和贷方分别累加绝对值，较大一侧达到门槛即提示。</p>
      <h3>源账控制数 · 选填</h3>
      <p>
        填写财务系统中相同范围的独立汇总，用于发现漏导或多导。留空表示未核对。
      </p>
      {controlKeys.map((k) => (
        <label key={k} className="jr-note">
          源账{controls[k]}
          {k === "rows" ? "" : "（元）"}
          <input
            maxLength={20}
            inputMode={k === "rows" ? "numeric" : "decimal"}
            value={values[formFields[k]]}
            onChange={(e) =>
              set({ ...values, [formFields[k]]: e.target.value })
            }
          />
        </label>
      ))}
      <div className="between">
        <button type="button" onClick={() => set(empty)}>
          清空参数
        </button>
        <button className="primary">应用参数</button>
      </div>
    </form>
  );
}
