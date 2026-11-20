'use strict';
const http = require('http');
const crypto = require('crypto');
const {WebSocketServer} = require('ws');

const secret = process.env.WS_SHARED_SECRET || '';
const port = Number(process.env.PORT || 3001);
const apiUrl = process.env.WS_AUTH_URL || 'http://app/api/ws-authorize.php';
if (!secret) throw new Error('Set WS_SHARED_SECRET before starting the realtime server.');
const wss = new WebSocketServer({noServer: true});
const rooms = new Map();

function checkToken(token) {
  const [value,signature,...extra] = String(token).split('.');
  if (!value || !signature || extra.length) return null;
  const expected = crypto.createHmac('sha256',secret).update(value).digest('hex');
  const a=Buffer.from(signature,'utf8');const b=Buffer.from(expected,'utf8');
  if(a.length!==b.length||!crypto.timingSafeEqual(a,b))return null;
  try{
    const data=JSON.parse(Buffer.from(value,'base64url').toString());
    if(!Number.isInteger(data.user_id)||!Number.isInteger(data.note_id)||data.expires<Math.floor(Date.now()/1000))return null;
    return data;
  }catch(e){return null;}
}
async function authorize(data){
  try{
    const url=new URL(apiUrl);
    url.searchParams.set('note_id',data.note_id);url.searchParams.set('user_id',data.user_id);url.searchParams.set('lock_fp',data.lock_fp||'');
    const res=await fetch(url,{headers:{'X-Internal-Secret':secret},signal:AbortSignal.timeout(3000)});
    if(!res.ok)return false;
    const json=await res.json();return json.allowed===true;
  }catch(e){return false;}
}
function sendToRoom(noteId,event){
  const room=rooms.get(Number(noteId));if(!room)return;
  for(const client of room){
    if(client.readyState!==1)continue;
    if(event.type==='revoke_user' && client.viewerId !== Number(event.user_id))continue;
    try{client.send(JSON.stringify(event));}catch(e){}
    if(event.type==='note_deleted'||event.type==='note_access_changed'||event.type==='revoke_user')client.close(1008,'Permission changed');
  }
}
const server = http.createServer((req,res)=>{
  const parsed=new URL(req.url,'http://localhost');
  if(req.method==='GET'&&parsed.pathname==='/health'){
    res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({status:'ok'}));return;
  }
  if(req.method==='POST'&&parsed.pathname==='/event'){
    const key=String(req.headers['x-internal-secret']||'');
    const a=Buffer.from(key),b=Buffer.from(secret);
    if(a.length!==b.length||!crypto.timingSafeEqual(a,b)){res.writeHead(403);res.end();return;}
    let body='';
    req.on('data',piece=>{body+=piece;if(body.length>4096)req.destroy();});
    req.on('end',()=>{
      try{
        const event=JSON.parse(body);
        if(!Number.isInteger(event.note_id))throw new Error('Missing note ID');
        sendToRoom(event.note_id,event);
        res.writeHead(200);res.end('ok');
      }catch(e){res.writeHead(400);res.end('invalid event');}
    });return;
  }
  res.writeHead(404);res.end('not found');
});
server.on('upgrade',async(req,socket,head)=>{
  const parsed=new URL(req.url,'http://localhost');
  if(parsed.pathname!=='/'||!parsed.searchParams.has('token')){socket.destroy();return;}
  const data=checkToken(parsed.searchParams.get('token'));
  if(!data||!(await authorize(data))){socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');socket.destroy();return;}
  wss.handleUpgrade(req,socket,head,ws=>{
    ws.viewerId=data.user_id;ws.noteId=data.note_id;
    if(!rooms.has(data.note_id))rooms.set(data.note_id,new Set());
    rooms.get(data.note_id).add(ws);
    ws.on('close',()=>{
      const room=rooms.get(ws.noteId);if(!room)return;
      room.delete(ws);if(!room.size)rooms.delete(ws.noteId);
    });
    ws.on('message',()=>{});
    ws.send(JSON.stringify({type:'connected',note_id:data.note_id}));
  });
});
server.listen(port,'0.0.0.0',()=>console.log(`Nếp WS server listening on ${port}`));
