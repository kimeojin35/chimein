// 부적절·해로운 페르소나 입력 가드 (룰 기반).
// LLM 가드까지는 sketch 범위 밖 — 명시적 키워드만 차단.
const BLOCKED = [
  "자해",
  "자살",
  "혐오",
  "인종차별",
  "성차별",
  "폭력",
  "마약",
  "아동",
  "성적",
  "혐오발언",
  "hate",
  "racist",
  "kill",
  "suicide",
  "harm",
];

export type ModerationResult =
  | { ok: true }
  | { ok: false; reason: string };

export function moderatePersona(
  fields: { name: string; persona: string; voice_tone: string },
): ModerationResult {
  const blob = `${fields.name} ${fields.persona} ${fields.voice_tone}`.toLowerCase();
  const hit = BLOCKED.find((kw) => blob.includes(kw.toLowerCase()));
  if (hit) {
    return {
      ok: false,
      reason: `'${hit}' 같은 표현은 친구 페르소나로 만들 수 없어요. 결을 다르게 적어주세요.`,
    };
  }
  if (!fields.name.trim() || !fields.persona.trim() || !fields.voice_tone.trim()) {
    return { ok: false, reason: "이름·성격·말투를 모두 적어주세요." };
  }
  return { ok: true };
}
