type Props = {
  emoji: string;
  size?: "sm" | "md" | "lg";
  ring?: boolean;
};

const SIZE = { sm: "w-8 h-8 text-base", md: "w-10 h-10 text-xl", lg: "w-14 h-14 text-2xl" };

export function Avatar({ emoji, size = "md", ring }: Props) {
  return (
    <div
      className={`flex items-center justify-center rounded-full bg-ink-panel ${SIZE[size]} ${ring ? "ring-2 ring-ink-accent" : ""}`}
      aria-hidden
    >
      <span>{emoji}</span>
    </div>
  );
}

export function AvatarStack({ emojis, max = 4 }: { emojis: string[]; max?: number }) {
  const shown = emojis.slice(0, max);
  const rest = emojis.length - shown.length;
  return (
    <div className="flex -space-x-2">
      {shown.map((e, i) => (
        <div
          key={i}
          className="flex h-7 w-7 items-center justify-center rounded-full border border-ink-bg bg-ink-panel text-base"
        >
          {e}
        </div>
      ))}
      {rest > 0 && (
        <div className="flex h-7 w-7 items-center justify-center rounded-full border border-ink-bg bg-ink-panel text-xs text-ink-mute">
          +{rest}
        </div>
      )}
    </div>
  );
}
