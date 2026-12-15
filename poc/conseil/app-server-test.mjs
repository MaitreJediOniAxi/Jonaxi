import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';

export async function connect(cwd) {
  const child = spawn('codex', ['app-server','-c','features.apps=false','-c','features.memories=false'], {
    cwd, stdio:['pipe','pipe','ignore']
  });
  const lines = createInterface({input:child.stdout})[Symbol.asyncIterator]();
  const send = msg => child.stdin.write(JSON.stringify(msg)+'\n');
  child.stdin.on('error',()=>{});
  let id = 0;
  async function next() {
    const {value,done} = await lines.next();
    if (done) throw Error('App-server disconnected');
    const msg = JSON.parse(value);
    if (msg.method && msg.id != null) {
      if (msg.method === 'account/chatgptAuthTokens/refresh') console.log('Host refresh required');
      send({id:msg.id,error:{code:-32601,message:'Disabled in TEST'}});
    }
    return msg;
  }
  async function rpc(method,params) {
    send({id:++id,method,params});
    for (;;) {
      const msg = await next();
      if (msg.method || msg.id !== id) continue;
      if (msg.error) throw Error(method+' RPC '+msg.error.code);
      return msg.result;
    }
  }
  const timer = setTimeout(()=>child.kill('SIGKILL'),90000);
  async function close() {
    clearTimeout(timer);
    if (child.exitCode === null && !child.signalCode) {
      const exited = once(child,'exit');
      child.stdin.end();
      const stop = setTimeout(()=>child.kill('SIGKILL'),3000);
      await exited;
      clearTimeout(stop);
    }
  }
  try {
    await rpc('initialize',{clientInfo:{name:'jonaxi_test',version:'1'}});
    send({method:'initialized'});
    const {account} = await rpc('account/read',{refreshToken:false});
    if (account?.type !== 'chatgpt') throw Error('ChatGPT session required');
    console.log('account/read chatgpt');
    const settings = {cwd,sandbox:'read-only',approvalPolicy:'never'};
    return {
      close,
      start: async memory => (await rpc('thread/start',{...settings,developerInstructions:memory})).thread.id,
      resume: async threadId => (await rpc('thread/resume',{...settings,threadId})).thread,
      async answer(threadId,text) {
        const {turn} = await rpc('turn/start',{threadId,input:[{type:'text',text}]});
        console.log('turn/start',turn.id);
        let answer;
        for (;;) {
          const {method,params:p} = await next();
          if (p?.threadId !== threadId || (p.turnId ?? p.turn?.id) !== turn.id) continue;
          if (method === 'error') {
            const reason = p.error?.message ?? '';
            const reauth = /access token could not be refreshed/i.test(reason)
              && /sign in again/i.test(reason);
            console.log('runtime error',p.error?.codexErrorInfo === 'unauthorized' ? 'unauthorized' : 'other',
              reauth ? 'refresh failed, sign in again' : 'details withheld');
          }
          if (method === 'item/completed' && p.item.type === 'agentMessage') answer = p.item.text;
          if (method === 'turn/completed') {
            if (p.turn.status !== 'completed' || !answer) throw Error('turn '+p.turn.status);
            return {answer,turnId:turn.id};
          }
        }
      }
    };
  } catch (e) { await close(); throw e; }
}
