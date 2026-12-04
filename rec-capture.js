class AgendaRecCapture extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.active = true;
    this.paused = false;
    this.quietBoost = options?.processorOptions?.quietBoost === true;
    this.gain = 1;
    this.buffer = new Int16Array(5760);
    this.used = 0;
    this.port.onmessage = ({data}) => {
      if (data === 'pause') { this.paused = true; this.flush(); this.port.postMessage({type:'checkpoint'}); this.gain = 1; }
      if (data === 'resume') this.paused = false;
      if (data === 'finish') {
        this.active = false;
        this.flush();
        this.port.postMessage({type:'finished'});
      }
    };
  }
  flush() {
    if (!this.used) return;
    const pcm = this.used === this.buffer.length ? this.buffer : this.buffer.slice(0,this.used);
    this.port.postMessage({type:'pcm',pcm}, [pcm.buffer]);
    this.buffer = new Int16Array(5760);
    this.used = 0;
  }
  mono(channels,i) {
    if (channels.length===1) return channels[0][i];
    let x=0;
    for (const ch of channels) x+=ch[i];
    return x/channels.length;
  }
  process(inputs) {
    const channels=inputs[0];
    if (!this.active || this.paused || !channels?.length) return true;
    const frames=channels[0].length;
    let step=0;
    if (this.quietBoost && frames) {
      let squares=0,peak=0;
      for (let i=0;i<frames;i++) {
        const x=this.mono(channels,i);
        squares+=x*x;
        peak=Math.max(peak,Math.abs(x));
      }
      const rms=Math.sqrt(squares/frames);
      // Quiet room floor: no gain below about -58 dBFS; blend rather than cut quiet audio.
      const x=Math.max(0,Math.min(1,(rms-.00125)/(.0045-.00125)));
      const blend=x*x*(3-2*x);
      const maxGain=Math.min(6.3,.072/Math.max(rms,.0001),.8/Math.max(peak,.0001));
      const desired=1+(Math.max(1,maxGain)-1)*blend;
      const tau=desired<this.gain?(rms<.00125?.05:.025):.095;
      const end=this.gain+(desired-this.gain)*(1-Math.exp(-frames/(sampleRate*tau)));
      step=(end-this.gain)/frames;
    }
    for (let i=0;i<frames;i++) {
      let x=this.mono(channels,i);
      if (this.quietBoost) {
        this.gain+=step;
        x*=this.gain;
        // Smooth peak limiter with headroom, in case a loud sound follows a quiet voice.
        const a=Math.abs(x);
        if (a>.76) x=Math.sign(x)*(.76+.19*Math.tanh((a-.76)/.19));
      }
      x=Math.max(-1,Math.min(1,x));
      this.buffer[this.used++]=x < 0 ? x*32768 : x*32767;
      if (this.used===this.buffer.length) this.flush();
    }
    return true; // The output channel remains silent; never monitor the microphone.
  }
}
registerProcessor('agenda-rec-capture',AgendaRecCapture);