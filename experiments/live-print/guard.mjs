export function readyCheck(s){
 if(s.battery<30||s.battery>100||!Number.isInteger(s.battery)||s.status!==1||s.progress!==0||s.job!==0||s.queue!==1||s.jobs!==0)throw Error("Printer not in verified idle/empty-queue state or battery below 30%");
}
export function reserveAttempt(storage,key){
 if(storage.getItem(key)!==null)throw Error("Physical attempt already reserved; do not retry");
 storage.setItem(key,"attempt reserved: outcome unknown");
 if(storage.getItem(key)!=="attempt reserved: outcome unknown")throw Error("Cannot persist attempt lock");
}

// 0x21 is the observed Sprocket 200 session field, not a decoded security policy.
export function sessionSupported(limit,field){return limit===1000&&field===0x21;}
