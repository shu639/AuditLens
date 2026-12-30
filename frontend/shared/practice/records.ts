export function activeRecords<
  T extends { action: "撤销" | "确认"; target: number },
>(history: T[]) {
  const undoIds = new Set(
    history.filter((e) => e.action === "撤销").map((e) => e.target),
  );
  return history
    .map((e, i) => ({ ...e, id: i + 1 }))
    .filter((e) => e.action === "确认" && !undoIds.has(e.id));
}

export function saveCsv(name: string, csv: string) {
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
