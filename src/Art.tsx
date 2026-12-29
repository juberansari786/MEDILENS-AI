const colors: Record<string,string[]>={
 aqua:['#a4f4dc','#50cdb4','#0a998b','#05605d'],dark:['#2b9289','#066a69','#023e42'],
 face:['#dbede6','#fffef8','#f4f6e9'], gold:['#ffefa6','#ffbd51','#f58a2f','#bf541e'],
 lid:['#bcd9d8','#f9fffd','#ecf6f0','#9bbdbd'], white:['#ffffff','#fffef8','#c3d9d6'],
 orange:['#eb6821','#ffae39','#ffbe47','#ec6922','#c2500d'], label:['#d9eee6','#fffdf2','#fffcef','#bbd9cf'],
 coral:['#ffd5ac','#ff9878','#ca5849'],blue:['#14676a','#163b48','#0c2934'],
 skin:['#ffd39b','#c88353'],shirt:['#f6ffff','#c7eee1','#64aea2']
}
function ClockArt(){
 return <g transform="translate(233 215) rotate(-8)">
 <path d="M-83 97l-26 48q-2 10 15 9l40-41m132-10 32 44q9 12 22 1l-26-55" fill="url(#dark)"/>
 <rect x="-9" y="-169" width="18" height="35" fill="url(#lid)"/>
 <rect x="-26" y="-170" width="52" height="14" rx="7" fill="url(#dark)"/>
 {[-1,1].map(d=><g key={d} transform={'scale('+d+' 1) rotate(43)'}>
 <rect x="-7" y="-178" width="14" height="55" rx="6" fill="url(#dark)"/>
 <path d="M-58-139a58 46 0 01116 0q1 8-10 8h-96q-11 0-10-8" fill="url(#aqua)"/>
 <path d="M-41-156q12-16 34-17" fill="none" stroke="white" opacity=".5" strokeWidth="6" strokeLinecap="round"/>
 <rect x="-58" y="-144" width="116" height="13" rx="6" fill="url(#dark)"/>
 </g>)}
 <circle cx="12" cy="4" r="139" fill="url(#dark)"/>
 <circle r="140" fill="url(#aqua)" stroke="#067969" strokeWidth="1.5"/>
 <circle r="134" fill="none" stroke="#e6fff6" opacity=".4" strokeWidth="3"/>
 <circle r="119" fill="url(#dark)"/>
 <circle r="114" cy="2" fill="url(#face)"/>
 <circle r="110" cy="4" fill="none" stroke="#97bcb2" opacity=".2" strokeWidth="5"/>
 {Array.from({length:60},(_,i)=><path key={i} d={i%5?'M0-103v4':'M0-102v11'} transform={'rotate('+i*6+')'} stroke={i%5?'#abc7bd':'#24635f'} strokeWidth={i%5?1.8:5.5} strokeLinecap="round"/>)}
 <path d="M-46-33L0 3l55-56" fill="none" stroke="#1b5349" strokeOpacity=".15" strokeWidth="14" strokeLinecap="round" transform="translate(0 4)"/>
 <path d="M-46-33L0 3l55-56" fill="none" stroke="#103f40" strokeWidth="12" strokeLinecap="round"/>
 <path d="M-16 27l58-96" stroke="#f39a39" strokeWidth="4" strokeLinecap="round" transform="rotate(175)"/>
 <circle r="12" fill="#065453"/><circle r="6" fill="#ffb444"/>
 </g>
}
function Bottle(){
 return <g transform="translate(385 285) rotate(9)">
 <path d="M-47-90h94v25Q65-57 65-40V68Q65 86 47 86h-94Q-65 86-65 68V-40q0-17 18-25z" fill="url(#orange)"/>
 <path d="M-52-45q-1-9 15-15" fill="none" stroke="#fff7c7" opacity=".66" strokeWidth="6" strokeLinecap="round"/>
 <path d="M-65-36Q-15-25 65-36v98q-65 10-130 0z" fill="url(#label)"/>
 <path d="M-65-36Q-15-25 65-36v12q-65 9-130 0zM-65 52q65 11 130 0v10q-65 10-130 0z" fill="url(#dark)"/>
 <path d="M-8-9v49M-32 15h48" stroke="#0b8879" strokeWidth="18" strokeLinecap="round"/>
 <rect x="-57" y="-109" width="114" height="39" rx="9" fill="url(#lid)"/>
 {Array.from({length:17},(_,i)=><path key={i} d={'M'+(i*6.25-50)+'-102v21'} stroke="#739d9d" opacity=".36" strokeWidth="2" strokeLinecap="round"/>)}
 <path d="M-50-105h95" stroke="white" strokeWidth="3" opacity=".75"/>
 </g>
}
function Capsule({x,y,angle}:{x:number;y:number;angle:number}){
 return <g transform={'translate('+x+' '+y+') rotate('+angle+')'}>
 <rect x="-54" y="-20" width="108" height="40" rx="20" fill="url(#white)"/>
 <path d="M0-21h-35a21 21 0 000 42H0Q-5 0 0-21" fill="url(#aqua)"/>
 <path d="M-42-11q4-4 24-3M8-14h27" fill="none" stroke="white" strokeWidth="4" strokeLinecap="round" opacity=".62"/>
 </g>
}
function ScanArt(){
 return <g>
 <g transform="translate(244 196) rotate(-10)">
 <rect x="-113" y="-161" width="232" height="338" rx="40" fill="url(#dark)"/>
 <rect x="-113" y="-168" width="224" height="338" rx="36" fill="url(#blue)"/>
 <rect x="-103" y="-158" width="204" height="316" rx="28" fill="url(#shirt)"/>
 <rect x="-35" y="-152" width="70" height="12" rx="6" fill="#123237"/>
 <circle r="18" cy="125" fill="white" stroke="#0a897c" strokeWidth="5"/>
 <path d="M-79-66v-18h18M60-84h18v18m0 106v18H60m-121 0h-18V40" stroke="#076f62" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
 <Capsule x={0} y={-13} angle={-38}/>
 <rect x="-86" y="-12" width="172" height="4" fill="#00ae84"/>
 </g>
 <Bottle/>
 </g>
}
function Family(){
 return <g>
 {[{x:139,y:210,r:-8,c:'gold'},{x:370,y:205,r:8,c:'aqua'},{x:252,y:248,r:0,c:'shirt'}].map(({x,y,r,c},i)=><g key={c} transform={'translate('+x+' '+y+') rotate('+r+')'}>
 <path d="M-93 110Q-94 16 0 16t93 94q-88 35-186 0" fill={'url(#'+c+')'}/>
 <ellipse rx="69" ry="76" cy="-38" fill={i===1?'url(#lid)':'url(#blue)'}/>
 <rect x="-20" y="-10" width="40" height="58" rx="20" fill="url(#skin)"/>
 <ellipse rx="57" ry="60" cy="-26" fill="url(#skin)"/>
 <path d="M-59-40Q-57-122 0-98q57-4 58 53Q25-53 15-78q-20 33-74 38" fill={i===1?'#c8dbd5':'#143c42'}/>
 <path d="M-26-27v5m53-5v5M-13 1q14 13 28 0" fill="none" stroke="#453831" strokeWidth="5" strokeLinecap="round"/>
 {i===1&&<path d="M-2-24a23 22 0 11-46 0 23 22 0 1146 0h4a23 22 0 1146 0 23 22 0 11-46 0" fill="none" stroke="#1b5553" strokeWidth="4"/>}
 </g>)}
 <path d="M251 351l-36-32a22 22 0 0136-31 22 22 0 0136 31z" fill="url(#coral)"/>
 </g>
}
export default function Art({step=0}:{step?:number}){
 return <svg viewBox="0 0 520 430" className="art" aria-hidden="true">
 <defs>
 {Object.entries(colors).map(([id,list])=><linearGradient id={id} key={id} x1="0" x2={['lid','label','orange'].includes(id)?'100%':'30%'} y2={['lid','label','orange'].includes(id)?'0':'100%'}>{list.map((c,i)=><stop key={i} offset={i/(list.length-1)} stopColor={c}/>)}</linearGradient>)}
 <radialGradient id="floor"><stop stopColor="#0b5449" stopOpacity=".32"/><stop offset="1" stopColor="#0b5449" stopOpacity="0"/></radialGradient>
 </defs>
 <circle cx="250" cy="205" r="190" fill="#d9f5e9"/>
 <circle cx="250" cy="205" r="166" fill="none" stroke="#fafffc" strokeWidth="2" strokeDasharray="4 8"/>
 <ellipse fill="url(#floor)" cx="270" cy="369" rx="228" ry="34"/>
 {[[61,151,11],[425,95,10],[470,170,6],[92,75,6],[57,296,7]].map(([x,y,r],i)=><path key={i} d={'M'+x+' '+(y-r)+'v'+r*2+'m-'+r+' -'+r+'h'+r*2} stroke={i%2?'#eeb052':'#64c9ae'} strokeWidth={r*.63} strokeLinecap="round"/>)}
 {step===0?<><ClockArt/><ellipse fill="url(#floor)" cx="381" cy="372" rx="96" ry="18"/><Bottle/>
 <ellipse fill="url(#floor)" cx="147" cy="370" rx="77" ry="18"/><Capsule x={144} y={339} angle={27}/>
 <g transform="translate(248 377) rotate(-9)"><rect x="-33" y="-10" width="66" height="18" rx="8" fill="#de735b"/><ellipse cy="6" rx="33" ry="10" fill="#de735b"/><ellipse cy="-8" rx="33" ry="13" fill="url(#coral)"/><path d="M-7-21l14 25" stroke="#da7159" strokeWidth="3"/></g>
 <g fill="none" stroke="#f8aa43" strokeWidth="7" strokeLinecap="round"><path d="M65 97l14 12M88 31l10 19M51 60l18 12M354 30l-4 14M385 46l-11 13"/></g>
 </>:step===1?<ScanArt/>:<Family/>}
 </svg>
}
