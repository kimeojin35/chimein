export type FriendId = string;
export type CrewId = string;
export type MessageId = string;
export type ReplyId = string;

export type Friend = {
  id: FriendId;
  name: string;
  persona: string;
  voice_tone: string;
  avatar: string;
  created_by: "system" | "user" | "imported";
  // 응답 빈도 가중치 (0-1). 카톡 import 친구는 그 사람의 단톡 출현 빈도에서 산출.
  // undefined / 1.0 이면 항상 응답 후보. 기본 시드·사용자 친구는 1.0.
  participation_weight?: number;
  // 카톡 import 시 풍부한 배경 — 정체성·직업·관계·자주 다루는 화제·말투 가드.
  // 시스템 프롬프트에 [배경] 섹션으로 들어가 LLM 이 그 사람을 깊이 재현.
  background?: string;
};

export type Crew = {
  id: CrewId;
  name: string;
  members: FriendId[];
  created_at: number;
};

export type Message = {
  id: MessageId;
  crew_id: CrewId;
  sender: "user" | FriendId;
  text: string;
  reply_to?: MessageId;
  mention_friend_id?: FriendId | null;
  created_at: number;
};

export type ReplyKind = "answer" | "chime" | "friend_chatter";

export type Reply = {
  id: ReplyId;
  message_id: MessageId;
  friend_id: FriendId;
  text: string;
  kind: ReplyKind;
  reply_to_friend_id?: FriendId;
  delay_ms: number;
  created_at: number;
};

export type Memory = {
  crew_id: CrewId;
  summary: string;
  updated_at: number;
};
