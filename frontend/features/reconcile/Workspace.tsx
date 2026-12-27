"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronRight, Download, LoaderCircle } from "lucide-react";
import { WorkspaceNav } from "../../shared/WorkspaceNav";
import { Drop } from "../../shared/StartPage";
import { Modal } from "../../shared/Desk";
import { Results } from "./Results";
import {
  both,
  empty,
  origin,
  payload,
  send,
  sides,
  type Decisions,
  type Files,
  type Find,
  type Proposals,
  type Info,
  type Result,
} from "./data";
import "./bank.css";

export default function ReconcileWorkspace() {
  const [info, setInfo] = useState<Info>();
  const [files, setFiles] = useState<Files>({});
  const [windowDays, setDays] = useState("3");
  const [example, setExample] = useState<number>();
  const [result, setResult] = useState<Result>();
  const [decisions, setDecisions] = useState<Decisions>(empty);
  const [dirty, changed] = useState(false);
  const [modal, show] = useState("");
  const [busy, status] = useState("");
  const [error, fail] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(origin + "info", { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        setInfo(await r.json());
      })
      .catch(() => {
        if (!controller.signal.aborted)
          fail("无法加载银行对账配置，请刷新后重试");
      });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!dirty) return;
    function protect(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [dirty]);

  async function run(message: string, action: () => Promise<void>) {
    if (busy) return;
    status(message);
    fail("");
    try {
      await action();
    } catch (e) {
      fail(e instanceof Error ? e.message : "操作未完成，请重试");
    } finally {
      status("");
    }
  }
  function check(index?: number) {
    if (!info) return;
    if (!/^\d{1,2}$/.test(windowDays) || Number(windowDays) > 31) {
      fail("日期窗口须为 0 至 31 个自然日");
      return;
    }
    void run("正在核对银行与账面明细", async () => {
      const r = await send("check", payload(files, index, Number(windowDays)));
      const next: Result = await r.json();
      if (next.version !== info.version)
        throw Error("对账规则已更新，请刷新后重试");
      setExample(index);
      setResult(next);
      setDecisions(empty);
      changed(false);
      window.scrollTo(0, 0);
    });
  }
  const find = useCallback<Find>(
    async (anchor, signal) => {
      if (!result) throw Error("请先导入两表");
      const body = payload(files, example, result.days, {
        revision: result.revision,
        decisions,
      });
      body.append("anchor", anchor);
      const r = await send("combinations", body, signal);
      const data: Proposals = await r.json();
      if (data.revision !== result.revision || data.anchor !== anchor)
        throw Error("原件或所查原行已变动，请重新核对");
      return data;
    },
    [files, example, result, decisions],
  );
  function exportBook() {
    if (!result) return;
    void run("正在重算并生成对账底稿", async () => {
      const r = await send(
        "export",
        payload(files, example, result.days, {
          revision: result.revision,
          decisions,
        }),
      );
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await r.blob());
      a.download = "审迹_银行对账_" + result.revision.slice(0, 8) + ".xlsx";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      changed(false);
    });
  }
  function clear(remove = false) {
    if (remove) {
      setFiles({});
      setDays("3");
    }
    show("");
    fail("");
    setExample(undefined);
    setResult(undefined);
    setDecisions(empty);
    changed(false);
  }
  function back() {
    if (!result || busy) return;
    if (dirty) show("返回上传页");
    else clear();
  }
  function save(next: Decisions) {
    setDecisions(next);
    changed(true);
  }
  return (
    <>
      <div className="rc" inert={!!busy}>
        <WorkspaceNav
          workspace="reconcile"
          onBrand={back}
          onCurrent={back}
          onKnowledge={() => show("银行对账风险知识库")}
          onEvaluation={() => show("技术评测")}
          onGuide={() => show("使用指南")}
          onDelete={
            result || files.bank || files.book
              ? () => show("删除资料")
              : undefined
          }
        />
        {result && info ? (
          <Results
            result={result}
            info={info}
            decisions={decisions}
            save={save}
            back={back}
            find={find}
            exportBook={exportBook}
            busy={!!busy}
            dirty={dirty}
          />
        ) : (
          <main className="home">
            <div className="intro">
              <h1>银行对账</h1>
              <p>
                逐笔核对银行流水与账面收付，定位同号差异、重复编号及两侧未确认的收支。
              </p>
            </div>
            <div className="start-grid">
              <section className="card upload">
                <div className="drops">
                  {both.map((s) => (
                    <div className="between" key={s}>
                      <h2>{sides[s]}</h2>
                      <a
                        href={origin + "template?side=" + s}
                        aria-label={"下载" + sides[s] + "模板"}
                      >
                        <Download size={15} />
                        下载模板
                      </a>
                    </div>
                  ))}
                </div>
                <div className="drops">
                  {both.map((s) => (
                    <Drop
                      key={s}
                      title={sides[s]}
                      carbon={false}
                      file={files[s]}
                      change={(f) => {
                        setFiles({ ...files, [s]: f });
                        fail("");
                      }}
                      onInvalid={() => setFiles({ ...files, [s]: undefined })}
                    />
                  ))}
                </div>
                <div className="between">
                  <label className="rc-window">
                    日期相差不超过
                    <input
                      aria-label="日期窗口"
                      type="number"
                      min="0"
                      max="31"
                      step="1"
                      value={windowDays}
                      onChange={(e) => {
                        setDays(e.target.value);
                        fail("");
                      }}
                    />{" "}
                    天 <small>0 至 31 个自然日</small>
                  </label>
                  <button
                    className="primary"
                    disabled={!info || !files.bank || !files.book || !!busy}
                    onClick={() => check()}
                  >
                    开始对账
                    <ChevronRight size={16} />
                  </button>
                </div>
                <small>
                  两表均按企业视角填收入或支出，只支持人民币。银行账号和流水号请用文本，保留前导零。
                </small>
              </section>
              <section className="card samples">
                <div className="between">
                  <h2>体验示例</h2>
                  <small>内置模拟资料</small>
                </div>
                {info?.examples.map(([name, description], i) => (
                  <button
                    key={name}
                    className="sample"
                    onClick={() => check(i)}
                    disabled={!!busy}
                  >
                    <div>
                      <strong>{name}</strong>
                      <small>{description}</small>
                    </div>
                    <ChevronRight size={18} />
                  </button>
                ))}
              </section>
            </div>
            <footer>
              资料由本站处理，不连接网银或外部模型。候选须人工核对，复核意见只在本页保留，离开前请导出底稿。
            </footer>
          </main>
        )}
        {modal && (
          <Modal title={modal} busy={!!busy} dismiss={() => show("")}>
            {modal === "删除资料" || modal === "返回上传页" ? (
              <>
                <p>
                  {modal === "删除资料"
                    ? "从当前页面清除两份文件、日期窗口和复核结果。如有本机暂存副本，请在「资料暂存」单独移除。"
                    : "清除当前对账结果，保留已选文件和日期窗口。"}
                  {dirty && "还有未导出的配对或备注。"}
                </p>
                <div className="between">
                  <button className="outline" onClick={() => show("")}>
                    取消
                  </button>
                  <button
                    className="primary"
                    onClick={() => clear(modal === "删除资料")}
                  >
                    {modal === "删除资料" ? "确认删除" : "确认返回"}
                  </button>
                </div>
              </>
            ) : (
              <Guide section={modal} />
            )}
          </Modal>
        )}
        {error && (
          <button className="toast" role="alert" onClick={() => fail("")}>
            {error}　×
          </button>
        )}
      </div>
      {busy && (
        <div className="overlay">
          <div className="busy" role="status">
            <LoaderCircle className="spin" size={18} />
            {busy}
          </div>
        </div>
      )}
    </>
  );
}

