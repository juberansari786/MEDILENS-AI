import {useState} from 'react'
import type {Meal,Profile,Schedule} from './model'
import {addDays,dateKey,timingTime,clock,dateAt} from './engine'
import {Field,Toggle,useT} from './ui'
import {ChevronDown,Clock3,Plus,Trash2} from 'lucide-react'
type Slot=[string,string,string,Meal?,number?]
export const slots:Slot[]=[
 ['After waking up','जागने के बाद','Uthne ke baad','wake',0],['Empty stomach','खाली पेट','Khaali pet'],
 ['Before breakfast','नाश्ते से पहले','Nashta se pehle','breakfast',-10],['With breakfast','नाश्ते के साथ','Nashta ke saath','breakfast',0],['After breakfast','नाश्ते के बाद','Nashta ke baad','breakfast',10],
 ['Mid morning','सुबह','Subah'],['Before lunch','दोपहर के खाने से पहले','Lunch se pehle','lunch',-10],['With lunch','दोपहर के खाने के साथ','Lunch ke saath','lunch',0],['After lunch','दोपहर के खाने के बाद','Lunch ke baad','lunch',10],['Afternoon','दोपहर','Dopahar'],
 ['Before evening snack','शाम के नाश्ते से पहले','Snacks se pehle','snack',-10],['After evening snack','शाम के नाश्ते के बाद','Snacks ke baad','snack',10],['Evening','शाम','Shaam'],
 ['Before dinner','रात के खाने से पहले','Dinner se pehle','dinner',-10],['With dinner','रात के खाने के साथ','Dinner ke saath','dinner',0],['After dinner','रात के खाने के बाद','Dinner ke baad','dinner',10],
 ['Before sleeping','सोने से पहले','Sone se pehle','sleep',-10],['Bedtime','सोते समय','Sote waqt','sleep',0],['Midnight','आधी रात','Aadhi raat'],['Custom time','अपना समय','Apna samay'],['Fixed interval','तय अंतराल','Fixed interval'],['As needed','ज़रूरत पर','Zarurat par']]
