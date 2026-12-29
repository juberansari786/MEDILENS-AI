// @vitest-environment jsdom
import {beforeEach,afterEach,expect,test,vi} from 'vitest'
import {render,fireEvent,screen,cleanup,waitFor} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {createProfile} from '../src/engine'
import {useApp} from '../src/store'
import type {Library} from '../src/storage'
import Settings from '../src/settings'

vi.mock('../src/storage',()=>({
 write:async (_key:string,lib:Library)=>({...lib,version:lib.version+1}),
}))
beforeEach(()=>{
 const profile=createProfile('Test owner')
 useApp.setState({active:profile.id,lang:'en',user:null,ready:true,rows:[{profile,owner:true,permissions:[],revision:0}],version:0})
})
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals()})
function show(route:string){
 return render(<MemoryRouter initialEntries={['/profile'+route]}><Settings/></MemoryRouter>)
}
const active=()=>useApp.getState().rows.find(r=>r.profile.id===useApp.getState().active)!.profile
test('large controls and language changes are scoped to one profile',async()=>{
 show('')
 fireEvent.click(screen.getByRole('switch',{name:'Senior citizen mode'}))
 await waitFor(()=>expect(active().prefs.senior).toBe(true))
 fireEvent.change(screen.getByRole('combobox',{name:'Language'}),{target:{value:'hi'}})
 await screen.findByRole('switch',{name:'वरिष्ठ नागरिक मोड'})
 expect(active().lang).toBe('hi')
})
test('family member starts with distinct identity, records and preferences',async()=>{
 const first=active()
 show('/family')
 fireEvent.change(screen.getByLabelText('Full name'),{target:{value:'Test relative'}})
 fireEvent.click(screen.getByRole('button',{name:'Add profile'}))
 await waitFor(()=>expect(active().name).toBe('Test relative'))
 expect(active().id).not.toBe(first.id)
 expect(active().doses).toEqual([])
 expect(active().prefs).not.toBe(first.prefs)
 expect(useApp.getState().rows[0].profile).toEqual(first)
})
test('caregiver cannot reach personal settings via deep link or reveal names on lock screen',()=>{
 useApp.setState({rows:[{profile:active(),owner:false,permissions:['reminders'],revision:2}]})
 const screen1=show('/personal')
 expect(screen.queryByLabelText('Full name')).toBeNull()
 screen1.unmount()
 show('/reminders')
 expect(screen.getByRole('switch',{name:'All reminders'})).toBeTruthy()
 expect(screen.queryByRole('switch',{name:/Include medicine names/})).toBeNull()
})
test('custom reminder respects current selection and master switch',async()=>{
 show('/reminders')
 fireEvent.change(screen.getByLabelText('Other minutes before'),{target:{value:'12'}})
 fireEvent.click(screen.getByRole('button',{name:'Add reminder'}))
 await waitFor(()=>expect(active().prefs.offsets).toEqual([30,20,12,5]))
 fireEvent.click(screen.getByRole('switch',{name:'All reminders'}))
 await waitFor(()=>expect(active().prefs.reminders).toBe(false))
})
test('camera refuses without user gesture and denial gives recovery',async()=>{
 const getUserMedia=vi.fn().mockRejectedValue(new DOMException('denied','NotAllowedError'))
 vi.stubGlobal('navigator',{mediaDevices:{getUserMedia}})
 show('/permissions')
 await screen.findByText('Permission not confirmed')
 expect(getUserMedia).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Test camera'}))
 await screen.findByText(/Allow Camera in browser site settings/)
 expect(getUserMedia).toHaveBeenCalledOnce()
})
test('a late camera response is released when the user leaves settings',async()=>{
 const stop=vi.fn()
 let resolve!:(value:unknown)=>void
 const getUserMedia=vi.fn(()=>new Promise(r=>{resolve=r}))
 vi.stubGlobal('navigator',{mediaDevices:{getUserMedia}})
 const page=show('/permissions')
 fireEvent.click(screen.getByRole('button',{name:'Test camera'}))
 page.unmount()
 resolve({getTracks:()=>[{stop}]})
 await waitFor(()=>expect(stop).toHaveBeenCalledOnce())
})
