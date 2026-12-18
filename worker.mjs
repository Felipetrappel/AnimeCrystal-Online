// One active room per random invite. No account data or game saves.
export default {
 async fetch(req,env){
  const u=new URL(req.url)
  if(u.pathname==='/')return Response.json({game:'Anime Crystal',protocol:21})
  if(!/^\/v21\/[A-F0-9]{10}$/.test(u.pathname)||req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response('Invalid room',{status:400})
  return env.ROOMS.get(env.ROOMS.idFromName(u.pathname)).fetch(req)
 }
}
export class Duel{
 constructor(){this.players=[]}
 async fetch(req){
  const [client,socket]=Object.values(new WebSocketPair())
  socket.accept()
  const q=new URL(req.url).searchParams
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
