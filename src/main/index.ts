import { app, BrowserWindow, ipcMain, Tray, Menu } from 'electron';
import { join } from 'path';
import { electronApp, optimizer, is } from '@electron-toolkit/utils';
import { WebSocketServer } from 'ws';
import os from 'os';
import robot from 'robotjs';
import icon from '../../resources/icon.png?asset';

const Store = require('electron-store');

const store = new Store();

const PORT = 8080;
let wss: WebSocketServer | null = null;
let tray: Tray | null = null;
let mainWindow: BrowserWindow | null = null;
let clientConnected = false;

function getNetworkInterfaces(): { name: string; address: string }[] {
  const interfaces = os.networkInterfaces();
  const ignoreNamePatterns = [
    /vbox/i,
    /virtualbox/i,
    /vmware/i,
    /vmnet/i,
    /loopback/i,
    /^lo$/i,
    /docker/i,
    /veth/i,
    /^br-/i,
    /^tun/i,
    /^tap/i,
    /hyper-v/i,
    /isatap/i,
    /hamachi/i
  ];

  const result: { name: string; address: string }[] = [];

  for (const name of Object.keys(interfaces)) {
    if (ignoreNamePatterns.some((rx) => rx.test(name))) continue;
    const iface = interfaces[name];
    if (!iface) continue;
    for (const info of iface) {
      if (info.family === 'IPv4' && !info.internal) {
        result.push({ name, address: info.address });
      }
    }
  }

  return result;
}

function startServerWithAutoPort(address: string): Promise<{ url: string; port: number }> {
  return new Promise((resolve, reject) => {
    let startPort = store.get('lastPort') || PORT;
    let triedSavedPort = false;
    let port = startPort;
    const tryStart = (): void => {
      console.log(`[DEBUG] Attempting to start server at ${address}:${port}`);

      try {
        wss = new WebSocketServer({ host: address, port });

        wss.on('listening', () => {
          console.log(`[WS] Listening on ws://${address}:${port}`);
          store.set('lastPort', port);
          wss.on('connection', (ws) => {
            console.log('[WS] Client connected');
            clientConnected = true;
            mainWindow?.hide();

            ws.on('close', () => {
              console.log('[WS] Client disconnected');
              clientConnected = false;
              mainWindow?.show();
            });

            ws.on('message', handleClientMessage);
          });

          resolve({ url: `ws://${address}:${port}`, port });
        });

        wss.on('error', (err: any) => {
          console.error('[DEBUG] Server error:', err);
          if (err.code === 'EADDRINUSE' || err.code === 'EACCES') {
            if(!triedSavedPort){
              console.log(`[DEBUG] Saved port ${startPort} unavailable, trying from 8080`);
              triedSavedPort = true;
              port = PORT;
            } else {
              port += 1;
            }
            tryStart();
          } else if (err.code === 'EADDRNOTAVAIL') {
            console.log(`[DEBUG] Address ${address} not available, cannot bind`);
            reject(err);
          } else {
            reject(err);
          }
        });
      } catch (err) {
        reject(err);
      }
    };

    tryStart();
  });
}

function handleClientMessage(raw: any): void {
  try {
    const str = raw.toString();
    let msg: any;
    try {
      msg = JSON.parse(str);
    } catch {
      msg = { type: 'text', text: str };
    }

    if (msg.type === 'text' && msg.text) {
      robot.typeStringDelayed(msg.text, 0);
      if (msg.sendEnter) robot.keyTap('enter');
    } else if (msg.type === 'key' && msg.key) {
      if (msg.ctrl) robot.keyToggle('control', 'down');
      if (msg.alt) robot.keyToggle('alt', 'down');
      if (msg.shift) robot.keyToggle('shift', 'down');
      robot.keyTap(msg.key);
      if (msg.ctrl) robot.keyToggle('control', 'up');
      if (msg.alt) robot.keyToggle('alt', 'up');
      if (msg.shift) robot.keyToggle('shift', 'up');
    }
  } catch (err) {
    console.error(err);
  }
}

// --- Okno i tray ---
function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 500,
    height: 600,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  });

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }

  // mainWindow.webContents.openDevTools();

  // Zamknięcie = chowamy
  mainWindow.on('close', (event) => {
    if (!(app as any).isQuiting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });
}

function createTray(): void {
  tray = new Tray(join(__dirname, '../../resources/icon.png'));
  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Otwórz',
      click: () => mainWindow?.show()
    },
    {
      label: 'Wyjdź',
      click: () => {
        (app as any).isQuiting = true;
        app.quit();
      }
    }
  ]);
  tray.setToolTip('YoloConnect PC Server');
  tray.setContextMenu(contextMenu);

  tray.on('double-click', () => mainWindow?.show());
}

// --- IPC ---
ipcMain.handle('get-interfaces', () => getNetworkInterfaces());

ipcMain.handle('select-interface', (_event, address: string) => {
  console.log('[DEBUG] IPC select-interface called with address:', address);
  store.set('selectedInterface', address);
  return startServerWithAutoPort(address);
});

// --- START ---
app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.electron');
  app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window));

  app.setLoginItemSettings({
    openAtLogin: true,
    path: process.execPath
  });

  createWindow();
  createTray();

  // Sprawdź config
  const savedInterface = store.get('selectedInterface');

  console.log('Saved interface:', savedInterface);
  if (savedInterface) {
    try {
      const data = await startServerWithAutoPort(savedInterface);
      if (!clientConnected) mainWindow?.show();
      console.log('[DEBUG] Server started at:', data);
    } catch (err) {
      console.error('[DEBUG] Failed to start server:', err);
      mainWindow?.show();
    }
  } else {
    mainWindow?.show();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('get-saved-interface', () => {
  return store.get('selectedInterface') || '';
});
