import {useEffect,useState} from 'react'
import {useNavigate} from 'react-router-dom'
import {Check,HandHeart,UserRoundPlus} from 'lucide-react'
import {useApp,useProfile,select,addProfile,sync,notify} from '../store'
import {Avatar,Field,Item,Language,Setting,useT,failure} from '../ui'
import {acceptInvite,invite,listAccess,permissions,revoke,type Access} from '../cloud/care'
import {Relation} from './personal'
export function Family(){
 const {p}=useProfile(),t=useT(),rows=useApp(s=>s.rows),nav=useNavigate()
 const [language,lang]=useState(p.lang),[name,setName]=useState(''),[relation,choose]=useState('Mother'),[busy,wait]=useState(false)
 async function switchTo(id?:string){
 if(busy)return
 wait(true)
 try{
 if(id)await select(id);else await addProfile(name.trim(),language,relation)
 nav('/')
 }catch{failure();wait(false)}
 }
 return <>
 <div className="choices">{rows.map(r=><button key={r.profile.id} className="row item" disabled={busy} aria-current={p.id===r.profile.id} onClick={()=>void switchTo(r.profile.id)}>
 <Avatar p={r.profile}/><span className="grow">{r.profile.name}<small>{r.owner?r.profile.relation:t('Shared with you','आपसे साझा','Shared')}</small></span>{p.id===r.profile.id&&<Check/>}</button>)}</div>
 <form className="panel stack" onSubmit={e=>{e.preventDefault();if(name.trim())void switchTo()}}>
 <h2>{t('Add family member','परिवार का सदस्य जोड़ें','Family member jodein')}</h2>
 <Field label={t('Full name','पूरा नाम','Poora naam')}><input required maxLength={70} value={name} onChange={e=>setName(e.target.value)}/></Field>
 <Relation value={relation} onChange={choose}/>
 <Setting label={t('Language','भाषा','Bhasha')}><Language value={language} onChange={lang}/></Setting>
 <small>{t('Only add a profile with permission. Each profile has its own reminders and medicine history.','अनुमति से ही प्रोफ़ाइल जोड़ें। सबकी दवाएँ और रिकॉर्ड अलग रहेंगे।','Permission lekar hi profile jodein. Sabke reminders aur records alag rahenge.')}</small>
 <button className="btn" disabled={busy||!name.trim()}><UserRoundPlus/>{t('Add profile','प्रोफ़ाइल जोड़ें','Profile jodein')}</button>
 </form>
 <Item label={t('Caregiver access','देखभाल की अनुमति','Caregiver access')} icon={<HandHeart/>} action={()=>nav('/profile/care')}/>
 </>
}
export function Care(){
 const {p,owner,revision,permissions:myAccess}=useProfile(),t=useT(),nav=useNavigate(),user=useApp(s=>s.user)
 const [access,accessSet]=useState<Access[]>([]),[email,setEmail]=useState(''),[grants,choose]=useState<string[]>([]),[code,show]=useState(''),[input,enter]=useState(''),[busy,wait]=useState(false),[problem,report]=useState(''),[retry,refresh]=useState(0)
 const labels:Record<string,string>={
 schedule:t('View schedule','समय देखें','Schedule dekhein'),
 history:t('View history','इतिहास देखें','History dekhein'),
 medicines:t('Manage medicines and schedules','दवा और समय बदलें','Dawa aur samay badlein'),
 reminders:t('Manage reminders','रिमाइंडर बदलें','Reminders badlein'),
 alerts:t('Receive unconfirmed dose alerts','अपुष्ट खुराक की सूचना पाएँ','Unconfirmed dose ki alert paayein')}
 const error=t('Check your connection, permissions and invitation details. Then try again.','इंटरनेट, अनुमति और निमंत्रण जाँचकर फिर प्रयास करें।','Internet, permission aur invite check karke phir try karein.')
 useEffect(()=>{
 if(!owner||!user||!revision)return
 let live=true
 void listAccess(p.id).then(rows=>{if(live)accessSet(rows)}).catch(()=>{if(live)report(error)})
 return()=>{live=false}
 },[owner,user,revision,p.id,retry,error])
 async function run(fn:()=>Promise<void>){
 if(busy)return
 report('');wait(true)
 try{await fn();refresh(x=>x+1)}catch{report(error)}finally{wait(false)}
 }
 if(!user)return <div className="panel stack">
 <p>{t('Caregiver sharing requires a cloud account. Device-only profiles stay on this device.','साझा करने के लिए क्लाउड खाता चाहिए। स्थानीय प्रोफ़ाइल इसी डिवाइस पर रहेगी।','Sharing ke liye cloud account chahiye. Local profile isi device par rahegi.')}</p>
 <button className="btn secondary" onClick={()=>nav('/profile/privacy')}>{t('Account and privacy','खाता और गोपनीयता','Account aur privacy')}</button>
 </div>
 return <>
 {problem&&<div className="error" role="alert">{problem}<button className="btn ghost" onClick={()=>{report('');refresh(x=>x+1)}}>{t('Retry','फिर जाँचें','Phir se')}</button></div>}
 {!owner&&<p className="notice">{myAccess.map(x=>labels[x]).join(' · ')}</p>}
 {owner&&!!revision&&<>
 <form className="panel stack" onSubmit={e=>{
 e.preventDefault()
 if(!grants.length||!confirm(t('Share the selected information with ','चुनी जानकारी साझा करें — ','Chuni details share karein — ')+email+'?'))return
 void run(async()=>{const id=await invite(p.id,email.trim(),grants);show(id);setEmail('');choose([])})
 }}>
 <h2>{t('Invite a caregiver','देखभालकर्ता को बुलाएँ','Caregiver bulayein')}</h2>
 <Field label={t('Caregiver email','ईमेल','Email')}><input required type="email" maxLength={254} autoComplete="off" value={email} onChange={e=>setEmail(e.target.value)}/></Field>
 {permissions.map(x=><label className="row grant" key={x}><input type="checkbox" checked={grants.includes(x)} onChange={e=>choose(e.target.checked?[...grants,x]:grants.filter(y=>x!==y))}/>{labels[x]}</label>)}
 <small>{t('Share only with consent. Medicine management grants access to all medicine details, photos, schedules and stock controls. Revoking access stops future updates. Previously saved copies may remain on other devices.','सहमति से ही साझा करें। दवा प्रबंधन में दवा की पूरी जानकारी, फोटो, समय और स्टॉक का नियंत्रण शामिल है। अनुमति हटाने पर आगे का डेटा नहीं मिलेगा। पुरानी कॉपी दूसरे डिवाइस पर रह सकती है।','Consent lekar share karein. Medicine access mein saari details, photos, schedules aur stock controls shaamil hain. Access hatane par pehle ki copy reh sakti hai.')}</small>
 <button className="btn" disabled={!grants.length||busy}>{t('Create invitation','निमंत्रण बनाएँ','Invite banayein')}</button>
 {code&&<div className="notice" role="status">{t('Give this code privately to the invited person within 48 hours. No email was sent.','निमंत्रित व्यक्ति को कोड 48 घंटे में निजी रूप से दें। ईमेल नहीं भेजा गया।','Code ko 48 hours mein privately share karein. Email nahi bheja gaya.')}<p className="invite-code">{code}</p></div>}
 </form>
 {access.length>0&&<section className="panel stack"><h2>{t('Shared access','साझा अनुमति','Shared access')}</h2>
 {access.map(x=><article key={x.id} className="stack"><strong>{x.email} · {x.pending?t('Invited','निमंत्रित','Invited'):t('Active','सक्रिय','Active')}</strong>
 <small>{x.permissions.map(y=>labels[y]).join(' · ')}</small>
 <button className="btn ghost danger" disabled={busy} onClick={()=>{if(confirm(t('Revoke access for ','अनुमति हटाएँ — ','Access hatayein — ')+x.email+'?'))void run(async()=>{await revoke(x.id);show('')})}}>{t('Revoke access','अनुमति हटाएँ','Access hatayein')}</button></article>)}
 </section>}
 </>}
 {owner&&!revision&&<button className="btn secondary" onClick={()=>void sync()}>{t('Sync profile before inviting','पहले प्रोफ़ाइल सिंक करें','Pehle profile sync karein')}</button>}
 <form className="panel stack" onSubmit={e=>{
 e.preventDefault()
 void run(async()=>{await acceptInvite(input);enter('');await sync();notify(t('Invitation accepted','निमंत्रण स्वीकार किया','Invite accept hua'));nav('/profile/family')})
 }}>
 <h2>{t('Accept an invitation','निमंत्रण स्वीकार करें','Invite accept karein')}</h2>
 <small>{t('Use the email the invitation was sent to.','जिस ईमेल का निमंत्रण है वही उपयोग करें।','Invited email se sign in karein.')}</small>
 <Field label={t('Invitation code','निमंत्रण कोड','Invite code')}><input autoComplete="off" required minLength={36} maxLength={36} value={input} onChange={e=>enter(e.target.value.trim())}/></Field>
 <button disabled={busy} className="btn secondary">{t('Accept invitation','निमंत्रण स्वीकार करें','Invite accept karein')}</button>
 </form>
 </>
}
