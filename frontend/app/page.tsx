import { Suspense } from "react";
import Workspace from "./Workspace";

export default function Page() {
  return (
    <Suspense fallback={<p>正在打开审迹…</p>}>
      <Workspace />
    </Suspense>
  );
}
