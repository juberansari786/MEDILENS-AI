import {useState,useEffect,useRef,Suspense,lazy} from 'react'
import {useNavigate,useParams} from 'react-router-dom'
import {ArrowRight,ScanLine,VolumeX,BellRing,ShieldAlert,CircleCheck,Undo2,Settings2,ChevronsRight} from 'lucide-react'
import {motion} from 'motion/react'
import {useProfile,edit,notify} from './store'
import {live} from './Dashboard'
import {useTime,useT,Head,Thumb,displayDate,Sheet,failure} from './ui'
import {slotName} from './Schedules'
import {clock,silenceDose,confirmDose,undoDose,expiryAlert,haptic} from './engine'
import type {Comparison} from './model'
const Compare=lazy(()=>import('./vision').then(m=>({default:m.Compare})))

function Swipe({complete,busy}:{complete:()=>void;busy:boolean}){
 const t=useT(),[x,set]=useState(0),start=useRef<number|null>(null)
 const label=t('Swipe if already taken','ली है तो स्वाइप करें','Swipe karein — Maine dawa le li hai')
 return <div className="stack">
 <div className="swipe" aria-hidden="true" onPointerDown={e=>{
 if(busy||e.clientX-e.currentTarget.getBoundingClientRect().left>72)return
 start.current=e.clientX;e.currentTarget.setPointerCapture(e.pointerId)
 }} onPointerMove={e=>{if(start.current!==null)set(Math.min(1,Math.max(0,(e.clientX-start.current)/(e.currentTarget.clientWidth-68))))}}
 onPointerCancel={()=>{start.current=null;set(0)}} onPointerUp={()=>{if(x>=.94&&start.current!==null)complete();start.current=null;set(0)}}>
 <div className="swipe-fill" style={{width:x*100+'%'}}/><span style={{opacity:1-x}}>{label}</span><ChevronsRight/><div className="handle" style={{left:'calc('+x*100+'% + '+(6-68*x)+'px)'}}><ArrowRight/></div>
 </div>
 <button className="btn secondary" disabled={busy} onClick={()=>{if(confirm(t('Record that you already took this specific dose?','क्या आप यह खुराक पहले ही ले चुके हैं?','Kya aapne ye dose le li hai?')))complete()}}>{t('Confirm without swiping','बिना स्वाइप पुष्टि करें','Bina swipe confirm karein')}</button></div>
}
export default function DosePage(){
 const {p,owner}=useProfile(),{id}=useParams(),nav=useNavigate(),t=useT(),now=useTime(1000)
 const d=p.doses.find(x=>x.id===id),m=p.medicines.find(x=>x.id===d?.medicineId)
 const [mode,set]=useState<'review'|'scan'|'visual'|'manual'|'undo'>('review'),[busy,wait]=useState(false),[error,fail]=useState('')
 useEffect(()=>()=>{if(id)silenceDose(id)},[id])
 if(!d||!m||!owner)return <Head title={t('Dose unavailable','खुराक उपलब्ध नहीं')} back="/"/>
 const expired=expiryAlert(m,p.tz)==='expired',active=live(p,d)&&!d.missed
 const old=d.strength!==m.strength||d.name!==m.name
 const canScan=!expired&&!old&&active
 async function result(comparison:Comparison){
 try{
 await edit(q=>({...q,doses:q.doses.map(x=>x.id===id?{...x,comparison}:x),audit:[...q.audit,{id:crypto.randomUUID(),at:Date.now(),action:'compare:'+comparison,doseId:id!}]}))
 set(comparison==='consistent'?'visual':'review')
 }catch{failure();set('review')}
 }
 async function record(undo=false){
 if(busy||!id||!d||!m)return
 wait(true);fail('')
 try{
 await edit(q=>{
 const current=q.doses.find(x=>x.id===id)
 if(!current||current.confirmedAt!==d.confirmedAt||current.at!==d.at||current.quantity!==d.quantity||q.medicines.find(x=>x.id===m.id)?.updatedAt!==m.updatedAt)throw Error('Changed')
 return undo?undoDose(q,id):confirmDose(q,id,mode==='visual'?'visual':'manual')
 })
 silenceDose(id);haptic(p.prefs.vibrate);set('review')
 notify(undo?t('Record reversed','रिकॉर्ड वापस लिया'):t('Intake recorded','दवा लेने का रिकॉर्ड सेव हो गया।','Dawa lene ka record save ho gaya hai.'))
 }catch{fail(t('Could not update this record. Check for changes to the dose, batch or stock unit.','रिकॉर्ड नहीं बदला। खुराक, बैच और स्टॉक जाँचें।'))}finally{wait(false)}
 }
 const taken=!!d.confirmedAt
 return <div className="stack compact dose-page">
 <Head back="/" title={p.name}><button className="icon-btn" aria-label={t('Silence','आवाज़ बंद करें')} onClick={()=>silenceDose(d.id)}><VolumeX/></button></Head>
 <section className="dose-hero stack">
 <div className="row">{taken?<motion.div initial={{scale:.5}} animate={{scale:1}}><CircleCheck size={36}/></motion.div>:<BellRing className="ringing"/>}
 <h2>{taken?t('Already recorded','पहले से दर्ज','Pehle se darj'):t('Medicine reminder','दवा का रिमाइंडर','Dawa ka reminder')}</h2></div>
 <div><div className="big-time">{clock(d.at,p.tz,p.format12)}</div><p>{displayDate(d.at,p.tz,p.lang)} · {t('Now','अभी','Abhi')} {clock(now,p.tz,p.format12)}</p></div>
 <div className="row"><Thumb med={m}/><div><h2>{d.name} {d.strength}</h2><p>{d.quantity} {d.unit} · {slotName(d.label,p)}</p>{d.instructions&&<b>{d.instructions}</b>}</div></div>
 {m.photos.length>1&&<div className="wrap">{m.photos.slice(1).map(x=><img key={x.id} className="reference" alt={x.kind} src={x.src}/>)}</div>}
 </section>
 {error&&<p role="alert" className="error">{error}</p>}
 {taken?<><p className="notice">{t('Already recorded at','पहले ही दर्ज हुआ','Record ho chuka hai')} {displayDate(d.confirmedAt!,p.tz,p.lang,true)} {clock(d.confirmedAt!,p.tz,p.format12)}. {t('Check your record before taking another dose.','दोबारा लेने से पहले रिकॉर्ड जाँचें।','Dobara lene se pehle check karein.')}</p>
 <button className="btn" onClick={()=>nav('/')}>{t('Back to home','होम पर जाएँ','Home')}</button>
 <button className="btn ghost" onClick={()=>set('undo')}><Undo2/>{t('Undo accidental record','गलत रिकॉर्ड हटाएँ')}</button>
 {mode==='undo'&&<Sheet title={t('Undo this record?','यह रिकॉर्ड वापस लें?')} close={()=>set('review')}><p>{t('This restores the stock deducted for this dose.','इस खुराक का घटा स्टॉक वापस जुड़ जाएगा।')}</p><button disabled={busy} className="btn" onClick={()=>void record(true)}>{t('Undo record','रिकॉर्ड वापस लें')}</button>{error&&<p className="error">{error}</p>}</Sheet>}</>:<>
 {expired&&<p className="error">{t('Expired batch. Check the original pack and ask a pharmacist.','बैच एक्सपायर है। पैक जाँचें और फार्मासिस्ट से पूछें।')}</p>}
 {old&&<p className="error">{t('The saved medicine details have changed. Check the original label.','दवा की जानकारी बदल गई है। मूल लेबल जाँचें।')}</p>}
 {canScan&&mode==='scan'?<Suspense fallback={<div className="loading"/>}><Compare medicine={m} lang={p.lang} onClose={()=>set('review')} onResult={c=>void result(c)}/></Suspense>:<>
 {d.comparison&&d.comparison!=='consistent'&&<p className="error"><ShieldAlert/> {t('No visual match established. Check the original name and strength with a pharmacist.','मिलान नहीं हुआ। नाम और ताकत फार्मासिस्ट से जाँचें।')}</p>}
 {!active?<p className="notice">{t('This schedule is inactive.','यह समय बंद है।')}</p>:mode==='manual'||(mode==='visual'&&canScan)?<section className="stack">
 <p className="notice">{mode==='manual'?t('Self-report only. No visual verification.','खुद दर्ज किया रिकॉर्ड। फोटो की पुष्टि नहीं हुई।','Sirf self-report, photo verify nahi hui.'):t('Visual details are consistent. Check the name and strength on the original pack.','फोटो का विवरण मेल खाता है। नाम और ताकत पैक पर जाँचें।')}</p>
 <h2>{t('Have you already taken this dose?','क्या आपने यह खुराक ले ली है?','Kya aapne dawa le li hai?')}</h2>
 <Swipe complete={()=>void record()} busy={busy}/><button className="btn ghost" onClick={()=>set('review')}>{t('Go back','वापस')}</button></section>:<>
 {canScan&&<button className="btn" onClick={()=>set('scan')}><ScanLine/>{t('Scan your medicine','अपनी दवा स्कैन करें','Apni dawa scan karein')}</button>}
 <p className="muted">{t('Photos alone cannot identify medicine or prove intake. Always check the label.','सिर्फ़ फोटो से दवा की पहचान या सेवन सिद्ध नहीं होता। लेबल जाँचें।','Photo se dawa ya intake confirm nahi hota. Label check karein.')}</p>
 {d.at<=now&&!expired&&!old&&(!d.comparison||['unavailable','consistent'].includes(d.comparison))&&<button className="btn secondary" onClick={()=>set('manual')}>{t('Already taken? Record manually','ले चुके हैं? खुद दर्ज करें','Le li hai? Khud record karein')}</button>}
 </>}</>}
 <button className="btn ghost" onClick={()=>{silenceDose(d.id);nav('/')}}><VolumeX/>{t('Silence and leave unconfirmed','आवाज़ बंद करें, पुष्टि न करें','Awaaz band karein, bina confirmation')}</button>
 <button className="btn ghost" onClick={()=>nav('/medicines/'+m.id)}><Settings2/>{t('Manage this schedule','समय बदलें','Schedule badlein')}</button>
 </>}
 </div>
}
