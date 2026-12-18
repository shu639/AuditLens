import "./start.css";
import { useState, type ReactNode } from "react";
import {
  ArchiveRestore,
  ArrowRight,
  ArrowUpFromLine,
  CheckCircle2,
  ChevronRight,
  Download,
  FileText,
  Sheet,
  ShieldCheck,
  X,
  ChartSpline,
  Zap,
  Activity,
  Cpu,
  Armchair,
  Microscope,
  FileSearch,
  ClipboardCheck,
  ScanLine,
  FileOutput,
} from "lucide-react";
import { Landscape } from "./Landscape";

type Picker = (file?: File) => void;

function Drop({
  title,
  pdf = false,
  carbon,
  file,
  change,
}: {
  title: string;
  pdf?: boolean;
  carbon: boolean;
  file?: File;
  change: Picker;
}) {
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const max = carbon && pdf ? 50 : 20;
  const ext = pdf ? "pdf" : "xlsx";
  const Icon = pdf ? FileText : Sheet;
  const description = pdf
    ? "文本型 PDF · 最多 " + (carbon ? 300 : 100) + " 页"
    : carbon
      ? "月度明细 XLSX"
      : "XLSX · 最多 5,000 行";
  function select(files: FileList | null) {
    if (!files?.length) return;
    const next = files[0];
    if (
      files.length !== 1 ||
      !next.name.toLowerCase().endsWith("." + ext) ||
      next.size > max * 1024 * 1024 ||
      !next.size
    ) {
      setError(
        "请选择 1 个 " + max + " MB 以内的 " + ext.toUpperCase() + " 文件",
      );
      return;
    }
    setError("");
    change(next);
  }
  return (
    <div className="slot">
      <label
        className={"drop" + (over ? " over" : "") + (file ? " filled" : "")}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          select(e.dataTransfer.files);
        }}
      >
        <input
          type="file"
          className="file-picker"
          aria-label={title}
          accept={"." + ext}
          onChange={(e) => {
            select(e.target.files);
            e.target.value = "";
          }}
        />
        <span className={"file-icon " + ext}>
          {file ? <CheckCircle2 /> : <Icon />}
        </span>
        <div>
          <strong title={file?.name}>{file?.name || title}</strong>
          {carbon && !pdf && !file && <em>选填</em>}
        </div>
        <small>
          {file
            ? title + " · " + Math.ceil(file.size / 1024) + " KB"
            : description + " / " + max + " MB"}
        </small>
        <span className="pick">
          <ArrowUpFromLine size={16} />
          {over ? "松开上传" : file ? "更换文件" : "选择文件"}
        </span>
        {error && <small role="alert">{error}</small>}
      </label>
      {file && (
        <button
          className="remove"
          aria-label={"移除" + title}
          onClick={() => {
            change();
            setError("");
          }}
        >
          <X size={17} />
        </button>
      )}
    </div>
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
}: {
  pdf?: File;
  sheet?: File;
  setPdf: Picker;
  setSheet: Picker;
  template: string;
  restore?: () => void;
  start: () => void;
  samples: readonly (readonly [string, string])[];
  demo: (i: number) => void;
  children?: ReactNode;
}) {
  const carbon = !!restore;
  const icons = carbon
    ? [ChartSpline, Zap, Activity]
    : [Cpu, Armchair, Microscope];
  const steps = carbon
    ? ["提取报告指标", "确认审计计划", "核查风险与证据", "导出底稿与复核"]
    : ["提取合同条款", "确认付款依据", "核对付款明细", "复核并导出底稿"];
  return (
    <main className="home">
      <section className="hero">
        <Landscape carbon={carbon} />
        <div>
          <div className="eyebrow">
            {carbon ? "CARBON AUDIT" : "PAYMENT AUDIT"}
          </div>
          <h1>{carbon ? "碳排放报告智能审计" : "合同付款核查"}</h1>
          <p>
            {carbon
              ? "从绿色声明到排放数据，让每一项审计发现都有证据可循。"
              : "对照合同条款与付款明细，核实付款条件、金额及收款方。"}
          </p>
        </div>
      </section>
      {children}
      <div className="start-grid">
        <section className="card upload">
          <div className="between">
            <h2>上传核查资料</h2>
            <a href={template}>
              <Download size={16} />
              {carbon ? "下载台账模板" : "下载付款明细模板"}
            </a>
          </div>
          <div className="drops">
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
            />
          </div>
          <div className="between submit">
            {restore ? (
              <button className="outline" onClick={restore}>
                <ArchiveRestore size={17} />
                导入复核包
              </button>
            ) : (
              <small>合同与付款明细均为必填</small>
            )}
            <div className="actions">
              {(pdf || sheet) && (
                <button
                  onClick={() => {
                    setPdf();
                    setSheet();
                  }}
                >
                  清空文件
                </button>
              )}
              <button className="primary" onClick={start}>
                {carbon ? "开始智能审计" : "开始核查"}
                <ArrowRight size={17} />
              </button>
            </div>
          </div>
        </section>
        <section className="card samples">
          <div className="between">
            <h2>体验示例</h2>
            <small>内置模拟资料</small>
          </div>
          {samples.map(([name, description], i) => {
            const Icon = icons[i];
            return (
              <button className="sample" key={name} onClick={() => demo(i)}>
                <span>
                  <Icon size={22} />
                </span>
                <div>
                  <strong>{name}</strong>
                  <small>{description}</small>
                </div>
                <ChevronRight size={18} />
              </button>
            );
          })}
        </section>
      </div>
      <ol className="process card" aria-label="核查流程">
        {[ScanLine, ClipboardCheck, FileSearch, FileOutput].map((Icon, i) => (
          <li key={i}>
            <Icon />
            <div>
              <small>STEP 0{i + 1}</small>
              {steps[i]}
            </div>
            {i < 3 && <ChevronRight size={16} />}
          </li>
        ))}
      </ol>
      <footer>
        <ShieldCheck size={16} />
        资料在本站服务器解析，2
        小时后自动清理。仅在您确认后向云端模型发送选定的脱敏片段。
      </footer>
    </main>
  );
}
