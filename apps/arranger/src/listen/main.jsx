/** Listen and choose (prototype): its own page, beside the workbench (index.html). */
import React from "react";
import ReactDOM from "react-dom/client";
import "@enkerli/ui/tokens.css";
import "@enkerli/ui/fonts.css";
import "@enkerli/ui/components.css";
import { initTheme } from "@enkerli/ui/theme";
import ListenAndChoose from "./ListenAndChoose.jsx";
import "./listen.css";

initTheme();
ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ListenAndChoose />
  </React.StrictMode>,
);