function Guide({ section }: { section: string }) {
  if (section === "使用指南")
    return (
      <>
        <h3>准备同一范围的资料</h3>
        <p>
          分别下载模板，替换全部模拟行。首表第一行保留列名。银行用交易日期，账面用记账日期，格式为
          YYYY-MM-DD 或 Excel 日期。每张表最多 5,000 行、80 列、20
          MB，隐藏行也会读取。去掉合并单元格、小计和公式。
        </p>
        <p>
          逐行填写两表一致的银行账号，可用一一对应的脱敏标识。账号、流水号、凭证号均用文本。币种按人民币处理。按企业视角在收入金额或支出金额中填写正数，精确到分，退款按实际方向填。另一列留空或填零。
        </p>
        <h3>先核对范围，再逐笔确认</h3>
        <p>
          设置允许相差的自然日，示例也使用此窗口。对照银行与账面的范围和总额，切换来源查看单边项目。点击原行核对候选，确认前查阅回单和凭证。选错时可从任一侧撤销。备注会跟随原行保留。
        </p>
        <p>
          在金额较大的原行点击「查找拆合」，核实同账号、同向、窗口内的 2 至 4
          笔收付能否配平。若推荐受限，选择「手选原行」检索全部可用小笔。确认需填写依据，撤销会释放整组。
        </p>
        <p>
          查找拆合与导出会重新提交两份原件和全部配对、备注，按原件重算。导出不限当前筛选条件。离开或刷新会清除本页复核，请先确认下载成功。
        </p>
      </>
    );
  if (section === "技术评测")
    return (
      <>
        <p>
          默认窗口为 3 天。以下为合成案例的可复算结果，不能推断真实账套准确率。
        </p>
        <article>
          <b>同号差额与双向未达</b>
          <p>
            两侧各 5 笔。HK-002 的银行支出 3,160 元，账面支出 3,190 元。银行 25
            元手续费与账面 880 元在途支出分别待查。
          </p>
        </article>
        <article>
          <b>同额多选与重复流水号</b>
          <p>
            两笔 500 元回款均有两项候选。另一账号的同额记录不参加。ZF-18
            在银行侧重复，不能按唯一同号确认。
          </p>
        </article>
        <article>
          <b>跨月、反向与分币差异</b>
          <p>
            Z-001 正好相差 3 天，窗口改为 2 天应拦截。其余三笔分别方向相反、相差
            0.01 元、相差 4 天。
          </p>
        </article>
        <article>
          <b>合并付款与分笔到账</b>
          <p>
            银行 B0002 的 1,000 元等于账面 600 元和 400 元。账面 L0004
            对应两笔到账。B0005 有两组同额解，B0006 差一分钱不应配平。
          </p>
        </article>
      </>
    );
  return (
    <>
      <article>
        <b>唯一同号</b>
        <p>
          同一账号下非空流水号在两侧各出现一次，方向、金额一致且日期在窗口内。若双方均有户名，户名还须相同。待复核的候选不抵减未确认金额。
        </p>
      </article>
      <article>
        <b>流水号待查</b>
        <p>
          编号重复或同号记录存在差异。查重时不排除相反方向或窗口外记录，防止错过冲正和迟记。
        </p>
      </article>
      <article>
        <b>同额待核与同额多选</b>
        <p>
          缺少同号依据时，在同账户、同方向、等额和日期窗口内查找。RapidFuzz
          比较户名词序，分值仅用于排序，满分也不证明同一主体。
        </p>
      </article>
      <article>
        <b>单边待查</b>
        <p>
          检查账户映射、期间、银行手续费、在途收付、拆分或漏记。余额是否相符还需核验期初、期末及其他未达项。
        </p>
      </article>
      <article>
        <b>拆分或合并</b>
        <p>
          一笔大额可对应 2 至 4
          笔小额。逐行核对户名、流水号、日期与原始凭据。组合只表明金额合计相同。触及上限时可能漏掉合规组合，可从全部可用原行手选。不能跨账号或用反向抵消差额。
        </p>
      </article>
    </>
  );
}
