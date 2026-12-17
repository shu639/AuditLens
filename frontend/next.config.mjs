import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";

export default function config(phase) {
  const common = { devIndicators: false, images: { unoptimized: true } };
  if (phase === PHASE_DEVELOPMENT_SERVER) {
    const api = process.env.AUDIT_API_ORIGIN || "http://127.0.0.1:8732";
    return {
      ...common,
      async rewrites() {
        return [{ source: "/api/:path*", destination: api + "/api/:path*" }];
      },
    };
  }
  return { ...common, output: "export" };
}
