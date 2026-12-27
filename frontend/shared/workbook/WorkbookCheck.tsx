import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, FileSpreadsheet, Search, X } from "lucide-react";
import "./workbook.css";

type Finding = {
  id: string;
  code: string;
  title: string;
  sheet: string;
  address: string;
  reason: string;
  formula: string;
  step: string;
  related: string;
};
type Report = {
  name: string;
  digest: string;
  revision: string;
  boundary: string;
  links: boolean;
  items: Finding[];
  sheets: {
    name: string;
    hidden: boolean;
    formulas: number;
    manual: number;
    issues: number;
  }[];
};
type Note = { status: string; owner: string; note: string };
type Reviews = Record<string, Note>;

async function send(
  file: File,
  report?: Report,
  notes?: Reviews,
  signal?: AbortSignal,
) {
  const body = new FormData();
  body.append("workbook", file);
  if (report) {
    body.append("revision", report.revision);
    body.append(
      "reviews",
      new Blob([JSON.stringify(notes)], { type: "application/json" }),
      "reviews.json",
    );
  }
  const response = await fetch(
    "/api/workbook/" + (report ? "export" : "check"),
    { method: "POST", headers: { "x-audit": "1" }, body, signal },
  );
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw Error(detail.detail || "核查服务暂时不可用，请稍后重试");
  }
  return response;
}

function Review({
  report,
  file,
  dirty,
}: {
  report: Report;
  file: File;
  dirty: (value: boolean) => void;
}) {
  const [sheet, setSheet] = useState("");
  const [kind, setKind] = useState("");
  const [query, setQuery] = useState("");
  const [current, choose] = useState("");
  const [notes, setNotes] = useState<Reviews>({});
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [done, mark] = useState(false);
  const items = report.items.filter(
    (f) =>
      (!sheet || f.sheet === sheet) &&
      (!kind || f.code === kind) &&
      [f.sheet, f.address, f.related, f.title, f.formula, f.id].some((v) =>
        v.toLowerCase().includes(query.trim().toLowerCase()),
      ),
  );
  const active = items.find((i) => i.id === current) || items[0];
  const note = notes[active?.id];
  const total = report.sheets.reduce((a, s) => a + s.formulas, 0);
  const manual = report.sheets.reduce((a, s) => a + s.manual, 0);
  const incomplete = Object.keys(notes).find((id) => !notes[id].note.trim());
  const pageSize = 30;
  const page = Math.max(0, Math.floor(items.indexOf(active) / pageSize));
  const pages = Math.ceil(items.length / pageSize);
  function update(record?: Note) {
    const copy = { ...notes };
    if (record) copy[active.id] = record;
    else delete copy[active.id];
    setNotes(copy);
    dirty(true);
    mark(false);
    fail("");
  }
  async function download() {
    wait(true);
    fail("");
    mark(false);
    try {
      const res = await send(file, report, notes);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await res.blob());
      a.download = "审迹_原表核查_" + report.digest.slice(0, 8) + ".xlsx";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
      dirty(false);
      mark(true);
    } catch (e) {
      fail(e instanceof Error ? e.message : "导出失败，请重试");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div className="wb-summary between">
        <div>
          <strong title={report.name}>{report.name}</strong>
          <div>
            {report.sheets.length} 张表 · {total.toLocaleString("zh-CN")} 个公式
            · {manual} 个需人工解析 · {report.items.length} 条线索
          </div>
        </div>
        <span className="wb-hash">
          SHA-256
          <br />
          {report.digest}
        </span>
      </div>
      <div className="wb-tools">
        <select
          aria-label="筛选工作表"
          value={sheet}
          onChange={(e) => {
            setSheet(e.target.value);
            choose("");
          }}
        >
          <option value="">全部工作表</option>
          {report.sheets.map((s) => (
            <option key={s.name} value={s.name}>
              {s.name}
              {s.hidden ? "（隐藏）" : ""} · {s.issues} 条
            </option>
          ))}
        </select>
        <select
          aria-label="筛选线索"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            choose("");
          }}
        >
          <option value="">全部线索</option>
          {[...new Map(report.items.map((i) => [i.code, i.title]))].map(
            ([code, title]) => (
              <option key={code} value={code}>
                {title}
              </option>
            ),
          )}
        </select>
        <label className="wb-search">
          <Search size={15} />
          <input
            type="search"
            aria-label="查找单元格或公式"
            placeholder="查找位置、公式或指纹"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              choose("");
            }}
          />
        </label>
      </div>
      {active ? (
        <div className="wb-layout">
          <div className="wb-left">
            <div
              className="wb-items"
              key={page + "-" + sheet + "-" + kind + "-" + query}
            >
              {items.slice(page * pageSize, (page + 1) * pageSize).map((f) => (
                <button
                  type="button"
                  key={f.id}
                  aria-pressed={active.id === f.id}
                  onClick={() => choose(f.id)}
                >
                  <span>
                    {f.sheet} · {f.address}
                  </span>
                  <strong>{f.title}</strong>
                  <small>{notes[f.id]?.status || "待复核"}</small>
                </button>
              ))}
            </div>
            {pages > 1 && (
              <div className="between wb-pager">
                <button
                  disabled={!page}
                  onClick={() => choose(items[(page - 1) * pageSize].id)}
                >
                  上一页
                </button>
                {page + 1} / {pages}
                <button
                  disabled={page === pages - 1}
                  onClick={() => choose(items[(page + 1) * pageSize].id)}
                >
                  下一页
                </button>
              </div>
            )}
          </div>
          <div className="wb-detail" key={active.id}>
            <div className="between">
              <h3>
                {active.sheet} · {active.address}
              </h3>
              <small>指纹 {active.id}</small>
            </div>
            <code>{active.formula || "无可读取的公式文本"}</code>
            <p>
              <b>{active.title}</b>　{active.reason}
            </p>
            {active.related && <p>相关位置　{active.related}</p>}
            <p>建议复核　{active.step}</p>
            <fieldset disabled={busy}>
              <div className="wb-edit">
                <select
                  aria-label="人工复核状态"
                  value={note?.status || ""}
                  onChange={(e) =>
                    update(
                      e.target.value
                        ? {
                            owner: note?.owner || "",
                            note: note?.note || "",
                            status: e.target.value,
                          }
                        : undefined,
                    )
                  }
                >
                  <option value="">
                    待复核{note ? "（清除该条记录）" : ""}
                  </option>
                  {["需补证", "已解释", "确认差异", "已复核"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
                {note && (
                  <input
                    value={note.owner}
                    aria-label="跟进人"
                    maxLength={40}
                    placeholder="跟进人或岗位（选填）"
                    onChange={(e) => update({ ...note, owner: e.target.value })}
                  />
                )}
              </div>
              {note ? (
                <textarea
                  value={note.note}
                  aria-label="复核依据"
                  placeholder="填写依据及待办，勿录入敏感信息"
                  maxLength={300}
                  rows={2}
                  onChange={(e) => update({ ...note, note: e.target.value })}
                />
              ) : (
                <small>
                  选择状态后填写复核依据。记录仅保留在本次窗口，关闭前请导出。
                </small>
              )}
            </fieldset>
          </div>
        </div>
      ) : (
        <div className="wb-empty" role="status">
          <strong>
            {report.items.length
              ? "没有符合筛选条件的线索"
              : total
                ? "本次静态检查未命中线索"
                : "未发现单元格公式"}
          </strong>
          <p>
            {report.items.length
              ? "可切换工作表、线索类型或清空检索词。"
              : "仍需核实来源、汇总口径和总体完整性。"}
          </p>
        </div>
      )}
      <div className="wb-bottom">
        <small>
          {report.links && "检测到外部数据部件，未读取。"}
          {report.boundary}
        </small>
        <div className="between">
          {error ? (
            <span role="alert">{error}</span>
          ) : incomplete ? (
            <button
              onClick={() => {
                setKind("");
                setQuery("");
                setSheet("");
                choose(incomplete);
              }}
            >
              请补全复核依据 · 定位
            </button>
          ) : (
            <span role="status">
              {done
                ? "已生成底稿，请核对下载文件"
                : "已记录 " +
                  Object.keys(notes).length +
                  " / " +
                  report.items.length +
                  " · 导出包含全部线索"}
            </span>
          )}
          <button
            className="primary"
            disabled={busy || !!incomplete}
            onClick={download}
          >
            <Download size={16} />
            {busy ? "生成中…" : "导出核查底稿"}
          </button>
        </div>
      </div>
    </>
  );
}

