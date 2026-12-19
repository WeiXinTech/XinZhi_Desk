/** Private EX01 entry; electron-builder copies this file beside the original lib/main.js. */
import { app, ipcMain } from 'electron'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { readDeployment } from './deployment.mjs'
import { prepareRuntime, readXinZhiToolsScope, switchXinZhiToolsScope, validateXinZhiLocalTestHome } from './runtime.mjs'
import { xinZhiReleasePresentation } from './presentation.mjs'
import { xinZhiReleaseIdentity } from './release-identity.mjs'

process.env.DSH_DESKTOP_REGISTER_DSH_PROTOCOL = '0'
const manifest = app.isPackaged ? JSON.parse(readFileSync(join(app.getAppPath(), 'package.json'), 'utf8')) : {}
const localTest = manifest.dshDesktopLocalTest === true
if (localTest) validateXinZhiLocalTestHome(process.env.CFFIXED_USER_HOME, app.getPath('appData'))
if (app.isPackaged && process.platform === 'win32' && manifest.xinzhiSigningMode === 'self-signed') {
  const { default: updater } = await import('electron-updater')
  const { installXinZhiWindowsUpdateVerifier } = await import('./windows-update-identity.mjs')
  installXinZhiWindowsUpdateVerifier(updater.autoUpdater, xinZhiReleaseIdentity(manifest.xinzhiReleaseChannel), manifest.xinzhiWindowsSigning)
}
if (app.isPackaged && process.platform === 'darwin' && manifest.xinzhiSigningMode === 'self-signed') {
  const { default: updater } = await import('electron-updater')
  const { installXinZhiMacUpdateVerifier } = await import('./mac-update-identity.mjs')
  if (localTest) {
    // The pinned updater derives its default cache from Node's real home, independently of macOS appData.
    const { DownloadedUpdateHelper } = await import('electron-updater/out/DownloadedUpdateHelper.js')
    updater.autoUpdater.downloadedUpdateHelper = new DownloadedUpdateHelper(join(process.env.CFFIXED_USER_HOME, 'Library/Caches/xinzhi-local-updater'))
  }
  installXinZhiMacUpdateVerifier(updater.autoUpdater, { ...xinZhiReleaseIdentity(manifest.xinzhiReleaseChannel), localTest }, join(process.resourcesPath, '../..'))
}
process.env.DSH_DESKTOP_PRESENTATION = JSON.stringify(xinZhiReleasePresentation(manifest.xinzhiReleaseChannel))
// Individual release JSON is copied by native extraResources, outside the ASAR file walk.
const deployment = readDeployment(app.isPackaged
  ? join(process.resourcesPath, 'aig', 'deployment.json')
  : new URL('./deployment.json', import.meta.url), { allowLoopbackHttp: localTest })
const toolsRoot = app.isPackaged ? join(process.resourcesPath, 'aig', 'xinzhi-tools') : fileURLToPath(new URL('../xinzhi-tools', import.meta.url))
const paths = await prepareRuntime({
  app,
  deployment,
  toolsRoot,
  loadProfileApi: async () => {
    const dsh = app.isPackaged ? join(app.getAppPath(), 'dsh')
      : process.env.DSH_DESKTOP_DSH_DIR ?? join(app.getAppPath(), '.desktop-build', 'development', 'project')
    const installAnchor = join(dsh, 'package.json')
    const runtimeRequire = createRequire(installAnchor)
    const { initProfile, loadProfileDirectory } = await import(pathToFileURL(runtimeRequire.resolve('@deepseek-ai/dsh-app-boot')).href)
    return { initProfile, loadProfileDirectory, installAnchor }
  },
})
ipcMain.handle('dsh-desktop:xinzhi-tools-scope', () => readXinZhiToolsScope(paths.home))
ipcMain.handle('dsh-desktop:xinzhi-tools-scope-set', (_event, scope) => {
  if (scope !== 'client' && scope !== 'global') throw new Error('XinZhi tools: invalid install scope')
  switchXinZhiToolsScope({ home: paths.home, toolsRoot, scope })
  return scope
})
await import('../main.js')
