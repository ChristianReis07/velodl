import React from "react";
import ReactDOM from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import "@mantine/core/styles.css";
import "@mantine/notifications/styles.css";
import "./styles.css";
import App from "./App";
import { velodlTheme } from "./theme";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <MantineProvider theme={velodlTheme} defaultColorScheme="dark">
      <Notifications position="bottom-right" zIndex={2000} />
      <App />
    </MantineProvider>
  </React.StrictMode>
);