function Check({ file, close }: { file: File; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [report, load] = useState<Report>();
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [changed, dirty] = useState(false);
  const task = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => {
      task.current?.abort();
      el.close();
    };
  }, []);
  const dismiss = () => {
    if (
      !changed ||
      window.confirm("尚有未导出的复核记录，关闭会丢失这些记录。确认关闭？")
    )
      close();
  };
  async function check() {
    const controller = new AbortController();
    task.current = controller;
    wait(true);
    fail("");
    try {
      const res = await send(file, undefined, undefined, controller.signal);
      load(await res.json());
    } catch (e) {
      if (!controller.signal.aborted)
        fail(e instanceof Error ? e.message : "文件核查失败");
    } finally {
      wait(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className={"wb-dialog" + (report ? " wb-report" : "")}
      aria-label="原表公式核查"
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
    >
      <div className="between">
        <h2>原表公式核查</h2>
        <button aria-label="关闭原表公式核查" onClick={dismiss}>
          <X size={18} />
        </button>
      </div>
      {report ? (
        <Review report={report} file={file} dirty={dirty} />
      ) : (
        <>
          <div className="wb-source">
            <FileSpreadsheet size={19} />
            <strong>{file.name}</strong>
          </div>
          <p>
            检查所有普通工作表的失效引用、汇总漏项和重复加总。只给出可核实的线索，不运行公式、宏或外部连接。
          </p>
          <p>
            点击核查后将原表提交给当前审迹服务，服务不保存原件，也不调用模型。后续导入业务数据仍需另备已核准的值表。
          </p>
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy} onClick={check}>
            {busy ? "正在检查原表…" : "开始检查原表"}
          </button>
        </>
      )}
    </dialog>
  );
}

export function WorkbookCheck({ file, title }: { file: File; title: string }) {
  const [open, show] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={"核查原表公式 · " + title}
        aria-haspopup="dialog"
        className="wb-open"
        onClick={() => show(true)}
      >
        <FileSpreadsheet size={15} />
        核查原表公式
      </button>
      {open &&
        createPortal(
          <Check file={file} close={() => show(false)} />,
          document.body,
        )}
    </>
  );
}
