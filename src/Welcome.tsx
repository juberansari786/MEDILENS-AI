import {useState} from 'react'
import {ArrowRight,ArrowLeft,Smartphone,Cloud,ShieldCheck} from 'lucide-react'
import {motion} from 'motion/react'
import {Brand,Field,Language,useT,failure} from './ui'
import {useApp,addProfile,sync} from './store'
import * as auth from './cloud/auth'
import Art from './Art'
export function SignIn({back}:{back:()=>void}){
 const t=useT(),[mode,choose]=useState('login'),[email,setEmail]=useState(''),[password,pass]=useState(''),[phone,setPhone]=useState(''),[otp,code]=useState(''),[status,msg]=useState(''),[busy,wait]=useState(false)
 const modes=[['login',t('Sign in','साइन इन')],['signup',t('Sign up','खाता बनाएँ')],['magic',t('Email link','ईमेल लिंक')]]
 if(import.meta.env.VITE_PHONE_AUTH==='true')modes.push(['phone',t('Phone OTP','फ़ोन OTP')])
 async function send(action=mode){
 wait(true);msg('')
 try{
 if(action==='login')await auth.signIn(email,password)
 if(action==='signup')await auth.signUp(email,password)
 if(action==='google')await auth.google()
 if(action==='magic')await auth.magicLink(email)
 if(action==='phone'){await auth.phoneOtp(phone);choose('otp')}
 if(action==='otp')await auth.verifyPhone(phone,otp)
 if(['signup','magic'].includes(action))msg(t('Check your inbox for the email link.','लिंक के लिए अपना ईमेल देखें।'))
 }catch{msg(t('Could not sign in. Check your details and connection.','साइन इन नहीं हुआ। जानकारी और इंटरनेट जाँचें।'))}finally{wait(false)}
 }
 return <form className="stack" onSubmit={e=>{e.preventDefault();void send()}}>
 <div className="row"><button type="button" className="icon-btn" onClick={back} aria-label={t('Back','वापस')}><ArrowLeft/></button><h2>MediLens AI</h2></div>
 <div className="wrap">{modes.map(([id,label])=><button type="button" className={'chip '+(mode===id?'selected':'')} key={id} onClick={()=>{choose(id);msg('')}}>{label}</button>)}</div>
 {mode==='phone'||mode==='otp'?<Field label={t('Mobile with country code','देश कोड और मोबाइल नंबर')}><input required type="tel" value={phone} disabled={mode==='otp'} onChange={e=>setPhone(e.target.value)}/></Field>:<Field label={t('Email','ईमेल')}><input required autoComplete="email" type="email" value={email} onChange={e=>setEmail(e.target.value)}/></Field>}
 {mode==='otp'&&<Field label="OTP"><input required autoComplete="one-time-code" inputMode="numeric" value={otp} onChange={e=>code(e.target.value)}/></Field>}
 {['login','signup'].includes(mode)&&<Field label={t('Password','पासवर्ड')}><input type="password" required minLength={6} autoComplete={mode==='signup'?'new-password':'current-password'} value={password} onChange={e=>pass(e.target.value)}/></Field>}
 {status&&<p role="status">{status}</p>}
 <button disabled={busy} className="btn">{busy?'…':t('Continue','आगे बढ़ें','Aage badhein')}</button>
 {import.meta.env.VITE_GOOGLE_AUTH==='true'&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>void send('google')}>Google</button>}
 </form>
}
export default function Welcome(){
 const {user,lang,issue}=useApp(),t=useT(),[step,go]=useState(user?3:0),[name,setName]=useState(''),[busy,wait]=useState(false)
 const captions=[
 [t('Your medicines, right on time.','अपनी दवा का समय याद रखें।','Apni dawa ka samay yaad rakhein.'),t('Get gentle reminders for every dose, timed around your meals and daily routine.','हर खुराक की याद पाएँ, अपने खाने और दिनचर्या के समय के अनुसार।','Khaane aur daily routine ke hisaab se har dose ka reminder paayein.')],
 [t('Check your medicine with the camera.','कैमरे से अपनी दवा जाँचें।','Camera se apni dawa check karein.'),t('Compare a photo with your saved pack. Always check the label and strength yourself.','फोटो का मिलान करें। नाम और ताकत खुद भी जाँचें।','Saved packet se photo milaayein. Naam aur strength khud bhi check karein.')],
 [t('One place for the whole family.','पूरे परिवार की दवा एक जगह।','Poore parivaar ki dawa ek jagah.'),t('Keep separate schedules for each person and choose who can help with reminders.','हर सदस्य का समय अलग रखें और चुनें कि कौन मदद कर सकता है।','Har member ka schedule alag rakhein aur caregiver khud chunein.')]]
 return <div className="welcome">
 <header className="welcome-bar"><Brand/><Language value={lang} onChange={lang=>useApp.setState({lang})}/></header>
 {step<3?<main className="intro">
 <motion.div className="scene" key={step} initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{duration:.35}}><Art step={step}/></motion.div>
 <section className="intro-copy">
 <div className="steps">{captions.map((c,i)=><button key={i} aria-current={i===step?'step':undefined} aria-label={c[0]} onClick={()=>go(i)}><i/></button>)}</div>
 <div aria-live="polite"><h1>{captions[step][0]}</h1><p>{captions[step][1]}</p></div>
 <div className="intro-actions"><button className="btn" onClick={()=>go(step+1)}>{step===2?t('Get started','शुरू करें','Shuru karein'):t('Continue','आगे बढ़ें','Aage badhein')}<ArrowRight size={22}/></button>
 <button className="btn ghost" onClick={()=>go(step===2?1:3)}>{step===2?t('Back','वापस','Peechhe'):t('Skip intro','परिचय छोड़ें','Intro skip karein')}</button></div>
 </section>
 </main>:<main className="setup stack">
 {step===4?<SignIn back={()=>go(3)}/>:<>
 {!user&&<button className="icon-btn" aria-label={t('Back','वापस')} onClick={()=>go(0)}><ArrowLeft/></button>}
 <h1>{t('Who is this profile for?','यह प्रोफ़ाइल किसके लिए है?','Yeh profile kiske liye hai?')}</h1>
 <form className="stack" onSubmit={async e=>{e.preventDefault();if(!name.trim()||busy)return;wait(true);try{await addProfile(name,lang)}catch{failure();wait(false)}}}>
 <Field label={t('Full name','पूरा नाम','Poora naam')}><input autoComplete="name" required maxLength={70} value={name} onChange={e=>setName(e.target.value)}/></Field>
 {issue&&<div className="error" role="alert">{issue==='storage'?t('Please allow site storage and reload.','स्टोरेज की अनुमति देकर फिर खोलें।'):t('Cannot load cloud profiles. Check your connection.','प्रोफ़ाइल लोड नहीं हुई। इंटरनेट जाँचें।')} <button type="button" onClick={()=>issue==='storage'?location.reload():void sync()}>{t('Retry','फिर से')}</button></div>}
 <p className="muted">{user?t('Data syncs to your private account.','डेटा आपके निजी खाते में सिंक होगा।'):t('Saved in this browser only. Anyone using this device can see your records. Clearing site data deletes them.','डेटा सिर्फ़ इस ब्राउज़र में रहेगा। डिवाइस के अन्य लोग इसे देख सकते हैं। साइट डेटा हटाने पर रिकॉर्ड मिट जाएँगे।','Data sirf is browser mein rahega. Device use karne wale log ise dekh sakte hain. Site data clear karne par records mit jaayenge.')}</p>
 <button className="btn" disabled={busy||!name.trim()||!!issue}>{user?<ShieldCheck/>:<Smartphone/>}{user?t('Create profile','प्रोफ़ाइल बनाएँ'):t('Continue on this device','इस डिवाइस पर जारी रखें','Is device par shuru karein')}</button>
 </form>
 {!user&&(auth.configured?<button className="btn secondary" onClick={()=>go(4)}><Cloud/>{t('Sign in or register','साइन इन या पंजीकरण')}</button>:<small>{t('Cloud sign-in, AI analysis and background push aren’t configured on this installation.','यहाँ क्लाउड साइन इन, AI और बैकग्राउंड पुश उपलब्ध नहीं हैं।','Cloud sign-in, AI aur background push yahan setup nahi hain.')}</small>)}
 </>}
 </main>}
 </div>
}
