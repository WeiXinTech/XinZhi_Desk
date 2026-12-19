/** Synthetic signed-bundle regression; company self-signing qualification uses exact built App bytes separately. */
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {chmod,copyFile,mkdir,readdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {promisify} from 'node:util'
import {verifyXinZhiMacUpdate} from '../../../../aig/desktop/mac-update-identity.mjs'
import {xinZhiReleaseIdentity} from '../../../../aig/desktop/release-identity.mjs'

assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64')
const root=process.argv[2]
const identity=xinZhiReleaseIdentity('beta')
const version='0.1.0-beta.3',target={...identity,version,arch:'arm64'}
const execute=promisify(execFile)
const run=(command,args)=>execute(command,args,{timeout:10_000,maxBuffer:1024*1024})
const app=join(root,'XinzhiBeta.app'),contents=join(app,'Contents')
const executable=join(contents,'MacOS',identity.executable),metadata=join(contents,'Resources','app.asar')
await mkdir(join(contents,'MacOS'),{recursive:true})
await mkdir(join(metadata,'dsh'),{recursive:true})
await writeFile(join(contents,'Info.plist'),JSON.stringify({CFBundleIdentifier:identity.appId,CFBundleExecutable:identity.executable,
 CFBundleShortVersionString:version,CFBundlePackageType:'APPL',CFBundleVersion:'1'}))
await run('/usr/bin/plutil',['-convert','xml1',join(contents,'Info.plist')])
await writeFile(join(metadata,'package.json'),JSON.stringify({version,name:identity.packageName,dshDesktopAppId:identity.appId,
 xinzhiReleaseChannel:'beta',dshDesktopUpdateChannel:'nightly',xinzhiSigningMode:'self-signed'}))
await writeFile(join(metadata,'dsh','desktop-runtime.json'),JSON.stringify({schemaVersion:1,platform:'darwin',arch:'arm64'}))
const architectures=(await run('/usr/bin/lipo',['-archs',process.execPath])).stdout.trim().split(/\s+/u)
if(architectures.length===1)await copyFile(process.execPath,executable)
else await run('/usr/bin/lipo',[process.execPath,'-thin','arm64','-output',executable])
await chmod(executable,0o755)
await run('/usr/bin/codesign',['--force','--sign','-','--identifier',identity.appId,
 '--requirements',`=designated => identifier "${identity.appId}"`,app])
const zip=join(root,'signed.zip')
await run('/usr/bin/ditto',['-c','-k','--norsrc','--noextattr','--keepParent',app,zip])
await verifyXinZhiMacUpdate(zip,target,app)
await assert.rejects(verifyXinZhiMacUpdate(zip,{...target,version:'0.1.0-beta.4'},app),/confirmed version/)
assert.deepEqual((await readdir(root)).filter(name=>name.startsWith('xinzhi-update-')),[])
console.log('Synthetic native signature/confirmed-version/cleanup regression passed; no self-signing qualification claimed.')
