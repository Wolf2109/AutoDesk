'use strict';
const {app,BrowserWindow,dialog,session,ipcMain,safeStorage,shell}=require('electron');
const path=require('node:path');
const {setupUpdates}=require('./updates.cjs');
const {start}=require('./server.cjs');
let server,win;
const origin='http://127.0.0.1:18743';
const prefs={nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true};
app.setPath('userData', path.join(app.getPath('appData'), 'AutoDesk'));
if(!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus();}});
  app.whenReady().then(async()=>{
    server=await start(path.join(__dirname,'www'));
    session.defaultSession.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
    app.on('web-contents-created',(_e,wc)=>{
      wc.on('will-navigate',(e,url)=>{if(!url.startsWith(origin+'/')&&url!=='about:blank'){e.preventDefault();try{const u=new URL(url),cfg=require('./package.json').build.publish?.[0];if(cfg&&u.origin==='https://github.com'&&u.pathname.startsWith('/'+cfg.owner+'/'+cfg.repo+'/releases/')&&/\/(AutoDesk-Setup\.exe|AutoDesk-Portable\.exe|AutoDesk\.apk)$/.test(u.pathname))shell.openExternal(u.href).catch(()=>{});}catch{}}});
      wc.on('will-attach-webview',e=>e.preventDefault());
      wc.setWindowOpenHandler(({url})=>{
        if(url==='https://www.bv-files.net/portal/home' && wc===win?.webContents){shell.openExternal(url).catch(()=>{});return {action:'deny'};}
        return url==='about:blank'?{action:'allow',overrideBrowserWindowOptions:{webPreferences:prefs,autoHideMenuBar:true}}:{action:'deny'};
      });
    });
    win=new BrowserWindow({width:1280,height:850,fullscreen:false,minWidth:360,minHeight:540,backgroundColor:'#111214',autoHideMenuBar:true,icon:path.join(__dirname,'www/assets/icons/icon-512.png'),webPreferences:{...prefs,preload:path.join(__dirname,'update-preload.cjs')}});
    ipcMain.handle('app:version', event=>{
      if(event.sender!==win.webContents || event.senderFrame!==win.webContents.mainFrame) return null;
      return require('./package.json').displayVersion || app.getVersion();
    });
    const fs = require('node:fs/promises');
    const crypto = require('node:crypto');
    ipcMain.handle('photo:credential', async (event, action, key, value) => {
      if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame || !event.senderFrame.url.startsWith(origin+'/')) throw Error('Access denied');
      if (typeof key !== 'string' || !key.startsWith('autodesk.photo.token.v1:') || key.length > 512) throw Error('Invalid key');
      const file = path.join(app.getPath('userData'), 'photo-token-'+crypto.createHash('sha256').update(key).digest('hex'));
      if (action === 'remove') { await fs.rm(file,{force:true}); return; }
      if (!safeStorage.isEncryptionAvailable() || (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')) throw Error('Zaštićeno skladište nije dostupno.');
      if (action === 'get') { try { return safeStorage.decryptString(await fs.readFile(file)); } catch(e) { if(e.code==='ENOENT') return ''; throw e; } }
      if (action === 'set' && typeof value === 'string' && value.length > 0 && value.length <= 512) { await fs.writeFile(file,safeStorage.encryptString(value),{mode:0o600}); return; }
      throw Error('Invalid action');
    });
    win.maximize();
    win.setMenuBarVisibility(false);
    win.webContents.on('before-input-event',(event,input)=>{
      if(input.type!=='keyDown'||input.isAutoRepeat)return;
      if(input.key==='F11'||(input.key==='Escape'&&win.isFullScreen())){
        event.preventDefault();
        win.setFullScreen(input.key==='F11'?!win.isFullScreen():false);
      }
    });
    win.webContents.on('did-finish-load',()=>{
      win.webContents.insertCSS('* { scrollbar-width: none !important; } *::-webkit-scrollbar { display: none !important; }').catch(e=>console.warn('Scrollbar CSS:',e.message));
    });
    await win.loadURL(origin+'/');
    setupUpdates(win);
  }).catch(e=>{dialog.showErrorBox('MotorCore OS',`Pokretanje nije uspelo: ${e.message}`);app.quit();});
  app.on('window-all-closed',()=>app.quit());
  app.on('before-quit',()=>{if(server)server.close();});
}
