"use client";
import { useState, useEffect } from "react";
import {
  ScanLine,
  ShieldCheck,
  ArrowRight,
  Download,
  FileText,
  FileSpreadsheet,
  Trash2,
  ChevronRight,
  Factory,
  Armchair,
  Microscope,
  Plus,
  ArrowLeft,
  LockKeyhole,
  CheckCircle2,
  X,
  Layers,
  UploadCloud,
  LoaderCircle,
  CircleHelp,
  Settings2,
} from "lucide-react";
import { Pdf } from "../../shared/Pdf";
import { Chart } from "./Chart";

const money = (v: any) =>
  Number(v).toLocaleString("zh-CN", { maximumFractionDigits: 2 });
const samples = [
  ["智能设备采购", "超额付款与质保金核实", Factory],
  ["办公家具采购", "重复付款与收款方疑点", Armchair],
  ["检测仪器采购", "正常履约与分期付款", Microscope],
] as const;
function Drop({ pdf, file, change }: any) {
  const Icon = pdf ? FileText : FileSpreadsheet;
  function select(f: File) {
    if (!f) return;
    if (
      !f.name.toLowerCase().endsWith(pdf ? ".pdf" : ".xlsx") ||
      f.size > 20971520
    )
      return alert("请检查文件类型和大小");
    change(f);
  }
  return (
    <label
      className={"drop " + (pdf ? "pdf" : "xls")}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        select(e.dataTransfer.files[0]);
      }}
    >
      <input
        type="file"
        hidden
        accept={pdf ? ".pdf" : ".xlsx"}
        onChange={(e) => {
          select(e.target.files![0]);
          e.target.value = "";
        }}
      />
      <span className="fileicon">
        <Icon size={32} strokeWidth={1.6} />
        <b>{pdf ? "PDF" : "XLS"}</b>
      </span>
      <div>
        <strong>{file ? file.name : pdf ? "采购合同" : "付款明细"}</strong>
        <small>
          {file
            ? Math.ceil(file.size / 1024) + " KB · 点击更换"
            : pdf
              ? "文本型 PDF · 最多 100 页"
              : "Excel (.xlsx) · 最多 5,000 行"}
        </small>
      </div>
      <span className="pick">
        {file ? <CheckCircle2 size={17} /> : <UploadCloud size={17} />}
        {file ? "已选择" : "选择文件"}
      </span>
    </label>
  );
}
function Stat({ label, value, hot }: any) {
  return (
    <div>
      <small>{label}</small>
      <b className={hot ? "hot" : ""}>{value}</b>
    </div>
  );
}
function Field({ name, value, set, type = "text" }: any) {
  return (
    <label>
      {name}
      <input
        type={type}
        step="any"
        value={value ?? ""}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
}

export default function Home() {
  const [page, go] = useState("home"),
    [data, set] = useState<any>(),
    [plan, update] = useState<any>(),
    [result, save] = useState<any>(),
    [review, comment] = useState<any>({});
  const [a, A] = useState<File>(),
    [b, B] = useState<File>(),
    [busy, wait] = useState(""),
    [error, fail] = useState("");
  const [tab, T] = useState(0),
    [index, I] = useState(-1),
    [rows, R] = useState<number[]>([]),
    [left, L] = useState(0),
    [parts, P] = useState<any[]>([]),
    [modal, M] = useState(""),
    [metrics, report] = useState<any>({}),
    [limit, more] = useState(40);
  useEffect(() => {
    fetch("/api/info")
      .then((r) => r.json())
      .then(report)
      .catch(() => {});
  }, []);
  async function api(path: string, body: any = {}, id = data?.id) {
    const form = body instanceof FormData;
    const res = await fetch("/api/" + path, {
      method: path === "current" ? "DELETE" : "POST",
      headers: {
        "x-audit": "1",
        "x-case": id || "",
        ...(!form ? { "Content-Type": "application/json" } : {}),
      },
      body: form ? body : JSON.stringify(body),
    });
    if (!res.ok)
      throw Error(
        (await res.json().catch(() => null))?.detail || "服务异常，请稍后重试",
      );
    return path === "export" ? res.blob() : res.json();
  }
  async function job(name: string, f: () => Promise<void>) {
    wait(name);
    fail("");
    try {
      await f();
    } catch (e: any) {
      fail(e.message);
    } finally {
      wait("");
    }
  }
  const [dirty, mark] = useState(false);
  function present(r: any) {
    mark(false);
    save(r);
    T(0);
    L(0);
    R([]);
    I(-1);
    comment({});
    go("work");
    window.scrollTo(0, 0);
  }
  function open(n = -1) {
    job("解析合同与付款数据", async () => {
      const form = new FormData();
      if (a && b) {
        form.append("contract", a);
        form.append("ledger", b);
      }
      const c = await api(n < 0 ? "upload" : "sample/" + n, n < 0 ? form : {});
      set(c);
      update(c.initial);
      P(c.parts);
      I(-1);
      save(null);
      go("edit");
      window.scrollTo(0, 0);
      if (n >= 0) present(await api("check", c.initial, c.id));
    });
  }
  function reset() {
    job("清理会话", async () => {
      await api("current");
      set(null);
      save(null);
      update(null);
      P([]);
      comment({});
      A(undefined);
      B(undefined);
      go("home");
      M("");
    });
  }
  function patch(k: string, v: any) {
    mark(true);
    update({ ...plan, [k]: v });
  }
  function change(i: number, o: any) {
    patch(
      "stages",
      plan.stages.map((s: any, j: number) => (j === i ? { ...s, ...o } : s)),
    );
  }
  function check() {
    job("逐笔核查", async () => present(await api("check", plan)));
  }
  function download() {
    if (dirty) return fail("依据已变更，请先重新核查再导出");
    job("生成六表审计底稿", async () => {
      const url = URL.createObjectURL(
        await api("export", { reviews: review, rev: result.rev }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "审迹_付款核查_" + plan.number + ".xlsx";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    });
  }
  function focus(x: any) {
    I(
      x.evidence ??
        data.chunks.findIndex((c: any) =>
          c.text.includes(x.title.includes("收款") ? "乙方" : "总金额"),
        ),
    );
    L(0);
    R(x.rows);
    more(40);
  }
  const base = page === "home",
    edit = page === "edit";
  const listing =
    result?.rows.filter((x: any) => !rows.length || rows.includes(x.row)) || [];
  return (
    <>
      <header>
        <nav>
          <button
            className="brand"
            onClick={() => (data ? M("删除资料") : go("home"))}
          >
            <span>
              <ScanLine size={25} />
            </span>
            审迹 <b>AuditLens</b>
          </button>
          <div className="links">
            <a href="/">碳排放审计</a>
            <button className="active" onClick={() => window.scrollTo(0, 0)}>
              付款核查
            </button>
            <button onClick={() => M("技术与评测")}>技术与评测</button>
          </div>
          <button className="help" onClick={() => M("使用指南")}>
            <CircleHelp size={17} />
            使用指南
          </button>
          {data && (
            <button className="danger" onClick={() => M("删除资料")}>
              <Trash2 size={16} />
              删除资料
            </button>
          )}
        </nav>
      </header>
      {base ? (
        <main className="home">
          <section className="hero">
            <div>
              <div className="eyebrow">
                <span /> AUDITLENS &nbsp; / &nbsp; 付款审计
              </div>
              <h1>合同付款核查</h1>
              <p>逐笔核对付款约定，追溯异常证据，生成可复核的审计底稿。</p>
            </div>
            <img src="/hero.svg" alt="" />
          </section>
          <section className="upload card">
            <div className="between">
              <h2>上传核查资料</h2>
              <a href="/api/template">
                <Download size={16} />
                下载付款明细模板
              </a>
            </div>
            <div className="drops">
              <Drop pdf file={a} change={A} />
              <Drop file={b} change={B} />
            </div>
            <div className="between submit">
              <small>
                <LockKeyhole size={15} />
                单个文件 ≤ 20 MB，支持拖放上传
              </small>
              <button
                className="primary"
                onClick={() =>
                  a && b
                    ? open()
                    : fail("请先选择采购合同 PDF 和付款明细 Excel")
                }
              >
                开始核查 <ArrowRight size={19} />
              </button>
            </div>
          </section>
          <div className="examples">
            <h2>体验示例</h2>
            <small>无需上传文件，直接查看核查结果</small>
          </div>
          <section className="samples">
            {samples.map(([title, desc, Icon], i) => (
              <button className="card sample" key={i} onClick={() => open(i)}>
                <span>
                  <Icon size={23} />
                </span>
                <div>
                  <strong>{title}</strong>
                  <small>{desc}</small>
                </div>
                <ChevronRight size={18} />
              </button>
            ))}
          </section>
          <footer>
            <ShieldCheck size={17} />
            文件在本站服务器解析，2
            小时后自动清理。仅在您确认后向模型发送选定条款。
          </footer>
        </main>
      ) : (
        <main className="workspace">
          <div className="between heading">
            <div>
              <button onClick={() => M("删除资料")}>
                <ArrowLeft size={15} />
                新建核查
              </button>
              <h2>
                {data.name}{" "}
                <small>{edit ? "确认核查依据" : "付款核查底稿"}</small>
              </h2>
            </div>
            {edit ? (
              <button className="primary" onClick={check}>
                确认并核查 <ArrowRight size={17} />
              </button>
            ) : (
              <div className="actions">
                <button className="outline" onClick={() => go("edit")}>
                  <Settings2 size={16} />
                  调整依据
                </button>
                <button className="primary" onClick={download}>
                  <Download size={17} />
                  导出底稿
                </button>
              </div>
            )}
          </div>
          {!edit && (
            <div className="stats card">
              <Stat label="合同总额" value={"¥" + money(plan.total)} />
              <Stat
                label={"累计净付款 · " + result.count + " 笔"}
                value={"¥" + money(result.paid)}
              />
              <Stat
                label="付款比例"
                value={((result.paid / plan.total) * 100).toFixed(2) + "%"}
              />
              <Stat
                label="累计超付"
                hot={+result.excess > 0}
                value={"¥" + money(result.excess)}
              />
              <Stat
                label="异常 / 疑点 / 证据不足"
                value={["发现异常", "存在疑点", "证据不足"]
                  .map(
                    (v) =>
                      result.items.filter((x: any) => x.status === v).length,
                  )
                  .join(" / ")}
              />
            </div>
          )}
          <div className="split">
            <section className="card pane evidence">
              <div className="tabs">
                <button
                  className={!left || edit ? "selected" : ""}
                  onClick={() => L(0)}
                >
                  合同原文
                </button>
                {!edit && (
                  <button
                    className={left ? "selected" : ""}
                    onClick={() => L(1)}
                  >
                    付款流水 {rows.length ? "· " + rows.length : ""}
                  </button>
                )}
                <a href={"/api/pdf?id=" + data.id}>下载合同</a>
              </div>
              {!left || edit ? (
                <Pdf data={data} index={index} />
              ) : (
                <>
                  <div className="between pad">
                    <small>
                      {data.sheet} · {listing.length} 条
                    </small>
                    <button onClick={() => R([])}>显示全部</button>
                  </div>
                  <div className="scroll">
                    <table>
                      <thead>
                        <tr>
                          {[
                            "行",
                            "日期 / 流水",
                            "净额 / 收款方",
                            "分配阶段",
                          ].map((x) => (
                            <th key={x}>{x}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {listing.slice(0, limit).map((x: any) => (
                          <tr key={x.row}>
                            <td>{x.row}</td>
                            <td>
                              {x.day}
                              <small>{x.id}</small>
                            </td>
                            <td>
                              {money(x.net)}
                              <small>{x.name}</small>
                              <small>{x.memo}</small>
                            </td>
                            <td>
                              {x.why || (
                                <select
                                  value={plan.assignments[x.row] ?? x.stage}
                                  onChange={(e) =>
                                    patch("assignments", {
                                      ...plan.assignments,
                                      [x.row]: e.target.value,
                                    })
                                  }
                                >
                                  <option value="">待分配</option>
                                  {plan.stages.map((s: any) => (
                                    <option key={s.name}>{s.name}</option>
                                  ))}
                                </select>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {limit < listing.length && (
                      <button className="pad" onClick={() => more(limit + 100)}>
                        加载更多
                      </button>
                    )}
                  </div>
                  <button className="outline pad" onClick={check}>
                    应用分配并重新核查（重置复核意见）
                  </button>
                </>
              )}
            </section>
            {edit ? (
              <section className="card pad editor">
                <h2>确认基础信息</h2>
                <p>请逐项对照原文。阶段金额以元为单位，日期需有资料支持。</p>
                <div className="fields">
                  {Object.entries({
                    number: "合同编号",
                    seller: "约定收款方",
                    total: "合同总额（元）",
                    cutoff: "核查截止日",
                    preparer: "编制人",
                    reviewer: "复核人",
                  }).map(([k, v]) => (
                    <Field
                      key={k}
                      name={v}
                      value={plan[k]}
                      type={
                        k === "cutoff"
                          ? "date"
                          : k === "total"
                            ? "number"
                            : "text"
                      }
                      set={(x: string) => patch(k, x)}
                    />
                  ))}
                </div>
                <h3>付款明细字段 · {data.sheet}</h3>
                <div className="fields">
                  {Object.entries(data.labels).map(([k, v]) => (
                    <label key={k}>
                      {String(v)}
                      {["date", "amount", "name"].includes(k) ? " *" : ""}
                      <select
                        value={plan.mapping[k]}
                        onChange={(e) =>
                          patch("mapping", {
                            ...plan.mapping,
                            [k]: Number(e.target.value),
                          })
                        }
                      >
                        <option value={-1}>未映射</option>
                        {data.headers.map((h: string, j: number) => (
                          <option key={j} value={j}>
                            {h || "第 " + (j + 1) + " 列"}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                <div className="between">
                  <h3>付款计划</h3>
                  <button onClick={() => M("云端条款提取")}>
                    <Layers size={16} />
                    云端条款提取
                  </button>
                </div>
                <small>固定金额请填 0%。缺少验收证明时，最早付款日留空。</small>
                {plan.stages.map((s: any, i: number) => (
                  <div className="stage" key={i}>
                    <div className="between">
                      <button onClick={() => I(s.evidence)}>
                        阶段 {i + 1} · 查看原文
                      </button>
                      <button
                        onClick={() =>
                          patch(
                            "stages",
                            plan.stages.filter((_: any, j: number) => i !== j),
                          )
                        }
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                    <div className="fields">
                      {Object.entries({
                        name: "阶段名称",
                        pct: "比例 %",
                        cap: "阶段金额",
                        condition: "触发条件",
                        earliest: "最早付款日",
                        source: "日期来源",
                      }).map(([k, v]) => (
                        <Field
                          key={k}
                          name={v}
                          value={s[k]}
                          type={
                            k === "earliest"
                              ? "date"
                              : ["pct", "cap"].includes(k)
                                ? "number"
                                : "text"
                          }
                          set={(x: string) =>
                            change(i, {
                              [k]: k === "earliest" && !x ? null : x,
                              ...(k === "pct" && +x
                                ? {
                                    cap: (
                                      (plan.total * Number(x)) /
                                      100
                                    ).toFixed(2),
                                  }
                                : {}),
                            })
                          }
                        />
                      ))}
                    </div>
                    <label>
                      依据原文
                      <select
                        value={s.evidence}
                        onChange={(e) => {
                          change(i, { evidence: +e.target.value });
                          I(+e.target.value);
                        }}
                      >
                        {data.chunks.map((c: any, j: number) => (
                          <option key={j} value={j}>
                            P{c.page} · {c.text.slice(0, 62)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="inline">
                      <input
                        type="checkbox"
                        checked={s.retention}
                        onChange={(e) =>
                          change(i, { retention: e.target.checked })
                        }
                      />
                      质保金
                    </label>
                  </div>
                ))}
                <div className="between">
                  <button
                    onClick={() =>
                      patch("stages", [
                        ...plan.stages,
                        {
                          name: "",
                          pct: 0,
                          cap: 0,
                          condition: "",
                          source: "",
                          earliest: null,
                          evidence: 0,
                          retention: false,
                        },
                      ])
                    }
                  >
                    <Plus size={16} />
                    新增阶段
                  </button>
                  <button className="primary" onClick={check}>
                    确认并核查
                  </button>
                </div>
              </section>
            ) : (
              <section className="card pane">
                <div className="tabs">
                  {[
                    "核查总览",
                    "审计发现 · " + result.items.length,
                    "补充资料",
                  ].map((x, i) => (
                    <button
                      key={i}
                      className={tab === i ? "selected" : ""}
                      onClick={() => T(i)}
                    >
                      {x}
                    </button>
                  ))}
                </div>
                <div className="pad">
                  {tab === 0 && (
                    <>
                      <div className="between">
                        <strong>付款计划与实际付款</strong>
                        <small>单位 · 元</small>
                      </div>
                      <table>
                        <thead>
                          <tr>
                            <th>阶段</th>
                            <th>约定</th>
                            <th>已分配</th>
                            <th>差异</th>
                          </tr>
                        </thead>
                        <tbody>
                          {result.summary.map((s: any, i: number) => (
                            <tr key={i}>
                              <td>
                                <button
                                  onClick={() => {
                                    I(plan.stages[i].evidence);
                                    R(
                                      result.rows
                                        .filter(
                                          (x: any) =>
                                            x.stage === s.name && !x.why,
                                        )
                                        .map((x: any) => x.row),
                                    );
                                    L(0);
                                  }}
                                >
                                  {s.name}
                                </button>
                              </td>
                              <td>{money(s.cap)}</td>
                              <td>{money(s.paid)}</td>
                              <td className={s.diff > 0 ? "hot" : ""}>
                                {money(s.diff)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <h3>
                        累计净付款 <small>虚线为合同总额</small>
                      </h3>
                      <Chart result={result} />
                      <h3>待复核事项</h3>
                    </>
                  )}
                  {result.items.length === 0 && (
                    <p className="quote">
                      核查通过 · 提供的记录中未发现上述六类异常。
                    </p>
                  )}
                  {result.items.map((x: any, i: number) =>
                    tab === 0 ? (
                      <button
                        className="finding"
                        key={i}
                        onClick={() => {
                          T(1);
                          focus(x);
                          setTimeout(
                            () =>
                              document
                                .getElementById(x.id)
                                ?.scrollIntoView({ block: "center" }),
                            50,
                          );
                        }}
                      >
                        <em className={x.status === "发现异常" ? "red" : ""}>
                          {x.status}
                        </em>
                        {x.title}
                        <ChevronRight size={15} />
                      </button>
                    ) : tab === 2 ? (
                      <article key={i}>
                        <small>
                          PBC-{i + 1} · {x.id} · 优先级
                          {x.status === "发现异常" ? "高" : "中"}
                        </small>
                        <h4>{x.title}</h4>
                        {x.need}
                      </article>
                    ) : (
                      <article id={x.id} key={i}>
                        <em className={x.status === "发现异常" ? "red" : ""}>
                          {x.status}
                        </em>
                        <h4>
                          {x.id}　{x.title}
                        </h4>
                        <p>{x.fact}</p>
                        <div className="actions">
                          <button onClick={() => focus(x)}>查看合同依据</button>
                          <button
                            onClick={() => {
                              focus(x);
                              L(1);
                            }}
                          >
                            关联流水 · {x.rows.length} 笔
                          </button>
                        </div>
                        <p>潜在影响　{x.impact}</p>
                        <p>追加程序　{x.need}</p>
                        <input
                          placeholder="填写复核意见，随底稿导出"
                          value={review[x.id] || ""}
                          onChange={(e) =>
                            comment({ ...review, [x.id]: e.target.value })
                          }
                        />
                      </article>
                    ),
                  )}
                  <small className="note">
                    截至 {plan.cutoff} ·
                    各项金额可能重叠，不应直接加总。重新核查将重置复核意见。
                  </small>
                </div>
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
            {modal === "删除资料" ? (
              <>
                <p>
                  本次文件、核查结果和复核意见将被清除。请先导出需要保留的底稿。
                </p>
                <button className="primary" onClick={reset}>
                  删除并返回首页
                </button>
              </>
            ) : modal === "云端条款提取" ? (
              <>
                <p>
                  仅下列片段及编号发送给模型。请手动检查敏感信息，可删减文字或用
                  █ 遮挡。提取结果将覆盖阶段草稿。
                </p>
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
                {data.cloud ? (
                  <button
                    className="primary"
                    onClick={() =>
                      job("正在提取条款", async () => {
                        const r = await api("extract", {
                          confirmed: true,
                          parts,
                        });
                        patch(
                          "stages",
                          r.stages.map((s: any) => ({
                            ...s,
                            source: "",
                            earliest: null,
                            cap:
                              s.cap || +((plan.total * s.pct) / 100).toFixed(2),
                          })),
                        );
                        M("");
                      })
                    }
                  >
                    确认并发送
                  </button>
                ) : (
                  <p>本站未启用云端模型，当前使用本地规则与人工核对。</p>
                )}
              </>
            ) : modal === "使用指南" ? (
              <>
                <h3>01　准备资料</h3>
                <p>
                  上传一份人民币采购合同及其付款明细。首个工作表以第一行为表头，每笔付款占一行。请将公式粘贴为值，退款填负数或标明退款状态。
                </p>
                <h3>02　确认条款</h3>
                <p>
                  检查合同总额、收款方和字段映射。录入每阶段可支付的最早日期及来源。摘要包含唯一阶段名称时自动分配，否则在流水中手动指定。
                </p>
                <h3>03　复核与导出</h3>
                <p>
                  查看原始证据，填写复核意见。核查仅覆盖提供的文件，疑似重复记录不会自动扣除。请在两小时内导出，刷新页面将离开工作台。
                </p>
              </>
            ) : (
              <>
                <h3>从条款到核查底稿</h3>
                <p>
                  文本 PDF 分块与坐标定位 → BM25 和向量融合召回 →
                  可选模型提取与引文检查 → 人工确认 → Decimal 金额核算 → 六表
                  Excel 导出。
                </p>
                <h3>合成案例回归测试</h3>
                {Object.entries(metrics).map(([k, v]) => (
                  <div className="between finding" key={k}>
                    {k
                      .replace("payment ", "付款条件重排 ")
                      .replace("hybrid ", "混合检索 ")
                      .replace("vector ", "向量检索 ")}
                    <b>{String(v)}</b>
                  </div>
                ))}
                <p>
                  固定随机种子生成的模板样本，含相似干扰条款。付款条件重排优先考虑含金额和触发条件的片段。以上是开发集结果，不能推断真实合同准确率。未计入云端模型表现。
                </p>
              </>
            )}
          </section>
        </div>
      )}
      {error && (
        <button className="toast" onClick={() => fail("")}>
          {error}
          <X size={18} />
        </button>
      )}
      {busy && (
        <div className="overlay busy">
          <LoaderCircle className="spin" />
          {busy}…
        </div>
      )}
    </>
  );
}
