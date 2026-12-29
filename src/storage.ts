import {openDB} from 'idb'
import type {Profile} from './model'

export type Row={profile:Profile; revision:number;owner:boolean;permissions:string[];dirty?:boolean}
export type Library={rows:Row[];active:string;version:number}
const db=()=>openDB('medilens-device',1,{upgrade(d){d.createObjectStore('vault')}})
export async function read(account:string):Promise<Library>{
 return (await (await db()).get('vault',account))??{rows:[],active:'',version:0}
}
export async function write(account:string,lib:Library){
 const tx=(await db()).transaction('vault','readwrite'), previous=await tx.store.get(account)
 if((previous?.version??0)!==lib.version)throw Error('stale')
 const next={...lib,version:lib.version+1}
 await tx.store.put(next,account)
 await tx.done
 return next
}
export async function clear(account:string){await (await db()).delete('vault',account)}
export function download(name:string,data:unknown){
 const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
 const a=document.createElement('a'); a.href=url;a.download=name;a.click()
 setTimeout(()=>URL.revokeObjectURL(url),1000)
}
export async function avatar(file:File){
 if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>8000000)throw Error('Unsupported photo')
 const img=await createImageBitmap(file)
 const c=document.createElement('canvas');c.width=c.height=224
 const size=Math.min(img.width,img.height)
 c.getContext('2d')!.drawImage(img,(img.width-size)/2,(img.height-size)/2,size,size,0,0,224,224)
 img.close();return c.toDataURL('image/jpeg',.85)
}
