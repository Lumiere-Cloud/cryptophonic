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
        this.currentTab = 'viz';

        this._stegoEncodeBuffer = null;
        this._stegoDecodeBuffer = null;

        this._bindUI();
        this._bindTabs();
        this._bindStegoUI();
        this._bindCodebook();
        this._bindHash();
        this._bindSubstitution();
        this._bindVigenere();
        this._startLoop();
    }

    _bindHash() {
        this.hashModule = new MusicHash();
    }

    _bindCodebook() {
        this.codebook = new CodebookModule();
    }

    _bindSubstitution() {
        this.substitution = new SubstitutionModule();
    }

    _bindVigenere() {
        this.vigenere = new VigenereModule();
    }

    _bindTabs() {
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const tab = btn.dataset.tab;
                if (tab === this.currentTab) return;
                this.currentTab = tab;
                document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
                document.getElementById('tab' + tab.charAt(0).toUpperCase() + tab.slice(1)).classList.add('active');
                if (tab !== 'viz' && this.engine.isPlaying) {
                    this.engine.stop('keepLoaded');
                    this._updateTransport(false);
                    document.getElementById('infoStatus').textContent = '已切换';
                }
            });
        });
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
        document.getElementById('stegoEncodeFile').addEventListener('change', e => this._loadStegoFile(e, 'encode'));
        document.getElementById('stegoDecodeFile').addEventListener('change', e => this._loadStegoFile(e, 'decode'));
        document.getElementById('encodeBtn').addEventListener('click', () => this._stegoEncode());
        document.getElementById('decodeBtn').addEventListener('click', () => this._stegoDecode());
    }

    async _loadStegoFile(e, side) {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        try {
            const buf = await file.arrayBuffer();
            const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            const audioBuffer = await audioCtx.decodeAudioData(buf);
            audioCtx.close();

            if (side === 'encode') {
                this._stegoEncodeBuffer = audioBuffer;
                this._showAudioInfo('enc', audioBuffer);
            } else {
                this._stegoDecodeBuffer = audioBuffer;
                this._showAudioInfo('dec', audioBuffer);
            }
        } catch (err) {
            const infoEl = document.getElementById('stego' + (side === 'encode' ? 'Encode' : 'Decode') + 'Info');
            infoEl.style.display = 'block';
            infoEl.innerHTML = '<span style="color:#991b1b">加载失败: ' + err.message + '</span>';
        }
    }

    _showAudioInfo(prefix, buffer) {
        const dur = buffer.duration;
        const m = Math.floor(dur / 60);
        const s = Math.floor(dur % 60);
        document.getElementById(prefix + 'InfoDuration').textContent = m + ':' + (s < 10 ? '0' : '') + s;
        document.getElementById(prefix + 'InfoSampleRate').textContent = buffer.sampleRate + ' Hz';
        document.getElementById(prefix + 'InfoChannels').textContent = buffer.numberOfChannels;
        document.getElementById(prefix + 'InfoSamples').textContent = buffer.length.toLocaleString();
        document.getElementById('stego' + (prefix === 'enc' ? 'Encode' : 'Decode') + 'Info').style.display = 'flex';
    }

    async _stegoEncode() {
        const methodEl = document.getElementById('stegoMethod');
        const pwdEl = document.getElementById('stegoPassword');
        const msgEl = document.getElementById('stegoMessage');
        const resultEl = document.getElementById('encodeResult');
        const linkEl = document.getElementById('downloadLink');

        resultEl.style.display = 'none';
        linkEl.style.display = 'none';

        if (!this._stegoEncodeBuffer) {
            resultEl.textContent = '请先选择载体音频文件';
            resultEl.className = 'stego-result-box error';
            resultEl.style.display = 'block';
            return;
        }
        const msg = msgEl.value.trim();
        if (!msg) {
            resultEl.textContent = '请输入要隐藏的秘密消息';
            resultEl.className = 'stego-result-box error';
            resultEl.style.display = 'block';
            return;
        }

        const methodKey = methodEl.value;
        const password = pwdEl.value.trim() || null;

        try {
            const blob = AudioStego.encode(this._stegoEncodeBuffer, msg, password, methodKey);

            const url = URL.createObjectURL(blob);
            linkEl.href = url;
            linkEl.download = 'stego_' + methodKey.replace(/[^a-zA-Z0-9]/g, '_') + '.wav';
            linkEl.textContent = '\u2B07 下载隐写后音频 (' + (blob.size / 1024).toFixed(1) + ' KB)';
            linkEl.style.display = 'inline-block';

            resultEl.innerHTML = '<strong>\u2714 编码成功</strong><br>' + msg.length + ' 字节消息已嵌入（' + methodKey + '）';
            resultEl.className = 'stego-result-box success';
            resultEl.style.display = 'block';
        } catch (err) {
            resultEl.textContent = '编码失败: ' + err.message;
            resultEl.className = 'stego-result-box error';
            resultEl.style.display = 'block';
        }
    }

    async _stegoDecode() {
        const methodEl = document.getElementById('stegoDecodeMethod');
        const pwdEl = document.getElementById('stegoDecodePassword');
        const resultEl = document.getElementById('decodeResult');

        resultEl.style.display = 'none';

        if (!this._stegoDecodeBuffer) {
            resultEl.textContent = '请先选择要解码的隐写音频文件';
            resultEl.className = 'stego-result-box error';
            resultEl.style.display = 'block';
            return;
        }

        const methodKey = methodEl.value;
        const password = pwdEl.value.trim() || null;

        try {
            const { message, methodName } = AudioStego.decodeDetailed(this._stegoDecodeBuffer, password, methodKey);

            resultEl.innerHTML =
                '<div style="margin-bottom:6px"><strong>\u2714 解码成功</strong> <span style="color:#9ca3af;font-size:11px">编码方法: ' + methodName + '</span></div>' +
                '<div style="padding:6px 8px;background:#fff;border-radius:4px;border:1px solid #e5e7eb;font-size:13px;color:#1a1a2e">' + this._escapeHtml(message) + '</div>';
            resultEl.className = 'stego-result-box success';
            resultEl.style.display = 'block';
        } catch (err) {
            resultEl.textContent = '解码失败: ' + err.message;
            resultEl.className = 'stego-result-box error';
            resultEl.style.display = 'block';
        }
    }

    _escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    _switchSource(source) {
        this._stop();
        this.currentSource = source;
        document.querySelectorAll('.controls').forEach(c => c.classList.remove('active'));
        if (source === 'osc') document.getElementById('oscControls').classList.add('active');
        else if (source === 'file') document.getElementById('fileControls').classList.add('active');

        if (source !== 'file') {
            document.getElementById('filePlayback').classList.remove('active');
        } else if (this.audioBuffer) {
            document.getElementById('filePlayback').classList.add('active');
        }

        document.getElementById('infoStatus').textContent = '就绪';
        this._updateTransport(false);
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

    _togglePlay() {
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
    }

    _updateTransport(playing) {
        const btn = document.getElementById('playBtn');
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
