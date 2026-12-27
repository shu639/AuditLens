"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";

const Carbon = dynamic(() => import("../features/carbon/Workspace"));
const Reconcile = dynamic(() => import("../features/reconcile/Workspace"));
const Journal = dynamic(() => import("../features/journal/Workspace"));
const Payment = dynamic(() => import("../features/payment/Workspace"));

export default function Workspace() {
  const params = useSearchParams();
  if (params.has("reconcile")) return <Reconcile />;
  if (params.has("journal")) return <Journal />;
  return params.has("payment") ? <Payment /> : <Carbon />;
}
