import { useNavigate } from "react-router-dom";
import type { ReactNode } from "react";

type Props = {
  title: string;
  subtitle?: string;
  back?: boolean | (() => void);
  right?: ReactNode;
};

export function Header({ title, subtitle, back, right }: Props) {
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-ink-line bg-ink-bg/95 px-4 py-3 backdrop-blur">
      {back && (
        <button
          onClick={() =>
            typeof back === "function" ? back() : navigate(-1)
          }
          className="-ml-2 rounded-lg px-2 py-1 text-ink-mute hover:bg-ink-panel"
          aria-label="뒤로"
        >
          ←
        </button>
      )}
      <div className="flex-1 min-w-0">
        <div className="truncate text-sm font-semibold">{title}</div>
        {subtitle && (
          <div className="truncate text-xs text-ink-mute">{subtitle}</div>
        )}
      </div>
      {right && <div className="ml-auto">{right}</div>}
    </header>
  );
}
