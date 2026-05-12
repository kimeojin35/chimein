import React from "react";
import ReactDOM from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import "./index.css";
import App from "./App";
import Home from "./routes/Home";
import CrewCreate from "./routes/CrewCreate";
import FriendCreate from "./routes/FriendCreate";
import Chatroom from "./routes/Chatroom";

const router = createBrowserRouter([
  {
    path: "/",
    element: <App />,
    children: [
      { index: true, element: <Home /> },
      { path: "crew/new", element: <CrewCreate /> },
      { path: "friend/new", element: <FriendCreate /> },
      { path: "crew/:crewId", element: <Chatroom /> },
    ],
  },
]);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>,
);
