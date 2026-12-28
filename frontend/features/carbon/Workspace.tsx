"use client";
import { usePractice, scoped } from "../../shared/practice/context";
import { useState, useEffect, useCallback, useRef } from "react";
import {
  Download,
  ArrowLeft,
  ChevronRight,
  LoaderCircle,
  X,
  Plus,
} from "lucide-react";
import { ReviewAssistant } from "../../shared/assistant/Assistant";
import { looks, type View } from "../../shared/assistant/plans";
import { carbonSubject, opinionEdit } from "./assistant";
import { Shelf } from "../../shared/shelf/Shelf";
import { StartPage } from "../../shared/StartPage";
import { Split, Findings, Modal } from "../../shared/Desk";
import { WorkspaceNav } from "../../shared/WorkspaceNav";
import { KnowledgeDialog } from "../../shared/KnowledgeDialog";
import { Pdf } from "../../shared/Pdf";
import Plot from "./Chart";
import { CoverageLink, Monthly, OriginalMonth } from "./Monthly";
import { RuleEditor } from "./RuleEditor";
import { Statements } from "./Statements";
import "./carbon.css";

const cases = [
  ["减排声明核实", "总量与单位产品强度背离"],
  ["排放数据差异", "外购电力排放独立复算"],
  ["异常能耗模式", "月度波动与重复数据"],
] as const;
const stages = ["审计计划", "审计实施", "审计报告", "整改复核"];
const infoLabels: any = {
  company: "被审计企业",
  industry: "所属行业",
  year: "报告年度",
  boundary: "组织边界",
  entities: "纳入主体",
  method: "核算方法",
  source: "因子来源",
  factorYear: "因子适用年度",
  components: "总量包含范围",
};
const money = (v: any) =>
  v == null || v === ""
    ? "—"
    : Number(v).toLocaleString("zh-CN", { maximumFractionDigits: 6 });
