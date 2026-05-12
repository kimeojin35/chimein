import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { selectFriendsById, useStore } from "../store";
import { Header } from "../components/Header";
import { Avatar } from "../components/Avatar";
import { scheduleReplies } from "../lib/schedule";
import { summarizeSession } from "../lib/llm";
import { useProvider } from "../lib/useProvider";
import type { Friend, Message, Reply } from "../types";

type StreamItem =
  | { kind: "user"; msg: Message }
  | { kind: "reply"; reply: Reply }
  | { kind: "typing"; friend: Friend };

export default function Chatroom() {
  const { crewId = "" } = useParams();
  const navigate = useNavigate();

  const { provider: llmProvider } = useProvider();
  const crew = useStore((s) => s.crews.find((c) => c.id === crewId));
  const messages = useStore((s) => s.messages[crewId] ?? []);
  const replies = useStore((s) => s.replies[crewId] ?? []);
  const memory = useStore((s) => s.memory[crewId]);
  const addMessage = useStore((s) => s.addMessage);
  const addReply = useStore((s) => s.addReply);
  const setMemory = useStore((s) => s.setMemory);
  const deleteCrew = useStore((s) => s.deleteCrew);
  const clearCrew = useStore((s) => s.clearCrew);

  const members = useMemo(
    () => (crew ? selectFriendsById(crew.members) : []),
    [crew],
  );
  const friendById = useMemo(() => {
    const m = new Map<string, Friend>();
    for (const f of members) m.set(f.id, f);
    return m;
  }, [members]);

  const [input, setInput] = useState("");
  const [mention, setMention] = useState<Friend | null>(null);
  const [typingFriends, setTypingFriends] = useState<Friend[]>([]);
  const [busy, setBusy] = useState(false);
  const [longPressTarget, setLongPressTarget] = useState<Reply | null>(null);
  const [showMembers, setShowMembers] = useState(false);
  const [closing, setClosing] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const stream: StreamItem[] = useMemo(() => {
    const items: StreamItem[] = [];
    for (const m of messages) {
      items.push({ kind: "user", msg: m });
      const rs = replies
        .filter((r) => r.message_id === m.id)
        .sort((a, b) => a.created_at - b.created_at);
      for (const r of rs) items.push({ kind: "reply", reply: r });
    }
    for (const f of typingFriends) items.push({ kind: "typing", friend: f });
    return items;
  }, [messages, replies, typingFriends]);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [stream.length]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  if (!crew) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
        <p className="text-sm text-ink-mute">크루를 찾을 수 없어요.</p>
        <button
          onClick={() => navigate("/", { replace: true })}
          className="rounded-xl bg-ink-panel px-4 py-2 text-sm"
        >
          홈으로
        </button>
      </div>
    );
  }

  const send = async () => {
    const text = input.trim();
    if (!text || busy || !members.length) return;
    if (llmProvider === "none") return;
    setInput("");

    const msg = addMessage(crewId, {
      sender: "user",
      text,
      mention_friend_id: mention?.id ?? null,
    });
    const usedMention = mention;
    setMention(null);

    const recentTurns = messages.slice(-6).map((m) => ({
      who: m.sender === "user" ? "나" : friendById.get(m.sender)?.name ?? "친구",
      text: m.text,
    }));

    // 직전 user message 의 멘션 → 그 친구는 이번에도 강제 응답 (대화 흐름 유지)
    const lastUserMsg = [...messages].reverse().find((m) => m.sender === "user" && m.id !== msg.id);
    const priorMentionedFriendId = lastUserMsg?.mention_friend_id ?? null;

    setBusy(true);
    abortRef.current?.abort();
    abortRef.current = new AbortController();

    // 누가 타이핑 표시할지 (멘션이면 그 친구만, 아니면 응답할 후보들)
    const typing = usedMention ? [usedMention] : members;
    setTypingFriends(typing);

    try {
      await scheduleReplies({
        crewName: crew.name,
        members,
        userMessage: msg,
        recentTurns,
        memory,
        priorMentionedFriendId,
        signal: abortRef.current.signal,
        onReply: (r, friend) => {
          addReply(crewId, r);
          setTypingFriends((cur) => cur.filter((f) => f.id !== friend.id));
        },
      });
    } catch {
      // 전체 abort 등은 조용히 무시
    } finally {
      setTypingFriends([]);
      setBusy(false);
    }
  };

  const closeSession = async () => {
    if (closing) return;
    setClosing(true);
    abortRef.current?.abort();
    try {
      const turns = stream
        .filter((s): s is Extract<StreamItem, { kind: "user" | "reply" }> =>
          s.kind !== "typing",
        )
        .map((s) =>
          s.kind === "user"
            ? { who: "나", text: s.msg.text }
            : {
                who: friendById.get(s.reply.friend_id)?.name ?? "친구",
                text: s.reply.text,
              },
        );
      if (turns.length && llmProvider !== "none") {
        try {
          const summary = await summarizeSession(
            crew.name,
            members,
            turns,
            memory,
          );
          setMemory(crewId, summary);
        } catch {
          // 요약 실패는 조용히 무시 — 다음 진입 시 이전 메모리 유지
        }
      }
    } finally {
      setClosing(false);
      navigate("/", { replace: true });
    }
  };

  return (
    <div className="flex h-full flex-col">
      <Header
        title={crew.name}
        subtitle={members.map((m) => m.name).join(" · ")}
        back={() => closeSession()}
        right={
          <button
            onClick={() => setShowMembers((v) => !v)}
            className="rounded-lg bg-ink-panel px-3 py-1 text-xs"
          >
            {members.length}명
          </button>
        }
      />

      {showMembers && (
        <MembersPanel
          members={members}
          onClose={() => setShowMembers(false)}
          onMention={(f) => {
            setMention(f);
            setShowMembers(false);
          }}
          onClearCrew={() => {
            if (window.confirm("이 크루의 대화·기억을 모두 지울까요? 크루·멤버는 그대로 유지됩니다.")) {
              abortRef.current?.abort();
              clearCrew(crewId);
              setShowMembers(false);
            }
          }}
          onDeleteCrew={() => {
            if (window.confirm("이 크루를 삭제할까요?")) {
              deleteCrew(crewId);
              navigate("/", { replace: true });
            }
          }}
        />
      )}

      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-3 py-3"
        onClick={() => setLongPressTarget(null)}
      >
        {llmProvider === "none" && (
          <div className="mx-auto mb-3 max-w-[95%] rounded-xl border border-red-700/40 bg-red-900/20 p-3 text-[12px] text-red-200">
            <div className="mb-1 font-semibold text-red-100">LLM 키가 설정되지 않았어요</div>
            <div className="text-red-200/90">
              <code className="rounded bg-black/30 px-1">.env.local</code> 에{" "}
              <code className="rounded bg-black/30 px-1">VITE_GEMINI_API_KEY</code>{" "}
              또는 <code className="rounded bg-black/30 px-1">VITE_OPENAI_API_KEY</code> 를
              넣고 dev 서버를 재시작하세요.
              <br />
              Gemini 키:{" "}
              <span className="underline">aistudio.google.com/apikey</span> (무료 티어)
            </div>
          </div>
        )}
        {memory && (
          <div className="mx-auto mb-3 max-w-[90%] rounded-xl bg-ink-panel/60 px-3 py-2 text-center text-[11px] text-ink-mute">
            🧠 이전 기억: {truncate(memory.summary, 80)}
          </div>
        )}
        {stream.length === 0 ? (
          <div className="mt-12 text-center text-sm text-ink-mute">
            첫 한 줄을 던져봐.
            <br />
            <span className="text-[11px]">
              친구들이 0.8-3초 사이에 각자 톤으로 답해.
            </span>
          </div>
        ) : (
          <ul className="space-y-1.5">
            {stream.map((item, i) => {
              if (item.kind === "user") {
                return (
                  <UserBubble
                    key={`u-${item.msg.id}`}
                    msg={item.msg}
                    mention={
                      item.msg.mention_friend_id
                        ? friendById.get(item.msg.mention_friend_id) ?? null
                        : null
                    }
                  />
                );
              }
              if (item.kind === "typing") {
                return <TypingBubble key={`t-${item.friend.id}-${i}`} friend={item.friend} />;
              }
              const f = friendById.get(item.reply.friend_id);
              if (!f) return null;
              const target = item.reply.reply_to_friend_id
                ? friendById.get(item.reply.reply_to_friend_id) ?? null
                : null;
              return (
                <FriendBubble
                  key={`r-${item.reply.id}`}
                  reply={item.reply}
                  friend={f}
                  target={target}
                  onLongPress={() => setLongPressTarget(item.reply)}
                  active={longPressTarget?.id === item.reply.id}
                  onMention={() => {
                    setMention(f);
                    setLongPressTarget(null);
                  }}
                />
              );
            })}
          </ul>
        )}
      </div>

      <footer className="border-t border-ink-line bg-ink-bg p-2">
        {mention && (
          <div className="mb-1.5 flex items-center gap-2 rounded-lg bg-ink-accent/10 px-2 py-1.5 text-xs text-ink-accent">
            @{mention.name} 에게만 보냄
            <button
              className="ml-auto text-ink-mute hover:text-ink-text"
              onClick={() => setMention(null)}
              aria-label="멘션 해제"
            >
              ✕
            </button>
          </div>
        )}
        <div className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            placeholder={
              llmProvider === "none"
                ? "LLM 키를 먼저 설정해주세요"
                : mention
                  ? `${mention.name} 에게만 보내기`
                  : "한 줄 던져봐"
            }
            disabled={closing || llmProvider === "none"}
            className="flex-1 rounded-xl border border-ink-line bg-ink-panel px-3 py-3 text-sm outline-none focus:border-ink-accent disabled:opacity-50"
          />
          <button
            onClick={send}
            disabled={!input.trim() || closing || llmProvider === "none"}
            className="rounded-xl bg-ink-accent px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
          >
            보내기
          </button>
        </div>
      </footer>
    </div>
  );
}

