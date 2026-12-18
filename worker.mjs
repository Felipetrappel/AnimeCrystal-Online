// One active room per random invite. No account data or game saves.
export default {
 async fetch(req,env){
  const u=new URL(req.url)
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
