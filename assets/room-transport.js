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
      this.onopen?.();
      this.timer=setInterval(()=>this.poll(),1100);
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
  enqueue(request){
    this.pending=(this.pending||0)+1;
    this.queue=this.queue.then(async()=>{
      if(this.readyState!==1&&request.type!=='leave')return;
      const response=await fetch('/room',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...this.session,...request}),signal:AbortSignal.timeout(7000)
      });
      const data=await response.json();
      if(!response.ok){
        if(data?.closed||data?.error){
          this.emit({closed:data.closed||data.error});
          return;
        }
        throw Error('Room request failed: '+response.status);
      }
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
      if(!data.error)this.seen=key;
      else this.seen='';
    }).catch(()=>this.close()).finally(()=>this.pending--);
  }
  close(){
    if(this.readyState===3)return;
    this.readyState=3;
    clearInterval(this.timer);
    this.onclose?.();
  }
};
