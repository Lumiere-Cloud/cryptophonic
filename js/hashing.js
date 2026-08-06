class MusicHash {
    constructor() {
        this.buffer = null;
        this._cloneCtx = null;
        this.shaOriginal = null;
        this.phashOriginal = null;
        this.fingerprint = null;
        this._bind();
    }

    _bind() {
        document.getElementById('hashFile').addEventListener('change', e => this._loadFile(e));
        document.getElementById('phashBtn').addEventListener('click', () => this._computePhash());
        document.getElementById('phashMutateBtn').addEventListener('click', () => this._phashCompare('mutate'));
        document.getElementById('phashNoiseBtn').addEventListener('click', () => this._phashCompare('noise'));
        document.getElementById('shaBtn').addEventListener('click', () => this._computeSha());
        document.getElementById('shaMutateBtn').addEventListener('click', () => this._shaCompare());
        document.getElementById('fpBuildBtn').addEventListener('click', () => this._buildFingerprint());
        document.getElementById('fpMatchBtn').addEventListener('click', () => this._matchFingerprint());
        document.getElementById('fpStartSlider').addEventListener('input', () => this._renderFpStart());
    }

    _setResult(id, html, cls) {
        const el = document.getElementById(id);
        el.className = 'stego-result-box ' + (cls || 'info');
        el.innerHTML = html;
        el.style.display = 'block';
    }

    _toast(id, text, cls) {
        this._setResult(id, text, cls || 'error');
    }

    async _loadFile(e) {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        document.getElementById('hashFileName').textContent = '加载中…';
        try {
            const buf = await file.arrayBuffer();
            const ctx = new (window.AudioContext || window.webkitAudioContext)();
            this.buffer = await ctx.decodeAudioData(buf);
            ctx.close();
            document.getElementById('hashFileName').textContent = file.name + '（已加载）';
            this._showInfo();
            this._reset();
        } catch (err) {
            document.getElementById('hashFileName').textContent = '加载失败: ' + err.message;
        }
    }

    _showInfo() {
        const dur = this.buffer.duration;
        const m = Math.floor(dur / 60);
        const s = Math.floor(dur % 60);
        document.getElementById('hashInfoDuration').textContent = m + ':' + (s < 10 ? '0' : '') + s;
        document.getElementById('hashInfoSampleRate').textContent = this.buffer.sampleRate + ' Hz';
        document.getElementById('hashInfoChannels').textContent = this.buffer.numberOfChannels;
        document.getElementById('hashInfo').style.display = 'flex';
    }

    _reset() {
        this.shaOriginal = null;
        this.phashOriginal = null;
        this.fingerprint = null;
        ['phashGrid', 'phashCompare', 'shaResult', 'fpQueryRow', 'fpResult', 'fpCanvas'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
        document.getElementById('fpInfo').textContent = '分帧 → FFT → 峰值对 → 哈希表';
    }

    _cloneBuffer(buffer) {
        if (!this._cloneCtx) this._cloneCtx = new (window.AudioContext || window.webkitAudioContext)();
        const copy = this._cloneCtx.createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
        for (let ch = 0; ch < buffer.numberOfChannels; ch++) copy.copyToChannel(buffer.getChannelData(ch), ch);
        return copy;
    }

    _mutateCopy(buffer) {
        const copy = this._cloneBuffer(buffer);
        const data = copy.getChannelData(0);
        let idx = 0, peak = -1;
        const limit = Math.floor(data.length * 0.6);
        for (let i = 0; i < limit; i++) {
            const a = Math.abs(data[i]);
            if (a > peak) { peak = a; idx = i; }
        }
        data[idx] = -data[idx];
        return copy;
    }

    _addNoiseCopy(buffer, amp) {
        const copy = this._cloneBuffer(buffer);
        const data = copy.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] += (Math.random() * 2 - 1) * amp;
        return copy;
    }

    /* ==================== Perceptual Hash ==================== */

    perceptualHash(buffer) {
        const sr = buffer.sampleRate;
        const mono = buffer.getChannelData(0);
        const SEG = 8, BAND = 8;
        const maxLen = Math.min(12 * sr, mono.length);
        if (maxLen < 8 * 2048) throw new Error('音频过短（至少需要约 0.4 秒）');
        const segLen = Math.floor(maxLen / SEG);

        let fftSize = 8192;
        while (fftSize > segLen && fftSize > 256) fftSize >>= 1;

        const fft = new FFT(fftSize);
        const bands = this._logBands(60, 4000, BAND, sr, fftSize);
        const matrix = [];
        for (let s = 0; s < SEG; s++) {
            const start = s * segLen;
            const re = new Float64Array(fftSize);
            for (let i = 0; i < fftSize; i++) {
                const idx = start + i;
                re[i] = idx < mono.length ? mono[idx] : 0;
            }
            const mag = this._dbSpectrum(fft, re);
            const row = [];
            for (let b = 0; b < BAND; b++) {
                const lo = bands[b][0], hi = bands[b][1];
                let sum = 0;
                for (let k = lo; k <= hi; k++) sum += mag[k];
                row.push(sum / (hi - lo + 1));
            }
            matrix.push(row);
        }

        const dct = this._dct2d(matrix);
        const flat = [];
        for (let u = 0; u < SEG; u++) for (let v = 0; v < SEG; v++) flat.push(dct[u][v]);
        const sorted = flat.slice().sort((a, b) => a - b);
        const median = sorted[Math.floor(flat.length / 2)];
        const bits = flat.map(c => c > median ? 1 : 0).join('');
        let hex = '';
        for (let i = 0; i < bits.length; i += 4) hex += parseInt(bits.substr(i, 4), 2).toString(16);
        return { bits, hex };
    }

    _computePhash() {
        if (!this.buffer) { this._toast('#phashResult', '请先选择音频文件'); return; }
        try {
            this.phashOriginal = this.perceptualHash(this.buffer);
            document.getElementById('phashBits').textContent = this.phashOriginal.bits.replace(/(.{8})/g, '$1 ').trim();
            document.getElementById('phashHex').textContent = this.phashOriginal.hex;
            document.getElementById('phashGrid').style.display = 'flex';
            this._drawPhashGrid(this.phashOriginal.bits);
            document.getElementById('phashCompare').style.display = 'flex';
            document.getElementById('phashResult').style.display = 'none';
        } catch (err) {
            this._toast('#phashResult', '计算失败: ' + err.message);
        }
    }

    _phashCompare(kind) {
        if (!this.phashOriginal) { this._toast('#phashResult', '请先计算原始感知哈希'); return; }
        try {
            let variant, label;
            if (kind === 'mutate') {
                variant = this.perceptualHash(this._mutateCopy(this.buffer));
                label = '修改 1 采样点';
            } else {
                variant = this.perceptualHash(this._addNoiseCopy(this.buffer, 0.02));
                label = '混入轻微噪声';
            }
            const d = this.hamming(this.phashOriginal.bits, variant.bits);
            this._setResult('#phashResult',
                '<strong>' + label + '</strong> 后重算：<span class="mono">' + variant.hex + '</span><br>' +
                '与原始哈希汉明距离 <strong>' + d + '</strong> / 64 bit —— 越小说明对扰动的鲁棒性越强', 'info');
        } catch (err) {
            this._toast('#phashResult', '失败: ' + err.message);
        }
    }

    _drawPhashGrid(bits) {
        const canvas = document.getElementById('phashCanvas');
        const rect = canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        const W = rect.width, H = rect.height;
        canvas.width = W * dpr;
        canvas.height = H * dpr;
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, W, H);
        const cell = Math.floor(Math.min(W, H) / 8);
        const ox = Math.floor((W - cell * 8) / 2), oy = Math.floor((H - cell * 8) / 2);
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                const on = bits[r * 8 + c] === '1';
                ctx.fillStyle = on ? '#2563eb' : '#dbeafe';
                ctx.fillRect(ox + c * cell, oy + r * cell, cell, cell);
                ctx.strokeStyle = '#fff';
                ctx.strokeRect(ox + c * cell, oy + r * cell, cell, cell);
            }
        }
    }

    /* ==================== Cryptographic Hash (SHA-256) ==================== */

    async _sha256(bytes) {
        if (!window.crypto || !window.crypto.subtle) throw new Error('当前环境不支持 WebCrypto，请使用 Chrome/Edge');
        const digest = await window.crypto.subtle.digest('SHA-256', bytes);
        const arr = new Uint8Array(digest);
        let hex = '';
        for (const b of arr) hex += b.toString(16).padStart(2, '0');
        return hex;
    }

    async _sha256Wav(buffer) {
        const mono = buffer.getChannelData(0);
        const blob = AudioStego._createWavBlob(mono, 1, buffer.sampleRate);
        const bytes = await blob.arrayBuffer();
        return this._sha256(bytes);
    }

    async _computeSha() {
        if (!this.buffer) { this._toast('#shaResult', '请先选择音频文件'); return; }
        try {
            this.shaOriginal = await this._sha256Wav(this.buffer);
            document.getElementById('shaOriginal').textContent = this.shaOriginal;
            document.getElementById('shaResult').style.display = 'block';
            document.getElementById('shaMutatedLabel').style.display = 'none';
            document.getElementById('shaDiffNote').style.display = 'none';
        } catch (err) {
            this._toast('#shaResult', '计算失败: ' + err.message);
        }
    }

    async _shaCompare() {
        if (!this.shaOriginal) { this._toast('#shaResult', '请先计算原始 SHA-256'); return; }
        try {
            const sha2 = await this._sha256Wav(this._mutateCopy(this.buffer));
            const diff = this._bitDiffHex(this.shaOriginal, sha2);
            document.getElementById('shaMutated').textContent = sha2;
            document.getElementById('shaMutatedLabel').style.display = 'block';
            document.getElementById('shaDiffCount').textContent = diff;
            document.getElementById('shaDiffNote').style.display = 'inline';
        } catch (err) {
            this._toast('#shaResult', '失败: ' + err.message);
        }
    }

    _bitDiffHex(a, b) {
        let n = 0;
        for (let i = 0; i < a.length && i < b.length; i++) n += this._popcount(parseInt(a[i], 16) ^ parseInt(b[i], 16));
        return n;
    }

    _popcount(x) {
        let n = 0;
        while (x) { n += x & 1; x >>>= 1; }
        return n;
    }

    /* ==================== Audio Fingerprint (Shazam-like) ==================== */

    buildFingerprint(buffer, fftSize, hop) {
        fftSize = fftSize || 2048;
        hop = hop || 1024;
        const sr = buffer.sampleRate;
        const mono = buffer.getChannelData(0);
        const fft = new FFT(fftSize);
        const fminBin = Math.floor(80 * fftSize / sr);
        const fmaxBin = Math.min(Math.ceil(4000 * fftSize / sr), fftSize / 2 - 2);

        const db = new Map();
        let frames = 0, hashes = 0;
        const maxFrames = 8000;

        for (let start = 0; start + fftSize <= mono.length && frames < maxFrames; start += hop) {
            const re = new Float64Array(fftSize);
            for (let i = 0; i < fftSize; i++) re[i] = mono[start + i];
            const mag = this._linearSpectrum(fft, re);
            const peaks = this._extractPeaks(mag, fminBin, fmaxBin, 3);
            if (peaks.length >= 2) {
                peaks.sort((a, b) => a.bin - b.bin);
                for (let i = 0; i < peaks.length; i++) {
                    for (let j = i + 1; j < peaks.length; j++) {
                        const key = (peaks[i].bin << 12) | peaks[j].bin;
                        let arr = db.get(key);
                        if (!arr) { arr = []; db.set(key, arr); }
                        arr.push(frames);
                        hashes++;
                    }
                }
            }
            frames++;
        }
        return { db, frames, hashes, sr, hop, fftSize };
    }

    matchFingerprint(ref, buffer, startSec, querySec) {
        const sr = buffer.sampleRate;
        const mono = buffer.getChannelData(0);
        const fftSize = ref.fftSize || 2048;
        const hop = ref.hop || 1024;
        const fft = new FFT(fftSize);
        const fminBin = Math.floor(80 * fftSize / sr);
        const fmaxBin = Math.min(Math.ceil(4000 * fftSize / sr), fftSize / 2 - 2);

        const startSample = Math.max(0, Math.floor(startSec * sr));
        const endSample = Math.min(mono.length, startSample + Math.floor(querySec * sr));
        if (endSample - startSample < hop * 3) throw new Error('查询片段过短');

        const votes = new Map();
        let qFrame = 0, qHashes = 0;

        for (let start = startSample; start + fftSize <= endSample; start += hop) {
            const re = new Float64Array(fftSize);
            for (let i = 0; i < fftSize; i++) re[i] = mono[start + i];
            const mag = this._linearSpectrum(fft, re);
            const peaks = this._extractPeaks(mag, fminBin, fmaxBin, 3);
            if (peaks.length >= 2) {
                peaks.sort((a, b) => a.bin - b.bin);
                for (let i = 0; i < peaks.length; i++) {
                    for (let j = i + 1; j < peaks.length; j++) {
                        const key = (peaks[i].bin << 12) | peaks[j].bin;
                        const refIdxs = ref.db.get(key);
                        if (!refIdxs) continue;
                        qHashes++;
                        for (let k = 0; k < refIdxs.length; k++) {
                            const off = refIdxs[k] - qFrame;
                            votes.set(off, (votes.get(off) || 0) + 1);
                        }
                    }
                }
            }
            qFrame++;
        }

        let bestOff = 0, bestVotes = 0;
        votes.forEach((c, off) => {
            if (c > bestVotes) { bestVotes = c; bestOff = off; }
        });

        return { offsetSec: bestOff * hop / sr, votes: bestVotes, total: qHashes, qFrames: qFrame, bestOff, votesMap: votes, sr, hop };
    }

    _buildFingerprint() {
        if (!this.buffer) { this._toast('#fpResult', '请先选择音频文件'); return; }
        this.fingerprint = this.buildFingerprint(this.buffer);
        document.getElementById('fpInfo').textContent =
            '参考指纹: ' + this.fingerprint.frames + ' 帧 · ' + this.fingerprint.hashes + ' 个峰对哈希（去重后 ' + this.fingerprint.db.size + ' 条）';
        const maxSec = Math.max(0, this.buffer.duration - 3);
        const slider = document.getElementById('fpStartSlider');
        slider.max = maxSec.toFixed(1);
        slider.value = 0;
        this._renderFpStart();
        document.getElementById('fpQueryRow').style.display = 'flex';
        document.getElementById('fpResult').style.display = 'none';
        document.getElementById('fpCanvas').style.display = 'none';
    }

    _matchFingerprint() {
        if (!this.fingerprint) { this._toast('#fpResult', '请先构建参考指纹'); return; }
        const startSec = parseFloat(document.getElementById('fpStartSlider').value);
        try {
            const res = this.matchFingerprint(this.fingerprint, this.buffer, startSec, 3);
            let html = '查询片段（自 <strong>' + formatTime(startSec) + '</strong> 起 3 秒）匹配到参考音频 <strong>' +
                formatTime(res.offsetSec) + '</strong> 处<br>';
            if (res.total > 0) {
                const conf = (res.votes / res.total * 100).toFixed(1);
                html += '命中 <strong>' + res.votes + '</strong> / ' + res.total + ' 个峰对哈希，匹配置信度 <strong>' + conf + '%</strong>';
            } else {
                html += '未命中任何峰对（片段过短或过于单调）';
            }
            this._setResult('#fpResult', html, res.total > 0 ? 'info' : 'error');
            this._drawVotes(document.getElementById('fpCanvas'), res.votesMap, res.bestOff, res.sr, res.hop);
            document.getElementById('fpCanvas').style.display = 'block';
        } catch (err) {
            this._toast('#fpResult', '匹配失败: ' + err.message);
        }
    }

    _renderFpStart() {
        document.getElementById('fpStartDisplay').textContent =
            formatTime(parseFloat(document.getElementById('fpStartSlider').value));
    }

    _drawVotes(canvas, votesMap, bestOff, sr, hop) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width < 2) return;
        const dpr = window.devicePixelRatio || 1;
        const W = rect.width, H = rect.height;
        canvas.width = W * dpr;
        canvas.height = H * dpr;
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = '#f8f9fc';
        ctx.fillRect(0, 0, W, H);

        const entries = Array.from(votesMap.entries());
        ctx.fillStyle = '#9ca3af';
        ctx.font = '10px -apple-system, sans-serif';
        if (!entries.length) {
            ctx.fillText('无匹配投票', 8, H / 2 + 4);
            return;
        }

        let minS = Infinity, maxS = -Infinity, maxC = 0;
        for (const [off, c] of entries) {
            const s = off * hop / sr;
            if (s < minS) minS = s;
            if (s > maxS) maxS = s;
            if (c > maxC) maxC = c;
        }
        const padL = 6, padR = 6, padT = 18, padB = 16;
        const x0 = padL, x1 = W - padR;
        const span = (maxS - minS) || 1;

        ctx.strokeStyle = 'rgba(0,0,0,0.08)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x0, H - padB); ctx.lineTo(x1, H - padB); ctx.stroke();

        for (const [off, c] of entries) {
            const s = off * hop / sr;
            const x = x0 + ((s - minS) / span) * (x1 - x0);
            const h = (c / maxC) * (H - padT - padB);
            ctx.fillStyle = (off === bestOff) ? '#f43f5e' : 'rgba(37,99,235,0.7)';
            ctx.fillRect(x - 1, H - padB - h, 2, h);
        }

        ctx.fillStyle = '#9ca3af';
        ctx.fillText('偏移 ' + formatTime(minS), x0, 12);
        ctx.fillText('匹配峰值 ' + formatTime(bestOff * hop / sr), x0, H - 5);
        ctx.textAlign = 'right';
        ctx.fillText('投票数', x1, 12);
        ctx.textAlign = 'start';
    }

    /* ==================== DSP helpers ==================== */

    _logBands(fmin, fmax, n, sr, fftSize) {
        const bands = [];
        for (let i = 0; i < n; i++) {
            const lo = fmin * Math.pow(fmax / fmin, i / n);
            const hi = fmin * Math.pow(fmax / fmin, (i + 1) / n);
            let loBin = Math.max(1, Math.floor(lo * fftSize / sr));
            let hiBin = Math.min(fftSize / 2 - 1, Math.ceil(hi * fftSize / sr));
            if (hiBin <= loBin) hiBin = loBin + 1;
            bands.push([loBin, hiBin]);
        }
        return bands;
    }

    _linearSpectrum(fft, samples) {
        const n = fft.n;
        const re = new Float64Array(samples);
        const im = new Float64Array(n);
        fft._fft(re, im, false);
        const half = n >> 1;
        const mag = new Float64Array(half);
        for (let i = 0; i < half; i++) mag[i] = Math.sqrt(re[i] * re[i] + im[i] * im[i]);
        return mag;
    }

    _dbSpectrum(fft, samples) {
        const n = fft.n;
        const re = new Float64Array(samples);
        const im = new Float64Array(n);
        fft._fft(re, im, false);
        const half = n >> 1;
        const mag = new Float64Array(half);
        for (let i = 0; i < half; i++) mag[i] = 20 * Math.log10(Math.max(Math.sqrt(re[i] * re[i] + im[i] * im[i]), 1e-8));
        return mag;
    }

    _extractPeaks(mag, lo, hi, k) {
        let frameMax = 0;
        for (let i = lo; i <= hi; i++) if (mag[i] > frameMax) frameMax = mag[i];
        const thresh = frameMax * 0.3;
        const peaks = [];
        for (let i = lo; i <= hi; i++) {
            if (mag[i] > mag[i - 1] && mag[i] >= mag[i + 1] && mag[i] > thresh) {
                peaks.push({ bin: i, mag: mag[i] });
            }
        }
        peaks.sort((a, b) => b.mag - a.mag);
        return peaks.slice(0, k);
    }

    _dct2d(m) {
        const n = m.length;
        const out = [];
        for (let u = 0; u < n; u++) {
            out.push([]);
            const cu = u === 0 ? Math.sqrt(1 / n) : Math.sqrt(2 / n);
            for (let v = 0; v < n; v++) {
                const cv = v === 0 ? Math.sqrt(1 / n) : Math.sqrt(2 / n);
                let sum = 0;
                for (let i = 0; i < n; i++) {
                    for (let j = 0; j < n; j++) {
                        sum += m[i][j] *
                            Math.cos((2 * i + 1) * u * Math.PI / (2 * n)) *
                            Math.cos((2 * j + 1) * v * Math.PI / (2 * n));
                    }
                }
                out[u].push(cu * cv * sum);
            }
        }
        return out;
    }

    hamming(a, b) {
        if (!a || !b || a.length !== b.length) return -1;
        let d = 0;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
        return d;
    }
}
