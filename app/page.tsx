"use client";
import { useState, useEffect, useCallback } from "react";
import {
  ScanLine,
  ShieldCheck,
  FileText,
  FileSpreadsheet,
  Download,
  UploadCloud,
  ArrowRight,
  ArrowLeft,
  ChevronRight,
  Leaf,
  Activity,
  Calculator,
  LoaderCircle,
  X,
  Trash2,
  BookOpen,
  ArchiveRestore,
  ClipboardCheck,
  Plus,
} from "lucide-react";
import Contract from "./contract";
import { Pdf } from "./view";
import Plot from "./carbonChart";
import "./carbon.css";

const cases = [
  ["减排声明核实", "总量与单位产品强度背离", Leaf],
  ["排放数据差异", "外购电力排放独立复算", Calculator],
  ["异常能耗模式", "月度波动与重复数据", Activity],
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
function Drop({ type, file, pick }: any) {
  const Icon = type === "pdf" ? FileText : FileSpreadsheet;
  return (
    <label
      className={"drop " + type}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        pick(e.dataTransfer.files[0]);
      }}
    >
      <input
        type="file"
        hidden
        accept={"." + type}
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <span className="fileicon">
        <Icon size={33} />
        <b>{type === "pdf" ? "PDF" : "XLS"}</b>
      </span>
      <div>
        <strong>
          {file
            ? file.name
            : type === "pdf"
              ? "ESG / 碳排放报告"
              : "能耗与产量台账"}
        </strong>
        {!file && type !== "pdf" && <em>选填</em>}
        <small>
          {file
            ? "点击更换 · " + Math.ceil(file.size / 1024) + " KB"
            : type === "pdf"
              ? "文本型 PDF · 最多 300 页 / 50 MB"
              : "月度明细 XLSX · 最多 20 MB"}
        </small>
      </div>
      <span className="pick">
        <UploadCloud size={16} />
        {file ? "重新选择" : "选择文件"}
      </span>
    </label>
  );
}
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
function FileField({ title, ext, pick }: any) {
  return (
    <label>
      {title}
      <input
        type="file"
        accept={ext}
        onChange={(e) => pick(e.target.files?.[0])}
      />
    </label>
  );
}
function Know({ a }: any) {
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

export default function Page() {
  const [payment, pay] = useState(false),
    [info, init] = useState<any>({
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
    [index, I] = useState(-1),
    [rows, R] = useState<number[]>([]);
  const [parts, P] = useState<any[]>([]),
    [selected, Y] = useState(0),
    [review, E] = useState<any>({}),
    [limit, more] = useState(30),
    [home, H] = useState(false);
  const base = "/api/carbon/";
  const r = c?.result,
    m = p?.meta;
  const focus = useCallback((x: any) => {
    if (x.refs?.length) {
      L(0);
      I(x.refs[0]);
    } else {
      L(1);
      R(x.rows || []);
    }
    if (window.innerWidth < 901)
      document
        .getElementById("evidence")
        ?.scrollIntoView({ behavior: "smooth" });
  }, []);
  function accept(v: any, s?: number) {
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
    if (new URLSearchParams(location.search).has("payment")) {
      pay(true);
      return;
    }
    fetch(base + "info")
      .then((r) => {
        if (
          r.status === 404 &&
          location.hostname === "127.0.0.1" &&
          location.port === "8731"
        ) {
          location.replace("http://127.0.0.1:8732/");
          return;
        }
        return r.json();
      })
      .then((v) => v && init(v))
      .catch(() => fail("无法加载核查配置"));
    fetch(base + "current")
      .then((r) => r.json())
      .then((v) => {
        if (v?.id) {
          accept(v);
          H(true);
        }
      })
      .catch(() => {});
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
    const response = await fetch(base + path, {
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
        "审迹_" +
        c.version +
        "_" +
        (kind === "zip"
          ? "复核包"
          : kind === "pdf"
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
  if (payment) return <Contract />;
  const original = base + "original?id=" + c?.id;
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
            <button onClick={() => focus(x)}>台账 · {x.rows.length} 行</button>
          )}
        </div>
        <p>
          触发依据　{x.reason}
          <br />
          可能解释　{x.explain}
          <br />
          追加程序　{x.action}
        </p>
        <div className="between">
          <button onClick={() => showKnowledge(x.program)}>
            风险机理与应对
          </button>
          <button className="outline" onClick={() => openReview(x)}>
            {a?.status || "待补证"} · 复核
          </button>
        </div>
      </article>
    );
  }
  return (
    <div className="carbon">
      <header>
        <nav>
          <button className="brand" onClick={() => H(true)}>
            <span>
              <ScanLine size={25} />
            </span>
            审迹 <b>AuditLens</b>
          </button>
          <div className="links">
            <button className="active" onClick={() => H(true)}>
              碳排放审计
            </button>
            <a href="/?payment=1">合同付款核查</a>
            <button onClick={() => showKnowledge()}>风险知识库</button>
            <button onClick={() => M("技术评测")}>技术评测</button>
          </div>
          <button className="help" onClick={() => M("使用指南")}>
            <BookOpen size={16} /> 使用指南
          </button>
          {c && (
            <button
              className="danger"
              aria-label="删除资料"
              onClick={() => M("删除资料")}
            >
              <Trash2 size={16} />
              删除资料
            </button>
          )}
        </nav>
      </header>
      {onHome ? (
        <main className="home">
          <section className="hero">
            <div>
              <div className="eyebrow">
                <span /> AUDITLENS　/　碳审计
              </div>
              <h1>碳排放报告智能审计</h1>
              <p>从绿色声明到排放数据，让每一项审计发现都有证据可循。</p>
            </div>
            <img src="/carbon.svg" alt="" />
          </section>
          {c && (
            <div className="between quote">
              <button onClick={() => H(false)}>
                继续上次核查 · {c.name} <ChevronRight size={15} />
              </button>
              <small>打开新资料将替换当前会话</small>
            </div>
          )}
          <section className="upload card">
            <div className="between">
              <h2>上传核查资料</h2>
              <a href={base + "template"}>
                <Download size={16} />
                下载台账模板
              </a>
            </div>
            <div className="drops">
              <Drop type="pdf" file={pdf} pick={A} />
              <Drop type="xlsx" file={ledger} pick={B} />
            </div>
            <div className="between submit">
              <button onClick={() => M("导入复核包")}>
                <ArchiveRestore size={17} />
                导入复核包
              </button>
              <div className="actions">
                {(ledger || pdf) && (
                  <button
                    onClick={() => {
                      A(undefined);
                      B(undefined);
                    }}
                  >
                    清空文件
                  </button>
                )}
                <button className="primary" onClick={() => upload()}>
                  开始智能审计 <ArrowRight size={17} />
                </button>
              </div>
            </div>
          </section>
          <div className="examples">
            <h2>体验示例</h2>
            <small>使用模拟企业资料，查看核查结果与整改过程</small>
          </div>
          <section className="samples">
            {cases.map(([name, h, Icon], i) => (
              <button
                key={i}
                className="card sample"
                onClick={() =>
                  job("核查模拟资料", async () =>
                    accept(await api("demo/" + i)),
                  )
                }
              >
                <span>
                  <Icon size={24} />
                </span>
                <div>
                  <strong>{name}</strong>
                  <small>{h}</small>
                </div>
                <ChevronRight size={17} />
              </button>
            ))}
          </section>
          <footer>
            <ShieldCheck size={16} />
            资料在本站服务器解析，2
            小时后自动清理。只有经确认的脱敏片段会发送至云端模型。
          </footer>
        </main>
      ) : (
        <main className="workspace">
          <div className="between heading">
            <div>
              <button onClick={() => H(true)}>
                <ArrowLeft size={15} />
                首页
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
                  <button className="outline" onClick={() => M("下载复核包")}>
                    下载复核包
                  </button>
                  <button className="primary" onClick={() => download("xlsx")}>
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
                  <b>{v}</b>
                </div>
              ))}
            </section>
          )}
          <div className="split">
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
                <Pdf data={c} index={index} />
              ) : left === 1 ? (
                <div className="pad">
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
                      checked={x.enabled}
                      onChange={(e) => change(i, { enabled: e.target.checked })}
                    />
                    <select
                      value={x.key}
                      onChange={(e) => change(i, { key: e.target.value })}
                    >
                      {Object.entries(info.labels).map(([k, v]) => (
                        <option key={k} value={k}>
                          {String(v)}
                        </option>
                      ))}
                    </select>
                    {["year", "raw", "unit"].map((k) => (
                      <input
                        key={k}
                        value={x[k]}
                        title={k}
                        placeholder={k === "unit" ? info.units[x.key] : k}
                        onChange={(e) => change(i, { [k]: e.target.value })}
                      />
                    ))}
                    <button onClick={() => focus({ refs: [x.ref] })}>
                      P{c.chunks[x.ref].page}
                    </button>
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
                  本地规则复算，云端模型{c.cloud ? "可选" : "未配置"}
                  。请复核图像、未识别的表格和跨期数据。已有结果时，重新执行前导出仍为上次版本。
                </p>
                <div className="between">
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
                <div className="tabs">
                  {["核查总览", "审计发现 " + findings.length, "补充资料"].map(
                    (x, i) => (
                      <button
                        key={x}
                        className={tab === i ? "selected" : ""}
                        onClick={() => T(i)}
                      >
                        {x}
                      </button>
                    ),
                  )}
                </div>
                <div className="pad">
                  {!r.comparable && (
                    <p className="quote">
                      边界、期间或核算方法尚待核实，已限制跨口径比较。请在审计计划确认。
                    </p>
                  )}
                  {tab === 0 ? (
                    <>
                      <Plot r={r} focus={focus} />
                      <h3>需复核的发现</h3>
                      {findings.map((x: any) => (
                        <button
                          className="finding"
                          key={x.id}
                          onClick={() => {
                            T(1);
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
                      <h3>程序执行记录</h3>
                      {r.procedures.map((a: any) => (
                        <details key={a.code}>
                          <summary>
                            {a.code}　{a.test}　{a.status}
                          </summary>
                          {a.note}　{a.extra}
                        </details>
                      ))}
                      <h3>报告中的环境声明</h3>
                      {c.claims.slice(0, 60).map((i: number) => (
                        <button
                          className="finding"
                          key={i}
                          onClick={() => focus({ refs: [i] })}
                        >
                          P{c.chunks[i].page} · {c.chunks[i].text.slice(0, 100)}
                        </button>
                      ))}
                    </>
                  ) : tab === 1 ? (
                    findings.map(card)
                  ) : (
                    <>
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
                  {!findings.length && (
                    <p>当前可执行程序未发现异常。请继续检查证据不足的程序。</p>
                  )}
                </div>
              </section>
            ) : stage === 2 ? (
              <section className="card pad">
                <h2>碳排放报告风险核查报告</h2>
                <p>
                  已识别 {findings.length}{" "}
                  项风险线索。多项发现可能涉及同一差异，请勿直接相加。风险等级为核查优先级，不代表舞弊概率。
                </p>
                <div className="actions">
                  <button className="primary" onClick={() => download("pdf")}>
                    导出 PDF 报告
                  </button>
                  <button onClick={() => download("xlsx")}>下载九表底稿</button>
                </div>
                {findings.map(card)}
                <p>
                  辅助核查成果，不构成正式鉴证意见。未提供的数据和图像材料仍需人工核实。
                </p>
              </section>
            ) : (
              <section className="card pad">
                <h2>整改复核 · V{c.version}</h2>
                <progress
                  max={all.length || 1}
                  value={
                    all.filter((x) => c.reviews[x.id]?.status === "已关闭")
                      .length
                  }
                />
                <p>
                  上传新证据后重新执行程序，原始发现和处理意见仍可追溯。只有人工复核才可关闭事项。
                </p>
                <div className="actions">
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
                  <p key={i}>
                    V{x.version} {x.id} · {x.status}　{x.owner}　{x.action}　
                    {x.opinion}
                  </p>
                ))}
              </section>
            )}
          </div>
        </main>
      )}
      {modal && (
        <div className="overlay">
          <section className="card modal">
            <div className="between">
              <h2>{modal}</h2>
              <button onClick={() => M("")}>
                <X />
              </button>
            </div>
            {modal === "导入复核包" ? (
              <>
                <p>
                  选择导出时的原报告、原台账（如有）以及加密
                  ZIP。上传不同版本需明确勾选。
                </p>
                <FileField
                  title={pdf?.name || "原始报告"}
                  ext=".pdf"
                  pick={A}
                />
                <FileField
                  title={ledger?.name || "原始台账（如有）"}
                  ext=".xlsx"
                  pick={B}
                />
                <FileField title="复核包" ext=".zip" pick={C} />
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
                  pick={A}
                />
                <FileField title="新版台账（可选）" ext=".xlsx" pick={B} />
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
                      set(await api("review", review));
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
                  仅发送下列片段和索引。请删除敏感信息或使用 █
                  遮挡。台账不发送。
                  {!c.cloud && "未配置云端模型，仅展示本地检索结果。"}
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
                <p>当前碳审计资料和未导出的处理记录将被清除。</p>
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
            ) : modal === "风险知识库" ? (
              <>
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
                <p>
                  仅核对单一报告容易漏掉跨页矛盾、来源差异和时序异常。按风险选择独立证据，逐项追加验证。
                </p>
                {selected > 0 && (
                  <button onClick={() => Y(0)}>显示全部 12 类风险</button>
                )}
                {info.library
                  .filter(
                    (_: any, i: number) => !selected || i + 1 === selected,
                  )
                  .map((a: any) => (
                    <Know key={a.code} a={a} />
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
                  检查范围、地点法或市场法、报告期和因子来源。仅在可比时勾选确认。请排除不同单位、边界或不适用的条目。
                </p>
                <h3>03　复核与导出</h3>
                <p>
                  查看风险线索和证据索引，导出底稿与辅助报告。请保留原文件和加密复核包，本站两小时后清理会话。仅上传获授权的资料。
                </p>
              </>
            )}
          </section>
        </div>
      )}
      {busy && (
        <div className="overlay busy">
          <LoaderCircle className="spin" />
          {busy}…
        </div>
      )}
      {error && (
        <button className="toast" onClick={() => fail("")}>
          {error}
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
