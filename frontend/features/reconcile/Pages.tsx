import { ChevronLeft, ChevronRight } from "lucide-react";
export function Pages({
  index,
  count,
  go,
}: {
  index: number;
  count: number;
  go: (index: number) => void;
}) {
  return count > 1 ? (
    <div className="rc-pages">
      <button
        aria-label="上一页"
        disabled={index === 0}
        onClick={() => go(index - 1)}
      >
        <ChevronLeft size={16} />
      </button>
      {index + 1} / {count}
      <button
        aria-label="下一页"
        disabled={index >= count - 1}
        onClick={() => go(index + 1)}
      >
        <ChevronRight size={16} />
      </button>
    </div>
  ) : null;
}
