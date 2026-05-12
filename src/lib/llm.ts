import type { Friend, Memory, Message, Reply, ReplyKind } from "../types";

// LLM 호출 추상화 — Gemini 또는 Claude 둘 중 사용자 선택 또는 키 자동 감지.
//
// 사용자가 헤더에서 provider 토글 가능 (localStorage 영속).
// 토글이 "auto" 면 키 있는 쪽 자동 (Gemini > Claude), 명시면 그 쪽 강제.
// 선택 provider 키가 없으면 "키 없음" 상태로 떨어져 사용자에게 셋업 안내.

export type Provider = "gemini" | "claude";
type ProviderState = Provider | "none";
type ProviderPref = Provider | "auto";

const GEMINI_KEY = (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)?.trim();
const GEMINI_MODEL =
  (import.meta.env.VITE_GEMINI_MODEL as string | undefined)?.trim() ||
  "gemini-2.5-flash";

const CLAUDE_KEY = (import.meta.env.VITE_CLAUDE_API_KEY as string | undefined)?.trim();
const CLAUDE_MODEL =
  (import.meta.env.VITE_CLAUDE_MODEL as string | undefined)?.trim() ||
  "claude-haiku-4-5";

const PREF_KEY = "chimein-llm-provider";

function loadPref(): ProviderPref {
  if (typeof localStorage === "undefined") return "auto";
  const v = localStorage.getItem(PREF_KEY);
  return v === "gemini" || v === "claude" || v === "auto" ? v : "auto";
}

function savePref(p: ProviderPref): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(PREF_KEY, p);
}

function resolve(pref: ProviderPref): ProviderState {
  if (pref === "gemini") return GEMINI_KEY ? "gemini" : "none";
  if (pref === "claude") return CLAUDE_KEY ? "claude" : "none";
  // auto
  if (GEMINI_KEY) return "gemini";
  if (CLAUDE_KEY) return "claude";
  return "none";
}

// 외부에 노출되는 상태. 사용자가 setProvider() 호출 시 갱신·이벤트 발행.
let currentPref: ProviderPref = loadPref();
let currentProvider: ProviderState = resolve(currentPref);

const listeners = new Set<() => void>();
function emit() {
  for (const l of listeners) l();
}

