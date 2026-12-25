import {TYPES} from './minutes-model.mjs';
export const formal=m=>m?.active===true&&TYPES.includes(m.type)&&
 (m.scheduleVisible===undefined||m.scheduleVisible===true)&&
 (m.scheduleCancelled===undefined||m.scheduleCancelled===false);
