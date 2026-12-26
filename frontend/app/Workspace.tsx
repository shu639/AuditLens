"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";

const Carbon = dynamic(() => import("../features/carbon/Workspace"));
const Journal = dynamic(() => import("../features/journal/Workspace"));
const Payment = dynamic(() => import("../features/payment/Workspace"));

export default function Workspace() {
  const params = useSearchParams();
  if (params.has("journal")) return <Journal />;
  return params.has("payment") ? <Payment /> : <Carbon />;
}
