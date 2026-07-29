class App {
    constructor() {
        this.engine = new AudioEngine();
        this.fft = new FFT(2048);
        this.pitchDetector = new PitchDetector(44100);
        this.visualizer = new Visualizer(
            document.getElementById('waveformCanvas'),
            document.getElementById('spectrumCanvas'),
            document.getElementById('overallCanvas')
        );
        this.animId = null;
        this.audioBuffer = null;
        this.currentSource = 'file';
        this._overview = null;
        this._fileEnded = false;

        this._bindUI();
        this._bindStegoUI();
        this._startLoop();
    }

    _bindUI() {
        document.querySelectorAll('.source-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                if (btn.dataset.source === this.currentSource) return;
                document.querySelectorAll('.source-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this._switchSource(btn.dataset.source);
            });
        });

        const freqSlider = document.getElementById('freqSlider');
        freqSlider.addEventListener('input', () => {
            document.getElementById('freqDisplay').textContent = parseFloat(freqSlider.value).toFixed(1) + ' Hz';
            if (this.currentSource === 'osc') this.engine.updateOscillator(parseFloat(freqSlider.value));
        });

        document.querySelectorAll('.wave-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.wave-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                if (this.currentSource === 'osc') this.engine.updateOscillator(parseFloat(freqSlider.value), btn.dataset.wave);
            });
        });

        document.getElementById('fileInput').addEventListener('change', e => this._loadFile(e.target.files[0]));

        document.getElementById('micToggle').addEventListener('click', () => this._toggleMic());

        document.getElementById('playBtn').addEventListener('click', () => this._togglePlay());
        document.getElementById('stopBtn').addEventListener('click', () => this._stop());

        const wrap = document.getElementById('overallWrap');
        const hoverTime = document.getElementById('hoverTime');
        wrap.addEventListener('click', e => this._seekClick(e));
        wrap.addEventListener('mousemove', e => {
            const rect = wrap.getBoundingClientRect();
            const frac = (e.clientX - rect.left) / rect.width;
            const t = frac * (this.engine.duration || 0);
            hoverTime.textContent = formatTime(t);
            hoverTime.style.left = (frac * 100) + '%';
            hoverTime.style.display = 'block';
        });
        wrap.addEventListener('mouseleave', () => { hoverTime.style.display = 'none'; });
    }

    /* ========= Steganography ========= */

    _bindStegoUI() {
        document.getElementById('encodeBtn').addEventListener('click', () => this._stegoEncode());
        document.getElementById('decodeBtn').addEventListener('click', () => this._stegoDecode());
        document.getElementById('stegoFileInput').addEventListener('change', () => {
            const el = document.getElementById('decodeResult');
            el.style.display = 'none';
        });
    }

    async _stegoEncode() {
        const methodEl = document.getElementById('stegoMethod');
        const msgEl = document.getElementById('stegoMessage');
        const pwdEl = document.getElementById('stegoPassword');
        const resultEl = document.getElementById('encodeResult');
        const linkEl = document.getElementById('downloadLink');

        resultEl.style.display = 'none';
        linkEl.style.display = 'none';

        if (!this.audioBuffer) {
            resultEl.textContent = '请先在"音频文件"中加载一个音频文件';
            resultEl.className = 'stego-result error';
            resultEl.style.display = 'block';
            return;
        }
        const msg = msgEl.value.trim();
        if (!msg) {
            resultEl.textContent = '请输入要隐藏的秘密消息';
            resultEl.className = 'stego-result error';
            resultEl.style.display = 'block';
            return;
        }

        const methodKey = methodEl.value;
        const password = pwdEl.value.trim() || null;

        try {
            const blob = AudioStego.encode(this.audioBuffer, msg, password, methodKey);

            const url = URL.createObjectURL(blob);
            linkEl.href = url;
            linkEl.download = 'stego_' + methodKey.replace(/[^a-zA-Z0-9]/g, '_') + '.wav';
            linkEl.textContent = '\u2B07 下载携带隐写的 WAV 文件 (' + (blob.size / 1024).toFixed(1) + ' KB)';
            linkEl.style.display = 'inline-block';

            resultEl.textContent = msg.length + ' 字节消息已成功嵌入（' + methodKey + '）';
            resultEl.className = 'stego-result success';
            resultEl.style.display = 'block';
        } catch (err) {
            resultEl.textContent = '编码失败: ' + err.message;
            resultEl.className = 'stego-result error';
            resultEl.style.display = 'block';
        }
    }

    async _stegoDecode() {
        const methodEl = document.getElementById('stegoDecodeMethod');
        const pwdEl = document.getElementById('stegoDecodePassword');
        const fileEl = document.getElementById('stegoFileInput');
        const resultEl = document.getElementById('decodeResult');

        resultEl.style.display = 'none';

        const file = fileEl.files && fileEl.files[0];
        if (!file) {
            resultEl.textContent = '请先选择要解码的 WAV 文件';
            resultEl.className = 'stego-result error';
            resultEl.style.display = 'block';
            return;
        }

        const methodKey = methodEl.value;
        const password = pwdEl.value.trim() || null;

        try {
            const buf = await file.arrayBuffer();
            const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            const audioBuffer = await audioCtx.decodeAudioData(buf);
            audioCtx.close();

            const message = AudioStego.decode(audioBuffer, password, methodKey);

            resultEl.textContent = '解码成功: ' + message;
            resultEl.className = 'stego-result success';
            resultEl.style.display = 'block';
        } catch (err) {
            resultEl.textContent = '解码失败: ' + err.message;
            resultEl.className = 'stego-result error';
            resultEl.style.display = 'block';
        }
    }

    _switchSource(source) {
        this._stop();
        this.currentSource = source;
        document.querySelectorAll('.controls').forEach(c => c.classList.remove('active'));
        if (source === 'osc') document.getElementById('oscControls').classList.add('active');
        else if (source === 'file') document.getElementById('fileControls').classList.add('active');
        else if (source === 'mic') document.getElementById('micControls').classList.add('active');

        if (source !== 'file') {
            document.getElementById('filePlayback').classList.remove('active');
        } else if (this.audioBuffer) {
            document.getElementById('filePlayback').classList.add('active');
        }

        document.getElementById('infoStatus').textContent = '就绪';
        this._updateTransport(false);
        const micBtn = document.getElementById('micToggle');
        micBtn.classList.remove('active');
        micBtn.innerHTML = '<span class="dot"></span>开始录音';
    }

    async _loadFile(file) {
        if (!file) return;
        document.getElementById('fileName').textContent = file.name;
        try {
            const buf = await file.arrayBuffer();
            this.audioBuffer = await this.engine.loadBuffer(buf);
            this._fileEnded = false;

            const numPoints = Math.min(2000, Math.floor(this.audioBuffer.length / 100));
            this._overview = computeWaveformOverview(this.audioBuffer, numPoints);
            this.visualizer.setOverview(this._overview, this.audioBuffer.duration);

            document.getElementById('filePlayback').classList.add('active');
            document.getElementById('totalTime').textContent = formatTime(this.audioBuffer.duration);
            document.getElementById('currentTime').textContent = '0:00';
            document.getElementById('infoStatus').textContent = '已加载';
            document.getElementById('infoSampleRate').textContent = this.audioBuffer.sampleRate + ' Hz';
            this._updateTransport(false);
        } catch (err) {
            document.getElementById('fileName').textContent = '加载失败: ' + err.message;
        }
    }

    _toggleMic() {
        const btn = document.getElementById('micToggle');
        if (btn.classList.contains('active')) {
            this.engine.stop();
            btn.classList.remove('active');
            btn.innerHTML = '<span class="dot"></span>开始录音';
            document.getElementById('infoStatus').textContent = '就绪';
            this._updateTransport(false);
        } else {
            this.engine.startMic().then(ok => {
                if (ok) {
                    btn.classList.add('active');
                    btn.innerHTML = '<span class="dot"></span>停止录音';
                    document.getElementById('infoStatus').textContent = '录音中';
                    this._updateTransport(true);
                } else { alert('无法访问麦克风'); }
            });
        }
    }

    _togglePlay() {
        const btn = document.getElementById('playBtn');
        if (this.currentSource === 'mic') return;
        if (this.currentSource === 'osc') {
            if (this.engine.isPlaying) { this.engine.stop(); this._updateTransport(false); document.getElementById('infoStatus').textContent = '已停止'; }
            else {
                const freq = parseFloat(document.getElementById('freqSlider').value);
                const type = document.querySelector('.wave-btn.active')?.dataset?.wave || 'sine';
                this.engine.startOscillator(freq, type);
                document.getElementById('infoStatus').textContent = '播放中';
                this._updateTransport(true);
            }
            return;
        }
        if (!this.audioBuffer) { alert('请先选择音频文件'); return; }
        if (this._fileEnded) {
            this.engine._startOffset = 0;
            this._fileEnded = false;
        }
        if (this.engine.isPlaying) {
            this.engine.stop('keepLoaded');
            this._updateTransport(false);
            document.getElementById('infoStatus').textContent = '已暂停';
        } else {
            const pos = this.engine.getCurrentTime();
            this.engine.startBuffer(pos);
            this._updateTransport(true);
            document.getElementById('infoStatus').textContent = '播放中';
        }
    }

    _stop() {
        this.engine.stop();
        this._fileEnded = false;
        document.getElementById('infoStatus').textContent = '已停止';
        this._updateTransport(false);
        const micBtn = document.getElementById('micToggle');
        micBtn.classList.remove('active');
        micBtn.innerHTML = '<span class="dot"></span>开始录音';
    }

    _updateTransport(playing) {
        const btn = document.getElementById('playBtn');
        if (this.currentSource === 'mic') { btn.disabled = true; btn.textContent = '▶ 播放'; return; }
        btn.disabled = false;
        btn.textContent = playing ? '⏸ 暂停' : '▶ 播放';
    }

    _seekClick(e) {
        if (this.currentSource !== 'file' || !this.audioBuffer) return;
        const rect = document.getElementById('overallWrap').getBoundingClientRect();
        const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const t = frac * this.audioBuffer.duration;

        const wasPlaying = this.engine.isPlaying;
        this.engine.stop('keepLoaded');
        this.engine._startOffset = t;
        this._fileEnded = false;

        if (wasPlaying) {
            this.engine.startBuffer(t);
            document.getElementById('infoStatus').textContent = '播放中';
            this._updateTransport(true);
        } else {
            document.getElementById('infoStatus').textContent = '已暂停';
            this._updateTransport(false);
        }
        document.getElementById('currentTime').textContent = formatTime(t);
    }

    _startLoop() {
        const loop = () => { this._update(); this.animId = requestAnimationFrame(loop); };
        loop();
    }

    _update() {
        const isFile = this.currentSource === 'file' && this.audioBuffer;
        const isPlaying = this.engine.isPlaying;

        if (isFile) {
            const ct = this.engine.getCurrentTime();
            document.getElementById('currentTime').textContent = formatTime(ct);
            document.getElementById('totalTime').textContent = formatTime(this.audioBuffer.duration);
            this.visualizer.drawOverall(ct, 2);
        }

        if (isPlaying || (isFile && !isPlaying)) {
            let timeData, pitch;

            if (isPlaying) {
                timeData = this.engine.getTimeDomain();
                this.pitchDetector.sampleRate = this.engine.sampleRate;
                pitch = this.pitchDetector.detect(timeData);
            } else if (isFile) {
                const ct = this.engine.getCurrentTime();
                const sr = this.audioBuffer.sampleRate;
                const sliceLen = this.engine.fftSize || 2048;
                const raw = this.engine.getBufferSlice(ct, sliceLen);
                if (raw && raw.length > 0) {
                    timeData = new Float64Array(sliceLen);
                    for (let i = 0; i < sliceLen; i++) timeData[i] = i < raw.length ? raw[i] : 0;
                    this.pitchDetector.sampleRate = sr;
                    pitch = this.pitchDetector.detect(timeData);
                } else {
                    timeData = new Float64Array(0);
                    pitch = null;
                }
            }

            if (timeData && timeData.length > 0) {
                this.visualizer.drawWaveform(timeData, pitch);
                document.getElementById('infoPitch').textContent =
                    pitch ? pitch.toFixed(1) + ' Hz (' + PitchDetector.freqToNote(pitch) + ')' : '--';

                const windowed = applyHannWindow(timeData);
                const mag = this.fft.powerSpectrum(windowed);
                let peakIdx = -1, peakVal = -Infinity;
                for (let i = 1; i < mag.length; i++) { if (mag[i] > peakVal) { peakVal = mag[i]; peakIdx = i; } }
                const sr = isPlaying ? this.engine.sampleRate : this.audioBuffer.sampleRate;
                const fs = this.engine.fftSize || 2048;
                document.getElementById('infoPeak').textContent = (peakIdx >= 0 ? peakIdx * sr / fs : 0).toFixed(1) + ' Hz';
                document.getElementById('infoFft').textContent = fs;
                document.getElementById('infoSampleRate').textContent = sr + ' Hz';
                this.visualizer.drawSpectrum(mag, peakIdx, sr, fs);
            }

            if (isFile && !isPlaying && this._fileEnded) {
                document.getElementById('infoStatus').textContent = '播放完毕';
                this._updateTransport(false);
            }
        } else {
            this.visualizer.drawWaveform([], null);
            this.visualizer.drawSpectrum([], -1, 44100, 2048);
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const app = new App();
    app.engine.onEnded = () => {
        app._fileEnded = true;
        document.getElementById('infoStatus').textContent = '播放完毕';
        app._updateTransport(false);
    };
    window.app = app;
});
