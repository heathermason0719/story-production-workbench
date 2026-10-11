// Local authorization policy only. No account/quota API and no billing guarantee.
export const costBoundary=Object.freeze({mode:'free-only',additionalPaidChargesAuthorized:false,requiredUserConfirmations:['free-balance-sufficient','free-quota-exhaustion-stop-effective'],accountStateVerifiedByProgram:false,providerZeroCostGuaranteeVerified:false});
export function probeAuthorization(args){
 if(args.includes('--accept-unknown-cost'))throw Error('PAID_RISK_NOT_AUTHORIZED');
 const switches=new Set(['--real','--fixture','--video','--speech','--free-only','--user-confirm-free-balance','--user-confirm-free-stop-effective']);
 const seen=new Set();let destination=null;
 for(let i=0;i<args.length;i++){
  const a=args[i];if(seen.has(a))throw Error('DUPLICATE_PROBE_ARGUMENT');seen.add(a);
  if(a==='--output'){destination=args[++i];if(!destination||destination.startsWith('--'))throw Error('NEW_RESULT_DIRECTORY_REQUIRED');}
  else if(!switches.has(a))throw Error('UNKNOWN_PROBE_ARGUMENT');
 }
 const real=seen.has('--real'),fixture=seen.has('--fixture');
 if(real&&fixture)throw Error('FIXTURE_CANNOT_ENABLE_REAL');
 if(args.length===0)return {mode:'summary',kind:null,destination:null,costAuthorization:null};
 if(!real&&!fixture)throw Error('EXPLICIT_PROBE_MODE_REQUIRED');
 if(seen.has('--video')===seen.has('--speech'))throw Error('EXACTLY_ONE_MODALITY_REQUIRED');
 const kind=seen.has('--video')?'video':'audio';
 if(fixture&&['--free-only','--user-confirm-free-balance','--user-confirm-free-stop-effective'].some(a=>seen.has(a)))throw Error('FIXTURE_CANNOT_CONFIRM_ACCOUNT_STATE');
 if(real){
  if(!seen.has('--free-only'))throw Error('FREE_ONLY_AUTHORIZATION_REQUIRED');
  if(!seen.has('--user-confirm-free-balance'))throw Error('USER_FREE_BALANCE_CONFIRMATION_REQUIRED');
  if(!seen.has('--user-confirm-free-stop-effective'))throw Error('USER_FREE_STOP_CONFIRMATION_REQUIRED');
 }
 if(!destination)throw Error('NEW_RESULT_DIRECTORY_REQUIRED');
 return {mode:fixture?'fixture':'real',kind,destination,costAuthorization:{mode:fixture?'offline-fixture':'free-only',additionalPaidChargesAuthorized:false,userConsoleConfirmation:fixture?null:{source:'user-declaration-via-trusted-host',freeBalanceSufficient:true,freeQuotaExhaustionStopEffective:true},accountStateVerifiedByProgram:false,providerZeroCostGuaranteeVerified:false}};
}

export function probeAuthorizationText({workspaceId,kind,costAuthorization}){
 if(costAuthorization.mode==='offline-fixture')return '仅本机注入协议fixture，无真实调用授权';
 return `用户仅免费条件授权P4b-03北京业务空间${workspaceId} ${kind==='video'?'wan3.0-video':'cosyvoice-v1/longxiaobai'}冻结合成文字及参数，仅一次生成提交；不接受额外付费风险，不重试或切换。用户声明已在对应账户控制台确认免费余额足够、免费额度用完即停已开启且生效；此为用户确认，程序未核验账户状态或供应商零费用保证。`;
}
