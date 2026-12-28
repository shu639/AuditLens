// Adapted from react-dropzone 14.3.8 (MIT), src/utils/index.js and
// src/index.js. See license.ts and docs/research/desktop-entry.md.
import { useEffect, useRef, useState, type DragEvent } from "react";
import { MB } from "../shelf/store";

export function fileProblem(files: FileList, ext: "xlsx" | "pdf", max: number) {
  const format = ext.toUpperCase() + "（≤ " + max + " MB）";
  if (files.length !== 1) return "一次只能选一份，请重选 " + format;
  const file = files[0];
  if (!file.name.toLowerCase().endsWith("." + ext))
    return "格式不符，请重选 " + format;
  if (file.size > max * MB) return "超过 " + max + " MB，请缩小后重选";
  if (file.size < 1) return "空文件，请重选有内容的 " + format;
  return "";
}

function containsFiles(transfer: DataTransfer | null) {
  return transfer?.types.some(
    (type) => type === "Files" || type === "application/x-moz-file",
  );
}

// A drop outside the picker must not navigate away from an open audit.
export function useProtectEntry() {
  useEffect(() => {
    function protect(event: globalThis.DragEvent) {
      if (containsFiles(event.dataTransfer)) event.preventDefault();
    }
    document.addEventListener("dragover", protect);
    document.addEventListener("drop", protect);
    return () => {
      document.removeEventListener("dragover", protect);
      document.removeEventListener("drop", protect);
    };
  }, []);
}

type Drag = DragEvent<HTMLLabelElement>;
export function useFileDrag(select: (files: FileList) => void) {
  const [over, setOver] = useState(false);
  const targets = useRef<Node[]>([]);
  useEffect(() => {
    function reset() {
      targets.current = [];
      setOver(false);
    }
    document.addEventListener("drop", reset);
    document.addEventListener("dragend", reset);
    return () => {
      document.removeEventListener("drop", reset);
      document.removeEventListener("dragend", reset);
    };
  }, []);
  const handlers = {
    onDragEnter(event: Drag) {
      if (!containsFiles(event.dataTransfer)) return;
      event.preventDefault();
      targets.current.push(event.target as Node);
      setOver(true);
    },
    onDragOver(event: Drag) {
      if (!containsFiles(event.dataTransfer)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    },
    onDragLeave(event: Drag) {
      // Firefox can send duplicate enters. Remove one matching target only.
      const inside = targets.current.filter((target) =>
        event.currentTarget.contains(target),
      );
      const index = inside.indexOf(event.target as Node);
      if (index !== -1) inside.splice(index, 1);
      targets.current = inside;
      if (!inside.length) setOver(false);
    },
    onDrop(event: Drag) {
      event.preventDefault();
      if (containsFiles(event.dataTransfer)) select(event.dataTransfer.files);
    },
  };
  return { over, handlers };
}
