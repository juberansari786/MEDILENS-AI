import {useState} from 'react'
import type {Preferences} from '../model'
import {edit,notify,useProfile} from '../store'
import {Setting,Toggle,useT,failure} from '../ui'
import {testVoice,testAlarm} from '../engine'
export function usePref(){
 const {p}=useProfile()
 const update=(change:Partial<Preferences>)=>edit(old=>({...old,prefs:{...old.prefs,...change}}),false,p.id).catch(failure)
 return {prefs:p.prefs,update}
}
type BoolKeys={ [K in keyof Preferences]:Preferences[K] extends boolean ? K : never }[keyof Preferences]
export function PrefSwitch({name,label,disabled}:{name:BoolKeys;label:string;disabled?:boolean}){
 const {prefs,update}=usePref()
 return <Setting label={label}><Toggle label={label} on={prefs[name]} disabled={disabled} change={x=>void update({[name]:x})}/></Setting>
}
export function TestAudio(){
 const {p}=useProfile(),t=useT()
 const [voice,wait]=useState(false),[played,mark]=useState(sessionStorage.getItem('medilens-alarm-tested')==='yes')
 return <>
 <div className="row"><strong className="grow">{t('Alarm sound','अलार्म की आवाज़','Alarm ki awaaz')}</strong><small>{played?t('Test played','परीक्षण चला','Test chal gaya'):t('Not tested','जाँच बाकी','Test baaki')}</small></div>
 <p className="muted">{t('Tap Test alarm to play two short tones. Check that you can hear them.','अलार्म जाँचें पर टैप करें। दोनों आवाज़ें सुनाई देनी चाहिए।','Alarm ki awaaz check karne ke liye Test alarm par tap karein.')}</p>
 <div className="wrap">
 <button type="button" className="btn secondary" onClick={async()=>{
 try{await testAlarm();mark(true);sessionStorage.setItem('medilens-alarm-tested','yes')}
 catch{notify(t('Sound unavailable. Check your browser and device volume.','आवाज़ उपलब्ध नहीं। ब्राउज़र और वॉल्यूम जाँचें।','Sound nahi chala. Volume aur browser check karein.'))}
 }}>{t('Test alarm','अलार्म जाँचें','Test alarm')}</button>
 <button type="button" disabled={voice} className="btn secondary" onClick={async()=>{
 wait(true)
 try{await testVoice(p)}catch{notify(t('Check voice volume and install a device voice in the selected language.','वॉल्यूम जाँचें और चुनी हुई भाषा की आवाज़ डिवाइस पर इंस्टॉल करें।','Volume check karein aur is language ki voice install karein.'))}finally{wait(false)}
 }}>{voice?'…':t('Test voice reminder','आवाज़ जाँचें','Voice check karein')}</button>
 </div>
 </>
}
