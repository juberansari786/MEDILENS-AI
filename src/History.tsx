import {useState} from 'react'
import {CalendarCheck2,ChevronLeft,ChevronRight,FileDown,Check} from 'lucide-react'
import {useProfile} from './store'
import {DoseRow} from './Dashboard'
import {addDays,clock,dateKey,dayNumber,doseStatus} from './engine'
import {Field,Head,statuses,useT} from './ui'
import {slotName} from './Schedules'
export default function History(){
 const {p,can}=useProfile(),t=useT(),today=dateKey(Date.now(),p.tz)
 const [range,set]=useState('1'),[from,start]=useState(today),[to,end]=useState(today),[limit,more]=useState(25),[month,pick]=useState(today.slice(0,7)),[focus,focusDay]=useState('')
 if(!can('history'))return <Head title={t('History access required','रिकॉर्ड की अनुमति चाहिए')} back="/"/>
 const calendar=range==='month',custom=range==='custom',last=calendar?new Date(Date.UTC(+month.slice(0,4),+month.slice(5,7),0)).toISOString().slice(0,10):today
 const first=calendar?focus||month+'-01':custom?from:addDays(today,range==='0'?-1:1-Number(range))
 const final=calendar?focus||last:custom?to:range==='0'?first:today
 const all=p.doses.filter(d=>!d.cancelled&&d.at<=Date.now()).reverse()
 const list=all.filter(d=>dateKey(d.at,p.tz)>=first&&dateKey(d.at,p.tz)<=final)
 const confirmed=list.filter(d=>d.confirmedAt).length
 const slots=new Map<string,number>()
 for(const d of list.filter(d=>!d.confirmedAt))slots.set(d.label,(slots.get(d.label)??0)+1)
 const frequent=[...slots].sort((a,b)=>b[1]-a[1])[0]
 const rate=list.length?Math.round(100*confirmed/list.length)+'%':'—'
 const days=Array.from({length:calendar?+last.slice(-2):Math.max(0,Math.min(31,dayNumber(final)-dayNumber(first)+1))},(_,i)=>calendar?addDays(month+'-01',i):addDays(final,-i)).sort()
 const byDay=days.map(date=>{const a=all.filter(x=>dateKey(x.at,p.tz)===date);return {date,count:a.length,done:a.filter(d=>d.confirmedAt).length}})
 const summary=<><h2>{confirmed}/{list.length} {t('confirmed','पुष्टि','confirmed')} · {rate}</h2>
 <p>{list.length-confirmed} {t('without confirmation','बिना पुष्टि','baaki')}</p>
 <small>{t('Recorded intakes divided by doses due in this period. This is a personal record, not proof of intake.','इस अवधि में तय खुराकों में दर्ज सेवन का प्रतिशत। यह व्यक्तिगत रिकॉर्ड है, सेवन का प्रमाण नहीं।','Is period ki due doses mein se kitni darj hui. Ye intake ka proof nahi hai.')}</small>
 {frequent&&<p>{t('Most often unconfirmed','सबसे ज़्यादा पुष्टि बाकी')} · {slotName(frequent[0],p)} ({frequent[1]})</p>}</>
 return <div className="compact">
 <div className="stack no-print">
 <Head title={t('History','रिकॉर्ड','Record')}><button className="btn secondary" onClick={async()=>{await document.fonts.ready;window.print()}}><FileDown size={18}/> PDF</button></Head>
 <p>{p.name} · {p.tz}</p>
 <div className="wrap">{[['1',t('Today','आज','Aaj')],['0',t('Yesterday','कल','Kal')],['7',t('7 days','7 दिन')],['30',t('30 days','30 दिन')],['month',t('Calendar','कैलेंडर')],['custom',t('Custom','चुनें')]].map(([k,label])=><button className={'chip '+(range===k?'selected':'')} key={k} onClick={()=>{set(k);more(25);focusDay('')}}>{label}</button>)}</div>
 {custom&&<div className="pair"><Field label={t('From','शुरू')}><input type="date" value={from} max={to} onChange={e=>{if(e.target.value)start(e.target.value)}}/></Field>
 <Field label={t('Through','तक')}><input type="date" value={to} min={from} max={today} onChange={e=>{if(e.target.value)end(e.target.value)}}/></Field></div>}
 {calendar&&<section className="panel stack"><div className="row spread">
 <button className="icon-btn" aria-label={t('Previous month','पिछला माह')} onClick={()=>{pick(addDays(month+'-01',-1).slice(0,7));focusDay('')}}><ChevronLeft/></button><b>{month}</b>
 <button className="icon-btn" disabled={month>=today.slice(0,7)} aria-label={t('Next month','अगला माह')} onClick={()=>{pick(addDays(last,1).slice(0,7));focusDay('')}}><ChevronRight/></button></div>
 <div className="calendar">{byDay.map((d,i)=><button key={d.date} style={!i?{gridColumnStart:new Date(d.date+'T00:00Z').getUTCDay()+1}:undefined} className={focus===d.date?'selected':''} disabled={d.date>today} onClick={()=>focusDay(focus===d.date?'':d.date)}>{i+1}{d.count>0&&(d.done===d.count?<Check size={14}/>:<b>·</b>)}</button>)}</div></section>}
 <section className="panel stack">{summary}
 {days.length>1&&!calendar&&list.length>0&&<div><div className="chart">{byDay.map(d=><div key={d.date} aria-label={d.date+' '+d.done+'/'+d.count} title={d.date+' · '+d.done+'/'+d.count} style={{height:d.count?'100%':'2px'}}><i style={{height:100*d.done/(d.count||1)+'%'}}/></div>)}</div><small className="row spread"><span>{days[0]}</span>{final}</small></div>}
 </section>
 {!list.length&&<div className="empty stack"><CalendarCheck2/>{t('No doses due in this period','इस अवधि में कोई खुराक नहीं','Is period mein koi dose nahi')}</div>}
 {list.slice(0,limit).map((d,i)=><div key={d.id}>{(!i||dateKey(list[i-1].at,p.tz)!==dateKey(d.at,p.tz))&&<b>{dateKey(d.at,p.tz)}</b>}<DoseRow d={d} history/></div>)}
 {list.length>limit&&<button className="btn secondary" onClick={()=>more(limit+25)}>{t('Show more','और दिखाएँ')}</button>}
 <details className="panel"><summary>{t('Stock overview','स्टॉक विवरण')}</summary>{p.medicines.filter(m=>!m.archived).map(m=><p key={m.id}>{m.name} · {m.stock??'—'} {m.unit}</p>)}</details>
 <small>{t('Select “Save as PDF” in the print dialog.','प्रिंट में PDF के रूप में सेव करें।')}</small>
 </div>
 <article className="print-only"><h1>MediLens AI · {t('User-recorded medicine history','खुद दर्ज दवा का रिकॉर्ड')}</h1><h2>{p.name}</h2><p>{first} – {final} · {p.tz}</p>{summary}
 <h2>{t('Medicine list and schedule','दवा और समय')}</h2>
 {p.medicines.map(m=><p key={m.id}>{m.name} {m.strength} · {m.quantity} {m.unit} · {m.schedules.map(s=>slotName(s.label,p)+' '+s.time+' '+s.frequency+(!s.enabled||!m.enabled||m.archived?' (off)':'')).join(', ')} · {m.instructions}</p>)}
 <table><thead><tr><th>{t('Scheduled','समय')}</th><th>{t('Medicine','दवा')}</th><th>{t('Recorded','रिकॉर्ड')}</th></tr></thead><tbody>{list.map(d=><tr key={d.id}><td>{dateKey(d.at,p.tz)} {clock(d.at,p.tz,p.format12)}</td><td>{d.name} {d.strength} · {d.quantity} {d.unit}<br/>{slotName(d.label,p)} · {d.instructions}</td><td>{t(...statuses[doseStatus(d)])} {d.confirmedAt&&dateKey(d.confirmedAt,p.tz)+' '+clock(d.confirmedAt,p.tz,p.format12)} {d.method} {d.comparison}</td></tr>)}</tbody></table></article>
 </div>
}