export function slotName(label:string,p:Profile){const slot=slots.find(s=>s[0]===label);return slot?slot[p.lang==='hi'?1:p.lang==='en'?0:2]:label}
export function newSchedule(p:Profile):Schedule{return {id:crypto.randomUUID(),label:'Custom time',time:'',enabled:true,frequency:'daily',start:dateKey(Date.now(),p.tz)}}
function Timing({p,s,update,remove}:{p:Profile;s:Schedule;update:(patch:Partial<Schedule>)=>void;remove?():void}){
 const t=useT(),[open,expand]=useState(true),[date,pick]=useState(''),[duration,setDuration]=useState(s.end?'date':'ongoing')
 const time=timingTime(p,s)
 const freq=s.frequency,slot=slots.find(a=>a[0]===s.label)
 const options={daily:t('Every day','हर दिन','Roz'),weekdays:t('Selected weekdays','हफ़्ते के दिन'),days:t('Every N days','हर कुछ दिन'),hours:t('Every N hours','हर कुछ घंटे'),dates:t('Calendar dates','चुनी तारीखें'),sos:t('As needed, no alarm','ज़रूरत पर, बिना अलार्म','Zarurat par, bina alarm')}
 const display=time?clock(dateAt(s.start||dateKey(Date.now(),p.tz),time,p.tz),p.tz,p.format12):'—'
 return <div className="timing stack">
 <div className="row"><button type="button" className="row grow" aria-expanded={open} onClick={()=>expand(!open)}><Clock3 size={21}/><b className="grow">{slotName(s.label,p)}{freq!=='sos'&&<small>{display}</small>}</b><ChevronDown size={18}/></button><Toggle label={slotName(s.label,p)} on={s.enabled} change={enabled=>update({enabled})}/></div>
 {open&&<>
 <Field label={t('Timing','समय का प्रकार','Timing')}><select value={s.label} onChange={e=>{
 const [label,,,meal,offset]=slots.find(x=>x[0]===e.target.value)!
 update({label,meal,offset,frequency:label==='Fixed interval'?'hours':label==='As needed'?'sos':['sos','hours'].includes(freq)?'daily':freq,time:label==='Midnight'?'00:00':s.time,every:undefined})
 }}>{slots.map(([k])=><option key={k} value={k}>{slotName(k,p)}</option>)}</select></Field>
 {s.meal?<div className="notice"><b>{p.routine[s.meal]} → {display}</b>
 {slot?.[4]!==0&&<Field label={(s.offset??0)<0?t('Minutes before','मिनट पहले','Minute pehle'):t('Minutes after','मिनट बाद','Minute baad')}><input type="number" min={1} max={1439} required list="offsets" value={s.offset?Math.abs(s.offset):''} onChange={e=>update({offset:Math.sign(slot?.[4]??1)*Number(e.target.value)})}/></Field>}</div>:freq!=='sos'&&<Field label={t('Time','समय','Samay')}><input type="time" required value={s.time} onChange={e=>update({time:e.target.value})}/></Field>}
 <Field label={t('Frequency','कितनी बार','Kitni baar')}><select value={freq} onChange={e=>{
 const frequency=e.target.value as Schedule['frequency']
 update({frequency,every:undefined,...(frequency==='sos'||frequency==='hours'?{label:frequency==='hours'?'Fixed interval':'As needed',meal:undefined,offset:undefined}:['hours','sos'].includes(freq)?{label:'Custom time'}:{})})
 }}>{Object.entries(options).map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></Field>
 {['days','hours'].includes(freq)&&<Field label={freq==='days'?t('Days between doses (2 for alternate days)','दिनों का अंतर (एक दिन छोड़कर के लिए 2)'):t('Hours apart','घंटों का अंतर')}><input required type="number" min={1} max={freq==='hours'?168:365} value={s.every??''} onChange={e=>update({every:+e.target.value})}/></Field>}
 {freq==='weekdays'&&<div className="wrap">{Array.from({length:7},(_,i)=>{
 const on=s.weekdays?.includes(i),day=new Intl.DateTimeFormat(p.lang==='hi'?'hi':'en',{weekday:'short',timeZone:'UTC'}).format(Date.UTC(2023,0,i+1))
 return <button key={i} type="button" aria-pressed={!!on} className={'chip '+(on?'selected':'')} onClick={()=>update({weekdays:on?s.weekdays?.filter(x=>x!==i):[...s.weekdays??[],i]})}>{day}</button>})}</div>}
 <div className="pair"><Field label={t('Start date','शुरुआत','Shuru')}><input type="date" required value={s.start} onChange={e=>update({start:e.target.value})}/></Field>
 <Field label={t('Duration','अवधि','Duration')}><select value={duration} onChange={e=>{setDuration(e.target.value);update({end:undefined})}}><option value="ongoing">{t('Ongoing','जारी')}</option><option value="date">{t('End date','अंतिम तारीख')}</option><option value="days">{t('Days','दिन')}</option><option value="weeks">{t('Weeks','हफ़्ते')}</option></select></Field></div>
 {duration==='date'&&<Field label={t('End date','अंतिम तारीख')}><input required type="date" min={s.start} value={s.end??''} onChange={e=>update({end:e.target.value})}/></Field>}
 {['days','weeks'].includes(duration)&&<Field label={t('Duration','अवधि')+' · '+(s.end??'')}><input key={s.start+duration} required min={1} max={520} type="number" onChange={e=>update({end:s.start&&+e.target.value>0?addDays(s.start,+e.target.value*(duration==='weeks'?7:1)-1):undefined})}/></Field>}
 {freq==='dates'&&<><Field label={t('Add a date','तारीख जोड़ें')}><input type="date" min={s.start} max={s.end} value={date} onChange={e=>pick(e.target.value)}/></Field><button type="button" className="btn secondary" disabled={!date||date<s.start||!!(s.end&&date>s.end)} onClick={()=>{update({dates:[...new Set([...(s.dates??[]),date])].sort()});pick('')}}><Plus/>{t('Add date','तारीख जोड़ें')}</button><div className="wrap">{s.dates?.map(d=><button key={d} type="button" className="chip" onClick={()=>update({dates:s.dates?.filter(x=>x!==d)})}>{d} ×</button>)}</div></>}
 {remove&&<button type="button" className="btn ghost danger" onClick={remove}><Trash2 size={18}/>{t('Remove time','समय हटाएँ')}</button>}
 </>}
 </div>
}
export function Schedules({p,list,change}:{p:Profile;list:Schedule[];change:(s:Schedule[])=>void}){
 const t=useT()
 return <section className="stack"><h2>{t('Schedule','समय तय करें','Dawa ka samay')}</h2><datalist id="offsets">{[5,10,15,20,30,45,60].map(n=><option key={n} value={n}/>)}</datalist>
 {list.map((s,i)=><Timing key={s.id} p={p} s={s} update={patch=>change(list.map((x,j)=>i===j?{...x,...patch}:x))} remove={list.length>1?()=>change(list.filter(x=>x!==s)):undefined}/>)}
 <button type="button" className="btn secondary" onClick={()=>change([...list,newSchedule(p)])}><Plus/>{t('Add another time','एक और समय','Aur samay jodein')}</button></section>
}
