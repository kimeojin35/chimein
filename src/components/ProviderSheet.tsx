import { providerOptions, setProvider, type Provider } from "../lib/llm";
import { useProvider } from "../lib/useProvider";

export function ProviderSheet({ onClose }: { onClose: () => void }) {
  const { pref, provider } = useProvider();

  const choose = (id: Provider | "auto") => {
    setProvider(id);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-end justify-center bg-black/50"
      onClick={onClose}
      role="dialog"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] rounded-t-2xl bg-ink-panel p-4"
      >
        <div className="mb-3 flex items-center">
          <h3 className="text-sm font-semibold">AI 모델 선택</h3>
          <button
            onClick={onClose}
            className="ml-auto text-ink-mute hover:text-ink-text"
            aria-label="닫기"
          >
            ✕
          </button>
        </div>

        <ul className="space-y-2">
          <Row
            id="auto"
            label="자동"
            sub="키 있는 쪽 사용 (Gemini 우선)"
            selected={pref === "auto"}
            available={true}
            onClick={() => choose("auto")}
            badge={
              pref === "auto" && provider !== "none" ? `→ ${provider}` : undefined
            }
          />
          {providerOptions.map((opt) => (
            <Row
              key={opt.id}
              id={opt.id}
              label={opt.label}
              sub={opt.model}
              selected={pref === opt.id}
              available={opt.hasKey}
              onClick={() => choose(opt.id)}
            />
          ))}
        </ul>

        <div className="mt-3 rounded-xl bg-ink-bg p-3 text-[11px] leading-relaxed text-ink-mute">
          키는 <code className="rounded bg-black/30 px-1">.env.local</code> 에:
          <br />
          • <code>VITE_GEMINI_API_KEY</code> · 발급:{" "}
          <span className="text-ink-text">aistudio.google.com/apikey</span>
          <br />
          • <code>VITE_CLAUDE_API_KEY</code> · 발급:{" "}
          <span className="text-ink-text">console.anthropic.com</span>
          <br />키 변경 후 dev 서버 재시작 필요.
        </div>
      </div>
    </div>
  );
}

function Row({
  label,
  sub,
  selected,
  available,
  onClick,
  badge,
}: {
  id: string;
  label: string;
  sub: string;
  selected: boolean;
  available: boolean;
  onClick: () => void;
  badge?: string;
}) {
  return (
    <li>
      <button
        onClick={onClick}
        disabled={!available}
        className={`flex w-full items-center justify-between rounded-xl border px-3 py-3 text-left transition ${
          selected
            ? "border-ink-accent bg-ink-accent/10"
            : "border-ink-line bg-ink-bg hover:border-ink-mute"
        } disabled:cursor-not-allowed disabled:opacity-40`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-medium">
            {label}
            {badge && (
              <span className="rounded bg-ink-accent/20 px-1.5 py-0.5 text-[10px] text-ink-accent">
                {badge}
              </span>
            )}
            {!available && (
              <span className="rounded bg-red-900/30 px-1.5 py-0.5 text-[10px] text-red-300">
                키 미설정
              </span>
            )}
          </div>
          <div className="truncate text-[11px] text-ink-mute">{sub}</div>
        </div>
        {selected && <span className="text-ink-accent">✓</span>}
      </button>
    </li>
  );
}
