class AudioEngine {
    constructor() {
        this.ctx = null;
        this.analyser = null;
        this.sourceType = null;
        this.isPlaying = false;

        this._oscNode = null;
        this._oscGain = null;
        this._bufferSource = null;
        this._micStream = null;
        this._micSource = null;

        this._loadedBuffer = null;
        this._startWallTime = 0;
        this._startOffset = 0;

        this.onEnded = null;
    }

    _ensureCtx() {
        if (!this.ctx) {
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
            this.analyser = this.ctx.createAnalyser();
            this.analyser.fftSize = 2048;
            this.analyser.smoothingTimeConstant = 0.8;
        }
        if (this.ctx.state === 'suspended') this.ctx.resume();
    }

    get sampleRate() { return this.ctx ? this.ctx.sampleRate : 44100; }
    get fftSize() { return this.analyser ? this.analyser.fftSize : 2048; }
    get duration() { return this._loadedBuffer ? this._loadedBuffer.duration : 0; }

    /* ---- Oscillator ---- */
    startOscillator(freq = 440, type = 'sine') {
        this._ensureCtx();
        this.stop();
        this.sourceType = 'osc';
        this._oscGain = this.ctx.createGain();
        this._oscGain.gain.value = 0.3;
        this._oscNode = this.ctx.createOscillator();
        this._oscNode.type = type;
        this._oscNode.frequency.value = freq;
        this._oscNode.connect(this._oscGain);
        this._oscGain.connect(this.analyser);
        this.analyser.connect(this.ctx.destination);
        this._oscNode.start();
        this.isPlaying = true;
    }

    updateOscillator(freq, type) {
        if (this._oscNode) {
            this._oscNode.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.02);
            if (type) this._oscNode.type = type;
        }
    }

    /* ---- File Buffer ---- */
    async loadBuffer(arrayBuffer) {
        this._ensureCtx();
        const audioBuffer = await this.ctx.decodeAudioData(arrayBuffer);
        this._loadedBuffer = audioBuffer;
        return audioBuffer;
    }

    startBuffer(offset = 0) {
        if (!this._loadedBuffer) return;
        this._ensureCtx();
        this.stop('keepLoaded');
        this.sourceType = 'buffer';

        this._bufferSource = this.ctx.createBufferSource();
        this._bufferSource.buffer = this._loadedBuffer;
        this._bufferSource.loop = false;
        this._bufferSource.connect(this.analyser);
        this.analyser.connect(this.ctx.destination);
        this._bufferSource.start(0, offset);

        this._startWallTime = this.ctx.currentTime;
        this._startOffset = offset;
        this.isPlaying = true;

        this._bufferSource.onended = () => {
            if (this.isPlaying) {
                this.isPlaying = false;
                if (this.onEnded) this.onEnded();
            }
        };
    }

    getCurrentTime() {
        if (this.sourceType === 'buffer' && this._loadedBuffer) {
            if (!this.isPlaying) return this._startOffset;
            const elapsed = this.ctx.currentTime - this._startWallTime;
            return Math.min(this._startOffset + elapsed, this._loadedBuffer.duration);
        }
        return 0;
    }

    getBufferSlice(offset, length) {
        if (!this._loadedBuffer) return null;
        const data = this._loadedBuffer.getChannelData(0);
        const sr = this._loadedBuffer.sampleRate;
        const start = Math.floor(Math.max(0, offset) * sr);
        const end = Math.min(start + length, data.length);
        const slice = new Float64Array(end - start);
        for (let i = start; i < end; i++) slice[i - start] = data[i];
        return slice;
    }

    /* ---- Microphone ---- */
    async startMic() {
        this._ensureCtx();
        this.stop();
        this.sourceType = 'mic';
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            this._micStream = stream;
            this._micSource = this.ctx.createMediaStreamSource(stream);
            this._micSource.connect(this.analyser);
            this.analyser.connect(this.ctx.destination);
            this.isPlaying = true;
            return true;
        } catch (e) { return false; }
    }

    _stopMic() {
        if (this._micStream) { this._micStream.getTracks().forEach(t => t.stop()); this._micStream = null; }
        if (this._micSource) { this._micSource.disconnect(); this._micSource = null; }
    }

    /* ---- Common ---- */
    getTimeDomain() {
        if (!this.analyser) return new Float64Array(0);
        const buf = new Uint8Array(this.analyser.fftSize);
        this.analyser.getByteTimeDomainData(buf);
        const out = new Float64Array(buf.length);
        for (let i = 0; i < buf.length; i++) out[i] = (buf[i] - 128) / 128;
        return out;
    }

    stop(keepLoaded) {
        if (this._oscNode) { try { this._oscNode.stop(); } catch(e) {} this._oscNode.disconnect(); this._oscNode = null; }
        if (this._oscGain) { this._oscGain.disconnect(); this._oscGain = null; }
        if (this._bufferSource) { try { this._bufferSource.stop(); } catch(e) {} this._bufferSource.disconnect(); this._bufferSource = null; }
        this._stopMic();
        if (this.analyser) { try { this.analyser.disconnect(); } catch(e) {} }
        this.isPlaying = false;
        this.sourceType = keepLoaded === 'keepLoaded' ? 'buffer' : null;
        this._startWallTime = 0;
        if (keepLoaded !== 'keepLoaded') this._startOffset = 0;
    }

    destroy() {
        this.stop();
        if (this.ctx) { this.ctx.close(); this.ctx = null; this.analyser = null; }
    }
}
