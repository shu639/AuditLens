// The application allows 100 API calls per client per calendar minute.
// Use a rolling minute, plus a second for local transport and timer rounding.
// No dependence on the server's clock and no replay of state-changing requests.
const limit = 100;
const windowMs = 61_000;

// Allow for small differences in browser requests on each visit.
export const suites = [
  ["entry", 30],
  ["carbon", 32],
  ["payment", 36],
  ["statements", 32],
  ["journal", 22],
  ["reconcile", 44],
  ["assistant", 20],
  ["shelf", 46],
  ["pdf", 32],
  ["months", 29],
  ["scopes", 18],
  ["workbook", 30],
  ["carbon-review", 36],
  ["journal-review", 18],
  ["practice", 53],
  ["factors", 32],
  ["trial", 20],
  ["meter", 16],
];

export class ApiTraffic {
  #times = [];
  constructor(origin) {
    this.prefix = origin + "/api/";
  }

  get count() {
    return this.#times.length;
  }

  record(url, now = performance.now()) {
    if (url.startsWith(this.prefix)) this.#times.push(now);
  }

  limited(response) {
    return response.status() === 429 && response.url().startsWith(this.prefix);
  }

  delay(reserve, now = performance.now()) {
    if (!Number.isInteger(reserve) || reserve < 1 || reserve > limit)
      throw new RangeError("单组 API 请求预算应在 1 至 100 之间");
    // Wait until at most (limit - reserve) of our previous calls remain.
    const index = this.count + reserve - limit - 1;
    if (index < 0) return 0;
    return Math.max(0, Math.ceil(this.#times[index] + windowMs - now));
  }
}
