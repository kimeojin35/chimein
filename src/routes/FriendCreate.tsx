import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useStore } from "../store";
import { Header } from "../components/Header";
import { moderatePersona } from "../lib/moderation";

const AVATARS = ["🦊", "🐰", "🐻", "🐼", "🦄", "🦋", "🌸", "🍀", "🍑", "⭐️", "🔥", "🍵"];

export default function FriendCreate() {
  const addFriend = useStore((s) => s.addFriend);
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState(AVATARS[0]!);
  const [persona, setPersona] = useState("");
  const [voice, setVoice] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    setError(null);
    const m = moderatePersona({ name, persona, voice_tone: voice });
    if (!m.ok) {
      setError(m.reason);
      return;
    }
    addFriend({
      name: name.trim(),
      persona: persona.trim(),
      voice_tone: voice.trim(),
      avatar,
    });
    navigate(-1);
  };

  return (
    <div className="flex h-full flex-col">
      <Header title="친구 만들기" subtitle="이름·성격·말투" back />

      <main className="flex-1 overflow-y-auto px-4 py-3">
        <Field label="이름">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={20}
            placeholder="예: 윤서"
            className="w-full rounded-xl border border-ink-line bg-ink-panel px-3 py-3 text-sm outline-none focus:border-ink-accent"
          />
        </Field>

        <Field label="아바타">
          <div className="grid grid-cols-6 gap-2">
            {AVATARS.map((a) => (
              <button
                key={a}
                onClick={() => setAvatar(a)}
                className={`flex h-11 items-center justify-center rounded-xl text-2xl ${
                  avatar === a
                    ? "bg-ink-accent/20 ring-2 ring-ink-accent"
                    : "bg-ink-panel"
                }`}
                aria-label={a}
              >
                {a}
              </button>
            ))}
          </div>
        </Field>

        <Field label="성격 한 줄">
          <input
            value={persona}
            onChange={(e) => setPersona(e.target.value)}
            maxLength={60}
            placeholder="예: 냉정한 직설형, 본질부터 짚는 친구"
            className="w-full rounded-xl border border-ink-line bg-ink-panel px-3 py-3 text-sm outline-none focus:border-ink-accent"
          />
        </Field>

        <Field label="말투 한 줄">
          <input
            value={voice}
            onChange={(e) => setVoice(e.target.value)}
            maxLength={60}
            placeholder="예: 짧게, 반말, 군더더기 없이"
            className="w-full rounded-xl border border-ink-line bg-ink-panel px-3 py-3 text-sm outline-none focus:border-ink-accent"
          />
        </Field>

        {error && (
          <div className="rounded-xl border border-red-700/50 bg-red-900/20 p-3 text-xs text-red-300">
            {error}
          </div>
        )}

        <div className="mt-2 rounded-xl bg-ink-panel/60 p-3 text-[11px] text-ink-mute">
          ⚠️ 자해·혐오·차별 등 해로운 페르소나는 만들 수 없어요.
        </div>
      </main>

      <footer className="border-t border-ink-line bg-ink-bg p-3">
        <button
          onClick={submit}
          className="w-full rounded-xl bg-ink-accent py-3 text-sm font-semibold text-white"
        >
          친구 풀에 추가
        </button>
      </footer>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="mb-3 block">
      <div className="mb-1.5 text-xs text-ink-mute">{label}</div>
      {children}
    </label>
  );
}
