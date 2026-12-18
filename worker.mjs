// One active room per random invite. No account data or game saves.
export default {
 async fetch(req,env){
  const u=new URL(req.url)
  if(u.pathname==='/content/26'&&req.headers.get('Upgrade')?.toLowerCase()==='websocket'){
   const [client,socket]=Object.values(new WebSocketPair())
   socket.accept()
   socket.send(Number(u.searchParams.get('rev'))===1?'same':release26)
   socket.close(1000,'done')
   return new Response(null,{status:101,webSocket:client})
  }
  if(u.pathname==='/')return Response.json({game:'Anime Crystal',protocol:21,rooms:25})
  if(!/^\/v(21|24|25)\/[A-F0-9]{10}$/.test(u.pathname)||req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response('Invalid room',{status:400})
  return env.ROOMS.get(env.ROOMS.idFromName(u.pathname)).fetch(req)
 }
}
export class Duel{
 constructor(){this.players=[]}
 async fetch(req){
  const [client,socket]=Object.values(new WebSocketPair())
  socket.accept()
  const q=new URL(req.url).searchParams
  const open=new URL(req.url).pathname.startsWith('/v25/')
  if(open||new URL(req.url).pathname.startsWith('/v24/')){
   this.lobby??=new Lobby(open)
   this.lobby.enter(socket,q)
   return new Response(null,{status:101,webSocket:client})
  }
  this.join(socket,q.get('create')==='1',Number(q.get('hero')),Number(q.get('map')))
  return new Response(null,{status:101,webSocket:client})
 }
 join(ws,create,hero,map){
  const i=this.players.length
  if(i>=2||create!==(i===0)||!Number.isInteger(hero)||hero<0||hero>=70||!Number.isInteger(map)||map<0||map>10){
   ws.close(4001,i?'busy':'missing');return
  }
  const p={ws,hero,queue:[],frames:0}
  this.players.push(p)
  const stop=()=>{if(this.players.includes(p))this.end()}
  ws.addEventListener('close',stop)
  ws.addEventListener('error',stop)
  ws.addEventListener('message',e=>{
   if(!this.players.includes(p))return
   const n=e.data
   if(this.players.length!==2||typeof n!=='string'||!/^\d{1,8}$/.test(n)||Number(n)>=2**26||p.queue.length>=32||++p.frames>32+(Date.now()-this.start)/35)return stop()
   p.queue.push(Number(n))
   const [a,b]=this.players
   if(a.queue.length&&b.queue.length){
    const packet=JSON.stringify([a.queue.shift(),b.queue.shift()])
    try{a.ws.send(packet);b.ws.send(packet)}catch{stop()}
   }
  })
  clearTimeout(this.timer)
  this.timer=setTimeout(stop,i?150000:180000)
  if(!i){this.map=map;ws.send('{"wait":true}');return}
  this.start=Date.now()
  const ids=this.players.map(p=>p.hero)
  this.players.forEach((p,side)=>p.ws.send(JSON.stringify({side,ids,map:this.map})))
 }
 end(){
  clearTimeout(this.timer)
  for(const p of this.players.splice(0))try{p.ws.close(1000,'end')}catch{}
 }
}

// Private rooms, isolated from the original X1 protocol.
const clean=(s,n)=>String(s||'').normalize('NFC').replace(/[^\p{L}\p{N} ._-]/gu,'').trim().slice(0,n)
export class Lobby {
 constructor(open=false){this.open=open;this.members=[];this.live=false}
 send(p,obj){if(!p.out)try{p.socket.send(JSON.stringify(obj))}catch{}}
 refresh(){
  const users=this.members.map(({name,hero})=>({name,hero}))
  this.members.forEach((p,side)=>this.send(p,{...this.rules,users,side,live:this.live}))
 }
 end(){
  clearTimeout(this.timer)
  this.live=false
  for(const p of this.members.splice(0))try{p.socket.close(1000,'end')}catch{}
 }
 leave(p){
  const i=this.members.indexOf(p)
  if(i<0||p.out)return
  if(!this.live){
   if(!i)return this.end()
   this.members.splice(i,1);this.refresh();return
  }
  p.out=true
  if(this.members.every(m=>m.out))return this.end()
  this.flush()
 }
 flush(){
  while(this.live&&this.members.every(p=>p.out||p.queue.length)){
   const packet=this.members.map(p=>p.out?-1:p.queue.shift())
   const wire=JSON.stringify(packet)
   for(const m of this.members)if(!m.out)try{m.socket.send(wire)}catch{}
  }
 }
 enter(socket,q){
  const host=q.get('create')==='1',hero=Number(q.get('hero'))
  if(!Number.isInteger(hero)||hero<0||hero>=70)return socket.close(4004,'hero')
  if(host){
   if(this.members.length)return socket.close(4002,'busy')
   const map=+q.get('map'),max=+q.get('max'),duration=+q.get('duration')
   if(!(this.open?max===0:[2,3,4].includes(max))||![60,90,120,180].includes(duration)||!Number.isInteger(map)||map<0||map>10)return socket.close(4004,'rules')
   this.rules={title:clean(q.get('title'),24)||'Arena',map,max,duration}
   this.timer=setTimeout(()=>this.end(),300000)
  }else{
   if(!this.members.length)return socket.close(4001,'missing')
   if(this.live)return socket.close(4003,'started')
   if(this.rules.max&&this.members.length>=this.rules.max)return socket.close(4002,'full')
  }
  const p={socket,hero,name:clean(q.get('name'),16)||'Jogador',queue:[],frames:0}
  this.members.push(p)
  socket.addEventListener('close',()=>this.leave(p))
  socket.addEventListener('error',()=>this.leave(p))
  socket.addEventListener('message',({data})=>{
   if(!this.members.includes(p)||p.out)return
   if(!this.live){
    if(data==='start'&&host&&this.members.length>=2){
     clearTimeout(this.timer);this.live=true;this.start=Date.now()
     for(const m of this.members)m.last=this.start
     this.timer=setTimeout(()=>this.end(),(this.rules.duration+65)*1000)
     this.refresh()
    }
    return
   }
   if(data==='start')return
   if(typeof data!=='string'||!/^\d{1,8}$/.test(data)||Number(data)>=2**26||!this.open&&p.queue.length>=64||++p.frames>32+(Date.now()-this.start)/35){
    if(!this.open)return this.end()
    this.leave(p);return socket.close(4004,'input')
   }
   if(this.open&&p.queue.length>=64){
    for(const m of this.members)if(!m.out&&!m.queue.length&&Date.now()-m.last>2100){
     this.leave(m);try{m.socket.close(4005,'timeout')}catch{}
    }
    if(p.queue.length>=64)return
   }
   p.last=Date.now();p.queue.push(Number(data));this.flush()
  })
  this.refresh()
 }
}

const release26="[\"{\\\"base\\\":26,\\\"rev\\\":1,\\\"files\\\":{\\\"rooms24.js\\\":\\\"'use strict'\\\\nlet lobby24=null,quick24=false\\\\nlet page25=0,duration24=cfg.duration24||90,title24=cfg.title24||'Sala de '+cfg.name\\\\nconst times24=[60,90,120,180]\\\\nfunction invite24(copy=false){\\\\n const msg='Anime Crystal • '+lobby24.title+'\\\\\\\\nOnline → Entrar com código\\\\\\\\nAC25-'+room21\\\\n if(!copy&&window.CrystalLink?.shareRoom?.(msg))return\\\\n const el=document.createElement('textarea');el.value=room21;el.readOnly=true\\\\n document.body.appendChild(el);el.focus();el.select()\\\\n let ok=false;try{ok=document.execCommand('copy')}catch{}\\\\n el.remove();flashMsg(ok?'Código copiado':room21)\\\\n}\\\\nfunction join24(input=''){\\\\n if(sock21)return\\\\n const raw=input.trim().toUpperCase(),code=raw.match(/AC25-([A-F0-9]{10})\\\\\\\\b/)?.[1]||raw\\\\n if(code&&!/^[A-F0-9]{10}$/.test(code))return flashMsg('Código de sala inválido')\\\\n const id=code||Array.from(crypto.getRandomValues(new Uint8Array(5)),v=>v.toString(16).padStart(2,'0')).join('').toUpperCase()\\\\n const q=new URLSearchParams({create:code?'0':'1',name:cfg.name,hero:cfg.p})\\\\n if(!code){\\\\n  Object.assign(cfg,{title24,duration24});save()\\\\n  for(const [k,v] of Object.entries({title:title24,map:cfg.map,max:0,duration:duration24}))q.set(k,v)\\\\n }\\\\n const ws=sock21=new WebSocket(url21.replace('https:','wss:')+'/v25/'+id+'?'+q)\\\\n let last=Date.now()\\\\n status21='Conectando…'\\\\n ws.watch=setInterval(()=>{\\\\n  if(sock21!==ws)return\\\\n  if(Date.now()-last>(lobby24&&!duel21?305000:12000))return quit21('Tempo esgotado')\\\\n  if(!duel21||ws.readyState!==1)return\\\\n  let bits=0\\\\n  controls21.forEach((k,i)=>{if(held(k)||taps[k])bits|=1<<i;if(taps[k])bits|=1<<(13+i)})\\\\n  taps={};ws.send(String(bits))\\\\n },40)\\\\n ws.onclose=e=>{if(sock21===ws)quit21(({4001:'Sala não encontrada',4002:'Sala cheia ou ocupada',4003:'Partida em andamento',4004:'Configuração inválida'})[e.code]||'Sala encerrada ou conexão perdida')}\\\\n ws.onerror=()=>{if(sock21===ws)quit21('Não foi possível conectar')}\\\\n ws.onmessage=e=>{\\\\n  if(sock21!==ws)return\\\\n  try{\\\\n   last=Date.now()\\\\n   if(typeof e.data!=='string')throw Error()\\\\n   const data=JSON.parse(e.data)\\\\n   if(!duel21){\\\\n    const {users,side,map,max,duration}=data\\\\n    if(!Array.isArray(users)||!users.length||max!==0||users.some(u=>!Number.isInteger(u.hero)||!heroes[u.hero])||users[side]?.hero!==cfg.p||!arenas[map]||!times24.includes(duration))throw Error()\\\\n    if(!lobby24)page25=Math.floor(side/4);lobby24=data;room21=id;status21=''\\\\n    if(data.live)begin24()\\\\n    return\\\\n   }\\\\n   if(!Array.isArray(data)||data.length!==duel21.team.length||data.some(n=>!Number.isInteger(n)||n< -1||n>=2**26))throw Error()\\\\n   const queued=taps;taps={}\\\\n   data.forEach((v,i)=>{if(v<0)duel21.team[i].hp=0})\\\\n   for(let j=0;j<4;j++){\\\\n    duel21.packet=j?data.map(v=>v&8191):data\\\\n    update(.01)\\\\n    if(phase==='end'){\\\\n     const name=lobby24.users[fin]?.name\\\\n     return quit21(fin<0?'Empate':fin===duel21.side?'Você venceu!':'Vitória de '+name+' • P'+(fin+1))\\\\n    }\\\\n   }\\\\n   taps=queued\\\\n  }catch{quit21('Falha na partida. Confira a versão do jogo.')}\\\\n }\\\\n}\\\\nfunction begin24(){\\\\n const {users,side,map,duration}=lobby24\\\\n duel21={local:cfg,side,packet:[]}\\\\n cfg={...cfg,p:users[0].hero,e:users[1].hero,map,mode:0,legacy4:false,roundWins:1}\\\\n window.netActive21=true;resize();start(true);clean19=false;time=duration\\\\n duel21.team=users.map((u,i)=>{\\\\n  const f=i===0?P:i===1?E:fighter(u.hero,false)\\\\n  f.cpu=false;f.slot24=i;setupExtra(f)\\\\n  const span=Math.min(5.5,3.1+Math.max(0,users.length-4)*.55)\\\\n  const at=i%2?users.length-1-(i>>1):i>>1\\\\n  f.x=clamp(cx+span*unit*(2*at/(users.length-1)-1),edge9(0)+32,edge9(1)-32)\\\\n  f.y=ground4(f.x)\\\\n  if(!Number.isFinite(f.y)){f.x=cx+(i%2?1:-1)*3.1*unit;f.y=ground4(f.x)}\\\\n  f.dir=i%2?-1:1\\\\n  return f\\\\n })\\\\n}\\\\nfunction battle24(dt){\\\\n const team=duel21.team,alive=team.filter(f=>f.hp>0)\\\\n if(alive.length>1){\\\\n  for(const f of alive){\\\\n   if(f.hp<=0)continue\\\\n   let target=null,best=Infinity\\\\n   for(const o of alive){\\\\n    if(o===f||o.hp<=0)continue\\\\n    const d=Math.hypot(f.x-o.x,f.y-o.y)\\\\n    if(d<best){target=o;best=d}\\\\n   }\\\\n   if(target)stepF(f,target,dt)\\\\n  }\\\\n  for(const f of alive)for(const o of alive){\\\\n   if(f.slot24>=o.slot24||f.act==='dash'||o.act==='dash'||Math.abs(f.y-o.y)>=74||Math.abs(f.x-o.x)>=56)continue\\\\n   const mid=clamp((f.x+o.x)/2,edge9(0)+28,edge9(1)-28),q=f.x<o.x?-28:28\\\\n   move16(f,mid+q);move16(o,mid-q)\\\\n  }\\\\n  shots=shots.filter(b=>advance6(b,dt))\\\\n }\\\\n const rank=team.slice().sort((a,b)=>b.hp-a.hp)\\\\n if(rank[1].hp<=0||time<=0){\\\\n  phase='end';fin=rank[0].hp===rank[1].hp?-1:rank[0].slot24\\\\n }\\\\n taps={}\\\\n}\\\\nfunction hud24(){\\\\n const me=duel21.team[duel21.side],old=P\\\\n P=me\\\\n try{drawClassic()}finally{P=old}\\\\n if(me.hp<=0)text('ELIMINADO • ASSISTINDO',cx,174,24,gold)\\\\n let row=0\\\\n const alive=duel21.team.filter(f=>f.hp>0)\\\\n if(duel21.team.length>4)text('VIVOS  '+alive.length+' / '+duel21.team.length,W-374,162,20,gold)\\\\n const dist=f=>(f.x-me.x)**2+(f.y-me.y)**2\\\\n for(const f of alive.filter(f=>f!==me).sort((a,b)=>dist(a)-dist(b)).slice(0,3)){\\\\n  const y=30+row++*43\\\\n  line17('P'+(f.slot24+1)+'  '+lobby24.users[f.slot24].name,W-374,y,225,f.hp>0?cream:red,21)\\\\n  cut(W-477,y+12,206,10,3,ink)\\\\n  if(f.hp>0)cut(W-477,y+12,206*f.hp/240,10,3,red)\\\\n }\\\\n}\\\\nfunction option24(x,y,label,value,fn){\\\\n text(label,x,y-32,20,gold);line17(value,x,y+9,232,cream,27)\\\\n for(let d of [-1,1])arrow(x+154*d,y+7,d,()=>fn(d),53)\\\\n}\\\\nretroViews.online=()=>{\\\\n if(quick24)return quick21()\\\\n win('SALAS ONLINE',1100)\\\\n if(lobby24){\\\\n  const {users,side,title,map,max,duration}=lobby24\\\\n  line17(title,cx,167,795,gold,35)\\\\n  const pages=Math.ceil(users.length/4)\\\\n  page25=Math.min(page25,pages-1)\\\\n  line17(arenas[map][0]+'   •   '+duration+' s   •   '+users.length+' na sala'+(pages>1?'   •   Pág. '+(page25+1)+'/'+pages:'   •   Sem limite'),cx,214,876)\\\\n  if(pages>1)for(const d of [-1,1])arrow(cx+d*467,334,d,()=>page25=(page25+d+pages)%pages,60)\\\\n  const startIndex=page25*4,count=Math.min(4,users.length-startIndex)\\\\n  for(let j=0;j<count;j++){\\\\n   const i=startIndex+j,x=cx+(j-(count-1)/2)*215,u=users[i]\\\\n   cut(x-100,250,200,168,13,'#17132c',i===side?gold:'#776397',3)\\\\n   if(u){\\\\n    head(heroes[u.hero].forms[0].face,x-39,262,78,77)\\\\n    line17(u.name,x,362,179,cream,24)\\\\n    line17('P'+(i+1)+(i===0?' • LÍDER':'')+(side===i?' • VOCÊ':''),x,394,185,gold,19)\\\\n   }else text('VAGA LIVRE',x,331,22,'#b9adcd')\\\\n  }\\\\n  text('Código  '+room21,cx-220,470,30,blue)\\\\n  button(cx+192,470,315,66,'COPIAR CÓDIGO',()=>invite24(true),false,23)\\\\n  button(cx-197,550,362,79,'CONVIDAR',()=>invite24(),true,27)\\\\n  button(cx+197,550,362,79,side?'SAIR':users.length<2?'AGUARDANDO':'INICIAR',()=>{\\\\n   if(side)return quit21('Você saiu da sala')\\\\n   if(users.length>=2&&sock21.readyState===1)sock21.send('start')\\\\n  },!side&&users.length>=2,27)\\\\n  text(side?'O líder inicia a partida.':'Todos contra todos • Inicie com pelo menos 2 jogadores.',cx,614,21,gold)\\\\n  return\\\\n }\\\\n if(sock21){text(status21,cx,319,31);button(cx,470,322,77,'CANCELAR',()=>quit21(''));return}\\\\n button(cx-375,99,211,54,'X1 RÁPIDO',()=>{quick24=true;status21=''},false,21)\\\\n head(heroes[cfg.p].forms[0].face,cx-418,153,81,82)\\\\n line17(heroes[cfg.p].name,cx-193,180,260,cream,26)\\\\n button(cx-194,224,244,53,'TROCAR LUTADOR',moveTo('shop'),false,19)\\\\n button(cx+215,198,400,77,title24,()=>edit('Nome da sala',title24,24,v=>title24=v),false,26)\\\\n text('Toque para editar o nome',cx+215,256,19,gold)\\\\n text('JOGADORES',cx-223,289,20,gold);text('SEM LIMITE',cx-223,330,30,blue)\\\\n option24(cx+223,321,'DURAÇÃO',duration24+' segundos',d=>duration24=times24[(times24.indexOf(duration24)+d+4)%4])\\\\n option24(cx,424,'MAPA',arenas[cfg.map][0],d=>cfg.map=(cfg.map+d+11)%11)\\\\n button(cx-212,530,397,85,'CRIAR SALA',()=>join24(),true,28)\\\\n button(cx+212,530,397,85,'ENTRAR COM CÓDIGO',()=>edit('Cole o convite ou o código','',240,join24),false,25)\\\\n line17(status21||'Convide amigos • Todos contra todos • v26.1',cx,606,855,blue,25)\\\\n}\\\\n\\\"}}\", \"QtrUye5fZjq1x+wnfuaSiW1s9sJ/q0kS634Pn0/eQKJDOqYiaH9PyvWOYcku+GvSCBQJoiePASC9J41EDuh4kexWX2fuWoBeKtd1ByWFwJKyG9TwA77/liZ7m94y6r9T1VINMcNetoQiFKjc+JYopMhp0KzKJDuQ8gU0+wYDVEFL6GEntuqj7/ugsoGR1I378JSi23zkejUTbfyHRBFodW+CX8sRRDtQArVl4Ouj+3kXP/mTKeVILfIW9WYtHCJXcVIDhZDygrzDlnc0wCqOq56Qoan98OVvmMOaOGw7pDfkBPTpLCNasi3FczaC6a8e6Ybnys0e2DJUaxADPpwOwo4Wkok/M9rjVdKTtdjJyR/SaAFfLDAh/n5C5fVCccU01owhIdVeStZ4HC0y9X1fA3qOSRTq3KAzWm13djmKPEU5QCie1ZEEsl1OxXhvwejckY8yRgFG85FL4SqeKqcc2Sw2CjFbA94dpLslqy1gleOPKpGKZJ5jJmcxNK1WU8qn\"]"
