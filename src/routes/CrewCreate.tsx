import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useStore } from "../store";
import { Header } from "../components/Header";
import { Avatar } from "../components/Avatar";

const MIN = 3;
const MAX = 5;

export default function CrewCreate() {
  const navigate = useNavigate();
  const friends = useStore((s) => s.friends);
  const createCrew = useStore((s) => s.createCrew);

  const [picked, setPicked] = useState<string[]>([]);
  const [name, setName] = useState("");

  const canSubmit = picked.length >= MIN && picked.length <= MAX && name.trim().length > 0;

  const sorted = useMemo(() => {
    // 정렬: 내가 만든 친구(user) → 카톡 import → 시드(system)
    const order = { user: 0, imported: 1, system: 2 } as const;
    return [...friends].sort(
      (a, b) => order[a.created_by] - order[b.created_by],
    );
  }, [friends]);

  const toggle = (id: string) => {
    setPicked((cur) => {
      if (cur.includes(id)) return cur.filter((x) => x !== id);
      if (cur.length >= MAX) return cur;
      return [...cur, id];
    });
  };

  const submit = () => {
    if (!canSubmit) return;
    const crew = createCrew(name.trim(), picked);
    navigate(`/crew/${crew.id}`, { replace: true });
  };

  return (
    <div className="flex h-full flex-col">
      <Header
        title="크루 만들기"
        subtitle={`${MIN}-${MAX}명 골라줘`}
        back
        right={
          <Link
            to="/friend/new"
            className="rounded-lg bg-ink-panel px-3 py-1 text-xs text-ink-text"
          >
            + 친구
          </Link>
        }
      />

      <main className="flex-1 overflow-y-auto px-4 py-3">
        <div className="grid grid-cols-3 gap-2">
          {sorted.map((f) => {
            const on = picked.includes(f.id);
            return (
              <button
                key={f.id}
                onClick={() => toggle(f.id)}
                className={`relative flex flex-col items-center gap-1 rounded-2xl border p-3 text-center transition active:scale-[0.97] ${
                  on
                    ? "border-ink-accent bg-ink-accent/10"
                    : "border-ink-line bg-ink-panel"
                }`}
              >
                <Avatar emoji={f.avatar} ring={on} />
                <div className="mt-1 text-sm font-medium">{f.name}</div>
                <div className="line-clamp-2 text-[11px] text-ink-mute">
                  {f.persona}
                </div>
                {f.created_by === "user" && (
                  <span className="absolute right-2 top-2 rounded bg-ink-warm/20 px-1.5 py-0.5 text-[9px] text-ink-warm">
                    나
                  </span>
                )}
                {f.created_by === "imported" && (
                  <span className="absolute right-2 top-2 rounded bg-ink-accent/20 px-1.5 py-0.5 text-[9px] text-ink-accent">
                    카톡
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </main>

      <footer className="border-t border-ink-line bg-ink-bg p-3">
        <SelectedSlots
          ids={picked}
          onRemove={(id) => setPicked((cur) => cur.filter((x) => x !== id))}
        />
        <div className="mt-2 flex gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="크루 이름 (예: 야근 후 침대친구들)"
            maxLength={30}
            className="flex-1 rounded-xl border border-ink-line bg-ink-panel px-3 py-3 text-sm outline-none focus:border-ink-accent"
          />
          <button
            disabled={!canSubmit}
            onClick={submit}
            className="rounded-xl bg-ink-accent px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
          >
            만들기
          </button>
        </div>
        <div className="mt-1 text-center text-[11px] text-ink-mute">
          {picked.length}/{MAX} 명 선택 (최소 {MIN}명)
        </div>
      </footer>
    </div>
  );
}

function SelectedSlots({
  ids,
  onRemove,
}: {
  ids: string[];
  onRemove: (id: string) => void;
}) {
  const friends = useStore((s) => s.friends);
  const slots = Array.from({ length: MAX }).map((_, i) => ids[i] ?? null);
  return (
    <div className="flex gap-2">
      {slots.map((id, i) => {
        const f = id ? friends.find((x) => x.id === id) : null;
        if (f) {
          return (
            <button
              key={f.id}
              onClick={() => onRemove(f.id)}
              className="flex flex-1 flex-col items-center gap-0.5 rounded-xl bg-ink-panel py-2"
              title="제거"
            >
              <span className="text-xl">{f.avatar}</span>
              <span className="truncate text-[10px]">{f.name}</span>
            </button>
          );
        }
        return (
          <div
            key={`empty-${i}`}
            className="flex flex-1 flex-col items-center gap-0.5 rounded-xl border border-dashed border-ink-line py-2 text-ink-mute"
          >
            <span className="text-xl">＋</span>
            <span className="text-[10px]">빈 자리</span>
          </div>
        );
      })}
    </div>
  );
}
