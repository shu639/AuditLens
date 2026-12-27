import "./style.css";
export const metadata = {
  title: "审迹 AuditLens · 审计工作台",
  description:
    "核对碳排放披露、合同付款、总账凭证和银行流水，追溯证据并生成审计底稿。",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
