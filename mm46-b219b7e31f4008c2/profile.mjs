export const productionProject='tucheng-morning-meeting';
export const site='https://pohanyeh.github.io/morning-meeting/';
const fields=['apiKey','appId','authDomain','clientId','prefix','projectId'];
const requireOk=ok=>{if(!ok)throw Error('STOP public profile')};
export async function validate(profile,pin,href) {
 const url=new URL(href);
 requireOk(!url.username&&!url.password&&new URL('.',url).href===site);
 requireOk(profile&&Object.keys(profile).sort().join()===fields.join());
 const p={...profile};
 requireOk(fields.every(k=>typeof p[k]==='string'&&p[k]&&(k==='prefix'?p[k].slice(0,-3)===p[k].slice(0,-3).trim():p[k]===p[k].trim())&&!/test|[\x00-\x1f]/i.test(p[k])));
 requireOk(p.projectId===productionProject&&p.authDomain===productionProject+'.firebaseapp.com');
 requireOk(/^1:\d+:web:[0-9a-f]+$/.test(p.appId)&&/^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(p.clientId));
 requireOk(p.appId.split(':')[1]===p.clientId.split('-')[0]&&/^[a-zA-Z0-9_-]{25,64}$/.test(p.apiKey));
 requireOk(p.prefix.startsWith('土城眼科晨會')&&p.prefix.endsWith(' - '));
 const bytes=new TextEncoder().encode(JSON.stringify(p,fields));
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 requireOk(hash===pin);
 return Object.freeze(p);
}
