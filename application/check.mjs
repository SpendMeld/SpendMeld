import {readFileSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const base='../apps/web/dist-mobile/'
assert.ok(readFileSync(base+'index.html','utf8').includes("connect-src 'none'"),'Expected a locked-down WebView')
const code=readdirSync(base+'assets').filter(f=>f.endsWith('.js')).map(f=>readFileSync(base+'assets/'+f,'utf8')).join('\n')
assert.ok(code.includes('outlay-private')&&!code.includes('VITE_API_ORIGIN')&&code.includes('X-Outlay')&&!/PGPASSWORD|DATABASE_URL|GOOGLE_CLIENT_SECRET|BACKUP_RECIPIENT|AGE-SECRET-KEY|TWILIO_API_KEY|TWILIO_VERIFY_SERVICE|postgresql:/i.test(code),'Unexpected API client in mobile build')
const config=JSON.parse(readFileSync('capacitor.config.json','utf8'))
assert.ok(!config.server.url&&!config.server.allowNavigation&&!config.server.cleartext)
assert.match(readFileSync('android/app/src/main/AndroidManifest.xml','utf8'),/android.permission.INTERNET"/)
console.log('Offline policy and build checks passed.')
