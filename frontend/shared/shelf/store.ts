// IndexedDB is scoped to this browser profile and origin. No server fallback.
export const MB = 1024 * 1024;
export const limit = 200 * MB;
const lifetime = 24 * 60 * 60 * 1000;
const stale = "该暂存件已过期或已删除，请重新选择。";

export type Entry = {
  id: string;
  name: string;
  size: number;
  modified: number;
  expires: number;
  digest: string;
};

class ShelfError extends Error {}

export function message(error: unknown) {
  if (error instanceof ShelfError) return error.message;
  if (error instanceof DOMException && error.name === "QuotaExceededError")
    return "当前浏览器剩余空间不足。请释放空间后重试，或直接选择电脑文件。";
  return "浏览器未能完成暂存操作，请检查站点存储权限和可用空间。仍可直接选择电脑文件。";
}

function openStore() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (!window.isSecureContext || !window.crypto?.subtle)
      throw new ShelfError(
        "暂存仅在本机或 HTTPS 地址可用。仍可直接选择电脑文件。",
      );
    const request = window.indexedDB.open("auditlens-shelf", 1);
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(new ShelfError("请先关闭其他旧版审迹页面，再重新打开暂存。"));
    };
    request.onupgradeneeded = () => {
      request.result.createObjectStore("entries", { keyPath: "id" });
      request.result.createObjectStore("contents");
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) return db.close();
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

// Keep deduplication, quota checks, expiry and changes to both stores atomic
// across tabs. Never read the blobs when listing files, or await a digest inside
// an active transaction. Resolve only after commit, including on quota errors.
async function access<T>(
  run: (
    rows: Entry[],
    meta: IDBObjectStore,
    data: IDBObjectStore,
    done: (result: T) => void,
  ) => void,
) {
  const db = await openStore();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(["entries", "contents"], "readwrite");
      let result: T;
      let failure: unknown;
      tx.onabort = () => reject(failure ?? tx.error);
      tx.oncomplete = () => resolve(result);
      const meta = tx.objectStore("entries");
      const data = tx.objectStore("contents");
      const list = meta.getAll();
      list.onsuccess = () => {
        try {
          const now = Date.now();
          const active = (list.result as Entry[]).filter((row) => {
            if (row.expires > now) return true;
            meta.delete(row.id);
            data.delete(row.id);
            return false;
          });
          run(active, meta, data, (value) => {
            result = value;
          });
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
    });
  } finally {
    db.close();
  }
}

export function files() {
  return access<Entry[]>((rows, _, __, done) =>
    done(rows.sort((a, b) => b.expires - a.expires)),
  );
}

export function total(rows: Entry[]) {
  return rows.reduce((sum, row) => sum + row.size, 0);
}

function validate(file: Pick<Entry, "name" | "size">) {
  if (
    !/\.(pdf|xlsx)$/i.test(file.name) ||
    /[\\/\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(file.name)
  )
    throw new ShelfError("请选用名称有效的 PDF 或 XLSX 文件。");
  const max = /\.pdf$/i.test(file.name) ? 50 : 20;
  if (!file.size || file.size > max * MB)
    throw new ShelfError("不能暂存空文件。PDF 上限 50 MB，XLSX 上限 20 MB。");
}

async function sha256(bytes: ArrayBuffer) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}

export async function save(file: File) {
  validate(file);
  const bytes = await file.arrayBuffer();
  const digest = await sha256(bytes);
  const id = crypto.randomUUID();
  return access<"saved" | "duplicate">((rows, meta, data, done) => {
    if (rows.some((row) => row.name === file.name && row.digest === digest))
      return done("duplicate");
    if (rows.length >= 100 || total(rows) + bytes.byteLength > limit)
      throw new ShelfError(
        "暂存区最多 100 件、合计 200 MB。请先删除部分暂存件。",
      );
    const entry: Entry = {
      id,
      name: file.name,
      modified: file.lastModified,
      size: bytes.byteLength,
      digest,
      expires: Date.now() + lifetime,
    };
    meta.add(entry);
    data.add(new Blob([bytes]), id);
    done("saved");
  });
}

// Tie the verified digest to this File object only. Equal names, sizes and
// modification dates do not imply equal content. A WeakMap retains no copy.
const verified = new WeakMap<File, string>();
export function shelfDigest(file: File) {
  return verified.get(file);
}

export async function retrieve(entry: Entry) {
  validate(entry);
  const saved = await access<Blob | undefined>((rows, _, data, done) => {
    if (!rows.some((row) => row.id === entry.id && row.digest === entry.digest))
      return done(undefined);
    const read = data.get(entry.id);
    read.onsuccess = () => done(read.result);
  });
  if (saved === undefined) throw new ShelfError(stale);
  if (
    saved.size !== entry.size ||
    (await sha256(await saved.arrayBuffer())) !== entry.digest
  )
    throw new ShelfError(
      "原件摘要不符，已停止取用。请删除该暂存件并重新添加原件。",
    );
  // A second tab can delete the entry during the hash check.
  if (
    !(await files()).some((row) => row.id === entry.id) ||
    entry.expires <= Date.now()
  )
    throw new ShelfError(stale);
  const file = new File([saved], entry.name, {
    type: /\.pdf$/i.test(entry.name)
      ? "application/pdf"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    lastModified: entry.modified,
  });
  verified.set(file, entry.digest);
  return file;
}

// Only remove the exact IDs the user saw and confirmed, even after a second
// tab adds a new file or re-saves one with the same name and digest.
export function discard(selected: Entry[]) {
  return access<number>((rows, meta, data, done) => {
    const ids = new Set(selected.map((row) => row.id));
    const deleting = rows.filter((row) => ids.has(row.id));
    for (const row of deleting) {
      meta.delete(row.id);
      data.delete(row.id);
    }
    done(deleting.length);
  });
}
