import { createBackup, verifyBackup, restoreBackup } from './backup.mjs';
const [operation,...args]=process.argv.slice(2);
try {
  let result;
  if(operation==='create'&&args.length===3) result=createBackup({root:args[0],projectId:args[1],destination:args[2]});
  else if(operation==='verify'&&args.length===1) result=verifyBackup(args[0]);
  else if(operation==='restore'&&args.length===2) result=restoreBackup({backup:args[0],destination:args[1]});
  else throw Object.assign(new Error('INVALID_BACKUP_USAGE'),{code:'INVALID_BACKUP_USAGE'});
  console.log(JSON.stringify({ok:true,result}));
} catch(e) {
  // Never echo input content or raw SQLite/OS errors into shareable output.
  console.log(JSON.stringify({ok:false,error:{code:e.code??'BACKUP_FAILED'}}));process.exitCode=1;
}
