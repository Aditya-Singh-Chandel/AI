export async function wavClip(file:Blob):Promise<Blob>{
  if(file.size>8_000_000)throw Error("size");
  const context=new AudioContext();
  try{
    const input=await context.decodeAudioData(await file.arrayBuffer());
    if(input.duration<=0||input.duration>20)throw Error("duration");
    const renderer=new OfflineAudioContext(1,Math.ceil(input.duration*16000),16000);
    const source=renderer.createBufferSource();source.buffer=input;source.connect(renderer.destination);source.start();
    const samples=(await renderer.startRendering()).getChannelData(0);
    const data=new ArrayBuffer(44+samples.length*2),view=new DataView(data);
    const tag=(offset:number,s:string)=>Array.from(s).forEach((ch,i)=>view.setUint8(offset+i,ch.charCodeAt(0)));
    tag(0,"RIFF");view.setUint32(4,36+samples.length*2,true);tag(8,"WAVE");tag(12,"fmt ");
    view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,16000,true);
    view.setUint32(28,32000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);tag(36,"data");view.setUint32(40,samples.length*2,true);
    for(let i=0;i<samples.length;i++)view.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,samples[i]))*32767),true);
    return new Blob([data],{type:"audio/wav"});
  }finally{await context.close();}
}
