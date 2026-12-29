import {useState} from 'react'
import {useNavigate} from 'react-router-dom'
import {Bell,ChevronDown,ChevronRight,CheckCheck,Clock3,Check,CircleAlert,Plus,ScanLine,Utensils,UsersRound,CalendarDays,Pill,History,Sunrise,Sun,Moon} from 'lucide-react'
import {useApp,useProfile,edit,select} from './store'
import {useTime,Avatar,useT,Sheet,Item,displayDate,Thumb,statuses,failure} from './ui'
import {clock,dateKey,doseStatus,expiryAlert,mealChange} from './engine'
import type {Profile,Medicine,Meal,Dose} from './model'
import {slotName} from './Schedules'
import Art from './Art'
export const live=(p:Profile,d:Dose)=>!d.cancelled&&p.medicines.some(m=>m.id===d.medicineId&&m.enabled&&!m.archived&&m.schedules.some(s=>s.id===d.scheduleId&&s.enabled))
export function upNext(p:Profile,now:number){
 return p.doses.find(d=>!d.confirmedAt&&!d.missed&&d.at>now-3600000&&live(p,d))
}
export function Alerts({m,p}:{m:Medicine;p:Profile}){
 const t=useT(),expiry=expiryAlert(m,p.tz)
 return <>{m.stock!=null&&m.stock<=m.low&&<small className="warning">{t('Low stock','स्टॉक कम है','Stock kam hai')} · {m.stock} {m.unit}</small>}
 {expiry!=null&&<small className="danger">{expiry==='expired'?t('Expired batch','एक्सपायर बैच','Expired batch'):t('Expiry','एक्सपायरी')} · {m.expiry}</small>}
 {m.refill&&m.refill<=dateKey(Date.now(),p.tz)&&<small className="warning">{t('Refill reminder','रीफिल का समय')}</small>}</>
}
export function DoseRow({d,history=false}:{d:Dose;history?:boolean}){
 const {p,owner}=useProfile(),nav=useNavigate(),t=useT(),m=p.medicines.find(m=>m.id===d.medicineId)
 const status=doseStatus(d)
 return <button className="dose-row row" onClick={()=>nav(owner?'/dose/'+d.id:'/medicines/'+d.medicineId)}>
 <Thumb med={m}/><span className="grow"><b>{d.name} {d.strength}</b><small>{d.quantity} {d.unit} · {slotName(d.label,p)}</small>
 {d.instructions&&<small>{d.instructions}</small>}
 {history&&<small>{d.method==='visual'?t('Photo compared','फोटो मिलान'):d.method==='manual'?t('Self-reported','खुद दर्ज'):''} {d.comparison&&' · '+d.comparison}</small>}</span>
 <span className="dose-time">{clock(d.at,p.tz,p.format12)}<small className={status}>{status==='confirmed'?<Check size={15}/>:status==='upcoming'?<Clock3 size={14}/>:<CircleAlert size={14}/>}{t(...statuses[status])}</small>
 {history&&d.confirmedAt&&<small>{clock(d.confirmedAt,p.tz,p.format12)}</small>}</span></button>
}
function MealSheet({close}:{close:()=>void}){
 const {p}=useProfile(),t=useT(),[meal,set]=useState<Meal>('breakfast'),[time,update]=useState(()=>clock(Date.now(),p.tz,false))
 const proposed=time?mealChange(p,meal,time):p
 const changed=proposed.doses.filter(d=>p.doses.find(x=>x.id===d.id)?.at!==d.at)
 return <Sheet title={t('Log a meal','खाना दर्ज करें','Khaana log karein')} close={close}>
 <select aria-label={t('Meal','भोजन')} value={meal} onChange={e=>set(e.target.value as Meal)}>
 <option value="breakfast">{t('Breakfast','नाश्ता')}</option><option value="lunch">{t('Lunch','दोपहर का भोजन')}</option><option value="snack">{t('Snack','शाम का नाश्ता')}</option><option value="dinner">{t('Dinner','रात का खाना')}</option></select>
 <input type="time" aria-label={t('Actual meal time','भोजन का समय')} value={time} onChange={e=>update(e.target.value)}/>
 <p>{changed.length?t('Review the adjusted times before applying.','बदले समय लागू करने से पहले जाँचें।'):t('No reminder times will change.','कोई समय नहीं बदलेगा।')}</p>
 {changed.map(d=><div className="row" key={d.id}>{d.name} → {displayDate(d.at,p.tz,p.lang,true)} {clock(d.at,p.tz,p.format12)}</div>)}
 <button className="btn" disabled={!time} onClick={()=>edit(q=>mealChange(q,meal,time)).then(close).catch(failure)}>{t('Confirm meal and times','खाना और समय पक्का करें','Confirm karein')}</button></Sheet>
}
export default function Dashboard(){
 const {p,can,owner}=useProfile(),rows=useApp(s=>s.rows),nav=useNavigate(),t=useT(),now=useTime(1000),[sheet,show]=useState('')
 const today=dateKey(now,p.tz),hour=+clock(now,p.tz,false).slice(0,2)
 const day=p.doses.filter(d=>!d.cancelled&&dateKey(d.at,p.tz)===today),done=day.filter(d=>d.confirmedAt).length,missed=day.filter(d=>d.missed).length
 const overdue=day.filter(d=>!d.confirmedAt&&d.at<=now&&!d.missed).length,next=upNext(p,now)
 const meds=p.medicines.filter(m=>!m.archived),med=meds.find(m=>m.id===next?.medicineId)
 const alerts=meds.filter(m=>expiryAlert(m,p.tz)!=null||m.stock!=null&&m.stock<=m.low||m.refill&&m.refill<=today)
 const groups=[t('Early morning','सुबह जल्दी'),t('Breakfast','नाश्ता'),t('Afternoon','दोपहर'),t('Evening','शाम'),t('Dinner','रात का खाना'),t('Bedtime','सोने का समय')]
 const group=(d:Dose)=>{const h=+clock(d.at,p.tz,false).slice(0,2);return [7,11,16,19,22,24].findIndex(x=>h<x)}
 const close=()=>show('')
 const minutes=next?Math.ceil((next.at-now)/60000):0
 return <div className="stack home">
 <div className="row home-head">
 <button className="row grow" onClick={()=>show('profiles')}><Avatar p={p}/><span><small>{displayDate(now,p.tz,p.lang)}</small>
 <b>{hour<12?t('Good morning','सुप्रभात','Good morning'):hour<17?t('Good afternoon','नमस्ते','Namaste'):t('Good evening','शुभ संध्या','Namaste')}, {p.name.split(' ')[0]} <ChevronDown size={17}/></b></span></button>
 <button className="icon-btn bell" onClick={()=>show('alerts')} aria-label={t('Notifications','सूचनाएँ')}><Bell/>{!!(overdue+alerts.length)&&<i/>}</button></div>
 {!can('schedule')&&!can('medicines')&&!can('reminders')?<p>{t('This profile has limited shared access.','इस प्रोफ़ाइल में सीमित अनुमति है।')}</p>:<>
 {!meds.length?<section className="empty-home">
 <Art/><div className="stack"><h1>{t('Your first medicine','आपकी पहली दवा','Aapki pehli dawa')}</h1>
 <p>{t('Scan a medicine pack or enter the details to set your first reminder.','पैक स्कैन करें या रिमाइंडर के लिए जानकारी भरें।','Pehla reminder banane ke liye pack scan karein ya details bharein.')}</p>
 {can('medicines')&&<button className="btn" onClick={()=>nav('/add')}><Plus/>{t('Add medicine','दवा जोड़ें','Dawa jodein')}</button>}
 </div></section>:<>
 <div className="home-grid">
 <section className="progress-card">
 <h2>{t('Today’s progress','आज की प्रगति','Aaj ki progress')}</h2>
 <div className="row"><div className="ring">
 <svg viewBox="0 0 108 108" aria-hidden="true"><circle cx="54" cy="54" r="46"/><circle cx="54" cy="54" r="46" pathLength="100" strokeDasharray="100" strokeDashoffset={100-100*done/(day.length||1)}/></svg>
 <strong>{done}/{day.length}</strong></div>
 <div className="stats grow">{[[done,t('Confirmed','ले ली','Le li')],[day.length-done-overdue-missed,t('Upcoming','आने वाली','Aane wali')],[overdue,t('Unconfirmed','पुष्टि बाकी','Baaki')],[missed,t('Missed','छूट गई','Chhoot gayi')]].map(([n,label])=><small className="row" key={label}><b>{n}</b>{label}</small>)}</div></div>
 </section>
 {next?<section className="next stack"><div className="row"><h2 className="grow">{minutes>0?t('Next medicine','अगली दवा','Agli dawa'):t('Due now','दवा का समय','Dawa ka samay')}</h2><Clock3/></div>
 <div className="row"><Thumb med={med}/><div><h3>{next.name} {next.strength}</h3><p>{next.quantity} {next.unit} · {slotName(next.label,p)}</p>{next.instructions&&<p>{next.instructions}</p>}</div></div>
 <div><strong className="big-time">{clock(next.at,p.tz,p.format12)}</strong>
 <p>{dateKey(next.at,p.tz)!==today?displayDate(next.at,p.tz,p.lang):minutes>0?minutes+t(' min remaining',' मिनट बाकी',' minute baaki'):t('Awaiting confirmation','पुष्टि बाकी','Confirmation baaki')}</p></div>
 {owner&&<button className="btn" onClick={()=>nav('/dose/'+next.id)}><ScanLine/>{t('Check medicine','दवा जाँचें','Dawa check karein')}</button>}</section>:<div className="panel stack"><CheckCheck/><h2>{day.length&&done===day.length?t('All recorded today','आज सभी दर्ज हैं'):t('No upcoming doses','आगे कोई खुराक नहीं')}</h2><button className="btn secondary" onClick={()=>nav('/medicines')}>{t('Review medicines','दवाएँ देखें')}</button></div>}</div>
 {can('medicines')&&<div className="pair"><button className="btn secondary" onClick={()=>nav('/add')}><Plus/>{t('Add medicine','दवा जोड़ें','Dawa jodein')}</button><button className="btn secondary" onClick={()=>nav('/add/camera')}><ScanLine/>{t('Scan medicine','स्कैन करें','Dawa scan')}</button></div>}
 </>}
 {!!alerts.length&&<button className="row notice" onClick={()=>show('alerts')}><CircleAlert/>{t('Check stock and expiry','स्टॉक और एक्सपायरी जाँचें')} ({alerts.length})<ChevronRight/></button>}
 <section><div className="row"><h2 className="grow">{t('Today’s schedule','आज का समय','Aaj ka schedule')}</h2>
 {owner&&!p.prefs.senior&&<button className="btn ghost" onClick={()=>show('meal')}><Utensils size={18}/>{t('Log meal','खाना दर्ज करें','Meal')}</button>}</div>
 {!day.length?<div className="empty row"><CalendarDays/>{t('No doses scheduled today','आज कोई खुराक तय नहीं है','Aaj koi dose nahi hai')}</div>:groups.map((g,i)=>{
 const list=day.filter(d=>group(d)===i),Icon=i<2?Sunrise:i<4?Sun:Moon
 return list.length?<div className="group" key={g}><h3 className="row"><Icon size={18}/>{g}</h3>{list.map(d=><DoseRow key={d.id} d={d}/>)}</div>:null
 })}</section></>}
 {!p.prefs.senior&&owner&&!meds.length&&<Item icon={<Bell/>} label={t('Set up reminders','रिमाइंडर सेट करें','Reminders set karein')} detail={t('Check sound, camera and notifications','आवाज़, कैमरा और सूचनाएँ जाँचें')} action={()=>nav('/profile/permissions')}/>}
 {p.prefs.senior&&<Item icon={<History/>} label={t('Today’s record','आज का रिकॉर्ड','Aaj ka record')} action={()=>nav('/history')}/>}
 {sheet==='meal'&&<MealSheet close={close}/>}
 {sheet==='profiles'&&<Sheet title={t('Switch profile','प्रोफ़ाइल बदलें','Profile badlein')} close={close}>{rows.map(r=><button key={r.profile.id} className="row" onClick={()=>select(r.profile.id).then(close).catch(failure)}><Avatar p={r.profile}/>{r.profile.name}{p.id===r.profile.id&&<Check/>}</button>)}<Item icon={<UsersRound/>} label={t('Manage family','परिवार का प्रबंधन','Family manage karein')} action={()=>nav('/profile/family')}/></Sheet>}
 {sheet==='alerts'&&<Sheet title={t('Notifications','सूचनाएँ')} close={close}>{alerts.map(m=><button className="row" key={m.id} onClick={()=>nav('/medicines/'+m.id)}><Pill/><span>{m.name}<Alerts m={m} p={p}/></span></button>)}{day.filter(d=>d.at<=now&&!d.confirmedAt&&!d.missed).map(d=><DoseRow key={d.id} d={d}/>)}{!overdue&&!alerts.length&&<p>{t('Nothing needs your attention.','कोई नई सूचना नहीं है।')}</p>}<Item icon={<Bell/>} label={t('Reminder settings','रिमाइंडर सेटिंग')} action={()=>nav('/profile/reminders')}/></Sheet>}
 </div>
}
