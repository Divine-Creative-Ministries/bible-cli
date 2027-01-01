/** The little of Electron that's used here. The app itself comes with the real one. */
declare module 'electron' {
  interface WebContents {
    readonly mainFrame: { readonly url: string };
    getURL(): string;
    isDestroyed(): boolean;
    send(channel: string, ...args: unknown[]): void;
  }
  export interface MenuItemConstructorOptions {
    label?: string;
    type?: 'separator';
    accelerator?: string;
    registerAccelerator?: boolean;
    click?: () => void;
    submenu?: MenuItemConstructorOptions[];
  }
  export const app: {
    readonly isPackaged: boolean;
    whenReady(): Promise<void>;
    quit(): void;
    on(event: 'before-quit' | 'will-quit', f: (event: { preventDefault(): void }) => void): void;
    on(event: 'open-url', f: (event: unknown, url: string) => void): void;
    on(event: 'second-instance', f: (event: unknown, argv: string[]) => void): void;
  };
  export const BrowserWindow: { getAllWindows(): Array<{ readonly webContents: WebContents; isFocused(): boolean; isVisible(): boolean; isMinimized(): boolean; showInactive(): void }> };
  export const ipcMain: {
    handle(channel: string, f: (event: { readonly sender: WebContents; readonly senderFrame: { readonly url: string } | null }, ...args: unknown[]) => unknown): void;
  };
  /** the Mac's and Windows' own way of putting a newer version in place */
  export const autoUpdater: {
    setFeedURL(options: { url: string }): void;
    checkForUpdates(): void;
    quitAndInstall(): void;
    on(event: 'update-downloaded' | 'update-not-available', f: () => void): unknown;
    on(event: 'error', f: (e: Error) => void): unknown;
  };
  /** the network the way the window uses it, with the computer's own proxy */
  export const net: { fetch(url: string, options?: { cache?: 'no-store'; signal?: AbortSignal }): Promise<Response> };
  export const shell: { openExternal(url: string): Promise<void> };
}
