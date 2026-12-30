import { app, BrowserWindow, shell } from "electron";
import path from "node:path";

const APP_URL = "https://quotidient.vercel.app";
const APP_ORIGIN = new URL(APP_URL).origin;

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 360,
    minHeight: 600,
    autoHideMenuBar: true,
    backgroundColor: "#f7f8f5",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.once("ready-to-show", () => window.show());
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) void shell.openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (new URL(url).origin !== APP_ORIGIN) event.preventDefault();
  });

  void window.loadURL(APP_URL).catch(() => {
    if (!window.isDestroyed()) void window.loadFile(path.join(__dirname, "offline.html"));
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
