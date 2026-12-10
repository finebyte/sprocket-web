import {reserveAttempt} from '../experiments/live-print/guard.mjs';
export const KEY='sprocket-web:first-physical-attempt:v1';
export const LOCK='sprocket-web-live-print';
export const ACCEPTED='transfer accepted; physical outcome not verified';
export const UNKNOWN='attempt reserved: outcome unknown';
export function getAttempt(storage){return storage.getItem(KEY);}
export function begin(storage){reserveAttempt(storage,KEY);}
export function accepted(storage){if(getAttempt(storage)!==UNKNOWN)throw Error('Attempt state changed');storage.setItem(KEY,ACCEPTED);if(getAttempt(storage)!==ACCEPTED)throw Error('Could not save transfer state');}
export function reconcile(storage,ready,confirmed){
 if(!ready||!confirmed||getAttempt(storage)!==ACCEPTED)throw Error('Cannot reconcile: verify ejection and idle empty queue first');
 storage.removeItem(KEY);if(getAttempt(storage)!==null)throw Error('Cannot clear completed attempt');
}
