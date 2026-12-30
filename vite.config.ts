import {defineConfig} from 'vitest/config'
import react from '@vitejs/plugin-react'
import {localApi} from './server/local'
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
// Version the public shell only. Never cache account responses or patient images.
export default defineConfig({
 plugins:[react(),{name:'medilens-local-api',configureServer(s){s.middlewares.use(localApi(s.config.mode))},configurePreviewServer(s){s.middlewares.use(localApi(s.config.mode))}},{name:'medilens-offline',apply:'build',closeBundle(){
 const files=readdirSync('dist',{recursive:true,withFileTypes:true}).filter(f=>f.isFile()&&f.name!=='sw.js').map(f=>f.parentPath.replaceAll('\\','/').slice(4)+'/'+f.name)
 const sw=readFileSync('service-worker.js','utf8')
 const rev=createHash('sha256').update(sw+files.map(f=>createHash('sha256').update(readFileSync('dist'+f)).digest('hex')).join()).digest('hex').slice(0,12)
 writeFileSync('dist/sw.js',sw.replace('__REV__',rev).replace('/*SHELL*/[]',JSON.stringify(files)))
 }}],
 test:{include:['tests/**/*.test.{ts,tsx}','src/**/*.test.{ts,tsx}'],testTimeout:30000}
})
