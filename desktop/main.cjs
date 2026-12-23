const { app, BrowserWindow, WebContentsView, session, ipcMain, dialog, shell } = require('electron')
const path = require('node:path')

const APP_URL = process.env.CUTREAL_APP_URL || 'https://bau-lcr.github.io/Cut-real/'
const APP_ORIGIN = new URL(APP_URL).origin
const DEV_ORIGINS = new Set([APP_ORIGIN, 'http://localhost:5173', 'http://127.0.0.1:5173'])
const AUTH_HOSTS = new Set(['vdgfrrdseqimbelgzsek.supabase.co', 'accounts.google.com', 'google.com', 'www.google.com', 'oauth2.googleapis.com'])
const TRACKER_HOSTS = [
  'doubleclick.net', 'googlesyndication.com', 'google-analytics.com',
  'googletagmanager.com', 'connect.facebook.net', 'analytics.tiktok.com',
  'hotjar.com', 'segment.io', 'segment.com', 'clarity.ms',
  'adnxs.com', 'scorecardresearch.com', 'quantserve.com',
  'criteo.com', 'criteo.net', 'taboola.com', 'outbrain.com', 'revcontent.com',
  'adsrvr.org', 'bidswitch.net', 'rubiconproject.com', 'pubmatic.com', 'openx.net',
  'moatads.com', 'appsflyer.com', 'adjust.com', 'mixpanel.com', 'amplitude.com',
  'fullstory.com', 'mouseflow.com', 'adsafeprotected.com', 'demdex.net', 'omtrdc.net',
]
let mainWindow
let browserView
let browserSession
let currentUrl = ''
let privateMode = true
let blockingEnabled = true
const installedSessions = new WeakSet()

function isHttpUrl(value) {
  try { return ['http:', 'https:'].includes(new URL(value).protocol) } catch { return false }
}
function isTrustedAppNavigation(value) {
  try { const url = new URL(value); return DEV_ORIGINS.has(url.origin) || AUTH_HOSTS.has(url.hostname.toLowerCase()) } catch { return false }
}
function assertTrustedSender(event) {
  const frameUrl = event.senderFrame?.url || ''
  let origin = ''
  try { origin = new URL(frameUrl).origin } catch {}
  if (!DEV_ORIGINS.has(origin)) throw new Error('Origen no autorizado para controlar el navegador.')
}
function safeBounds(value) {
  const number = (n) => Number.isFinite(Number(n)) ? Math.round(Number(n)) : 0
  return {
    x: Math.max(0, number(value?.x)),
    y: Math.max(0, number(value?.y)),
    width: Math.max(0, Math.min(10000, number(value?.width))),
    height: Math.max(0, Math.min(10000, number(value?.height))),
  }
}
function isTrackerRequest(rawUrl) {
  if (!blockingEnabled) return false
  try {
    const parsed = new URL(rawUrl)
    if (!['http:', 'https:'].includes(parsed.protocol)) return false
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
    return TRACKER_HOSTS.some((domain) => host === domain || host.endsWith('.' + domain))
  } catch { return false }
}
function installNetworkFilters(ses) {
  if (installedSessions.has(ses)) return
  installedSessions.add(ses)
  ses.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (details, callback) => {
    callback({ cancel: isTrackerRequest(details.url) })
  })
  ses.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false))
  ses.setPermissionCheckHandler(() => false)
  ses.on('will-download', async (_event, item) => {
    item.pause()
    const suggested = item.getFilename()
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Guardar archivo',
      defaultPath: path.join(app.getPath('downloads'), suggested),
      buttonLabel: 'Guardar',
    })
    if (result.canceled || !result.filePath) {
      item.cancel()
      mainWindow?.webContents.send('browser:download', { state: 'cancelled', filename: suggested })
      return
    }
    item.setSavePath(result.filePath)
    item.once('done', (_event, state) => {
      mainWindow?.webContents.send('browser:download', { state, filename: item.getFilename(), path: result.filePath })
    })
    item.resume()
  })
}
function getBrowserSession() {
  const partition = privateMode ? 'cutreal-private-session' : 'persist:cutreal-browser'
  browserSession = session.fromPartition(partition)
  installNetworkFilters(browserSession)
  return browserSession
}
function emitNavigation() {
  if (!browserView || browserView.webContents.isDestroyed()) return
  const url = browserView.webContents.getURL()
  if (!isHttpUrl(url)) return
  currentUrl = url
  mainWindow?.webContents.send('browser:navigation', {
    url,
    title: browserView.webContents.getTitle() || new URL(url).hostname,
    canGoBack: browserView.webContents.canGoBack(),
    canGoForward: browserView.webContents.canGoForward(),
  })
}
function createBrowserView(bounds) {
  if (browserView && !browserView.webContents.isDestroyed()) return browserView
  browserView = new WebContentsView({
    webPreferences: {
      session: getBrowserSession(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  })
  mainWindow.contentView.addChildView(browserView)
  browserView.setBounds(bounds)
  const contents = browserView.webContents
  // Hide Electron's product token to improve compatibility with sites that reject embedded Chromium user agents.
  contents.setUserAgent(contents.getUserAgent().replace(/\sElectron\/[\d.]+/gi, ''))
  contents.setWindowOpenHandler(({ url }) => {
    // Las ventanas emergentes no navegan automáticamente: evita pop-under y cadenas de anuncios.
    mainWindow?.webContents.send('browser:blocked-navigation', { url, reason: 'popup' })
    return { action: 'deny' }
  })
  contents.on('will-navigate', (event, url) => {
    if (!isHttpUrl(url)) event.preventDefault()
  })
  contents.on('will-redirect', (event, url, _isInPlace, isMainFrame) => {
    if (!isMainFrame) return
    try {
      const target = new URL(url)
      const host = target.hostname.toLowerCase()
      const hasCredentials = Boolean(target.username || target.password)
      const ipHost = /^\\d{1,3}(\\.\\d{1,3}){3}$/.test(host) || host.startsWith('[')
      const knownAdHost = isTrackerRequest(url)
      const deceptiveHost = host.startsWith('xn--') || host.includes('.xn--')
      if (hasCredentials || ipHost || deceptiveHost || knownAdHost) {
        event.preventDefault()
        mainWindow?.webContents.send('browser:blocked-navigation', { url, reason: 'suspicious-redirect' })
      }
    } catch { event.preventDefault() }
  })
  contents.on('did-navigate', emitNavigation)
  contents.on('did-navigate-in-page', emitNavigation)
  contents.on('page-title-updated', emitNavigation)
  contents.on('did-fail-load', (_event, code, description, validatedURL, isMainFrame) => {
    if (isMainFrame && code !== -3) {
      mainWindow?.webContents.send('browser:load-error', { code, description, url: validatedURL })
    }
  })
  contents.on('render-process-gone', (_event, details) => {
    mainWindow?.webContents.send('browser:load-error', { description: 'La página se cerró inesperadamente.', reason: details.reason })
  })
  return browserView
}
function destroyBrowserView() {
  if (!browserView) return
  try {
    mainWindow?.contentView.removeChildView(browserView)
    if (!browserView.webContents.isDestroyed()) browserView.webContents.close()
  } catch {}
  browserView = undefined
  currentUrl = ''
}
function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 980,
    minHeight: 680,
    backgroundColor: '#0b0d12',
    title: 'Cut-real 2',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  })
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isHttpUrl(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedAppNavigation(url)) {
      event.preventDefault()
      if (isHttpUrl(url)) shell.openExternal(url)
    }
  })
  mainWindow.loadURL(APP_URL)
  mainWindow.on('resize', () => {
    if (browserView) mainWindow.webContents.send('browser:bounds-needed')
  })
  mainWindow.on('closed', () => { destroyBrowserView(); mainWindow = null })
}

