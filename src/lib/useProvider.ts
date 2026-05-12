import { useSyncExternalStore } from "react";
import {
  getProvider,
  getProviderPref,
  llmModelLabel,
  subscribeProvider,
} from "./llm";

// React 컴포넌트가 provider 변경을 자동으로 다시 렌더링하도록.
export function useProvider() {
  const provider = useSyncExternalStore(subscribeProvider, getProvider);
  const pref = useSyncExternalStore(subscribeProvider, getProviderPref);
  return { provider, pref, label: llmModelLabel() };
}
