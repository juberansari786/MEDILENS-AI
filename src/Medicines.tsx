import {useState} from 'react'
import {useNavigate,useParams,useSearchParams} from 'react-router-dom'
import {Archive,Clock3,Pill,Plus,ChevronRight,PackagePlus,SquarePen,Calendar,Search} from 'lucide-react'
import {useProfile,edit,notify,useApp} from './store'
import {useT,Head,Field,Thumb,Toggle,Sheet,failure,displayDate} from './ui'
import {Alerts} from './Dashboard'
import {adjustStock,asNeeded,clock,refillDays,timingTime,MINUTE} from './engine'
import type {Medicine,Schedule} from './model'
import {slotName} from './Schedules'
function Stock({m,close}:{m:Medicine;close:()=>void}){
 const t=useT(),[kind,set]=useState('refill'),[qty,amount]=useState(''),[batch,number]=useState(''),[expiry,date]=useState(''),[busy,wait]=useState(false)
 return <Sheet title={t('Update stock','स्टॉक बदलें','Stock badlein')} close={close}><form className="stack" onSubmit={async e=>{
 e.preventDefault();if(busy)return;wait(true)
 try{await edit(q=>{
 const before=q.medicines.find(x=>x.id===m.id)
 if(!before||before.batch!==m.batch)throw Error('Batch changed')
 const copy={...q,medicines:q.medicines.map(x=>x.id!==m.id?x:{...x,refill:undefined,...(kind==='new'?{batch,expiry:expiry||undefined,purchased:undefined}:{})})}
 return adjustStock(copy,m.id,+qty,kind==='refill'?'refill':'correct')
 });close();notify(t('Stock updated','स्टॉक अपडेट हुआ'))}catch{failure();wait(false)}
 }}>
 <p>{m.name} · {m.stock??'—'} {m.unit}</p>
 <Field label={t('Action','कार्रवाई')}><select value={kind} onChange={e=>set(e.target.value)}>
 <option value="refill">{t('Add stock','स्टॉक जोड़ें')}</option><option value="correct">{t('Correct total','कुल स्टॉक सुधारें')}</option><option value="new">{t('Replace active batch','नया बैच शुरू करें')}</option></select></Field>
 {kind==='new'&&<><p className="notice">{t('This replaces the active count. Previous batch entries stay in history.','पुराने बैच का रिकॉर्ड रहेगा। मौजूदा स्टॉक को बदल दिया जाएगा।')}</p>
 <Field label={t('New batch number','नया बैच नंबर')}><input value={batch} required maxLength={80} onChange={e=>number(e.target.value)}/></Field>
 <Field label={t('Expiry','एक्सपायरी')}><input type="date" value={expiry} onChange={e=>date(e.target.value)}/></Field></>}
 <Field label={(kind==='refill'?t('Quantity to add','मात्रा जोड़ें'):t('New total','नया कुल'))+' · '+m.unit}><input required type="number" min={kind==='refill'?0.000001:0} step="any" max={1000000} value={qty} onChange={e=>amount(e.target.value)}/></Field>
 <button className="btn" disabled={busy||kind==='new'&&(!batch.trim()||batch===m.batch)}>{t('Save stock','स्टॉक सेव करें')}</button>
 </form></Sheet>
}
export default function Medicines(){
 const {p,can,owner}=useProfile(),nav=useNavigate(),t=useT(),{id}=useParams(),[params]=useSearchParams()
 const [filter,search]=useState(''),[view,set]=useState(params.get('stock')?'stock':'list'),[stock,open]=useState(params.has('stock')&&!!id),editable=can('medicines')
 const meds=p.medicines.filter(m=>!m.archived),m=p.medicines.find(m=>m.id===id)
 const change=(mid:string,patch:Partial<Medicine>)=>edit(q=>({...q,medicines:q.medicines.map(x=>x.id===mid?{...x,...patch,updatedAt:Date.now()}:x)}),true).catch(failure)
 const toggle=(m:Medicine,s:Schedule,on:boolean)=>change(m.id,{schedules:m.schedules.map(x=>x.id===s.id?{...x,enabled:on}:x)})
 async function sos(mid:string){
 const now=Date.now()
 try{await edit(q=>asNeeded(q,mid,now));const d=useApp.getState().rows.find(x=>x.profile.id===p.id)?.profile.doses.findLast(d=>d.medicineId===mid&&Math.floor(d.at/MINUTE)===Math.floor(now/MINUTE))
 if(d)nav('/dose/'+d.id)}catch{notify(t('Check the active schedule and dates.','समय और तारीख जाँचें।'))}
 }
 if(id&&m){
 const days=refillDays(p,id),next=p.doses.find(d=>d.medicineId===id&&!d.cancelled&&!d.confirmedAt&&d.at>Date.now())
 return <div className="stack compact">
 <Head title={t('Medicine details','दवा की जानकारी','Dawa ki details')} back="/medicines">{editable&&!m.archived&&<button className="icon-btn" aria-label={t('Edit','बदलें')} onClick={()=>nav('/edit/'+m.id)}><SquarePen/></button>}</Head>
 <section className="stack panel"><div className="row"><Thumb med={m}/><div className="grow"><h2>{m.name} {m.strength}</h2><small>{p.name} · {m.form}</small></div>{editable&&!m.archived&&<Toggle label={m.name} on={m.enabled} change={enabled=>change(m.id,{enabled})}/>}</div>
 <b>{m.quantity} {m.unit}</b>{m.instructions&&<p>{m.instructions}</p>}
 {!!m.photos.length&&<div className="wrap">{m.photos.map(x=><img className="reference" src={x.src} alt={x.kind} key={x.id}/>)}</div>}
 {Object.entries(m.details).filter(([,v])=>v).map(([k,v])=><p key={k}><b>{k.replace(/([A-Z])/g,' $1')}</b> · {v}</p>)}
 </section>
 {!m.archived&&<section className="panel stack"><h2>{t('Schedule','समय','Schedule')}</h2>{next&&m.enabled&&<p>{t('Next','अगली')} · {displayDate(next.at,p.tz,p.lang,true)} {clock(next.at,p.tz,p.format12)}</p>}
 {m.schedules.map(s=><div key={s.id} className="row"><Clock3/><div className="grow"><b>{slotName(s.label,p)} {timingTime(p,s)}</b><small>{s.frequency} {s.every} · {s.start} {s.end&&' – '+s.end}</small></div>{editable&&<Toggle on={s.enabled} label={s.label} change={on=>toggle(m,s,on)}/>}</div>)}
 {owner&&m.enabled&&m.schedules.some(s=>s.enabled&&s.frequency==='sos')&&<button className="btn secondary" onClick={()=>void sos(m.id)}>{t('Review as-needed dose','ज़रूरत की खुराक जाँचें')}</button>}</section>}
 <section className="panel stack"><h2>{t('Stock','स्टॉक')} · {m.stock??'—'} {m.unit}</h2>
 {days!=null&&<p>{t('Estimated days left','अनुमानित दिन बाकी')} · {days}</p>}
 <div><small>{t('Batch','बैच')} · {m.batch||'—'}</small><small>{t('Expiry date','एक्सपायरी')} · {m.expiry||'—'}</small><Alerts m={m} p={p}/></div>
 {editable&&!m.archived&&<button className="btn secondary" onClick={()=>open(true)}><PackagePlus/>{t('Update stock','स्टॉक बदलें','Update stock')}</button>}
 {(owner||can('history'))&&<details><summary>{t('Stock history','स्टॉक रिकॉर्ड')}</summary>{p.stockEvents.filter(e=>e.medicineId===id).reverse().map(e=><p key={e.id}>{displayDate(e.at,p.tz,p.lang,true)} · {e.batch} {e.kind} {e.delta>0?'+':''}{e.delta}</p>)}</details>}</section>
 {editable&&<button className="btn ghost danger" onClick={()=>{if(confirm(t('Change archive status? Past records will be kept.','आर्काइव स्थिति बदलें? पिछले रिकॉर्ड रहेंगे।')))void change(m.id,{archived:!m.archived}).then(()=>nav('/medicines'))}}><Archive/>{m.archived?t('Restore medicine','वापस जोड़ें'):t('Archive medicine','दवा आर्काइव करें')}</button>}
 {stock&&editable&&!m.archived&&<Stock m={m} close={()=>open(false)}/>}</div>
 }
 const list=p.medicines.filter(m=>!!m.archived===(view==='archive')&&m.name.toLowerCase().includes(filter.toLowerCase()))
 const groups=new Map<string,Array<{med:Medicine;s:Schedule}>>()
 for(const med of meds)for(const s of med.schedules){const k=slotName(s.label,p)+' '+timingTime(p,s);groups.set(k,[...groups.get(k)??[],{med,s}])}
 return <div className="stack compact">
 <Head title={t('Medicines','दवाएँ','Dawaiyan')}>{editable&&<button className="icon-btn solid" aria-label={t('Add medicine','दवा जोड़ें')} onClick={()=>nav('/add')}><Plus/></button>}</Head>
 <p className="muted">{p.name} · {meds.length} {t('medicines','दवाएँ')}</p>
 <div className="wrap">{[['list',t('All','सभी')],['times',t('Timings','समय')],['stock',t('Stock','स्टॉक')],['archive',t('Archive','संग्रह')]].map(([k,l])=><button key={k} className={'chip '+(view===k?'selected':'')} onClick={()=>{set(k);search('')}}>{l}</button>)}</div>
 {view==='times'?[...groups].map(([k,g])=><section className="panel stack" key={k}><div className="row"><Calendar/><b className="grow">{k} ({g.length})</b>{editable&&<Toggle label={k} on={g.every(x=>x.s.enabled)} change={enabled=>{const ids=g.map(x=>x.s.id);void edit(q=>({...q,medicines:q.medicines.map(m=>({...m,schedules:m.schedules.map(s=>ids.includes(s.id)?{...s,enabled}:s)}))}),true).catch(failure)}}/>}</div>{g.map(({med,s})=><div className="row" key={s.id}><Thumb med={med}/><button className="grow" onClick={()=>nav('/medicines/'+med.id)}>{med.name}</button>{editable&&<Toggle label={med.name} on={s.enabled} change={on=>toggle(med,s,on)}/>}</div>)}</section>):<>
 {meds.length>2&&<label className="row"><Search/><input type="search" placeholder={t('Search medicines','दवा खोजें')} aria-label={t('Search medicines','दवा खोजें')} value={filter} onChange={e=>search(e.target.value)}/></label>}
 {list.map(m=><div className="panel row" key={m.id}><button className="row grow" onClick={()=>nav('/medicines/'+m.id+(view==='stock'?'?stock=1':''))}><Thumb med={m}/><span className="grow"><b>{m.name} {m.strength}</b><small>{view==='stock'?(m.stock??'—')+' '+m.unit:m.schedules.map(s=>s.frequency==='sos'?slotName(s.label,p):timingTime(p,s)).join(' · ')}</small><Alerts p={p} m={m}/></span><ChevronRight size={18}/></button>
 {view==='list'&&editable&&<Toggle label={m.name} on={m.enabled} change={enabled=>change(m.id,{enabled})}/>}</div>)}</>}
 {!list.length&&<div className="empty stack"><Pill/>{t('No medicines here','यहाँ कोई दवा नहीं है','Koi dawa nahi hai')}</div>}
 {editable&&<button className="btn" onClick={()=>nav('/add')}><Plus/>{t('Add medicine','दवा जोड़ें','Dawa jodein')}</button>}
 </div>
}
