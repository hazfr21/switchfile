let moduleURL;
// Encoding runs on a separate thread. The decoder has already resampled to 44.1 kHz.
self.onmessage = async ({data:{channels, to, url}}) => {
  try {
    const length = channels[0].length;
    const count = channels.length;
    const pcm = v => Math.round(Math.max(-1, Math.min(v, 1)) * 32767);
    if (to === "wav") {
      const data = new Uint8Array(44 + length * count * 2);
      const header = new DataView(data.buffer);
      const tag = (i, text) => data.set(new TextEncoder().encode(text), i);
      const u32 = (i, n) => header.setUint32(i,n,true);
      const u16 = (i, n) => header.setUint16(i,n,true);
      tag(0,"RIFF"); u32(4,data.length-8); tag(8,"WAVEfmt "); u32(16,16); u16(20,1);
      u16(22,count); u32(24,44100); u32(28,88200*count); u16(32,2*count); u16(34,16);
      tag(36,"data"); u32(40,data.length-44);
      let pos = 44;
      for (let i=0;i<length;i++) for (const ch of channels) {
        header.setInt16(pos,pcm(ch[i]),true);
        pos += 2;
      }
      self.postMessage({data},[data.buffer]);
    } else {
      moduleURL ??= url instanceof Blob ? URL.createObjectURL(url) : url;
      const {Mp3Encoder} = await import(moduleURL);
      const encoder = new Mp3Encoder(count,44100,192);
      const chunks = [];
      for (let i=0;i<length;i+=1152) {
        const frames = channels.map(c=>Int16Array.from(c.subarray(i,i+1152),pcm));
        chunks.push(encoder.encodeBuffer(...frames));
        if (i % (1152*100) === 0) self.postMessage({message:"Encoding MP3 · "+Math.floor(i/length*100)+"%"});
      }
      chunks.push(encoder.flush());
      self.postMessage({data:new Blob(chunks,{type:"audio/mpeg"})});
    }
  } catch { self.postMessage({error:"Could not encode this audio track."}); }
};