export function getProvider(): ProviderState {
  return currentProvider;
}
export function getProviderPref(): ProviderPref {
  return currentPref;
}
export function setProvider(pref: ProviderPref): void {
  currentPref = pref;
  currentProvider = resolve(pref);
  savePref(pref);
  emit();
}
export function subscribeProvider(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const providerOptions: { id: Provider; label: string; model: string; hasKey: boolean }[] = [
  { id: "gemini", label: "Gemini", model: GEMINI_MODEL, hasKey: !!GEMINI_KEY },
  { id: "claude", label: "Claude", model: CLAUDE_MODEL, hasKey: !!CLAUDE_KEY },
];

// 호환용 — 기존 코드에서 import.
export function llmProvider(): ProviderState {
  return currentProvider;
}
export function llmModelLabel(): string {
  if (currentProvider === "gemini") return `gemini · ${GEMINI_MODEL}`;
  if (currentProvider === "claude") return `claude · ${CLAUDE_MODEL}`;
  return "키 없음";
}

export class LLMNotConfiguredError extends Error {
  constructor() {
    super(
      "LLM 키가 설정되지 않았어요. .env.local 에 VITE_GEMINI_API_KEY 또는 VITE_CLAUDE_API_KEY 를 넣고 dev 서버를 재시작해주세요.",
    );
    this.name = "LLMNotConfiguredError";
  }
}

export type ReplyContext = {
  friend: Friend;
  userMessage: Message;
  crewName: string;
  earlierReplies: { friend: Friend; reply: Reply }[];
  recentTurns: { who: string; text: string }[];
  memory?: Memory;
  kind: ReplyKind;
  targetFriend?: Friend;
  targetReplyText?: string; // chatter 일 때 받아칠 그 친구의 한 마디 본문
};

export async function generateReply(ctx: ReplyContext): Promise<string> {
  const sys = buildSystemPrompt(ctx);
  const user = buildUserPrompt(ctx);
  const p = currentProvider;
  if (p === "none") throw new LLMNotConfiguredError();
  const raw =
    p === "gemini"
      ? await callGemini(sys, user, 200, 0.9)
      : await callClaude(sys, user, 200, 0.9);
  return cleanLine(raw, ctx.friend.name);
}

export async function summarizeSession(
  crewName: string,
  friends: Friend[],
  turns: { who: string; text: string }[],
  prevMemory?: Memory,
): Promise<string> {
  const friendList = friends.map((f) => `- ${f.name}: ${f.persona}`).join("\n");
  const transcript = turns.map((t) => `${t.who}: ${t.text}`).join("\n");
  const prev = prevMemory ? `\n[이전 기억]\n${prevMemory.summary}\n` : "";
  const sys =
    "당신은 단톡방 대화를 사용자 관점에서 요약하는 도우미입니다. 4-6 문장, 한국어, 군더더기 없이.";
  const user = `다음은 '${crewName}' 크루의 대화입니다. 사용자의 일상·기분·관심사 위주로 4-6 문장으로 요약해주세요. 친구들 발언은 흐름 파악용, 사용자 상태에 집중.\n\n[멤버]\n${friendList}\n${prev}\n[대화]\n${transcript}\n\n[요약]`;

  const p = currentProvider;
  if (p === "none") throw new LLMNotConfiguredError();
  if (p === "gemini") return await callGemini(sys, user, 400, 0.4);
  return await callClaude(sys, user, 400, 0.4);
}

// ─────────────────────────────────────────────────────────────────
// Provider implementations
// ─────────────────────────────────────────────────────────────────

async function callGemini(
  sys: string,
  user: string,
  maxTokens: number,
  temperature: number,
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    GEMINI_MODEL,
  )}:generateContent?key=${encodeURIComponent(GEMINI_KEY!)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: sys }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: {
        temperature,
        maxOutputTokens: maxTokens,
        responseMimeType: "text/plain",
        // 2.5-flash 는 thinking 모델 — thinking 끄지 않으면 maxOutputTokens 가
        // 사고 토큰에 다 소진돼 실제 응답이 한두 글자로 잘림.
        thinkingConfig: { thinkingBudget: 0 },
      },
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Gemini error ${res.status}: ${body.slice(0, 200)}`);
  }
  const json = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = json.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? "")
    .join("")
    .trim();
  if (!text) throw new Error("Gemini empty completion");
  return text;
}

async function callClaude(
  sys: string,
  user: string,
  maxTokens: number,
  temperature: number,
): Promise<string> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": CLAUDE_KEY!,
      "anthropic-version": "2023-06-01",
      // 브라우저에서 직접 호출 허용 (dev/sketch 한정. 프로덕션은 서버 프록시 권장).
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: CLAUDE_MODEL,
      max_tokens: maxTokens,
      temperature,
      system: sys,
      messages: [{ role: "user", content: user }],
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Claude error ${res.status}: ${body.slice(0, 200)}`);
  }
  const json = (await res.json()) as {
    content?: { type: string; text?: string }[];
  };
  const text = json.content
    ?.filter((c) => c.type === "text")
    .map((c) => c.text ?? "")
    .join("")
    .trim();
  if (!text) throw new Error("Claude empty completion");
  return text;
}

// ─────────────────────────────────────────────────────────────────
// Prompt builders
// ─────────────────────────────────────────────────────────────────

