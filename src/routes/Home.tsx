import { useState } from "react";
import { Link } from "react-router-dom";
import { useStore, selectFriendsById } from "../store";
import { Header } from "../components/Header";
import { AvatarStack } from "../components/Avatar";
import { ProviderSheet } from "../components/ProviderSheet";
import { useProvider } from "../lib/useProvider";

export default function Home() {
  const crews = useStore((s) => s.crews);
  const messages = useStore((s) => s.messages);
  const { provider, label } = useProvider();
  const [showProviderSheet, setShowProviderSheet] = useState(false);

  return (
    <div className="flex h-full flex-col">
      <Header
        title="chimein"
        subtitle="한 줄 던지면 친구들이 답해주는 방"
        right={
          <button
            onClick={() => setShowProviderSheet(true)}
            className={`rounded-full px-2 py-0.5 text-[10px] tracking-wider transition ${
              provider === "none"
                ? "bg-red-900/30 text-red-300 hover:bg-red-900/50"
                : "bg-ink-accent/15 text-ink-accent hover:bg-ink-accent/25"
            }`}
            title={label}
          >
            {provider === "none" ? "키 없음" : provider}
          </button>
        }
      />
      {showProviderSheet && (
        <ProviderSheet onClose={() => setShowProviderSheet(false)} />
      )}

      <main className="flex-1 overflow-y-auto px-4 py-4">
        {crews.length === 0 ? (
          <Empty />
        ) : (
          <ul className="space-y-2">
            {crews.map((crew) => {
              const members = selectFriendsById(crew.members);
              const lastMsg = (messages[crew.id] ?? []).slice(-1)[0];
              return (
                <li key={crew.id}>
                  <Link
                    to={`/crew/${crew.id}`}
                    className="block rounded-2xl bg-ink-panel p-4 transition active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-3">
                      <AvatarStack emojis={members.map((m) => m.avatar)} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold">
                          {crew.name}
                        </div>
                        <div className="truncate text-xs text-ink-mute">
                          {lastMsg
                            ? `${lastMsg.sender === "user" ? "나" : members.find((m) => m.id === lastMsg.sender)?.name ?? "친구"}: ${lastMsg.text}`
                            : `${members.length}명 — 한 줄 던져보기`}
                        </div>
                      </div>
                      <div className="text-[10px] text-ink-mute">
                        {lastMsg ? formatTime(lastMsg.created_at) : ""}
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>

      <footer className="grid grid-cols-2 gap-2 border-t border-ink-line bg-ink-bg p-3">
        <Link
          to="/friend/new"
          className="rounded-xl bg-ink-panel py-3 text-center text-sm font-medium hover:bg-[#1c1f2c]"
        >
          + 친구 만들기
        </Link>
        <Link
          to="/crew/new"
          className="rounded-xl bg-ink-accent py-3 text-center text-sm font-semibold text-white"
        >
          + 새 크루
        </Link>
      </footer>
    </div>
  );
}

function Empty() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 py-16 text-center">
      <div className="text-5xl">💬</div>
      <h2 className="text-lg font-semibold">크루를 하나 만들어볼래요?</h2>
      <p className="px-6 text-sm text-ink-mute">
        시드 친구 풀에서 3-5명 골라 크루를 만들고,
        <br /> 한 줄 던져보면 각자 톤으로 답이 와요.
      </p>
    </div>
  );
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  const today = new Date();
  if (
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate()
  ) {
    return d.toLocaleTimeString("ko-KR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return d.toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" });
}
