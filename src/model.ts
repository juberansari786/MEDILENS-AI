export type Lang = 'en'|'hi'|'hinglish'
export type Meal = 'wake'|'breakfast'|'lunch'|'snack'|'dinner'|'sleep'
export type Routine = Record<Meal,string>
export type Photo = {id:string; kind:string; src:string}
export type Schedule = {
 id:string; enabled:boolean; label:string; time:string; meal?:Meal; offset?:number
 frequency:'daily'|'weekdays'|'days'|'hours'|'dates'|'sos'
 weekdays?:number[]; every?:number; dates?:string[]; start:string; end?:string
}
export type Medicine = {
 id:string; name:string; strength:string; form:string; quantity:number; unit:string; instructions:string
 photos:Photo[]; details:Record<string,string>; evidence?:unknown
 enabled:boolean; archived?:boolean; schedules:Schedule[]; createdAt:number; updatedAt:number
 stock:number|null; low:number; expiry?:string; batch?:string; purchased?:string; refill?:string
}
export type Comparison = 'consistent'|'mismatch'|'uncertain'|'poor'|'strength'|'unavailable'
export type Dose = {
 id:string; medicineId:string; scheduleId:string; at:number; name:string; strength:string
 quantity:number; unit:string; label:string; instructions:string; confirmedAt?:number
 method?:'manual'|'visual'; comparison?:Comparison; cancelled?:boolean; missed?:boolean
}
export type StockEvent = {id:string;medicineId:string;at:number;kind:'refill'|'correct'|'confirm'|'undo'|'initial';delta:number;batch?:string;doseId?:string}
export type Preferences = {
 reminders:boolean; offsets:number[]; followUp:number; sound:boolean; vibrate:boolean; voice:boolean
 voiceLang:'hi-IN'|'en-IN';voiceName:string;speed:number;volume:number;repeat:number;showName:boolean
 senior:boolean;theme:'system'|'light'|'dark';fontSize:number;reduced:boolean
}
export type Profile = {
 projectedThrough?:number
 id:string; name:string; relation:string; photo?:string; age?:number; lang:Lang; tz:string; format12:boolean
 routine:Routine; prefs:Preferences; createdAt:number; medicines:Medicine[]; doses:Dose[]
 stockEvents:StockEvent[]; meals:{meal:Meal;date:string;time:string}[]
 audit:{id:string; doseId:string; at:number; action:string}[]
}
