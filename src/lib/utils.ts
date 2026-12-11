export function fa(value:string|number){return String(value).replace(/\d/g,d=>"۰۱۲۳۴۵۶۷۸۹"[Number(d)]);}
export function cn(...values:Array<string|false|null|undefined>){return values.filter(Boolean).join(" ");}
