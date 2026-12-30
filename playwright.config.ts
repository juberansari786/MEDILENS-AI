import {defineConfig} from '@playwright/test'
import {existsSync} from 'node:fs'
const localChrome=existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')
export default defineConfig({
 testDir:'tests/e2e',timeout:60000,reporter:'list',workers:2,
 use:{actionTimeout:7000,baseURL:'http://127.0.0.1:4173',channel:localChrome?'chrome':undefined,viewport:{width:390,height:844},reducedMotion:'reduce',locale:'en-IN',screenshot:'only-on-failure',launchOptions:{args:['--use-fake-device-for-media-stream']}},
 webServer:{command:'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',url:'http://127.0.0.1:4173',reuseExistingServer:true},
})

