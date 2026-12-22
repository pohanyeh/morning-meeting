import {firebaseConfig as f, googleClientId as id} from '../firebase-config.js';
import {productionProject,site} from './profile.mjs';
const here=new URL(location.href);
if(here.username||here.password||new URL('.',here).href!==site||f.projectId!==productionProject||
 f.authDomain!==productionProject+'.firebaseapp.com')throw Error('STOP origin');
const fields={apiKey:f.apiKey,appId:f.appId,authDomain:f.authDomain,clientId:id,projectId:f.projectId};
const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(fields)))),v=>v.toString(16).padStart(2,'0')).join('');
if(digest!=='8c54d317d05a6e2668411a665fe9732e6e2eb5909437b9dda6863cbb518ac218')throw Error('STOP public configuration');
export const googleClientId=id;
export const firebaseConfig=Object.freeze({apiKey:f.apiKey,appId:f.appId,authDomain:f.authDomain,projectId:f.projectId});
