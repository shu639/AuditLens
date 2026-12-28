import { useEffect, useState } from "react";
import { readCase } from "./Statements";

type Rule = { code: string; name: string; weight: number; terms: string[] };
export function RuleEditor({
  c,
  apply,
}: {
  c: any;
  apply: (rules: Rule[]) => Promise<void>;
}) {
  const [config, set] = useState<{ defaults: Rule[]; rules: Rule[] }>();
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    readCase(c, "rules", ctrl.signal)
      .then((v) => {
        if (v.version !== c.version || v.ruleVersion !== c.ruleVersion)
          throw Error("版本已变更，请刷新");
        set(v);
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) fail(e.message);
      });
    return () => ctrl.abort();
  }, [c]);
  function change(i: number, patch: Partial<Rule>) {
    if (config)
      set({
        ...config,
        rules: config.rules.map((r, j) => (i === j ? { ...r, ...patch } : r)),
      });
  }
  return (
    <details>
      <summary>会话识别规则 · {c.ruleVersion}</summary>
      <p>
        仅影响当前会话。权重
        0–30，每行一个词项。应用后重算，原判断保留在底稿中，新版本需重新复核。
      </p>
      {error && <p role="alert">{error}</p>}
      {config && (
        <fieldset disabled={busy}>
          {config.rules.map((r, i) => (
            <details key={r.code}>
              <summary>
                {r.code} · {r.name}
              </summary>
              <label>
                权重
                <input
                  aria-label={r.code + " 权重"}
                  type="number"
                  min="0"
                  max="30"
                  value={Number.isNaN(r.weight) ? "" : r.weight}
                  onChange={(e) =>
                    change(i, { weight: e.target.valueAsNumber })
                  }
                />
              </label>
              <label>
                识别词
                <textarea
                  rows={4}
                  value={r.terms.join("\n")}
                  onChange={(e) =>
                    change(i, { terms: e.target.value.split("\n") })
                  }
                />
              </label>
            </details>
          ))}
          <div className="actions">
            <button onClick={() => set({ ...config, rules: config.defaults })}>
              恢复默认
            </button>
            <button
              onClick={() => {
                const a = document.createElement("a");
                a.download =
                  (c.practice ? "模拟练习_" : "") + "AuditLens-rules.json";
                a.href = URL.createObjectURL(
                  new Blob([JSON.stringify(config.rules, null, 2)], {
                    type: "application/json",
                  }),
                );
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 1000);
              }}
            >
              导出规则
            </button>
            <label hidden={!!c.practice}>
              导入规则
              <input
                type="file"
                disabled={!!c.practice}
                accept=".json"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  try {
                    if (file.size > 200000) throw Error();
                    const data = JSON.parse(await file.text());
                    if (
                      !Array.isArray(data) ||
                      data.length !== config.defaults.length
                    )
                      throw Error();
                    const rules = config.defaults.map((r, i) => {
                      const x = data[i];
                      if (
                        x.code !== r.code ||
                        !Number.isInteger(x.weight) ||
                        !Array.isArray(x.terms) ||
                        x.terms.some((t: any) => typeof t !== "string")
                      )
                        throw Error();
                      return { ...r, weight: x.weight, terms: x.terms };
                    });
                    set({ ...config, rules });
                    fail("");
                  } catch {
                    fail("请导入完整的九类规则 JSON 文件（最多 200 KB）");
                  }
                }}
              />
            </label>
            <button
              className="primary"
              onClick={async () => {
                wait(true);
                fail("");
                try {
                  await apply(
                    config.rules.map((r) => ({
                      ...r,
                      terms: r.terms.filter((t) => t.trim()),
                    })),
                  );
                } catch (e: any) {
                  fail(e.message);
                } finally {
                  wait(false);
                }
              }}
            >
              应用并重算
            </button>
          </div>
        </fieldset>
      )}
    </details>
  );
}
