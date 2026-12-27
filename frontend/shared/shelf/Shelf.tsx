import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Archive, Download, FilePlus2, Trash2, X } from "lucide-react";
import {
  type Entry,
  MB,
  discard,
  files,
  limit,
  message,
  retrieve,
  save,
  total,
} from "./store";
import "./shelf.css";

type Target = {
  title: string;
  ext: "pdf" | "xlsx";
  max: number;
  current?: File;
  select: (file: File) => void;
};
type Pending =
  | { type: "add"; file: File }
  | { type: "discard"; rows: Entry[] }
  | { type: "replace"; row: Entry };

function size(bytes: number) {
  return bytes < MB
    ? Math.ceil(bytes / 1024) + " KB"
    : (bytes / MB).toFixed(1) + " MB";
}
function conflict(row: Entry, target: Target) {
  if (!row.name.toLowerCase().endsWith("." + target.ext))
    return "仅限 " + target.ext.toUpperCase();
  return row.size > target.max * MB ? "限 " + target.max + " MB" : "";
}
function download(file: File) {
  const url = URL.createObjectURL(
    new Blob([file], { type: "application/octet-stream" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function Library({ target, close }: { target?: Target; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [query, search] = useState("");
  const [rows, list] = useState<Entry[]>([]);
  const [pending, confirm] = useState<Pending>();
  const [notice, note] = useState("");
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [ready, loaded] = useState(false);
  const version = useRef(0);

  useLayoutEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    return () => panel.close();
  }, []);

  useEffect(() => {
    if (busy) return;
    const refresh = async () => {
      const generation = ++version.current;
      try {
        const result = await files();
        if (generation === version.current) {
          list(result);
          loaded(true);
        }
      } catch (e) {
        if (generation === version.current) {
          fail(message(e));
          loaded(false);
        }
      }
    };
    refresh();
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 60000);
    return () => {
      version.current++;
      window.removeEventListener("focus", refresh);
      window.clearInterval(timer);
    };
  }, [busy]);

  useLayoutEffect(() => {
    if (pending) cancel.current?.focus();
  }, [pending]);

  function propose(next?: Pending) {
    confirm(next);
    note("");
    fail("");
  }

  async function perform(job: () => Promise<void>) {
    version.current++;
    wait(true);
    propose();
    try {
      await job();
    } catch (error) {
      fail(message(error));
    } finally {
      wait(false);
    }
  }

  function useFile(row: Entry) {
    if (!target || conflict(row, target)) return;
    perform(async () => {
      const file = await retrieve(row);
      target.select(file);
      close();
    });
  }

  function commit(action: Pending) {
    if (action.type === "replace") return useFile(action.row);
    perform(async () => {
      if (action.type === "add") {
        const result = await save(action.file);
        search("");
        note(
          result === "saved"
            ? "已暂存，可在其他工作台取用。"
            : "同名、同内容的文件已暂存，保留原到期时间。",
        );
      } else {
        const count = await discard(action.rows);
        note(
          count
            ? "已移除 " + count + " 件暂存资料。"
            : "所选暂存件已过期或已被移除。",
        );
      }
    });
  }

  const needle = query.trim().toLowerCase();
  const visible = rows.filter(
    (row) =>
      row.name.toLowerCase().includes(needle) || row.digest.includes(needle),
  );
  const disable = busy || !ready || !!pending;
  return (
    <dialog
      className="shelf"
      ref={dialog}
      aria-label="资料暂存"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) pending ? propose() : close();
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="between">
        <h2>
          资料暂存{" "}
          <small>
            {ready &&
              rows.length + " 件 · " + size(total(rows)) + " / " + size(limit)}
          </small>
        </h2>
        <button disabled={busy} aria-label="关闭资料暂存" onClick={close}>
          <X size={20} />
        </button>
      </div>
      <p>
        仅存于这台电脑当前浏览器的同一站点，未加密。请勿在共享设备暂存敏感资料。
        <br />
        24
        小时后失效，下次访问暂存区时清理。清除站点数据会丢失副本，请保留原件。
      </p>
      <div className="shelf-toolbar">
        <input
          type="search"
          placeholder="搜索文件名或 SHA-256"
          aria-label="搜索暂存资料"
          value={query}
          disabled={!!pending}
          onChange={(e) => search(e.target.value)}
        />
        <input
          ref={input}
          hidden
          className="file-picker"
          aria-label="选择要暂存的电脑文件"
          type="file"
          accept=".pdf,.xlsx"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) propose({ type: "add", file });
            e.target.value = "";
          }}
        />
        <button
          className="outline"
          disabled={disable}
          onClick={() => input.current?.click()}
        >
          <FilePlus2 size={15} />
          从电脑添加
        </button>
        {target?.current && (
          <button
            className="outline"
            disabled={disable}
            onClick={() => propose({ type: "add", file: target.current! })}
          >
            暂存已选文件
          </button>
        )}
        <button
          className="shelf-clear"
          disabled={disable || !rows.length}
          onClick={() => propose({ type: "discard", rows })}
        >
          清空全部
        </button>
      </div>
      {pending ? (
        <div className="shelf-confirm" role="group" aria-label="确认操作">
          <div>
            {pending.type === "add" ? (
              <>
                在本机暂存 <bdi>{pending.file.name}</bdi>（
                {size(pending.file.size)}），保留 24 小时。
              </>
            ) : pending.type === "replace" ? (
              <>
                用 <bdi>{pending.row.name}</bdi>（
                {pending.row.digest.slice(0, 12)}）替换当前选择{" "}
                <bdi>{target?.current?.name}</bdi>？
              </>
            ) : pending.rows.length === 1 ? (
              <>
                移除 <bdi>{pending.rows[0].name}</bdi>（
                {pending.rows[0].digest.slice(0, 12)}）的暂存副本？
              </>
            ) : (
              <>清空全部 {pending.rows.length} 件暂存副本，包括未显示的文件？</>
            )}
          </div>
          <button ref={cancel} className="outline" onClick={() => propose()}>
            取消
          </button>
          <button className="primary" onClick={() => commit(pending)}>
            确认
            {pending.type === "add"
              ? "暂存"
              : pending.type === "discard"
                ? "移除"
                : "替换"}
          </button>
        </div>
      ) : error ? (
        <p className="shelf-error" role="alert">
          {error}
        </p>
      ) : (
        <div className="shelf-notice" role="status">
          {busy
            ? "正在核对本机副本…"
            : notice ||
              (target
                ? "取用到「" +
                  target.title +
                  "」 · " +
                  target.ext.toUpperCase() +
                  " ≤ " +
                  target.max +
                  " MB"
                : "可添加 PDF（≤ 50 MB）和 XLSX（≤ 20 MB）。在各上传框下取用。")}
        </div>
      )}
      <ul className="shelf-list" aria-label="暂存文件">
        {ready && !visible.length && (
          <li className="shelf-empty">
            {rows.length
              ? "未找到匹配的暂存资料"
              : "暂无资料。点击「从电脑添加」保存一份副本。"}
          </li>
        )}
        {visible.map((row) => {
          const blocked = target ? conflict(row, target) : "";
          return (
            <li key={row.id}>
              <div>
                <strong title={row.name}>
                  <bdi>{row.name}</bdi>
                </strong>
                <small>
                  {size(row.size)}　
                  {new Date(row.expires).toLocaleString("zh-CN", {
                    hour12: false,
                  })}{" "}
                  到期
                </small>
                <small title={"SHA-256 " + row.digest}>
                  SHA-256　{row.digest.slice(0, 16)}…
                </small>
              </div>
              {target && (
                <button
                  disabled={disable || !!blocked}
                  className="outline"
                  onClick={() =>
                    target.current
                      ? propose({ type: "replace", row })
                      : useFile(row)
                  }
                >
                  {blocked || "取用"}
                </button>
              )}
              <button
                aria-label={"下载副本 " + row.name}
                title="下载副本"
                disabled={disable}
                onClick={() =>
                  perform(async () => download(await retrieve(row)))
                }
              >
                <Download size={17} />
              </button>
              <button
                aria-label={"移除暂存 " + row.name}
                title="移除暂存"
                disabled={disable}
                onClick={() => propose({ type: "discard", rows: [row] })}
              >
                <Trash2 size={17} />
              </button>
            </li>
          );
        })}
      </ul>
      <small>
        暂存或取用不会上传文件。开始核查、恢复或导出时按相应工作台处理。移除暂存副本不影响电脑原件和已选资料，清理任务也不会删除暂存副本。
      </small>
    </dialog>
  );
}

export function Shelf({ target }: { target?: Target }) {
  const [open, show] = useState(false);
  return (
    <>
      <button
        type="button"
        className={target ? "shelf-link" : "shelf-nav"}
        aria-label={target ? "从暂存取用 · " + target.title : "资料暂存"}
        aria-haspopup="dialog"
        onClick={() => show(true)}
      >
        <Archive size={15} />
        {target ? (target.current ? "暂存或取用" : "从暂存取用") : "资料暂存"}
      </button>
      {open &&
        createPortal(
          <Library target={target} close={() => show(false)} />,
          document.body,
        )}
    </>
  );
}
