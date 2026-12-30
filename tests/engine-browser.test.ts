// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {createProfile, dateAt, startReminders, reconcile, closeNotices, silenceDose, testVoice, localNotice} from '../src/engine'
import type {Profile} from '../src/model'

const date='2026-12-27'
const at=(time:string)=>dateAt(date,time,'Asia/Kolkata')
const show=vi.fn()
const registration={active:true,showNotification:show,getNotifications:vi.fn()}
let stop:(()=>void)|undefined

function plan():Profile{
 const p=createProfile('Test')
 p.prefs.sound=false
 p.prefs.vibrate=false
 p.prefs.followUp=2
 p.createdAt=at('07:58')
 p.medicines.push({
 id:'a',name:'Private name',strength:'Test',form:'Tablet',quantity:1,unit:'tablet',instructions:'',
 photos:[],details:{},enabled:true,schedules:[{id:'b',label:'Time',enabled:true,time:'08:00',start:date,frequency:'daily'}],
 createdAt:p.createdAt,updatedAt:p.createdAt,stock:10,low:5,
 })
 return reconcile(p,p.createdAt)
}

beforeEach(()=>{
 vi.useFakeTimers()
 vi.setSystemTime(at('07:59'))
 const storage=new Map<string,string>()
 vi.stubGlobal('localStorage',{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value)})
 vi.stubGlobal('Notification',{permission:'granted'})
 Object.defineProperty(document,'hidden',{configurable:true,value:false})
 Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:{getRegistration:async()=>registration}})
 registration.getNotifications.mockResolvedValue([])
})
afterEach(()=>{
 stop?.()
 stop=undefined
 vi.unstubAllGlobals()
 vi.clearAllMocks()
 vi.useRealTimers()
})

describe('foreground notification and alarm adapters',()=>{
 it('does not suppress an alarm when the user visited early, and keeps the follow-up independent',async()=>{
 const p=plan(), due=vi.fn()
 stop=startReminders(()=>[p],due)
 await vi.advanceTimersByTimeAsync(2000)
 silenceDose(p.doses[0].id)
 await vi.advanceTimersByTimeAsync(60000)
 expect(due).toHaveBeenCalledTimes(1)
 silenceDose(p.doses[0].id)
 await vi.advanceTimersByTimeAsync(50000)
 expect(due).toHaveBeenCalledTimes(1)
 await vi.advanceTimersByTimeAsync(70000)
 expect(due).toHaveBeenCalledTimes(2)
 expect(show).toHaveBeenCalledTimes(2)
 expect(JSON.stringify(show.mock.calls)).not.toContain('Private name')
 })
 it('does not replay the same alarm on a new mount or when the page returns to the foreground',async()=>{
 vi.setSystemTime(at('08:00'))
 const p=plan(), due=vi.fn()
 stop=startReminders(()=>[p],due)
 await vi.advanceTimersByTimeAsync(3000)
 stop()
 stop=startReminders(()=>[p],due)
 document.dispatchEvent(new Event('visibilitychange'))
 await vi.advanceTimersByTimeAsync(10000)
 expect(due).toHaveBeenCalledTimes(1)
 expect(show).toHaveBeenCalledTimes(1)
 })
 it('limits stock and expiry checks to one private inventory notice per profile day',async()=>{
 const p=plan(), due=vi.fn()
 p.medicines[0].expiry='2027-01-03'
 p.medicines[0].stock=2
 stop=startReminders(()=>[p],due)
 await vi.advanceTimersByTimeAsync(5000)
 expect(show).toHaveBeenCalledTimes(1)
 expect(show).toHaveBeenCalledWith('MediLens AI',expect.objectContaining({data:{url:'/medicines?stock=1&profile='+p.id}}))
 expect(JSON.stringify(show.mock.calls)).not.toContain('Private name')
 expect(localStorage.getItem('medilens-event-window')).not.toContain(p.id)
 expect(due).not.toHaveBeenCalled()
 })
 it('does not emit expired or denied notifications',async()=>{
 await localNotice('Old','a','/',Date.now()-1)
 vi.stubGlobal('Notification',{permission:'denied'})
 await localNotice('Disabled','b','/',Date.now()+10000)
 expect(show).not.toHaveBeenCalled()
 })
 it('closes only matching dose links on this origin',async()=>{
 const closed=vi.fn()
 registration.getNotifications.mockResolvedValue([
 '/dose/one?profile=p',location.origin+'/dose/two','/dose/other','https://invalid.invalid/dose/one','https://%','/medicines',
 ].map(url=>({data:{url},close:()=>closed(url)})))
 await closeNotices(new Set(['one','two']))
 expect(closed.mock.calls.flat()).toEqual(['/dose/one?profile=p',location.origin+'/dose/two'])
 })
 it('never uses a remote speech voice for sensitive reminders',async()=>{
 const speak=vi.fn()
 vi.stubGlobal('SpeechSynthesisUtterance',class {})
 vi.stubGlobal('speechSynthesis',{getVoices:()=>[{name:'Online',localService:false,lang:'en-IN'}],speak})
 await expect(testVoice(plan())).rejects.toThrow('installed on-device voice')
 expect(speak).not.toHaveBeenCalled()
 })
})
