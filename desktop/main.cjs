const { app, BrowserWindow, dialog, shell } = require('electron');
const { URL } = require('node:url');

const toolsUrl = 'https://hanvikaits.onrender.com/tools';
const trustedOrigin = new URL(toolsUrl).origin;

function createWindow() {
    const window = new BrowserWindow({
        width: 1280,
        height: 900,
        minWidth: 720,
        minHeight: 600,
        autoHideMenuBar: true,
        title: 'Desktop Website',
        webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
        },
    });

    window.webContents.setWindowOpenHandler(({ url }) => {
        try {
            const target = new URL(url);
            if (target.origin !== trustedOrigin
                && ['https:', 'mailto:', 'tel:'].includes(target.protocol)) {
                void shell.openExternal(target.href).catch((error) => {
                    console.error('Could not open external link:', error);
                });
            }
        } catch (error) {
            console.error('Blocked an invalid external link:', error);
        }
        return { action: 'deny' };
    });

    window.webContents.on('will-navigate', (event, url) => {
        try {
            if (new URL(url).origin !== trustedOrigin) event.preventDefault();
        } catch {
            event.preventDefault();
        }
    });

    window.loadURL(toolsUrl).catch((error) => {
        console.error('Could not load Hanvika tools:', error);
        dialog.showErrorBox(
            'Unable to open Desktop Website',
            'Check your internet connection and try opening the app again.',
        );
    });
}

app.whenReady().then(createWindow).catch((error) => {
    console.error('Could not start Desktop Website:', error);
    dialog.showErrorBox('Unable to start Desktop Website', error.message);
    app.quit();
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
