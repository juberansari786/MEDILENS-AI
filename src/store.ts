import {create} from 'zustand'
import type {Lang,Profile} from './model'
import {read,write,clear,type Library,type Row} from './storage'
import {startAuth,type AuthUser} from './cloud/auth'
import {fetchProfiles,pushProfile,deleteProfile} from './cloud/sync'
import {createProfile,reconcile} from './engine'

interface State extends Library{
 user:AuthUser|null;ready:boolean;lang:Lang;online:boolean;syncing:boolean;issue:string;toast:string
}
export const useApp=create<State>(()=>({rows:[],version:0,active:'',user:null,ready:false,lang:'en',online:navigator.onLine,syncing:false,issue:'',toast:''}))
const state=useApp.getState,set=useApp.setState
const account=()=>state().user?.id??'device'
let toastTimer:number
export function notify(toast:string){set({toast});clearTimeout(toastTimer);toastTimer=window.setTimeout(()=>set({toast:''}),4200)}
let queue:Promise<unknown>=Promise.resolve()
function serialize<T>(fn:()=>Promise<T>){
 const result=queue.then(fn,fn)
 queue=result.catch(()=>{})
 return result
}
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('medilens-refresh'):undefined
function apply(lib:Library){
 const active=lib.rows.find(r=>r.profile.id===lib.active)??lib.rows[0]
 set({...lib,active:active?.profile.id??'',lang:active?.profile.lang??state().lang})
}
async function save(rows:Row[],active=state().active){
 const key=account()
 try{
 const lib=await write(key,{rows,active,version:state().version})
 if(account()!==key)return
 apply(lib);channel?.postMessage('refresh')
 }catch(e){
 if(e instanceof Error&&e.message==='stale'){apply(await read(key));notify('Data changed in another tab. Check the latest record before trying again.')}
 else notify('Could not save on this device. Check available storage and retry.')
 throw e
 }
}
function local(fn:()=>Promise<void>){
 const key=account()
 return serialize(async()=>{if(key!==account())throw Error('Account changed');await fn()}).then(()=>{scheduleSync()})
}
export function addProfile(name:string,lang:Lang,relation='Myself'){
 const profile={...createProfile(name,lang),relation}
 return local(()=>save([...state().rows,{profile,revision:0,dirty:!!state().user,owner:true,permissions:[]}],profile.id))
}
export function select(id:string){return serialize(()=>save(state().rows,id))}
export function edit(fn:(p:Profile)=>Profile,generate=false,profileId=state().active){
 return local(async()=>{
 const old=state().rows.find(r=>r.profile.id===profileId)
 if(!old)throw Error('Profile unavailable')
 const updated=fn(old.profile)
 if(updated===old.profile)return
 const profile=generate?reconcile(updated):updated
 await save(state().rows.map(r=>r===old?{...r,profile,dirty:!!state().user}:r))
 })
}
export function removeProfile(id:string){
 return local(async()=>{
 const row=state().rows.find(r=>r.profile.id===id)
 if(!row?.owner)throw Error('No access')
 if(row.revision>0)await deleteProfile(id)
 await save(state().rows.filter(r=>r!==row),state().active===id?'':state().active)
 })
}
let timer:number
function scheduleSync(){if(state().user){clearTimeout(timer);timer=window.setTimeout(()=>void sync(),700)}}
export async function sync(discardId=''){
 if(state().syncing||!state().user||!navigator.onLine)return
 const key=account()
 set({syncing:true})
 try{
 for(const r of state().rows){
 if(!r.dirty||r.profile.id===discardId||key!==account())continue
 const rev=await pushProfile(r.profile,r.revision)
 await serialize(async()=>{
 if(key!==account())return
 await save(state().rows.map(x=>x.profile.id===r.profile.id?{...x,dirty:x!==r,revision:rev}:x))
 })
 }
 const remote=await fetchProfiles()
 await serialize(async()=>{
 if(key!==account())return
 const rows=state().rows
 const next:Row[]=remote.map(r=>{
 const prev=rows.find(x=>x.profile.id===r.profile.id)
 if(prev?.dirty&&prev.profile.id!==discardId)return prev
 return r
 })
 for(const r of rows)if(r.dirty&&r.owner&&!r.revision&&!next.some(x=>x.profile.id===r.profile.id))next.push(r)
 await save(next)
 set({issue:''})
 })
 }catch(e){if(key===account())set({issue:e instanceof Error&&e.message==='conflict'?'conflict':'offline'})}
 finally{if(account()===key)set({syncing:false})}
}
export async function eraseCache(){
 const key=account()
 await serialize(async()=>{await clear(key);apply(await read(key));channel?.postMessage('refresh')})
}
export function refreshPlans(){
 const now=Date.now()
 for(const r of state().rows)if(r.owner&&(!r.profile.projectedThrough||r.profile.projectedThrough<now+28*86400000))
 void edit(p=>reconcile(p,now),false,r.profile.id).catch(()=>{})
}
export function boot(){
 let last:string|undefined
 startAuth((user)=>{
 const key=user?.id??'device'
 if(key===last)return
 const old=last;last=key
 void serialize(async()=>{
 set({ready:false,user,rows:[],active:'',version:0,issue:'',syncing:false})
 if(old&&old!=='device')await clear(old)
 apply(await read(key))
 if(user&&navigator.onLine&&!state().rows.length) {
 try{await save(await fetchProfiles())}catch{set({issue:'offline'})}
 }
 set({ready:true})
 refreshPlans()
 if(user&&state().rows.length)scheduleSync()
 }).catch(()=>set({issue:'storage',ready:true}))
 })
 if(channel)channel.onmessage=()=>void serialize(async()=>apply(await read(account())))
 window.addEventListener('offline',()=>set({online:false}))
 window.addEventListener('online',()=>{set({online:true});void sync()})
 window.addEventListener('focus',()=>{refreshPlans();if(state().user)void sync()})
 setInterval(()=>{if(!document.hidden){refreshPlans();if(state().user)void sync()}},300000)
}
export function useProfile(){
 const rows=useApp(s=>s.rows),id=useApp(s=>s.active)
 const r=rows.find(x=>x.profile.id===id)!
 return {...r,p:r.profile,can:(permission:string)=>r.owner||r.permissions.includes(permission)}
}
