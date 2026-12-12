import 'dotenv/config';
import path from 'node:path';
import { app, BrowserWindow, session } from 'electron';
import { bindSmartSpectraIpc } from '@smartspectra/node-sdk/main';

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 980,
    minHeight: 720,
    backgroundColor: '#111316',
    title: 'Unreliable Narrator',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  bindSmartSpectraIpc(window);
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const requestingUrl = details?.requestingUrl ?? webContents.getURL();
    let isLocalDevPage = false;
    try {
      isLocalDevPage = new URL(requestingUrl).origin === 'http://127.0.0.1:5173';
    } catch {
      isLocalDevPage = false;
    }
    const mediaTypes = details && 'mediaTypes' in details && details.mediaTypes ? details.mediaTypes : [];
    const cameraOnly = mediaTypes.includes('video') && !mediaTypes.includes('audio');
    callback(permission === 'media' && cameraOnly && (requestingUrl.startsWith('file://') || isLocalDevPage));
  });

  if (process.argv.includes('--dev')) {
    void window.loadURL('http://127.0.0.1:5173');
  } else {
    void window.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
