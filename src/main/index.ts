import { electronApp, optimizer } from '@electron-toolkit/utils';
import { Layer, ManagedRuntime } from 'effect';
import { app, BrowserWindow, Menu } from 'electron';

import { setupIpc } from './ipc';
import { MultiworldPasswords } from './recomp/multiworld/passwords';
import { Session } from './session';
import { Settings } from './settings';
import { createWindow } from './window';

const runtime = ManagedRuntime.make(
  Session.layer.pipe(Layer.provide(MultiworldPasswords.layer), Layer.provideMerge(Settings.layer))
);

app.whenReady().then(() => {
  electronApp.setAppUserModelId('io.github.tb516.mm3d_randomizer_tracker');

  // Drop the default File/Edit/View bar on Linux and Windows so Alt or WM shortcuts never reveal
  // it. macOS keeps its menu for standard system shortcuts like Copy and Quit.
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);

  // F12 toggles DevTools in development; reload shortcuts are disabled in production.
  app.on('browser-window-created', (_event, window) =>
    optimizer.watchWindowShortcuts(window, { zoom: true })
  );

  setupIpc(runtime);
  createWindow();

  // macOS keeps the app running without windows, so reopen one from the dock.
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// Closes the open session, which stops tracking and closes the RPC socket.
app.on('will-quit', () => void runtime.dispose());
