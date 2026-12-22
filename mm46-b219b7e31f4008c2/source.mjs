import './firebase-config.js';
import {P2} from './bridge.mjs';
export const readOnly=false;
export function saveEdit(){throw Error('STOP read-only')}
const url=new URL('../schedule.json',import.meta.url);
const request=await fetch(url,{cache:'no-store',redirect:'error',credentials:'omit'});
if(!request.ok||request.url!==url.href)throw Error('STOP source');
export const scheduleBytes=await request.arrayBuffer();
const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',scheduleBytes)),v=>v.toString(16).padStart(2,'0')).join('');
if(hash!==P2)throw Error('STOP snapshot');
