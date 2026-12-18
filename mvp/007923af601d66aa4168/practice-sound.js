  let context=null;
  function audio() {
    const Constructor=window.AudioContext||window.webkitAudioContext;
    if(!Constructor)return null;
    if(!context||context.state==='closed')context=new Constructor();
    if(context.state==='suspended'||context.state==='interrupted')context.resume().catch(()=>{});
    return context;
  }
  function sound(kind='key',volume=.25) {
    const ctx=audio();if(!ctx||volume<=0)return false;
    const now=ctx.currentTime,level=Math.min(1,Math.max(0,volume));
    function tone(frequency,start,length,wave='sine') {
      const oscillator=ctx.createOscillator(),gain=ctx.createGain();
      oscillator.type=wave;oscillator.frequency.setValueAtTime(frequency,now+start);
      gain.gain.setValueAtTime(.0001,now+start);gain.gain.exponentialRampToValueAtTime(level*.24,now+start+.002);gain.gain.exponentialRampToValueAtTime(.0001,now+start+length);
      oscillator.connect(gain);gain.connect(ctx.destination);oscillator.start(now+start);oscillator.stop(now+start+length+.01);
      oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();};
    }
    if(kind==='correct'){[523.25,659.25,783.99].forEach((f,i)=>tone(f,i*.075,.16));}
    else if(kind==='wrong'){tone(180,0,.09,'triangle');tone(125,.09,.14,'triangle');}
    else {
      const length=Math.floor(ctx.sampleRate*.055),buffer=ctx.createBuffer(1,length,ctx.sampleRate),data=buffer.getChannelData(0);
      for(let i=0;i<length;i++)data[i]=(Math.random()*2-1)*Math.exp(-i/(length*.19));
      const source=ctx.createBufferSource(),gain=ctx.createGain(),filter=ctx.createBiquadFilter();
      source.buffer=buffer;filter.type='bandpass';filter.frequency.value=kind==='backspace'?900:1900;filter.Q.value=.7;gain.gain.value=level*.85;
      source.connect(filter);filter.connect(gain);gain.connect(ctx.destination);source.start(now);
      source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();};
      tone(kind==='backspace'?250:420,0,.045,'triangle');
    }
    return true;
  }

export { sound };
