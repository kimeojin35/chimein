import type { Friend, Memory, Message, Reply, ReplyKind } from "../types";
import { generateReply, type ReplyContext } from "./llm";

// 응답 분산 스케줄러
//
// 책임:
// - 한 user message 에 대해 멤버 친구들이 0.8-3초 사이에 분산되어 답하도록 delay 계산
// - 멘션이 있으면 비멘션 친구는 끼어들지 않음 (chatter 도 일시정지)
// - 한 user message 당 friend_chatter 최대 2턴까지만
// - 친구별 LLM 호출 실패 시 그 친구만 건너뜀
// - 친구별 participation_weight (단톡 빈도) 로 응답자 선택 — 단 다음 친구는 weight 무시 강제 응답:
//   (a) 사용자가 이번 메시지에 직접 @멘션
//   (b) 직전 user message 에 @멘션 됐던 친구 (대화 흐름 중도 이탈 방지)
//
// onReply 콜백으로 각 reply 가 도착할 때마다 store 에 추가하도록 함.

const FRIEND_CHATTER_BUDGET = 2;
// chatter 는 무조건 발생하지 않음 — 받아칠 거리 없을 때 억지 발화 방지.
// turn 1 확률, turn 2 확률 (turn 1 통과한 경우에만 turn 2 시도).
const CHATTER_TURN_PROB = [0.6, 0.3];
const DELAY_MIN = 800;
const DELAY_MAX = 3000;
const CHATTER_DELAY_MIN = 1200;
const CHATTER_DELAY_MAX = 3000;
const MIN_RESPONDERS = 1; // weight 다 낮아도 최소 1명은 응답
const MAX_RESPONDERS = 4;
const WEIGHT_FLOOR = 0.25; // 너무 낮은 weight 도 가끔은 끼어듦

export type ScheduleArgs = {
  crewName: string;
  members: Friend[];
  userMessage: Message;
  recentTurns: { who: string; text: string }[];
  memory?: Memory;
  // 직전 user message 의 멘션 대상 — 흐름 끊김 방지용. Chatroom 에서 주입.
  priorMentionedFriendId?: string | null;
  onReply: (
    reply: Omit<Reply, "id" | "created_at">,
    friend: Friend,
  ) => void;
  signal?: AbortSignal;
};

export async function scheduleReplies(args: ScheduleArgs): Promise<void> {
  const { userMessage, members, signal, priorMentionedFriendId } = args;

  // 멘션 가드: 멘션이 있으면 멘션된 친구만 응답, friend_chatter 도 정지.
  const mentionId = userMessage.mention_friend_id ?? null;
  const responders = mentionId
    ? members.filter((m) => m.id === mentionId)
    : selectResponders(members, priorMentionedFriendId ?? null);
  if (!responders.length) return;

  const planned: {
    friend: Friend;
    delay: number;
    kind: ReplyKind;
  }[] = responders.map((f, i) => ({
    friend: f,
    delay: spreadDelay(i, responders.length),
    kind: i === 0 ? "answer" : Math.random() < 0.55 ? "chime" : "answer",
  }));

  // 시간 순서대로 정렬해서 earlierReplies 누적이 자연스럽게
  planned.sort((a, b) => a.delay - b.delay);

  const earlier: { friend: Friend; reply: Reply }[] = [];

  await Promise.all(
    planned.map(({ friend, delay, kind }) =>
      runOne({
        ...args,
        friend,
        delay,
        kind,
        earlierAccumulator: earlier,
      }),
    ),
  );

  // friend_chatter (멘션 없을 때만, 최대 2턴, 확률 기반)
  // 핵심: 매번 발생 X. 사용자 메시지가 받아칠 거리 약하면 chatter 안 일어나는 게 자연스러움.
  // 타깃은 '항상 가장 최근 answerer' — 흐름이 끊기지 않게.
  if (mentionId) return;
  if (earlier.length < 2) return;
  if (signal?.aborted) return;

  const used = new Set<string>();
  const maxTurns = Math.min(FRIEND_CHATTER_BUDGET, earlier.length - 1);
  for (let turn = 0; turn < maxTurns; turn++) {
    if (signal?.aborted) return;
    // 확률 게이트 — turn 0 안 통과하면 chatter 자체 X, turn 1 안 통과하면 1턴만.
    if (Math.random() > (CHATTER_TURN_PROB[turn] ?? 0)) return;

    // 타깃: 마지막에 들어온 answer/chime 친구 (chatter 자기들끼리 받아치기 X)
    const targetEntry = [...earlier]
      .reverse()
      .find((e) => !used.has(e.friend.id) && e.reply.kind !== "friend_chatter");
    if (!targetEntry) return;
    const target = targetEntry.friend;
    const targetReplyText = targetEntry.reply.text;

    // 받아치는 친구: target 이 아닌, 아직 chatter 안 한 멤버 중 weight 가중 랜덤
    const candidates = responders.filter(
      (f) => f.id !== target.id && !used.has(f.id),
    );
    if (!candidates.length) return;
    const speakerIdx = weightedPickIndex(candidates);
    const speaker = candidates[speakerIdx]!;
    used.add(speaker.id);

    const delay = randInt(CHATTER_DELAY_MIN, CHATTER_DELAY_MAX);
    await sleep(delay, signal);
    if (signal?.aborted) return;

    const ctx: ReplyContext = {
      friend: speaker,
      userMessage,
      crewName: args.crewName,
      earlierReplies: earlier.slice(),
      recentTurns: args.recentTurns,
      memory: args.memory,
      kind: "friend_chatter",
      targetFriend: target,
      targetReplyText,
    };

    try {
      const text = await generateReply(ctx);
      const reply: Omit<Reply, "id" | "created_at"> = {
        message_id: userMessage.id,
        friend_id: speaker.id,
        text,
        kind: "friend_chatter",
        reply_to_friend_id: target.id,
        delay_ms: delay,
      };
      args.onReply(reply, speaker);
      earlier.push({
        friend: speaker,
        reply: { ...reply, id: "tmp", created_at: Date.now() },
      });
    } catch {
      // 한 친구 실패해도 흐름 유지
    }
  }
}

