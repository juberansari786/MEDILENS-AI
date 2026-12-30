import type {Connect} from 'vite'
import {loadEnv} from 'vite'
import cloud from '../api/cloud'
import vision from '../api/vision'
import reminders from '../api/reminders'

// Reuse the same handlers as the deployment. Only the server process receives
// private settings. Vite's public client environment prefix remains unchanged.
export function localApi(mode:string):Connect.NextHandleFunction {
 const env=loadEnv(mode,process.cwd(),'')
 for(const key of ['VITE_APP_URL','VITE_VAPID_PUBLIC_KEY','SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','OPENAI_API_KEY','OPENAI_VISION_MODEL','OPENAI_REVIEW_MODEL','VAPID_PRIVATE_KEY','VAPID_SUBJECT','CRON_SECRET']){
 if(env[key])process.env[key]??=env[key]
 }
 const handlers=new Map([['/api/cloud',cloud],['/api/vision',vision],['/api/reminders',reminders]])
 return async(req,res,next)=>{
 const url=req.url?.split('?')[0]??''
 if(!url.startsWith('/api/'))return next()
 const handle=handlers.get(url)
 const fail=(code:number)=>{res.statusCode=code;res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');res.end(JSON.stringify({error:'request'}))}
 if(!handle)return fail(404)
 const max=url==='/api/vision'?3300000:4000000
 let length=0
 if(Number(req.headers['content-length'])>max)return fail(413)
 const chunks:Buffer[]=[]
 try{
 for await(const part of req){
 length+=part.length
 if(length>max)return fail(413)
 chunks.push(part)
 }
 const body=length?JSON.parse(Buffer.concat(chunks).toString('utf8')):undefined
 await handle(Object.assign(req,{body}),res)
 }catch(e){if(!res.headersSent)fail(e instanceof SyntaxError?400:503)}
 }
}
