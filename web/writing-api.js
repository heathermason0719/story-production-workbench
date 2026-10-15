export const WRITING_API_VERSION='workbench/writing/v1';
export function createWritingAdapter({fetchImpl=globalThis.fetch.bind(globalThis),base=''}={}){
  const post=async(path,body)=>{
    let response,data;try{response=await fetchImpl(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});data=await response.json();}
    catch{throw Object.assign(Error('连接中断。正文与原请求保留，请核对或重试同一次请求。'),{network:true,code:'CONNECTION_UNCERTAIN'});}
    if(!data.ok)throw Object.assign(Error(data.error.code),data.error);return data.result;
  };
  return Object.freeze({connect:key=>post('/api/connect',{key}),invoke:(method,input={})=>post('/api/v1',{version:WRITING_API_VERSION,method,input})});
}
