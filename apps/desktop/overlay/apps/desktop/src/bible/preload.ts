/** The window's way to the Bible, the study and the account (apps/desktop/main in Bible CLI's repository). */
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("bible", {
  ask: (name: string, args: unknown[]) => ipcRenderer.invoke("bible:ask", name, args),
  news: (hear: (n: unknown) => void) => {
    const f = (_: unknown, n: unknown) => hear(n);
    ipcRenderer.on("bible:news", f);
    return () => ipcRenderer.removeListener("bible:news", f);
  },
});