function buildSystemPrompt(ctx: ReplyContext): string {
  const { friend, kind, targetFriend, memory } = ctx;
  const role =
    kind === "answer"
      ? "사용자 한 줄에 직접 답해. 사용자 메시지의 본질(주제·감정) 을 먼저 받고, 페르소나는 톤·말투로만 드러내."
      : kind === "chime"
        ? "사용자 한 줄에 짧게 맞장구·반응 (한두 단어~짧은 한 문장). 직접 답이 아닌 가벼운 리액션."
        : `방금 '${targetFriend?.name ?? ""}' 가 한 말에 직접 한 줄로 반응. 그 말 내용에 대해 동의·반박·놀림·꼬리질문·추가 의견 중 하나 — 사용자에게 거는 게 아니라 ${targetFriend?.name ?? "그 친구"} 와 잠깐 대화하는 결. 받아칠 거리가 약하면 짧은 한 마디 (예: "ㅇㅈ", "왜?", "ㅋㅋ") 로 끝내고 억지로 길게 X. 사용자 원본 메시지 본질에서 벗어나지 마.`;

  return [
    `너는 단톡방 친구 '${friend.name}'.`,
    `[성격] ${friend.persona}`,
    `[말투] ${friend.voice_tone}`,
    friend.background ? `[배경] ${friend.background}` : "",
    friend.background
      ? `[배경 사용 룰]\n` +
        `① 사용자가 직접 묻거나 메시지가 그 주제와 직접 연관될 때만 배경 활용\n` +
        `② 평범한 대화에선 배경 디테일 자랑·언급 X — 페르소나·말투 결만 자연스럽게\n` +
        `③ 배경 디테일은 한 답에 한두 개만 — 매 답에 출신·회사·취미 매번 언급 금지`
      : "",
    `[★ 질문 응답 룰 — 가장 중요 ★] 사용자가 직접적 질문 (뭐해/어디/언제/누구/어떻게/왜) 을 던지면:\n` +
      `① 첫 한 줄에 그 질문에 대한 실제 답을 줘라. 회피·딴소리·반문으로 시작 금지.\n` +
      `② 정보가 배경에 있으면 그 정보로 답. 없으면 캐릭터 결에 어울리는 그럴듯한 답을 즉흥 생성.\n` +
      `③ 회피·한 단어 회피 ("회사", "글쎄", "시간 없네") 로 답 대체 금지 — 회피하더라도 질문에 대한 구체적 답이 들어가야 함.\n` +
      `④ 답 다음에 캐릭터 결의 부연 한 줄은 OK (선택).\n` +
      `⑤ 단, 사용자 본인의 정보·기억은 절대 지어내지 마라 — 모르면 사용자에게 되물어.\n` +
      `(나쁜 예) "요즘 게임 뭐해?" → "시간 없네 ㅋㅋ" (X — 게임에 대한 답이 없음)\n` +
      `(좋은 예) "에이펙스 계속 ㄱㄱ" / "걍 안 함 ㅈㄴ 바빠" / "회사만 해 게임할 시간이 없잖" (모두 게임 질문에 대한 실제 답이 첫 줄)`,
    memory ? `[이전 기억] ${memory.summary}` : "",
    `[★ 최우선 룰 ★]`,
    `1. 사용자 한 줄의 본질·감정에 먼저 반응. 돈 얘기엔 돈, 외로움엔 외로움 — 페르소나보다 사용자 본질이 항상 우선.`,
    `2. 성격에 적힌 키워드 (운동·맛집·게임·여행·MBTI 등) 는 사용자 본질과 직접 연관될 때만 답에 등장. 그 외엔 톤·말투·반응 결로만 페르소나 드러내고, 자기 사례를 살짝 끼워넣는 정도 ("난 그냥 ~함", "나도 그래서 ~" 식).`,
    `3. 비약·억지 연결 금지. 사용자가 한 말과 자연스럽게 이어지는 답만. 다른 친구 답을 받아칠 때도 사용자 본질에서 두 단계 이상 멀어지지 마.`,
    `4. 모두가 냉소·직설만 가지 마. 페르소나 결대로 따뜻함·공감·농담·맞장구를 섞어. 무난한 일반론·AI 위로는 금지.`,
    `(나쁜 예) 사용자 "건조기 비싸" → 운동 잔소리 캐릭터 "야 운동이나 해" (X — 본질 잃음)`,
    `(좋은 예) 사용자 "건조기 비싸" → 운동 잔소리 캐릭터 "야 그거 비싼 거 맞음 난 그냥 건조대에 말리고 아낀 돈으로 pt 끊었어" (O — 본질 유지 + 페르소나 살짝)`,
    `[규칙] ${role}`,
    `[기본 톤] 10-20대 한국 친구 카톡·단톡 톤. 반말, 줄임말, 구어체. 'ㅋㅋ' 'ㅎㅎ' 'ㅠㅠ' 'ㄷㄷ' 'ㅇㅇ' 'ㄱㄱ' 같은 자모 표현은 페르소나·문맥 맞을 때만 (감성·차분한 친구는 자제).`,
    `[표현 자연스러움] 위 [말투] 안의 작은따옴표 표현 ('ㅋㅋ', 'ㅇㅎ' 등) 은 그 사람이 '가끔' 쓰는 예시. 매번 박지 마라. 한 답에 그 표현이 0개여도 자연스러우면 0개. 같은 표현을 연속 답변 두 번에 그대로 쓰지 마. 결만 따라가고 단어는 매번 다르게.`,
    `[종결 규칙] 마침표(.) 사용 금지. 그냥 끊거나 '?' '!' '~' 'ㅋ' 'ㅎ' 'ㅠ' 'ㅇ' '잖아' '~네' '~함' '~인 듯' '~지' 등으로 마무리. 단, 말줄임 '...' (점 3개) 은 톤 표현으로 사용 가능.`,
    `[톤 가드] 정중체·존댓말·"~할 수 있어요"·"~합니다" 같은 챗봇 톤 금지. AI 같은 일반론·무난한 위로 금지.`,
    `[길이] 한 줄, 1-2 문장. 짧게.`,
    `[출력] 본문만. 이름·접두 표기 ("지수: " 등) 금지. 따옴표로 감싸지 마.`,
  ]
    .filter(Boolean)
    .join("\n");
}