async function runOne(p: ScheduleArgs & {
  friend: Friend;
  delay: number;
  kind: ReplyKind;
  earlierAccumulator: { friend: Friend; reply: Reply }[];
}) {
  const {
    friend,
    delay,
    kind,
    earlierAccumulator,
    userMessage,
    crewName,
    recentTurns,
    memory,
    signal,
    onReply,
  } = p;

  await sleep(delay, signal);
  if (signal?.aborted) return;

  const ctx: ReplyContext = {
    friend,
    userMessage,
    crewName,
    earlierReplies: earlierAccumulator.slice(),
    recentTurns,
    memory,
    kind,
  };

  try {
    const text = await generateReply(ctx);
    const reply: Omit<Reply, "id" | "created_at"> = {
      message_id: userMessage.id,
      friend_id: friend.id,
      text,
      kind,
      delay_ms: delay,
    };
    onReply(reply, friend);
    earlierAccumulator.push({
      friend,
      reply: { ...reply, id: "tmp", created_at: Date.now() },
    });
  } catch {
    // 그 친구만 건너뛰고 나머지 흐름 유지
  }
}

// 빈도 (participation_weight) 기반 응답자 선택.
// 베르누이 시뮬레이션 + 강제 응답 + 최소·최대 캡.
//
// 강제 응답 (weight 무시):
//   - priorMentionedFriendId: 직전 user message 에서 사용자가 직접 멘션한 친구.
//     사용자가 follow-up 메시지 보낼 때 그 친구가 답을 안 하면 흐름이 끊김.
function selectResponders(
  members: Friend[],
  priorMentionedFriendId: string | null,
): Friend[] {
  const must = new Set<string>();
  if (priorMentionedFriendId && members.some((m) => m.id === priorMentionedFriendId)) {
    must.add(priorMentionedFriendId);
  }

  // 1단계: 강제 응답자 + weight 베르누이 통과 친구
  const picked: Friend[] = [];
  for (const m of members) {
    if (must.has(m.id)) {
      picked.push(m);
      continue;
    }
    const w = Math.max(WEIGHT_FLOOR, m.participation_weight ?? 1.0);
    if (Math.random() < w) picked.push(m);
  }

  // 2단계: 최소 인원 보장 — 베르누이로 아무도 안 뽑혔으면 weight 가중치 비례로 1-2명 추가
  if (picked.length < MIN_RESPONDERS) {
    const remaining = members.filter((m) => !picked.some((p) => p.id === m.id));
    const need = MIN_RESPONDERS - picked.length;
    for (let k = 0; k < need && remaining.length; k++) {
      const idx = weightedPickIndex(remaining);
      picked.push(remaining[idx]!);
      remaining.splice(idx, 1);
    }
  }

  // 3단계: 최대 인원 캡 — 너무 많으면 weight 높은 순 + 강제 응답자 우선해서 자름
  if (picked.length > MAX_RESPONDERS) {
    picked.sort((a, b) => {
      const aMust = must.has(a.id) ? 1 : 0;
      const bMust = must.has(b.id) ? 1 : 0;
      if (aMust !== bMust) return bMust - aMust;
      return (b.participation_weight ?? 1) - (a.participation_weight ?? 1);
    });
    picked.length = MAX_RESPONDERS;
  }

  return shuffle(picked); // 순서는 랜덤 (delay 분산용)
}

function weightedPickIndex(arr: Friend[]): number {
  const weights = arr.map((f) => Math.max(WEIGHT_FLOOR, f.participation_weight ?? 1));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i]!;
    if (r <= 0) return i;
  }
  return weights.length - 1;
}

function spreadDelay(i: number, n: number): number {
  // i 번째 친구에게 [DELAY_MIN, DELAY_MAX] 범위에서 살짝 분산된 delay
  const slot = (DELAY_MAX - DELAY_MIN) / Math.max(1, n);
  const start = DELAY_MIN + slot * i;
  const end = Math.min(DELAY_MAX, start + slot);
  return randInt(start, end);
}

function randInt(min: number, max: number): number {
  return Math.floor(min + Math.random() * (max - min));
}

function shuffle<T>(arr: T[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("aborted"));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new Error("aborted"));
    });
  });
}
