import { createContext, useContext } from "react";
import type { Exercise } from "./catalog";

export type Practice = {
  task: Exercise;
  exit: () => void;
  reload: () => void;
  markCase: (id: string) => void;
};
export const PracticeContext = createContext<Practice | null>(null);
export const LaunchContext = createContext<((task: Exercise) => void) | null>(
  null,
);
export function usePractice() {
  return useContext(PracticeContext);
}
export function scoped(url: string, simulated?: boolean) {
  return simulated ? url + (url.includes("?") ? "&" : "?") + "practice=1" : url;
}
