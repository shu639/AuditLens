import { Launcher, StartExercise } from "./practice/Launcher";
import { usePractice } from "./practice/context";
import "./start.css";
import { WorkbookCheck } from "./workbook/WorkbookCheck";
import { Shelf } from "./shelf/Shelf";
import { shelfDigest } from "./shelf/store";
import { useId, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  ChevronRight,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  History,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { fileProblem, useFileDrag, useProtectEntry } from "./upload/files";
import { uploadLicenses } from "./upload/license";

type Picker = (file?: File) => void;
type Samples = readonly (readonly [string, string])[];

// Native picker with hint, error and polite status adapted from GOV.UK
// Frontend's file-upload component (MIT). See upload/license.ts.
export function Drop({
  title,
  pdf = false,
  carbon = false,
  file,
  change,
  onProblem,
}: {
  title: string;
  pdf?: boolean;
  carbon?: boolean;
  file?: File;
  change: Picker;
  onProblem?: (blocked: boolean) => void;
}) {
  const id = useId();
  const digest = file && shelfDigest(file);
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const max = carbon && pdf ? 50 : 20;
  const ext = pdf ? "pdf" : "xlsx";
  const optional = carbon && !pdf;
  const required = optional ? "选填" : "必填";
  const description =
    (pdf
      ? "文本 PDF · 最多 " + (carbon ? 300 : 100) + " 页"
      : carbon
        ? "XLSX · 最多 360 个月"
        : "XLSX · 最多 5,000 行") +
    " · " +
    max +
    " MB";
  function update(next?: File, problem = "") {
    setError(problem);
    onProblem?.(!!problem);
    change(next);
  }
  function select(files: FileList) {
    if (!files.length) return;
    const problem = fileProblem(files, ext, max);
    update(problem ? undefined : files[0], problem);
  }
  const { over, handlers } = useFileDrag(select);
  function remove() {
    update();
    input.current?.focus({ preventScroll: true });
  }
  const Icon = file ? FileCheck2 : pdf ? FileText : FileSpreadsheet;
  return (
    <div className="slot">
      <label
        className={
          "drop" +
          (over ? " over" : "") +
          (file ? " filled" : "") +
          (error ? " rejected" : "")
        }
        title={digest ? file?.name + " · SHA-256 " + digest : file?.name}
        {...handlers}
      >
        <input
          type="file"
          ref={input}
          className="file-picker"
          aria-label={title}
          aria-required={!optional}
          aria-invalid={!!error}
          aria-describedby={[id, file && id + "-name", error && id + "-error"]
            .filter(Boolean)
            .join(" ")}
          accept={"." + ext}
          onChange={(e) => {
            if (e.target.files) select(e.target.files);
            e.target.value = "";
          }}
        />
        <span className="file-state">
          {file ? (
            <>
              <Check size={14} />
              已选
            </>
          ) : (
            required
          )}
        </span>
        <Icon className="file-icon" aria-hidden size={30} strokeWidth={1.55} />
        <span className="file-name" aria-live="polite" aria-atomic="true">
          <span className="sr-only">{file ? title + "已选" : "未选择"}</span>
          <strong id={id + "-name"} dir="auto">
            {file?.name || title}
          </strong>
        </span>
        <small id={id}>
          {file
            ? title + " · " + Math.ceil(file.size / 1024) + " KB"
            : description}
          {file && <span className="sr-only">，更换限制 {description}</span>}
          {file && !digest && <span className="slot-digest">从本机选择</span>}
          {digest && (
            <span className="slot-digest">
              取自暂存 · SHA-256 {digest.slice(0, 16)}…
              <span className="sr-only">{digest.slice(16)}</span>
            </span>
          )}
        </small>
        {error && (
          <small id={id + "-error"} role="alert">
            <span className="sr-only">{title}已清空。</span>
            {error}
          </small>
        )}
        <span className="pick">
          {file ? <FolderOpen size={15} /> : <Upload size={15} />}
          {over ? "松开选择文件" : file ? "更换文件" : "选择或拖入文件"}
        </span>
      </label>
      <div className="source-actions">
        <Shelf
          target={{
            title,
            ext,
            max,
            current: file,
            select: (picked) => update(picked),
          }}
        />
        {file && !pdf && <WorkbookCheck file={file} title={title} />}
        {optional && error && (
          <button className="skip-file" onClick={remove}>
            不使用台账
          </button>
        )}
      </div>
      {file && (
        <button className="remove" aria-label={"移除" + title} onClick={remove}>
          <X size={17} />
        </button>
      )}
    </div>
  );
}

export function Entry({
  title,
  summary,
  actions,
  templates,
  children,
  samples,
  demo,
  busy,
  footer,
}: {
  title: string;
  summary: string;
  actions?: ReactNode;
  templates: ReactNode;
  children: ReactNode;
  samples?: Samples;
  demo: (index: number) => void;
  busy?: boolean;
  footer: string;
}) {
  useProtectEntry();
  const practice = usePractice();
  if (practice)
    return (
      <StartExercise
        ready={!!samples?.[practice.task.index]}
        run={demo}
        busy={busy}
      />
    );
  return (
    <main className="home">
      <div className="intro between">
        <div>
          <h1>{title}</h1>
          <p>{summary}</p>
        </div>
        {actions && <div className="entry-actions">{actions}</div>}
      </div>
      <Launcher />
      <div className="start-grid">
        <section className="card upload" aria-label="导入资料">
          <div className="between entry-head">
            <h2>导入资料</h2>
            <div className="templates">{templates}</div>
          </div>
          {children}
        </section>
        <section className="card samples" aria-label="模拟案例">
          <div className="between entry-head">
            <h2>模拟案例</h2>
            <small>无需上传资料</small>
          </div>
          {samples?.map(([name, description], i) => (
            <button
              className="sample"
              key={name}
              disabled={busy}
              onClick={() => demo(i)}
            >
              <span className="sample-number" aria-hidden>
                {String(i + 1).padStart(2, "0")}
              </span>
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
        <ShieldCheck aria-hidden size={17} />
        <span>{footer}</span>
        <details className="entry-license">
          <summary>开源许可</summary>
          <pre>{uploadLicenses}</pre>
        </details>
      </footer>
    </main>
  );
}

export function StartPage({
  pdf,
  sheet,
  setPdf,
  setSheet,
  template,
  restore,
  start,
  samples,
  demo,
  children,
  busy,
}: {
  pdf?: File;
  sheet?: File;
  setPdf: Picker;
  setSheet: Picker;
  template: string;
  restore?: () => void;
  start: () => void;
  samples: Samples;
  demo: (i: number) => void;
  children?: ReactNode;
  busy?: boolean;
}) {
  const carbon = !!restore;
  const [sheetError, block] = useState(false);
  const [reset, resetAll] = useState(0);
  const slots = useRef<HTMLDivElement>(null);
  const ready = !!pdf && !sheetError && (carbon || !!sheet);
  const status =
    carbon && sheetError
      ? "请重选台账或点击「不使用台账」"
      : !pdf
        ? carbon
          ? "还需选择报告"
          : sheet
            ? "还需选择合同"
            : "合同和付款明细均为必填"
        : !sheet
          ? carbon
            ? "仅核查报告，暂不复算台账"
            : "还需选择付款明细"
          : "已选择两份资料";
  function clear() {
    setPdf();
    setSheet();
    block(false);
    resetAll((n) => n + 1);
    requestAnimationFrame(() => slots.current?.querySelector("input")?.focus());
  }
  return (
    <Entry
      title={carbon ? "碳排放报告智能审计" : "合同付款核查"}
      summary={
        carbon
          ? "定位报告披露与原文证据。添加月度台账后，可逐月复算排放量，核对能耗与产量。"
          : "对照采购合同与人民币付款明细，核对付款条件、金额及收款方。"
      }
      actions={
        restore && (
          <>
            {children}
            <button className="outline" onClick={restore}>
              <History size={16} />
              导入复核包
            </button>
          </>
        )
      }
      templates={
        <a href={template}>
          <Download size={16} />
          {carbon ? "下载台账模板" : "下载付款明细模板"}
        </a>
      }
      samples={samples}
      demo={demo}
      busy={busy}
      footer="原件提交至本站处理，会话保留 2 小时。暂存副本仅存本机，24 小时后失效。调用云端模型前需单独确认。"
    >
      <div className="drops" key={reset} ref={slots}>
        <Drop
          pdf
          carbon={carbon}
          title={carbon ? "ESG / 碳排放报告" : "采购合同"}
          file={pdf}
          change={setPdf}
        />
        <Drop
          carbon={carbon}
          title={carbon ? "能耗与产量台账" : "付款明细"}
          file={sheet}
          change={setSheet}
          onProblem={block}
        />
      </div>
      <div className="between submit">
        <small role="status">{status}</small>
        <div className="actions">
          {(pdf || sheet || sheetError) && (
            <button onClick={clear}>清空文件</button>
          )}
          <button className="primary" onClick={start} disabled={!ready || busy}>
            {carbon ? "开始智能审计" : "开始核查"}
            <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </Entry>
  );
}
