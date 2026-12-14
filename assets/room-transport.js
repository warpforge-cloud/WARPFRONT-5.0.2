// Same ordered message interface as the Node game's WebSocket transport.
window.RoomTransport=class {
  readyState=0;
  session=null;
  queue=Promise.resolve();
  seen='';
  constructor(){
    queueMicrotask(()=>{
      if(this.readyState!==0)return;
      this.readyState=1;
      this.timer=setInterval(()=>this.poll(),1100);
      this.onopen?.();
    });
  }
  emit(data){this.onmessage?.({data:JSON.stringify(data)})}
  send(raw){
    const request=JSON.parse(raw);
    if(request.type==='ping')return;
    this.enqueue(request);
  }
  poll(){
    if(!this.session||this.pending)return;
    this.enqueue({type:'poll'});
  }
  async requestRoom(request){
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),7000);
    try {
      const response=await fetch('/room',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...this.session,...request}),signal:controller.signal
      });
      const data=await response.json().catch(()=>null);
      // Only a successful application reply can close a room or invalidate a seat.
      // HTTP failures reconnect with the saved seat and fetch authoritative state.
      if(!response.ok)throw Error(data?.error||data?.closed||'联机服务连接失败（HTTP '+response.status+'）。');
      if(!data||typeof data!=='object'||!(typeof data.closed==='string'||typeof data.error==='string'||
         (typeof data.code==='string'&&Number.isInteger(data.seat)&&Array.isArray(data.players))))
        throw Error('联机服务器返回了无法读取的房间状态。');
      return data;
    } finally {
      clearTimeout(timeout);
    }
  }
  enqueue(request){
    this.pending=(this.pending||0)+1;
    this.queue=this.queue.then(async()=>{
      if(this.readyState!==1&&request.type!=='leave')return;
      const data=await this.requestRoom(request);
      if(this.readyState!==1)return;
      if(data.token){
        this.session={code:data.code,token:data.token};
        this.emit(this.session);
        delete data.token;
      }else if(request.type==='resume'&&!data.closed&&!data.error){
        this.session={code:request.code,token:request.token};
      }
      this.emit({pong:true});
      const key=JSON.stringify(data);
      if(request.type!=='poll'||key!==this.seen)this.emit(data);
      this.seen=data.error?'':key;
    }).catch(error=>this.close(error.message)).finally(()=>this.pending--);
  }
  close(message){
    if(this.readyState===3)return;
    this.readyState=3;
    clearInterval(this.timer);
    this.onclose?.({message});
  }
};
