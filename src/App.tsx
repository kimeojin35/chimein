import { Outlet } from "react-router-dom";

export default function App() {
  return (
    <div className="mx-auto flex h-full max-w-[480px] flex-col bg-ink-bg">
      <Outlet />
    </div>
  );
}