const statuses = ["待补证", "整改中", "待复核", "已关闭"];
function Entry({ title, value, set, options, type = "text" }: any) {
  return (
    <label>
      {title}
      {options ? (
        <select value={value || ""} onChange={(e) => set(e.target.value)}>
          {options.map((x: any) => (
            <option value={x[0]} key={x[0]}>
              {x[1]}
            </option>
          ))}
        </select>
      ) : (
        <input
          type={type}
          value={value ?? ""}
          onChange={(e) => set(e.target.value)}
        />
      )}
    </label>
  );
}
function FileField({
  title,
  ext,
  file,
  pick,
}: {
  title: string;
  ext: ".pdf" | ".xlsx" | ".zip";
  file?: File;
  pick: (file?: File) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <div className="carbon-file">
      <label>
        {title}
        <input
          type="file"
          className="file-picker"
          ref={picker}
          accept={ext}
          onChange={(e) => {
            const next = e.target.files?.[0];
            if (next) pick(next);
            e.target.value = "";
          }}
        />
        <span className="outline">从电脑选择</span>
      </label>
      {ext !== ".zip" && (
        <Shelf
          target={{
            title,
            ext: ext === ".pdf" ? "pdf" : "xlsx",
            max: ext === ".pdf" ? 50 : 20,
            current: file,
            select: pick,
          }}
        />
      )}
      {file && (
        <div className="between">
          <strong title={file.name}>
            <bdi>{file.name}</bdi>
          </strong>
          <button
            aria-label={"移除" + title}
            onClick={() => {
              picker.current?.focus();
              pick();
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
export default function CarbonWorkspace() {
  const practice = usePractice();
  const [info, init] = useState<any>({
      library: [],
      labels: {},
      units: {},
      metrics: {},
    }),
    [c, set] = useState<any>(),
    [p, plan] = useState<any>();
  const [pdf, A] = useState<File>(),
    [ledger, B] = useState<File>(),
    [bundle, C] = useState<File>(),
    [password, pw] = useState(""),
    [next, V] = useState(false);
  const [busy, wait] = useState(""),
    [error, fail] = useState(""),
    [modal, M] = useState(""),
    [stage, S] = useState(0),
    [tab, T] = useState(0),
    [left, L] = useState(0),
    [index, setIndex] = useState(-1),
    [jump, signal] = useState(0),
    [rows, R] = useState<number[]>([]);
  const [view, changeView] = useState<View>({ style: "balanced", width: 52 });
  const [parts, P] = useState<any[]>([]),
    [selected, Y] = useState(0),
    [review, E] = useState<any>({}),
    [limit, more] = useState(30),
    [home, H] = useState(false);
  const I = useCallback((n: number) => {
    setIndex(n);
    signal((x) => x + 1);
  }, []);
  const base = "/api/carbon/";
  const r = c?.result,
    m = p?.meta;
  const focus = useCallback(
    (x: any) => {
      if (x.refs?.length) {
        L(0);
        I(x.refs[0]);
      } else {
        L(1);
        R(x.rows || []);
      }
    },
    [I],
  );
  const sessionChosen = useRef(false);
  function accept(v: any, s?: number) {
    sessionChosen.current = true;
    if (v?.id) practice?.markCase(v.id);
    changeView({ style: "balanced", width: 52 });
    set(v);
    plan(v?.draft || v?.plan);
    S(s ?? (v?.result ? 1 : 0));
    T(0);
    L(0);
    I(-1);
    R([]);
    more(30);
    H(false);
    A(undefined);
    B(undefined);
    C(undefined);
    M("");
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    fetch(base + "info")
      .then((r) => r.json())
      .then((v) => v && init(v))
      .catch(() => fail("无法加载核查配置"));
    if (practice || sessionChosen.current) return;
    const controller = new AbortController();
    fetch(base + "current", { signal: controller.signal })
      .then((r) => r.json())
      .then((v) => {
        // Resume only the saved case. Delayed GETs and remounted effects
        // must never discard a file the user has just selected.
        if (v?.id && !controller.signal.aborted && !sessionChosen.current) {
          sessionChosen.current = true;
          set(v);
          plan(v.draft || v.plan);
          S(v.result ? 1 : 0);
          H(true);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    pw("");
    V(false);
    fail("");
  }, [modal]);
  async function job(name: string, f: () => Promise<any>) {
    wait(name);
    fail("");
    try {
      await f();
    } catch (e: any) {
      fail(String(e.message));
    } finally {
      wait("");
    }
  }
  async function api(path: string, body: any = {}, method = "POST") {
    const form = body instanceof FormData;
    const response = await fetch(scoped(base + path, !!practice), {
      method,
      headers: {
        "x-audit": "1",
        "x-case": c?.id || "",
        ...(!form ? { "Content-Type": "application/json" } : {}),
      },
      body: form ? body : JSON.stringify(body),
    });
    if (!response.ok)
      throw Error(
        (await response.json().catch(() => null))?.detail ||
          "服务暂不可用，请稍后重试",
      );
    return path === "export" ? response.blob() : response.json();
  }
  function upload(mode = "upload", fixed = false) {
    job("解析报告与核查资料", async () => {
      if (!pdf && mode !== "recheck")
        throw Error("请先选择 ESG 或碳排放报告 PDF");
      const f = new FormData();
      if (pdf) f.append("report", pdf);
      if (ledger) f.append("ledger", ledger);
      if (mode === "restore") {
        if (!bundle || !password) throw Error("请选择复核包并输入密码");
        f.append("password", password);
        f.append("bundle", bundle);
        f.append("newVersion", String(next));
      }
      if (fixed) f.append("fixed", "true");
      const data = await api(mode, f);
      accept(data, mode === "recheck" && data.result ? 3 : undefined);
    });
  }
  function download(kind: string) {
    job("生成核查成果", async () => {
      const blob = await api("export", { kind, password });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download =
        (practice ? "模拟练习_" : "") +
        "审迹_" +
        c.version +
        "_" +
        (kind === "zip"
          ? "复核包"
          : kind === "pdf" || kind === "docx"
            ? "风险核查报告"
            : "碳审计底稿") +
        "." +
        kind;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      M("");
    });
  }
  function change(i: number, o: any) {
    plan({
      ...p,
      metrics: p.metrics.map((x: any, j: number) =>
        i === j ? { ...x, ...o, method: "人工修正" } : x,
      ),
    });
  }
  function entry(k: string, v: any) {
    plan({ ...p, meta: { ...m, [k]: v } });
  }
  function openReview(x: any) {
    E(c.reviews[x.id] || { id: x.id, status: "待补证" });
    M("记录整改与复核");
  }
  function showKnowledge(i = 0) {
    Y(i);
    M("风险知识库");
  }
  function remove() {
    job("清理资料", async () => {
      await api("current", {}, "DELETE");
      accept(null);
      E({});
      P([]);
    });
  }
  const original = scoped(base + "original?id=" + c?.id, !!practice);
  const all: any[] = r
    ? Array.from(
        new Map<string, any>(
          [...c.history.flatMap((h: any) => h.items), ...r.items].map(
            (x: any) => [x.id, x] as [string, any],
          ),
        ).values(),
      )
    : [];
  const findings = r?.items || [];
  const onHome = !c || home;
  const selectedRow =
    left === 1 &&
    rows.length === 1 &&
    c?.ledger.find((row: { row: number }) => row.row === rows[0]);
  function openMonths() {
    if (tab === 4) return;
    T(4);
    if (left === 1 && rows.length) R([]);
  }
  async function submitOpinion(payload: ReturnType<typeof opinionEdit>) {
    const next = await api("opinion", payload);
    set(next);
    return next.log.length;
  }
  function assistant(id: string) {
    const subject = carbonSubject(c, id, focus, submitOpinion);
    return subject ? (
      <ReviewAssistant
        key={subject.revision}
        subject={subject}
        view={view}
        change={changeView}
        disabled={!!busy}
      />
    ) : null;
  }
  function canUndo(entry: any, i: number) {
    const target = c.reviewTargets?.[entry.id];
    return (
      target &&
      !target.closed &&
      entry.collaboration &&
      !entry.collaboration.undo &&
      target.revision === entry.collaboration.revision &&
      entry.opinion === target.before &&
      !c.log.slice(i + 1).some((r: any) => r.id === entry.id)
    );
  }
  function card(x: any) {
    const a = c.reviews[x.id];
    return (
      <article key={x.id} id={x.id}>
        <div className="between">
          <small>
            {x.id}　{x.dim} · {x.goal}
          </small>
          <em className={x.level === "高" ? "red" : ""}>{x.level}风险</em>
        </div>
        <h4>{x.title}</h4>
        <p>{x.fact}</p>
        <div className="chips">
          {x.refs.map((j: number) => (
            <button key={j} onClick={() => focus({ refs: [j] })}>
              P{c.chunks[j].page} · E{j + 1}
            </button>
          ))}
          {x.rows.length > 0 && (
            <button onClick={() => focus({ rows: x.rows })}>
              台账 · {x.rows.length} 行
            </button>
          )}
        </div>
        <p>
          触发依据　{x.reason}
          <br />
          可能解释　{x.explain}
          <br />
          追加程序　{x.action}
        </p>
        {a?.opinion && <p className="carbon-opinion">复核意见　{a.opinion}</p>}
        <div className="between carbon-review-actions">
          <button
            aria-haspopup="dialog"
            onClick={(e) => {
              e.currentTarget.focus({ preventScroll: true });
              showKnowledge(x.program);
            }}
          >
            风险机理与应对
          </button>
          {assistant(x.id)}
          <button className="outline" onClick={() => openReview(x)}>
            {a?.status || "待补证"} · 复核
          </button>
        </div>
      </article>
    );
  }
  return (
    <div className="carbon">
      <WorkspaceNav
        workspace="carbon"
        onBrand={() => H(true)}
        onCurrent={() => H(true)}
        onKnowledge={() => showKnowledge()}
        onEvaluation={() => M("技术评测")}
        onGuide={() => M("使用指南")}
        onDelete={c ? () => M("删除资料") : undefined}
      />
      {onHome ? (
        <StartPage
          pdf={pdf}
          sheet={ledger}
          busy={!!busy}
          setPdf={(file) => {
            A(file);
            fail("");
          }}
          setSheet={(file) => {
            B(file);
            fail("");
          }}
          template={base + "template"}
          restore={() => M("导入复核包")}
          start={() => upload()}
          samples={cases}
          demo={(i) =>
            job("核查模拟资料", async () => accept(await api("demo/" + i)))
          }
        >
          {c && (
            <div className="resume">
              <button onClick={() => H(false)} title={c.name}>
                <span>继续上次核查 · {c.name}</span> <ChevronRight size={15} />
              </button>
              <small>打开新资料将替换当前会话</small>
            </div>
          )}
        </StartPage>
      ) : (
        <main className="workspace" data-density={looks[view.style].density}>
          <div className="between heading">
            <div>
              <button onClick={practice ? practice.exit : () => H(true)}>
                <ArrowLeft size={15} />
                {practice ? "退出" : "首页"}
              </button>
              <h2>
                {m.company || c.name} · {m.year} 年度{" "}
                <small>
                  V{c.version}　{c.ledger.length ? "深度核查" : "报告核查"}
                </small>
              </h2>
            </div>
            <div className="actions">
              {r && (
                <>
                  {!practice && (
                    <button className="outline" onClick={() => M("下载复核包")}>
                      下载复核包
                    </button>
                  )}
                  <button
                    className={stage === 1 ? "primary" : "outline"}
                    onClick={() => download("xlsx")}
                  >
                    <Download size={16} />
                    导出底稿
                  </button>
                </>
              )}
            </div>
          </div>
          <section className="steps card">
            {stages.map((x, i) => (
              <button
                key={x}
                disabled={!r && i > 0}
                className={i === stage ? "on" : ""}
                onClick={() => {
                  S(i);
                  T(0);
                }}
              >
                <b>{i + 1}</b>
                {x}
              </button>
            ))}
          </section>
          {r && (
            <section className="stats card">
              {[
                ["披露总量 · tCO₂e", money(r.total)],
                [
                  "已执行程序",
                  r.procedures.filter((x: any) =>
                    ["已完成", "发现异常"].includes(x.status),
                  ).length + " / 12",
                ],
                ["风险发现", findings.length],
                [
                  "待补证程序",
                  r.procedures.filter((x: any) => x.status === "证据不足")
                    .length,
                ],
                [
                  "已关闭事项",
                  all.filter((x) => c.reviews[x.id]?.status === "已关闭")
                    .length,
                ],
              ].map(([k, v]) => (
                <div key={k}>
                  <small>{k}</small>
                  <b className={k === "风险发现" && Number(v) > 0 ? "hot" : ""}>
                    {v}
                  </b>
                </div>
              ))}
            </section>
          )}
          <Split
            control={{
              width: 100 - view.width,
              setWidth: (value) => changeView({ ...view, width: 100 - value }),
            }}
          >
            <section className="card pane evidence" id="evidence">
              <div className="tabs">
                {["报告原文", "台账", "指标表"].map((x, i) => (
                  <button
                    key={x}
                    className={left === i ? "selected" : ""}
                    onClick={() => {
                      L(i);
                      R([]);
                    }}
                  >
                    {x}
                  </button>
                ))}
                <a
                  href={
                    original +
                    (left === 1 && c.ledger.length ? "&kind=xlsx" : "")
                  }
                >
                  下载原件
                </a>
              </div>
              {left === 0 ? (
                <Pdf
                  workspace="carbon"
                  data={c}
                  index={index}
                  jump={jump}
                  key={c.id}
                />
              ) : left === 1 ? (
                <div
                  className={
                    "pad ledger" + (selectedRow ? " single-month" : "")
                  }
                  key={rows.join(",")}
                >
                  <div className="between">
                    <small>月份 · 电量 kWh · 产量 t · 排放 tCO₂e</small>
                    <button onClick={() => R([])}>全部记录</button>
                  </div>
                  <div className="scroll">
                    <table>
                      <thead>
                        <tr>
                          {[
                            "原行",
                            "月份",
                            "电量",
                            "产量",
                            "因子",
                            "披露",
                            "复算",
                            "差额",
                            "备注",
                          ].map((x) => (
                            <th key={x}>{x}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(r?.rows || c.ledger)
                          .filter(
                            (x: any) => !rows.length || rows.includes(x.row),
                          )
                          .map((x: any) => (
                            <tr key={x.row}>
                              <td>{x.row}</td>
                              <td>{x.month}</td>
                              {[
                                "power",
                                "output",
                                "factor",
                                "electric",
                                "calc",
                                "diff",
                              ].map((k) => (
                                <td key={k}>{money(x[k])}</td>
                              ))}
                              <td>{x.skip || x.note}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                  {selectedRow && <OriginalMonth row={selectedRow} />}
                  {!c.ledger.length && (
                    <p>尚未上传台账。执行核查后可在整改复核阶段追加资料。</p>
                  )}
                </div>
              ) : (
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>指标</th>
                        <th>年度</th>
                        <th>原始提取</th>
                        <th>标准值</th>
                        <th>原文</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(r?.metrics || p.metrics).map((x: any, i: number) => (
                        <tr key={i}>
                          <td>{info.labels[x.key]}</td>
                          <td>{x.year}</td>
                          <td>{x.original}</td>
                          <td>
                            {x.enabled ? money(x.value) : "排除"} {x.standard}
                          </td>
                          <td>
                            <button onClick={() => focus({ refs: [x.ref] })}>
                              P{c.chunks[x.ref].page}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            {stage === 0 ? (
              <section className="card pad editor">
                <h2>确认核查范围</h2>
                <p>
                  共 {c.pages} 页 · {c.metrics?.length || p.metrics.length}{" "}
                  项候选指标 · {info.encoder} 检索
                </p>
                {c.skipped.length > 0 && (
                  <details open>
                    <summary>覆盖提示 · {c.skipped.length}</summary>
                    {c.skipped.join("；")}
                  </details>
                )}
                <div className="fields">
                  {Object.keys(infoLabels).map((k) => (
                    <Entry
                      key={k}
                      title={infoLabels[k]}
                      value={m[k]}
                      set={(v: string) => entry(k, v)}
                      options={
                        k === "method"
                          ? [
                              ["", "待确认"],
                              ["地点法", "地点法"],
                              ["市场法", "市场法"],
                            ]
                          : k === "components"
                            ? [
                                ["", "不核对范围合计"],
                                ["12", "范围一 + 二"],
                                ["123", "范围一 + 二 + 三"],
                              ]
                            : null
                      }
                    />
                  ))}
                </div>
                <label className="inline">
                  <input
                    type="checkbox"
                    checked={!!m.comparable}
                    onChange={(e) => entry("comparable", e.target.checked)}
                  />
                  已核实所选指标与台账的边界、方法及期间可比
                </label>
                <label className="inline">
                  <input
                    type="checkbox"
                    checked={!!m.restated}
                    onChange={(e) => entry("restated", e.target.checked)}
                  />
                  边界变更后已取得重述数据
                </label>
                <h3>关键指标 · {p.metrics.length}</h3>
                <small>
                  点页码定位原文。请选择同一口径，取消不适用的行。空白或未知单位须补充。
                </small>
                {p.metrics.slice(0, limit).map((x: any, i: number) => (
                  <div key={i} className="metric">
                    <input
                      type="checkbox"
                      aria-label={"采用指标 " + (i + 1)}
                      checked={x.enabled}
                      onChange={(e) => change(i, { enabled: e.target.checked })}
                    />
                    <select
                      value={x.key}
                      aria-label={"指标名称 " + (i + 1)}
                      onChange={(e) => change(i, { key: e.target.value })}
                    >
                      {Object.entries(info.labels).map(([k, v]) => (
                        <option key={k} value={k}>
                          {String(v)}
                        </option>
                      ))}
                    </select>
                    {[
                      ["year", "年度"],
                      ["raw", "数值"],
                      ["unit", "单位"],
                    ].map(([k, label]) => (
                      <input
                        key={k}
                        value={x[k]}
                        title={label}
                        aria-label={label}
                        placeholder={
                          k === "unit" && x.original !== "多值待核"
                            ? info.units[x.key]
                            : label
                        }
                        onChange={(e) => change(i, { [k]: e.target.value })}
                      />
                    ))}
                    <button onClick={() => focus({ refs: [x.ref] })}>
                      P{c.chunks[x.ref].page}
                    </button>
                    {x.original === "多值待核" && x.enabled && (
                      <small className="metric-ambiguity">
                        原文有多个数值或口径。请点击页码，按原文填写年度、数值和单位，或取消此项。其他期间可分别补录。
                      </small>
                    )}
                  </div>
                ))}
                {limit < p.metrics.length && (
                  <button onClick={() => more(limit + 50)}>显示更多</button>
                )}
                <div className="between">
                  <button onClick={() => M("补录指标")}>
                    <Plus size={15} />
                    补录指标
                  </button>
                  <button
                    onClick={() => {
                      P(c.parts);
                      M("检索与声明拆解");
                    }}
                  >
                    检索与声明拆解
                  </button>
                </div>
                <h3>审计程序 · 选择适用项</h3>
                {info.library.map((x: any, i: number) => (
                  <details key={i}>
                    <summary>
                      <input
                        type="checkbox"
                        checked={!p.disabled.includes(i + 1)}
                        onChange={(e) =>
                          plan({
                            ...p,
                            disabled: e.target.checked
                              ? p.disabled.filter((j: number) => j !== i + 1)
                              : [...p.disabled, i + 1],
                          })
                        }
                      />{" "}
                      {x.code}　{x.test}
                    </summary>
                    <p>
                      {x.goal} · {x.action}
                    </p>
                    <input
                      placeholder="补充程序或排除理由"
                      value={p.notes[i + 1] || ""}
                      onChange={(e) =>
                        plan({
                          ...p,
                          notes: { ...p.notes, [i + 1]: e.target.value },
                        })
                      }
                    />
                  </details>
                ))}
                <p>
                  {practice
                    ? "模拟练习仅使用本地规则复算"
                    : "本地规则复算，云端模型" + (c.cloud ? "可选" : "未配置")}
                  。请复核图像、未识别的表格和跨期数据。已有结果时，重新执行前导出仍为上次版本。
                </p>
                <div className="between editor-actions">
                  <button
                    onClick={() =>
                      job("保存计划", async () => {
                        await api("plan", p);
                        M("计划已保存");
                      })
                    }
                  >
                    保存草稿
                  </button>
                  <button
                    className="primary"
                    onClick={() =>
                      job("执行核查", async () =>
                        accept(await api("check", { ...p, confirmed: true })),
                      )
                    }
                  >
                    确认并执行核查
                  </button>
                </div>
              </section>
            ) : stage === 1 ? (
              <section className="card pane">
                <div className="tabs carbon-check-tabs">
                  {[
                    "核查总览",
                    "声明核验",
                    "审计发现 " + findings.length,
                    "补充资料",
                    "月度核查",
                  ].map((x, i) => (
                    <button
                      key={x}
                      className={tab === i ? "selected" : ""}
                      onClick={() => (i === 4 ? openMonths() : T(i))}
                    >
                      {x}
                    </button>
                  ))}
                </div>
                <div className="pad" key={tab}>
                  {!r.comparable && (
                    <p className="quote">
                      边界、期间或核算方法尚待核实，已限制跨口径比较。请在审计计划确认。
                    </p>
                  )}
                  {tab === 0 ? (
                    <>
                      <CoverageLink coverage={r.coverage} open={openMonths} />
                      {r.electricity?.note && (
                        <section
                          className="power-basis"
                          aria-label="电力排放口径"
                        >
                          <strong>电力排放口径</strong>
                          <p>{r.electricity.note}</p>
                          <div className="chips">
                            {[
                              ...r.electricity.sourceRefs,
                              ...r.electricity.refs,
                            ]
                              .slice(0, 6)
                              .map((i: number) => (
                                <button
                                  key={i}
                                  onClick={() => focus({ refs: [i] })}
                                >
                                  {r.electricity.sourceRefs.includes(i)
                                    ? "因子依据"
                                    : "指标"}{" "}
                                  · P{c.chunks[i].page} · E{i + 1}
                                </button>
                              ))}
                            {r.rows.some((row: any) => row.factorConflict) && (
                              <button onClick={openMonths}>核对台账月份</button>
                            )}
                          </div>
                        </section>
                      )}
                      <Plot r={r} focus={focus} />
                      <h3>需复核的发现</h3>
                      {findings.map((x: any) => (
                        <button
                          className="finding"
                          key={x.id}
                          onClick={() => {
                            T(2);
                            focus(x);
                            setTimeout(
                              () =>
                                document
                                  .getElementById(x.id)
                                  ?.scrollIntoView({ block: "center" }),
                              60,
                            );
                          }}
                        >
                          <em className={x.level === "高" ? "red" : ""}>
                            {x.level}风险
                          </em>
                          {x.title}
                          <ChevronRight size={15} />
                        </button>
                      ))}
                      <h3>复算与勾稽</h3>
                      {r.comparisons.map((x: any, i: number) => (
                        <button
                          key={i}
                          className="finding"
                          onClick={() => focus(x)}
                        >
                          {x.label} · {money(x.calc)} − {money(x.reported)} ={" "}
                          {money(x.difference)} {x.unit}
                        </button>
                      ))}
                      <h3>台账复算减披露 · 电力排放差异分解</h3>
                      {r.breakdown?.length ? (
                        r.breakdown.map((x: any) => (
                          <article key={x.label}>
                            {x.label} · {money(x.value)} tCO2e
                            <div className="actions">
                              {x.refs.map((i: number) => (
                                <button
                                  key={i}
                                  onClick={() => focus({ refs: [i] })}
                                >
                                  E{i + 1}
                                </button>
                              ))}
                              {x.rows.length > 0 && (
                                <button onClick={() => focus({ rows: x.rows })}>
                                  查看台账
                                </button>
                              )}
                            </div>
                          </article>
                        ))
                      ) : (
                        <p>
                          缺少可比报告数据、有效因子依据或完整十二个月台账，无法分解。
                        </p>
                      )}
                      <h3>程序执行记录</h3>
                      {r.procedures.map((a: any) => (
                        <details key={a.code}>
                          <summary>
                            {a.code}　{a.test}　{a.status}
                          </summary>
                          {a.note}　{a.extra}
                        </details>
                      ))}
                      <button className="finding" onClick={() => T(1)}>
                        声明核验 · {c.statementCount} 条
                        <ChevronRight size={15} />
                      </button>
                    </>
                  ) : tab === 1 ? (
                    <Statements
                      c={c}
                      focus={focus}
                      save={(body: any) =>
                        job("保存判断", async () =>
                          set(await api("statements/review", body)),
                        )
                      }
                      openFinding={(id: string) => {
                        T(2);
                        requestAnimationFrame(() =>
                          document
                            .getElementById(id)
                            ?.scrollIntoView({ block: "center" }),
                        );
                      }}
                    />
                  ) : tab === 2 ? (
                    <Findings
                      items={findings}
                      category={(x) => x.level + "风险"}
                    >
                      {card}
                    </Findings>
                  ) : tab === 4 ? (
                    <Monthly
                      review={(month) => {
                        const id = "MONTH-" + month;
                        return (
                          <>
                            {c.reviews[id]?.opinion && (
                              <p className="carbon-opinion">
                                月度复核意见　{c.reviews[id].opinion}
                              </p>
                            )}
                            {assistant(id)}
                          </>
                        );
                      }}
                      coverage={r.coverage}
                      rows={r.rows}
                      chunks={c.chunks}
                      focus={focus}
                    />
                  ) : (
                    <>
                      {r.coverage.pending > 0 && (
                        <CoverageLink coverage={r.coverage} open={openMonths} />
                      )}
                      {findings.map((x: any) => (
                        <article key={x.id}>
                          <strong>
                            {x.id} · {x.need}
                          </strong>
                          <p>{x.action}</p>
                          <button onClick={() => openReview(x)}>
                            记录跟进
                          </button>
                        </article>
                      ))}
                      {r.procedures
                        .filter((a: any) => a.status === "证据不足")
                        .map((a: any) => (
                          <article key={a.code}>
                            <strong>
                              {a.code}　{a.need}
                            </strong>
                            <p>{a.action}</p>
                          </article>
                        ))}
                    </>
                  )}
                  {!findings.length && tab !== 1 && tab !== 4 && (
                    <p>当前可执行程序未发现异常。请继续检查证据不足的程序。</p>
                  )}
                </div>
              </section>
            ) : stage === 2 ? (
              <section key={stage} className="card pad">
                <h2>碳排放报告风险核查报告</h2>
                <p>
                  已识别 {findings.length}{" "}
                  项风险线索。多项发现可能涉及同一差异，请勿直接相加。风险等级为核查优先级，不代表舞弊概率。
                </p>
                <div className="actions">
                  <button className="primary" onClick={() => download("pdf")}>
                    导出 PDF 报告
                  </button>
                  <button onClick={() => download("xlsx")}>
                    {c.log.some((r: any) => r.collaboration)
                      ? "下载十四表底稿"
                      : "下载十二表底稿"}
                  </button>
                  <button onClick={() => download("docx")}>
                    导出 Word 报告
                  </button>
                </div>
                {findings.map(card)}
                <p>
                  辅助核查成果，不构成正式鉴证意见。未提供的数据和图像材料仍需人工核实。
                </p>
              </section>
            ) : (
              <section key={stage} className="card pad">
                <h2>整改复核 · V{c.version}</h2>
                <progress
                  max={all.length || 1}
                  value={
                    all.filter((x) => c.reviews[x.id]?.status === "已关闭")
                      .length
                  }
                />
                <p>
                  {practice
                    ? "使用模拟整改资料复算并对照历史版本。只有人工复核才可关闭事项。"
                    : "上传新证据后重新执行程序，原始发现和处理意见仍可追溯。只有人工复核才可关闭事项。"}
                </p>
                <div className="actions">
                  {!practice && (
                    <button
                      className="primary"
                      onClick={() => {
                        A(undefined);
                        B(undefined);
                        M("追加整改资料");
                      }}
                    >
                      追加整改资料
                    </button>
                  )}
                  {c.demo != null && (
                    <button onClick={() => upload("recheck", true)}>
                      演示整改后核查
                    </button>
                  )}
                </div>
                {all.map((x) => (
                  <article key={x.id}>
                    <strong>
                      {x.id}　{x.title}
                    </strong>
                    {[
                      ...c.history,
                      { version: c.version, items: findings },
                    ].map((h: any) => (
                      <p key={h.version}>
                        V{h.version}　
                        {h.items.find((a: any) => a.id === x.id)?.fact ||
                          "此版本未命中，请核实资料覆盖范围。"}
                      </p>
                    ))}
                    <button className="outline" onClick={() => openReview(x)}>
                      {c.reviews[x.id]?.status || "待补证"} · 填写复核意见
                    </button>
                  </article>
                ))}
                <h3>复核记录</h3>
                {c.log.map((x: any, i: number) => (
                  <div key={i} className="carbon-record">
                    <strong>
                      #{i + 1}　V{x.version} {x.id} · {x.status}
                    </strong>
                    {x.collaboration && (
                      <small>
                        　
                        {x.collaboration.undo
                          ? "撤销 #" + x.collaboration.undo
                          : "人工确认"}{" "}
                        · {x.collaboration.source} ·{" "}
                        {x.collaboration.evidence.join(" / ") || "缺少原行"}
                      </small>
                    )}
                    <p>
                      {x.owner}　{x.action}　{x.opinion || "暂无意见"}
                    </p>
                    {canUndo(x, i) && (
                      <button
                        className="outline"
                        disabled={!!busy}
                        onClick={() =>
                          job("撤销意见", async () => {
                            await submitOpinion(
                              opinionEdit(
                                c,
                                x.id,
                                x.collaboration.before,
                                x.collaboration.source,
                                x.collaboration.intent,
                                i + 1,
                              ),
                            );
                          })
                        }
                      >
                        撤销意见 #{i + 1}
                      </button>
                    )}
                  </div>
                ))}
              </section>
            )}
          </Split>
        </main>
      )}
      {modal === "风险知识库" ? (
        <KnowledgeDialog
          library={info.library}
          program={selected}
          onDismiss={() => M("")}
        >
          {r && (
            <RuleEditor
              c={c}
              apply={async (rules) => {
                const v = await api("rules", {
                  rules,
                  version: c.version,
                  ruleVersion: c.ruleVersion,
                });
                set(v);
                M("");
                S(1);
                T(1);
              }}
            />
          )}
        </KnowledgeDialog>
      ) : (
        modal && (
          <Modal title={modal} dismiss={() => M("")} busy={!!busy}>
            {modal === "导入复核包" ? (
              <>
                <p>
                  选择导出时的原报告、原台账（如有）以及加密
                  ZIP。上传不同版本需明确勾选。
                </p>
                <FileField title="原始报告" ext=".pdf" file={pdf} pick={A} />
                <FileField
                  title="原始台账（如有）"
                  ext=".xlsx"
                  file={ledger}
                  pick={B}
                />
                <FileField title="复核包" ext=".zip" file={bundle} pick={C} />
                <Entry
                  title="复核包密码"
                  type="password"
                  value={password}
                  set={pw}
                />
                <label className="inline">
                  <input
                    type="checkbox"
                    checked={next}
                    onChange={(e) => V(e.target.checked)}
                  />
                  资料变更时作为新整改版本导入
                </label>
                <button className="primary" onClick={() => upload("restore")}>
                  恢复核查
                </button>
              </>
            ) : modal === "下载复核包" ? (
              <>
                <p>
                  请先下载原报告与台账，恢复时须使用相同文件。加密 ZIP
                  仅包含已执行版本的数据、证据索引和复核历史。请自行保管密码。
                </p>
                <div className="actions">
                  <a href={original}>原报告</a>
                  {c.ledger.length > 0 && (
                    <a href={original + "&kind=xlsx"}>原台账</a>
                  )}
                </div>
                <Entry
                  title="设置密码（至少 8 个字符）"
                  type="password"
                  value={password}
                  set={pw}
                />
                <button className="primary" onClick={() => download("zip")}>
                  加密下载
                </button>
              </>
            ) : modal === "追加整改资料" ? (
              <>
                <FileField
                  title="新版报告（可选，替换后需重新确认指标）"
                  ext=".pdf"
                  file={pdf}
                  pick={A}
                />
                <FileField
                  title="新版台账（可选）"
                  ext=".xlsx"
                  file={ledger}
                  pick={B}
                />
                <button className="primary" onClick={() => upload("recheck")}>
                  作为新版本核查
                </button>
              </>
            ) : modal === "记录整改与复核" ? (
              <>
                {Object.entries({
                  reply: "企业解释",
                  owner: "责任人",
                  action: "整改措施",
                  due: "计划完成日",
                  opinion: "复核意见",
                  status: "状态",
                }).map(([k, v]) => (
                  <Entry
                    key={k}
                    title={v}
                    value={review[k]}
                    type={k === "due" ? "date" : "text"}
                    set={(x: string) => E({ ...review, [k]: x })}
                    options={
                      k === "status" ? statuses.map((x) => [x, x]) : null
                    }
                  />
                ))}
                <button
                  className="primary"
                  onClick={() =>
                    job("保存复核", async () => {
                      set(
                        await api("review", {
                          ...review,
                          caseVersion: c.version,
                          cursor: c.log.length,
                        }),
                      );
                      M("");
                    })
                  }
                >
                  保存复核记录
                </button>
              </>
            ) : modal === "检索与声明拆解" ? (
              <>
                <p>
                  {c.cloud
                    ? "仅发送下列片段和索引。请删除敏感信息或使用 █ 遮挡。台账不发送。"
                    : "仅展示本地检索结果，不发送资料。"}
                </p>
                {c.ai.map((x: any, i: number) => (
                  <p key={i}>
                    {x.quote} · {x.question}
                  </p>
                ))}
                {parts.map((x, i) => (
                  <textarea
                    key={i}
                    value={x.text}
                    onChange={(e) =>
                      P(
                        parts.map((v, j) =>
                          j === i ? { ...v, text: e.target.value } : v,
                        ),
                      )
                    }
                  />
                ))}
                {c.cloud && (
                  <button
                    className="primary"
                    onClick={() =>
                      job("验证引文", async () => {
                        const ai = await api("extract", {
                          parts,
                          confirmed: true,
                        });
                        set({ ...c, ai });
                      })
                    }
                  >
                    确认发送并拆解声明
                  </button>
                )}
              </>
            ) : modal === "补录指标" ? (
              <Add
                c={c}
                info={info}
                save={(x: any) => {
                  plan({ ...p, metrics: [x, ...p.metrics] });
                  M("");
                }}
              />
            ) : modal === "删除资料" ? (
              <>
                <p>
                  当前碳审计资料和未导出的处理记录将被清除。如有本机暂存副本，请在「资料暂存」单独移除。
                </p>
                <button className="primary" onClick={remove}>
                  确认删除
                </button>
              </>
            ) : modal === "技术评测" ? (
              <>
                <p>
                  当前编码方式 · {info.encoder}。文本块与表格定位、BM25
                  和向量检索、领域重排、人工确认、Decimal
                  复算。下列结果来自独立合成测试集，不能推断真实报告表现。
                </p>
                {Object.entries(info.metrics).map(([k, v]) => (
                  <div key={k} className="between finding">
                    {k}
                    <b>{String(v)}</b>
                  </div>
                ))}
              </>
            ) : modal === "计划已保存" ? (
              <p>当前会话内保留草稿。请在两小时内执行核查并下载复核包。</p>
            ) : (
              <>
                <h3>01　准备资料</h3>
                <p>
                  上传文字报告，或下载模板追加月度台账。每月一行，公式粘贴为值。报告无法识别的扫描页需先做
                  OCR。
                </p>
                <h3>02　确认口径</h3>
                <p>
                  检查范围、地点法或市场法、报告期和因子来源。台账使用独立来源时，请同时填写因子适用年度。同来源可沿用计划中的适用年度。仅在可比时勾选确认。请排除不同单位、边界或不适用的条目。
                </p>
                <h3>03　复核与导出</h3>
                <p>
                  查看风险线索和证据索引，导出底稿与辅助报告。请保留原文件和加密复核包，本站两小时后清理会话。仅上传获授权的资料。
                </p>
              </>
            )}
          </Modal>
        )
      )}
      {busy && (
        <div className="overlay busy" role="status">
          <LoaderCircle className="spin" />
          {busy}…
        </div>
      )}
      {error && (
        <button className="toast" onClick={() => fail("")}>
          <span role="alert">{error}</span>
          <X size={15} />
        </button>
      )}
    </div>
  );
}
function Add({ c, info, save }: any) {
  const [q, Q] = useState(""),
    [x, X] = useState<any>({
      year: c.plan.meta.year,
      key: "total",
      unit: "tCO2e",
      raw: "",
      ref: -1,
      enabled: true,
      method: "人工",
    });
  return (
    <>
      <Entry title="搜索原文" value={q} set={Q} />
      <select value={x.ref} onChange={(e) => X({ ...x, ref: +e.target.value })}>
        <option value={-1}>选择证据</option>
        {c.chunks
          .map((a: any, i: number) => ({ a, i }))
          .filter(({ a }: any) => a.text.includes(q))
          .slice(0, 150)
          .map(({ a, i }: any) => (
            <option key={i} value={i}>
              P{a.page} · {a.text.slice(0, 80)}
            </option>
          ))}
      </select>
      <Entry
        title="指标"
        value={x.key}
        options={Object.entries(info.labels)}
        set={(v: string) => X({ ...x, key: v, unit: info.units[v] })}
      />
      {["year", "raw", "unit"].map((k, i) => (
        <Entry
          key={k}
          title={["年度", "数值", "单位"][i]}
          value={x[k]}
          set={(v: string) => X({ ...x, [k]: v })}
        />
      ))}
      <button
        className="primary"
        disabled={x.ref < 0 || !x.raw}
        onClick={() => save({ ...x, original: x.raw + x.unit })}
      >
        添加
      </button>
    </>
  );
}
