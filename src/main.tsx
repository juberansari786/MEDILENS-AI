import {createRoot} from 'react-dom/client'
import {BrowserRouter,Routes,Route,useLocation,useNavigate,NavLink,Navigate} from 'react-router-dom'
import {useEffect,useLayoutEffect,lazy,Suspense,Component,type ReactNode} from 'react'
import {MotionConfig} from 'motion/react'
import {House,Pill,ScanLine,History,UserRound,PackagePlus,ScanText,Camera,ScanFace,WifiOff,RefreshCw} from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import '@fontsource-variable/noto-sans-devanagari'
import './styles.css'
import './settings/install'
import {boot,notify,select,sync,useApp,useProfile} from './store'
import {startReminders} from './engine'
import {Sheet,Item,Brand,useT,translate} from './ui'
import Welcome from './Welcome'
import Dashboard,{upNext} from './Dashboard'
import {download} from './storage'
const Editor=lazy(()=>import('./Editor')),Medicines=lazy(()=>import('./Medicines')),HistoryPage=lazy(()=>import('./History')),Settings=lazy(()=>import('./settings')),DosePage=lazy(()=>import('./Dose'))
class Boundary extends Component<{children:ReactNode},{error:boolean}>{
 state={error:false}
 static getDerivedStateFromError(){return {error:true}}
 render(){return this.state.error?<main className="setup stack"><Brand/><h1>Unable to load this screen</h1><p>Check your connection and reload. No dose has been confirmed by this message.</p><button className="btn" onClick={()=>location.assign('/')}>Reload</button></main>:this.props.children}
}
function ScanSheet(){
 const {p,owner,can}=useProfile(),nav=useNavigate(),t=useT(),dose=upNext(p,Date.now())
 function go(path:string){nav(path,{replace:true})}
 const check=dose&&owner?<Item icon={<ScanFace/>} label={t('Check scheduled medicine','तय दवा जाँचें','Scheduled dawa check karein')} detail={dose.name} action={()=>go('/dose/'+dose.id)}/>:null
 const due=dose&&dose.at<=Date.now()
 return <Sheet title={t('Scan','स्कैन','Scan')} close={()=>nav(-1)}><div className="choices">
 {due&&check}
 {can('medicines')&&<Item icon={<Camera/>} action={()=>go('/add')} label={t('Add new medicine','नई दवा जोड़ें','Nayi dawa jodein')}/>}
 {!due&&check}
 {can('medicines')&&<><Item icon={<ScanText/>} action={()=>go('/add/prescription')} label={t('Scan prescription','पर्चा स्कैन करें','Parcha scan karein')}/>
 <Item icon={<PackagePlus/>} action={()=>go('/medicines?stock=1')} label={t('Update medicine stock','दवा का स्टॉक बदलें','Stock update karein')}/></>}
 {!can('medicines')&&!check&&<p>{t('Available to the profile owner.','प्रोफ़ाइल मालिक के लिए।')}</p>}
 </div></Sheet>
}
function Shell(){
 const {p}=useProfile(), {issue,syncing,online,rows}=useApp(), t=useT(),nav=useNavigate(),loc=useLocation()
 const alarm=loc.pathname.startsWith('/dose/'),scan=loc.pathname==='/scan'
 const sections=[['/',t('Home','होम','Home'),House],['/medicines',t('Medicines','दवाएँ','Dawaiyan'),Pill],['/scan',t('Scan','स्कैन','Scan'),ScanLine],['/history',t('History','रिकॉर्ड','Record'),History],['/profile',t('Profile','प्रोफ़ाइल','Profile'),UserRound]] as const
 useLayoutEffect(()=>{if(!scan)window.scrollTo(0,0)},[loc.pathname,scan])
 useEffect(()=>{
 const profile=new URLSearchParams(loc.search).get('profile')
 if(profile&&profile!==p.id&&useApp.getState().rows.some(x=>x.profile.id===profile))void select(profile)
 },[loc.search,p.id])
 useEffect(()=>{
 const onMessage=(e:MessageEvent)=>{
 if(e.data?.type!=='navigate')return
 const u=new URL(e.data.url)
 if(u.origin===location.origin)nav(u.pathname+u.search)
 }
 navigator.serviceWorker?.addEventListener('message',onMessage)
 const stop=startReminders(()=>useApp.getState().rows.filter(r=>r.owner).map(r=>r.profile),(profile,d)=>{
 if(location.pathname.startsWith('/dose/')||location.pathname.startsWith('/add')||location.pathname.startsWith('/edit')){
 notify(translate(profile.lang)('A reminder is due. Open Home to review.','दवा का समय है। होम पर देखें।'));return
 }
 void (async()=>{if(profile.id!==useApp.getState().active)await select(profile.id);nav('/dose/'+d.id)})()
 },(p,_,mins)=>notify(translate(p.lang)('Reminder in '+mins+' minutes',mins+' मिनट में रिमाइंडर',mins+' minute mein reminder')))
 return ()=>{stop();navigator.serviceWorker?.removeEventListener('message',onMessage)}
 },[])
 const pending=rows.find(r=>r.dirty)
 return <div className={'app '+(p.prefs.senior?'senior ':'')+(alarm?'alarm':'')}>
 <main className="main" key={p.id}>
 {!online&&<div className="notice row"><WifiOff/>{t('Offline · device records available','ऑफ़लाइन · सेव किए रिकॉर्ड उपलब्ध हैं','Offline · saved records available')}</div>}
 {issue==='conflict'&&pending?<div className="error stack" role="alert">{t('Records changed on another device. Save a copy of your unsynced changes before loading the latest version.','दूसरे डिवाइस पर बदलाव हुआ। पहले अपनी कॉपी डाउनलोड करें।')}<button onClick={()=>download('unsynced.json',pending.profile)}>{t('Download my changes','कॉपी डाउनलोड करें')}</button><button onClick={()=>{if(confirm(t('Discard these local changes and reload?','स्थानीय बदलाव हटाकर फिर लोड करें?')))void sync(pending.profile.id)}}>{t('Use cloud records','क्लाउड रिकॉर्ड लें')}</button></div>:(pending||issue)&&<button className="row notice" onClick={()=>void sync()} disabled={syncing}><RefreshCw size={16}/>{syncing?t('Syncing','सिंक जारी'):t('Sync pending · Retry','सिंक बाकी · फिर कोशिश करें')}</button>}
 <Suspense fallback={<div className="loading" role="status" aria-label="Loading"/>}>
 <div key={loc.pathname} className="page">
 <Routes>
 <Route path="/" element={<Dashboard/>}/>
 <Route path="/scan" element={<><Dashboard/><ScanSheet/></>}/>
 <Route path="/medicines/:id?" element={<Medicines key={loc.pathname}/>}/>
 <Route path="/add/:source?" element={<Editor/>}/>
 <Route path="/edit/:id" element={<Editor/>}/>
 <Route path="/history" element={<HistoryPage/>}/>
 <Route path="/dose/:id" element={<DosePage/>}/>
 <Route path="/profile/*" element={<Settings/>}/>
 <Route path="*" element={<Navigate to="/" replace/>}/>
 </Routes></div>
 </Suspense></main>
 {!alarm&&<nav className="bottom" aria-label={t('Main navigation','मुख्य नेविगेशन')}>{sections.map(([url,label,Icon])=><NavLink className={({isActive})=>(isActive?'active ':'')+(url==='/scan'?'scan':'')} to={url} key={url}><span><Icon size={url==='/scan'?28:23}/></span>{label}</NavLink>)}</nav>}
 </div>
}
function App(){
 const {active,ready,toast,rows,lang}=useApp()
 const prefs=rows.find(r=>r.profile.id===active)?.profile.prefs
 useLayoutEffect(()=>{
 const root=document.documentElement
 root.lang=lang==='hi'?'hi':lang==='hinglish'?'hi-Latn':'en'
 root.dataset.theme=prefs?.theme??'light'
 root.dataset.reduced=String(prefs?.reduced??false)
 root.style.fontSize=(prefs?.senior?Math.max(20,prefs.fontSize):prefs?.fontSize??16)+'px'
 },[prefs,lang])
 return <MotionConfig reducedMotion={prefs?.reduced?'always':'user'}>
 {!ready?<div className="splash"><Brand/><p>Scan. Remember. Stay Healthy.</p></div>:active?<Shell/>:<Welcome/>}
 {toast&&<div className="toast" role="status">{toast}</div>}
 </MotionConfig>
}
boot()
createRoot(document.getElementById('root')!).render(<Boundary><BrowserRouter><App/></BrowserRouter></Boundary>)
if(import.meta.env.PROD&&'serviceWorker'in navigator)void navigator.serviceWorker.register('/sw.js').catch(()=>notify('Offline shell unavailable. Check browser permissions.'))
