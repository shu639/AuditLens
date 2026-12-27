import { allowed, isAction, type Action, type RequestContext } from "./plans";

export type Source = { model: string; tokens?: number; shared?: string[] };
export async function remote(context: RequestContext, signal: AbortSignal) {
  const response = await fetch("/api/assistant/propose", {
    signal,
    method: "POST",
    cache: "no-store",
    redirect: "error",
    headers: { "Content-Type": "application/json", "X-Audit": "1" },
    body: JSON.stringify({
      consent: true,
      request_id: crypto.randomUUID().replaceAll("-", ""),
      context,
    }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(
      typeof data?.detail === "string"
        ? data.detail
        : "暂时无法获取建议，请使用本机模式。",
    );
  if (
    !isAction(data?.action) ||
    !allowed(context.workspace, data.action) ||
    data?.model !== "deepseek-flash" ||
    JSON.stringify(data?.refs) !== JSON.stringify(context.refs)
  ) {
    throw new Error("建议和本次来源不一致，已丢弃。");
  }
  const source: Source = { model: data.model, shared: context.refs };
  if (Number.isSafeInteger(data.tokens) && data.tokens >= 0)
    source.tokens = data.tokens;
  return { action: data.action as Action, source };
}
