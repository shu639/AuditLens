import "./style.css";
export const metadata = {
  title: "审迹 AuditLens · 合同付款核查",
  description: "逐笔核对合同付款，定位证据，生成审计底稿。",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