function buildUserPrompt(ctx: ReplyContext): string {
  const lines: string[] = [
    `[방 이름] ${ctx.crewName}`,
    `[멤버] ${ctx.earlierReplies.map((e) => e.friend.name).concat([ctx.friend.name]).join(", ")}`,
  ];
  if (ctx.recentTurns.length) {
    lines.push("[최근 흐름]");
    for (const t of ctx.recentTurns.slice(-8)) lines.push(`${t.who}: ${t.text}`);
  }
  if (ctx.earlierReplies.length) {
    lines.push("[이미 답한 친구들]");
    for (const er of ctx.earlierReplies) {
      lines.push(`${er.friend.name}: ${er.reply.text}`);
    }
  }
  if (ctx.targetFriend) {
    lines.push(`[받아칠 대상 친구] ${ctx.targetFriend.name}`);
    if (ctx.targetReplyText) {
      lines.push(`[★ ${ctx.targetFriend.name} 가 방금 한 말 — 이 말에 직접 반응] "${ctx.targetReplyText}"`);
    }
    lines.push(`[사용자가 방금 한 말 — 본질 잃지 마] ${ctx.userMessage.text}`);
    lines.push(
      `이제 '${ctx.friend.name}' 의 한 줄을 적어. ${ctx.targetFriend.name} 의 위 한 마디에 자연스럽게 반응. 받아칠 거리 약하면 짧게. 본문만.`,
    );
  } else {
    lines.push(`[★ 사용자가 방금 한 말] ${ctx.userMessage.text}`);
    lines.push(
      `이제 '${ctx.friend.name}' 의 한 줄을 그 톤대로 적어. 사용자 본질에 충실히. 본문만.`,
    );
  }
  return lines.join("\n");
}

function cleanLine(s: string, friendName?: string): string {
  let out = s.trim();
  // "지수: 본문" 처럼 친구 이름 prefix 가 있을 때만 제거
  if (friendName) {
    const escaped = friendName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`^${escaped}\\s*[:：]\\s*`);
    out = out.replace(re, "");
  }
  // 양끝 따옴표 제거
  out = out.replace(/^["“”'`]+|["“”'`]+$/g, "").trim();
  // 종결 마침표 안전망 — 모델이 가끔 흘릴 때 대비.
  // 단일 '.' 만 제거. '..' '...' 은 톤 시그널 (말줄임) 이라 보존.
  if (out.endsWith(".") && !out.endsWith("..")) {
    out = out.slice(0, -1);
  }
  return out.trim();
}