ipcMain.handle('browser:open', async (event, url, bounds) => {
  assertTrustedSender(event)
  if (!isHttpUrl(url)) throw new Error('Solo se permiten direcciones HTTP o HTTPS.')
  const view = createBrowserView(safeBounds(bounds))
  currentUrl = url
  await view.webContents.loadURL(url)
  emitNavigation()
  return { ok: true }
})
ipcMain.handle('browser:navigate', async (event, url) => {
  assertTrustedSender(event)
  if (!isHttpUrl(url)) throw new Error('Solo se permiten direcciones HTTP o HTTPS.')
  if (!browserView) throw new Error('El navegador todavía no está abierto.')
  currentUrl = url
  await browserView.webContents.loadURL(url)
  return { ok: true }
})
ipcMain.on('browser:set-bounds', (event, bounds) => {
  try { assertTrustedSender(event); browserView?.setBounds(safeBounds(bounds)) } catch {}
})
ipcMain.handle('browser:close', (event) => {
  assertTrustedSender(event)
  destroyBrowserView()
  return { ok: true }
})
ipcMain.handle('browser:back', (event) => {
  assertTrustedSender(event)
  if (browserView?.webContents.canGoBack()) browserView.webContents.goBack()
  return { ok: true }
})
ipcMain.handle('browser:forward', (event) => {
  assertTrustedSender(event)
  if (browserView?.webContents.canGoForward()) browserView.webContents.goForward()
  return { ok: true }
})
ipcMain.handle('browser:reload', (event) => {
  assertTrustedSender(event)
  browserView?.webContents.reload()
  return { ok: true }
})
ipcMain.handle('browser:get-page-content', async (event) => {
  assertTrustedSender(event)
  if (!browserView || browserView.webContents.isDestroyed()) throw new Error('No hay una página abierta.')
  const page = await browserView.webContents.executeJavaScript(`({
    url: location.href,
    title: document.title,
    text: (document.body?.innerText || '').slice(0, 16000)
  })`, true)
  return { url: String(page.url || currentUrl), title: String(page.title || ''), text: String(page.text || '') }
})
ipcMain.handle('browser:set-blocking', (event, enabled) => {
  assertTrustedSender(event)
  blockingEnabled = Boolean(enabled)
  return { enabled: blockingEnabled }
})
ipcMain.handle('browser:set-security-mode', (event, enabled) => {
  assertTrustedSender(event)
  const active = Boolean(enabled)
  blockingEnabled = active
  if (active) privateMode = true
  return { enabled: active, blockingEnabled, privateMode, vpn: 'not-configured' }
})
ipcMain.handle('browser:set-private-mode', async (event, enabled) => {
  assertTrustedSender(event)
  privateMode = Boolean(enabled)
  const bounds = browserView ? browserView.getBounds() : { x: 0, y: 0, width: 0, height: 0 }
  const url = currentUrl
  destroyBrowserView()
  if (url) {
    const view = createBrowserView(bounds)
    currentUrl = url
    await view.webContents.loadURL(url)
  }
  return { enabled: privateMode }
})
ipcMain.handle('browser:clear-data', async (event) => {
  assertTrustedSender(event)
  const ses = browserSession || getBrowserSession()
  await ses.clearStorageData({ storages: ['cookies', 'localstorage', 'indexdb', 'serviceworkers', 'cachestorage'] })
  await ses.clearCache()
  return { ok: true }
})

app.whenReady().then(createMainWindow)
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createMainWindow() })
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
