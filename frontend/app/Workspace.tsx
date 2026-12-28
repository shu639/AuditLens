"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { PracticeHost } from "../shared/practice/Practice";

const desks = {
  carbon: dynamic(() => import("../features/carbon/Workspace")),
  reconcile: dynamic(() => import("../features/reconcile/Workspace")),
  journal: dynamic(() => import("../features/journal/Workspace")),
  payment: dynamic(() => import("../features/payment/Workspace")),
};

export default function Workspace() {
  const params = useSearchParams();
  const Project = params.has("reconcile")
    ? desks.reconcile
    : params.has("journal")
      ? desks.journal
      : params.has("payment")
        ? desks.payment
        : desks.carbon;
  return (
    <PracticeHost
      render={(task) => {
        const Exercise = desks[task.area];
        return <Exercise />;
      }}
    >
      <Project />
    </PracticeHost>
  );
}
