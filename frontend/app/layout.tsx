import "./style.css";
export const metadata = {
  title: "审迹 AuditLens · 碳排放报告智能审计",
  description: "核对环境声明和排放数据，追踪整改，生成审计底稿。",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
