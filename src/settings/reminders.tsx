import {useEffect,useState} from 'react'
import {Plus} from 'lucide-react'
import {getVoices} from '../engine'
import {edit,useProfile} from '../store'
import {Field,Toggle,Thumb,useT,failure} from '../ui'
import {PrefSwitch,TestAudio,usePref} from './common'
function Voice(){
 const {prefs:v,update}=usePref(),t=useT()
 const [all,set]=useState(getVoices)
 useEffect(()=>{
 const refresh=()=>set(getVoices())
 window.speechSynthesis?.addEventListener('voiceschanged',refresh)
 return()=>window.speechSynthesis?.removeEventListener('voiceschanged',refresh)
 },[])
 const voices=all.filter(x=>x.localService&&x.lang.toLowerCase().startsWith(v.voiceLang.slice(0,2)))
 return <section className="panel stack">
 <h2>{t('Voice','आवाज़','Voice')}</h2>
 <PrefSwitch name="voice" label={t('Voice reminders','बोलकर याद दिलाएँ','Bol kar yaad dilayein')}/>
 <p className="muted">{t('Spoken reminders play in the open app with a voice installed on the device.','ऐप खुला होने पर डिवाइस में मौजूद आवाज़ से याद दिलाया जाता है।','App khula ho to device par installed awaaz mein reminder aayega.')}</p>
 <Field label={t('Spoken language','आवाज़ की भाषा','Voice language')}><select value={v.voiceLang} onChange={e=>void update({voiceLang:e.target.value==='hi-IN'?'hi-IN':'en-IN',voiceName:''})}><option value="hi-IN">हिंदी</option><option value="en-IN">English</option></select></Field>
 <Field label={t('Device voice','डिवाइस की आवाज़','Device voice')}><select value={v.voiceName} onChange={e=>void update({voiceName:e.target.value})}>
 <option value="">{t('Automatic','स्वचालित','Automatic')}</option>
 {voices.map(x=><option key={x.voiceURI} value={x.name}>{x.name} ({x.lang})</option>)}
 </select></Field>
 {(!voices.length||v.voiceName&&!voices.some(x=>x.name===v.voiceName))&&<div className="notice">{t('No matching voice. Install a local voice or change the language.','आवाज़ नहीं मिली। स्थानीय आवाज़ इंस्टॉल करें या भाषा बदलें।','Voice nahi mili. Voice install karein ya language badlein.')}</div>}
 <Field label={t('Speaking speed','बोलने की गति','Bolne ki speed')}><select value={v.speed} onChange={e=>void update({speed:+e.target.value})}>{[.5,.75,1,1.25,1.5,1.75,2].map(x=><option key={x} value={x}>{x}×</option>)}</select></Field>
 <div className="pair">
 <Field label={t('Voice volume','आवाज़ स्तर','Awaaz')}><select value={v.volume} onChange={e=>void update({volume:+e.target.value})}>{[.1,.2,.3,.4,.5,.6,.7,.8,.9,1].map(x=><option key={x} value={x}>{x*100}%</option>)}</select></Field>
 <Field label={t('Play count','कितनी बार','Kitni baar')}><select value={v.repeat} onChange={e=>void update({repeat:+e.target.value})}>{[1,2,3].map(x=><option key={x}>{x}</option>)}</select></Field>
 </div>
 <TestAudio/>
 </section>
}
function Offsets(){
 const t=useT(),{prefs,update}=usePref(),[minutes,set]=useState('')
 const choices=Array.from(new Set([60,45,30,20,15,10,5,...prefs.offsets])).sort((a,b)=>b-a)
 function toggle(n:number){
 const offsets=prefs.offsets.includes(n)?prefs.offsets.filter(x=>x!==n):[...prefs.offsets,n]
 void update({offsets:offsets.sort((a,b)=>b-a)})
 }
 const [after,setAfter]=useState(String(prefs.followUp))
 return <section className="panel stack">
 <h2>{t('Advance reminders','पहले याद दिलाएँ','Pehle yaad dilayein')}</h2>
 <p>{t('Choose how many minutes before each dose to send a reminder. Select none for only the scheduled time.','हर खुराक से कितने मिनट पहले याद दिलाना है, चुनें। केवल तय समय के लिए सभी हटाएँ।','Kitne minute pehle reminder chahiye? Sirf dose ke time ke liye sab hata dein.')}</p>
 <div className="wrap">{choices.map(x=>{
 const on=prefs.offsets.includes(x)
 return <button type="button" className={'chip '+(on?'selected':'')} aria-pressed={on} key={x} disabled={!on&&prefs.offsets.length>=15} onClick={()=>toggle(x)}>{x} {t('min','मिनट','min')}</button>
 })}</div>
 <form className="stack" onSubmit={e=>{e.preventDefault();if(!prefs.offsets.includes(+minutes)&&prefs.offsets.length<15){toggle(+minutes);set('')}}}>
 <Field label={t('Other minutes before','अन्य मिनट पहले','Aur kitne minute pehle')}><input type="number" min="1" max="1440" required inputMode="numeric" value={minutes} onChange={e=>set(e.target.value)}/></Field>
 <button className="btn secondary" disabled={!minutes||prefs.offsets.includes(+minutes)||prefs.offsets.length>=15}><Plus/>{t('Add reminder','रिमाइंडर जोड़ें','Reminder jodein')}</button>
 </form>
 <form className="stack" onSubmit={e=>{e.preventDefault();void update({followUp:+after})}}>
 <Field label={t('If unconfirmed, remind again after (minutes, 0 for off)','पुष्टि न हो तो कितने मिनट बाद फिर याद दिलाएँ (0 पर बंद)','Confirm na ho to kitne minute baad yaad dilayein (0 se band)')}><input type="number" min="0" max="1440" required inputMode="numeric" value={after} onChange={e=>setAfter(e.target.value)}/></Field>
 {after!==String(prefs.followUp)&&<button className="btn secondary">{t('Save follow-up','फॉलो-अप सेव करें','Follow-up save karein')}</button>}
 </form>
 </section>
}
export function Reminders(){
 const {p,can,owner}=useProfile(),t=useT()
 const meds=p.medicines.filter(m=>!m.archived)
 return <>
 <section className="panel stack">
 <PrefSwitch name="reminders" label={t('All reminders','सभी रिमाइंडर','Sabhi reminders')}/>
 {!p.prefs.reminders&&<p className="notice">{t('Reminders are off for this profile. Your schedule is saved.','इस प्रोफ़ाइल के रिमाइंडर बंद हैं। समय सेव हैं।','Reminders band hain. Schedule save hai.')}</p>}
 <PrefSwitch name="sound" label={t('Alarm sound','अलार्म की आवाज़','Alarm ki awaaz')}/>
 <PrefSwitch name="vibrate" label={t('Vibration','कंपन','Vibration')} disabled={!navigator.vibrate}/>
 {!navigator.vibrate&&<small>{t('Vibration is unavailable in this browser.','यह ब्राउज़र कंपन का समर्थन नहीं करता।','Is browser mein vibration nahi hai.')}</small>}
 {owner&&<PrefSwitch name="showName" label={t('Include medicine names in notifications and voice','सूचना और आवाज़ में दवा का नाम शामिल करें','Notification aur voice mein dawa ka naam dikhayein')}/>}
 {p.prefs.showName&&<small>{t('Others may see names on the lock screen or hear them.','दूसरे लोग लॉक स्क्रीन पर नाम देख या सुन सकते हैं।','Lock screen par doosre log naam dekh ya sun sakte hain.')}</small>}
 </section>
 {can('medicines')&&meds.length>0&&<section className="panel stack">
 <h2>{t('Medicine schedules','दवा का समय','Dawa ka samay')}</h2>
 <small>{t('Turning a medicine off pauses its future schedule. Earlier records are kept.','बंद करने से आने वाले समय रुकेंगे। पुराने रिकॉर्ड बने रहेंगे।','Band karne se future schedule rukega. Purane records rahenge.')}</small>
 {meds.map(m=><div className="row" key={m.id}><Thumb med={m}/><span className="grow">{m.name}<small>{m.strength}</small></span><Toggle label={m.name+' '+m.strength} on={m.enabled} change={enabled=>void edit(q=>({...q,medicines:q.medicines.map(x=>x.id===m.id?{...x,enabled,updatedAt:Date.now()}:x)}),true,p.id).catch(failure)}/></div>)}
 </section>}
 <Offsets/><Voice/>
 </>
}