function UserBubble({
  msg,
  mention,
}: {
  msg: Message;
  mention: Friend | null;
}) {
  return (
    <li className="flex justify-end">
      <div className="max-w-[80%] animate-pop">
        {mention && (
          <div className="mb-1 text-right text-[10px] text-ink-accent">
            @{mention.name}
          </div>
        )}
        <div className="cursor-text select-text rounded-2xl rounded-br-md bg-ink-accent px-3 py-2 text-sm text-white">
          {msg.text}
        </div>
        <div className="mt-0.5 text-right text-[10px] text-ink-mute">
          {fmt(msg.created_at)}
        </div>
      </div>
    </li>
  );
}

function FriendBubble({
  reply,
  friend,
  target,
  active,
  onLongPress,
  onMention,
}: {
  reply: Reply;
  friend: Friend;
  target: Friend | null;
  active: boolean;
  onLongPress: () => void;
  onMention: () => void;
}) {
  const indented = reply.kind === "friend_chatter";

  return (
    <li className={`flex ${indented ? "pl-7" : ""} animate-pop`}>
      <div className="flex max-w-[85%] gap-2">
        <Avatar emoji={friend.avatar} size="sm" />
        <div onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center gap-1.5 text-[11px] text-ink-mute">
            <span className="font-medium text-ink-text">{friend.name}</span>
            {target && <span>→ @{target.name}</span>}
            {reply.kind === "chime" && (
              <span className="text-ink-warm">맞장구</span>
            )}
            <button
              onClick={onMention}
              className="ml-1 rounded px-1 py-0.5 text-[10px] text-ink-mute hover:bg-ink-panel hover:text-ink-accent"
              title={`${friend.name} 멘션`}
            >
              @
            </button>
          </div>
          <div
            onContextMenu={(e) => {
              // 데스크톱 우클릭 → 빠른 멘션 (텍스트 선택은 드래그로 가능)
              e.preventDefault();
              onLongPress();
            }}
            className={`mt-0.5 cursor-text select-text rounded-2xl rounded-tl-md px-3 py-2 text-left text-sm ${
              indented
                ? "bg-ink-panel/70"
                : "bg-ink-panel"
            } ${active ? "ring-2 ring-ink-accent" : ""}`}
          >
            {reply.text}
          </div>
          {active && (
            <div className="mt-1 flex gap-1.5">
              <button
                onClick={onMention}
                className="rounded-lg bg-ink-accent/15 px-2 py-1 text-[11px] text-ink-accent"
              >
                @{friend.name} 에게만 답하기
              </button>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

function TypingBubble({ friend }: { friend: Friend }) {
  return (
    <li className="flex animate-pop">
      <div className="flex max-w-[60%] gap-2">
        <Avatar emoji={friend.avatar} size="sm" />
        <div className="flex items-center rounded-2xl rounded-tl-md bg-ink-panel px-3 py-2.5 text-sm">
          <span className="mr-1 text-[11px] text-ink-mute">{friend.name}</span>
          <span className="flex gap-0.5">
            <Dot delay={0} />
            <Dot delay={150} />
            <Dot delay={300} />
          </span>
        </div>
      </div>
    </li>
  );
}

function Dot({ delay }: { delay: number }) {
  return (
    <span
      className="inline-block h-1.5 w-1.5 animate-typing rounded-full bg-ink-mute"
      style={{ animationDelay: `${delay}ms` }}
    />
  );
}

function MembersPanel({
  members,
  onClose,
  onMention,
  onClearCrew,
  onDeleteCrew,
}: {
  members: Friend[];
  onClose: () => void;
  onMention: (f: Friend) => void;
  onClearCrew: () => void;
  onDeleteCrew: () => void;
}) {
  return (
    <div
      onClick={onClose}
      className="absolute inset-0 z-20 bg-black/40"
      role="dialog"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="absolute right-0 top-0 bottom-0 w-72 max-w-[80%] overflow-y-auto bg-ink-panel p-4"
      >
        <div className="mb-3 flex items-center">
          <h3 className="text-sm font-semibold">멤버 ({members.length})</h3>
          <button
            onClick={onClose}
            className="ml-auto text-ink-mute hover:text-ink-text"
            aria-label="닫기"
          >
            ✕
          </button>
        </div>
        <ul className="space-y-2">
          {members.map((f) => (
            <li
              key={f.id}
              className="flex items-center gap-3 rounded-xl bg-ink-bg p-3"
            >
              <Avatar emoji={f.avatar} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{f.name}</div>
                <div className="line-clamp-2 text-[11px] text-ink-mute">
                  {f.persona} · {f.voice_tone}
                </div>
              </div>
              <button
                onClick={() => onMention(f)}
                className="rounded-lg bg-ink-accent/15 px-2 py-1 text-[11px] text-ink-accent"
              >
                @멘션
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-6 space-y-2">
          <button
            onClick={onClearCrew}
            className="w-full rounded-xl bg-ink-bg py-2 text-xs text-ink-mute hover:bg-ink-line hover:text-ink-text"
          >
            기록 삭제
          </button>
          <button
            onClick={onDeleteCrew}
            className="w-full rounded-xl bg-red-900/30 py-2 text-xs text-red-300 hover:bg-red-900/50"
          >
            크루 삭제
          </button>
        </div>
      </div>
    </div>
  );
}

function fmt(ts: number): string {
  return new Date(ts).toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + "…" : s;
}
