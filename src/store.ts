import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  Crew,
  CrewId,
  Friend,
  FriendId,
  Memory,
  Message,
  Reply,
} from "./types";
import { SEED_FRIENDS } from "./data/seed-friends";
import { uid } from "./lib/id";

type State = {
  friends: Friend[];
  crews: Crew[];
  messages: Record<CrewId, Message[]>;
  replies: Record<CrewId, Reply[]>;
  memory: Record<CrewId, Memory>;
};

type Actions = {
  addFriend: (
    f: Omit<Friend, "id" | "created_by"> & { created_by?: "user" },
  ) => Friend;
  createCrew: (name: string, members: FriendId[]) => Crew;
  deleteCrew: (id: CrewId) => void;
  clearCrew: (id: CrewId) => void;
  addMessage: (
    crewId: CrewId,
    msg: Omit<Message, "id" | "created_at" | "crew_id">,
  ) => Message;
  addReply: (
    crewId: CrewId,
    reply: Omit<Reply, "id" | "created_at">,
  ) => Reply;
  setMemory: (crewId: CrewId, summary: string) => void;
  resetAll: () => void;
};

const initialState: State = {
  friends: SEED_FRIENDS,
  crews: [],
  messages: {},
  replies: {},
  memory: {},
};

export const useStore = create<State & Actions>()(
  persist(
    (set, get) => ({
      ...initialState,

      addFriend: (f) => {
        const friend: Friend = {
          id: uid("user"),
          created_by: "user",
          ...f,
        };
        set({ friends: [...get().friends, friend] });
        return friend;
      },

      createCrew: (name, members) => {
        const crew: Crew = {
          id: uid("crew"),
          name,
          members,
          created_at: Date.now(),
        };
        set({
          crews: [crew, ...get().crews],
          messages: { ...get().messages, [crew.id]: [] },
          replies: { ...get().replies, [crew.id]: [] },
        });
        return crew;
      },

      deleteCrew: (id) => {
        const { [id]: _m, ...messages } = get().messages;
        const { [id]: _r, ...replies } = get().replies;
        const { [id]: _mem, ...memory } = get().memory;
        void _m;
        void _r;
        void _mem;
        set({
          crews: get().crews.filter((c) => c.id !== id),
          messages,
          replies,
          memory,
        });
      },

      clearCrew: (id) => {
        const { [id]: _mem, ...memory } = get().memory;
        void _mem;
        set({
          messages: { ...get().messages, [id]: [] },
          replies: { ...get().replies, [id]: [] },
          memory,
        });
      },

      addMessage: (crewId, msg) => {
        const message: Message = {
          id: uid("msg"),
          crew_id: crewId,
          created_at: Date.now(),
          ...msg,
        };
        const cur = get().messages[crewId] ?? [];
        set({
          messages: { ...get().messages, [crewId]: [...cur, message] },
        });
        return message;
      },

      addReply: (crewId, reply) => {
        const r: Reply = {
          id: uid("rep"),
          created_at: Date.now(),
          ...reply,
        };
        const cur = get().replies[crewId] ?? [];
        set({
          replies: { ...get().replies, [crewId]: [...cur, r] },
        });
        return r;
      },

      setMemory: (crewId, summary) => {
        set({
          memory: {
            ...get().memory,
            [crewId]: { crew_id: crewId, summary, updated_at: Date.now() },
          },
        });
      },

      resetAll: () => set({ ...initialState }),
    }),
    {
      name: "chimein-store-v1",
      partialize: (s) => ({
        friends: s.friends,
        crews: s.crews,
        messages: s.messages,
        replies: s.replies,
        memory: s.memory,
      }),
      // 새 시드 친구 추가·기존 시드 데이터(배경 등) 갱신을 기존 사용자에게도 자동 반영.
      // 사용자가 만든 친구 (created_by==="user") 는 절대 패치 X.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<State>;
        const persistedFriends = p.friends ?? [];
        const seedById = new Map(SEED_FRIENDS.map((f) => [f.id, f]));
        // 기존 friend 객체: ID 가 SEED 에 있으면 SEED 데이터로 patch (background·persona 갱신).
        const patched = persistedFriends.map((f) =>
          seedById.has(f.id) ? { ...f, ...seedById.get(f.id)! } : f,
        );
        // SEED 에는 있지만 store 에 없는 친구는 새로 append.
        const haveIds = new Set(patched.map((f) => f.id));
        const merged = [
          ...patched,
          ...SEED_FRIENDS.filter((f) => !haveIds.has(f.id)),
        ];
        return { ...current, ...p, friends: merged };
      },
    },
  ),
);

// 셀렉터 헬퍼
export function selectFriendsById(ids: FriendId[]): Friend[] {
  const map = new Map(useStore.getState().friends.map((f) => [f.id, f]));
  return ids.map((id) => map.get(id)).filter((f): f is Friend => !!f);
}
