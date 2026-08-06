class Visualizer {
    constructor(waveCanvas, specCanvas, overallCanvas) {
        this.waveC = waveCanvas;
        this.specC = specCanvas;
        this.overC = overallCanvas;
        this.waveCtx = waveCanvas.getContext('2d');
        this.specCtx = specCanvas.getContext('2d');
        this.overCtx = overallCanvas.getContext('2d');
        this._overviewData = null;
        this._duration = 0;
        this._resize();
        this._observer = new ResizeObserver(() => this._resize());
        this._observer.observe(waveCanvas);
        this._observer.observe(specCanvas);
        this._observer.observe(overallCanvas);
    }

    _resize() {
        [this.waveC, this.specC, this.overC].forEach(c => {
            const rect = c.getBoundingClientRect();
            if (rect.width < 1) return;
            const dpr = window.devicePixelRatio || 1;
            c.width = rect.width * dpr;
            c.height = rect.height * dpr;
            c.getContext('2d').scale(dpr, dpr);
            c._w = rect.width;
            c._h = rect.height;
        });
    }

    setOverview(data, duration) {
        this._overviewData = data;
        this._duration = duration;
    }

    /* 整体波形 */
    drawOverall(currentTime, viewportLen) {
        const ctx = this.overCtx;
        const w = this.overC._w, h = this.overC._h;
        if (!w || !h) return;
        ctx.clearRect(0, 0, w, h);

        const data = this._overviewData;
        if (!data || data.length < 2) {
            ctx.fillStyle = '#d1d5db'; ctx.font = '12px sans-serif';
            ctx.textAlign = 'center'; ctx.fillText('加载音频后显示整体波形', w/2, h/2+4);
            ctx.textAlign = 'start'; return;
        }

        ctx.fillStyle = '#f8f9fc';
        ctx.fillRect(0, 0, w, h);

        const mid = h / 2, amp = mid * 0.85;

        const dur = this._duration || 1;
        const viewStart = Math.max(0, currentTime - viewportLen * 0.5);
        const viewEnd = Math.min(dur, currentTime + viewportLen * 0.5);
        if (viewEnd > viewStart) {
            const vx1 = (viewStart / dur) * w;
            const vx2 = (viewEnd / dur) * w;
            ctx.fillStyle = 'rgba(37,99,235,0.08)';
            ctx.fillRect(vx1, 0, vx2 - vx1, h);
        }

        ctx.beginPath();
        for (let i = 0; i < data.length; i++) {
            const x = (i / data.length) * w;
            const y = mid - data[i].max * amp;
            i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        for (let i = data.length - 1; i >= 0; i--) {
            const x = (i / data.length) * w;
            const y = mid - data[i].min * amp;
            ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(37,99,235,0.15)';
        ctx.fill();

        ctx.strokeStyle = 'rgba(37,99,235,0.25)';
        ctx.lineWidth = 0.5;
        ctx.beginPath(); ctx.moveTo(0, mid); ctx.lineTo(w, mid); ctx.stroke();

        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 0; i < data.length; i++) {
            const x = (i / data.length) * w;
            const y = mid - data[i].max * amp;
            i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.beginPath();
        for (let i = 0; i < data.length; i++) {
            const x = (i / data.length) * w;
            const y = mid - data[i].min * amp;
            i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();

        const cx = (currentTime / dur) * w;
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, h); ctx.stroke();
    }

    /* 波形图 */
    drawWaveform(data, peakFreq) {
        const ctx = this.waveCtx;
        const w = this.waveC._w, h = this.waveC._h;
        if (!w || !h) return;
        ctx.clearRect(0, 0, w, h);
        const len = data.length;
        if (len < 2) return;

        ctx.strokeStyle = 'rgba(0,0,0,0.06)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, h/2); ctx.lineTo(w, h/2); ctx.stroke();

        ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i < w; i++) {
            const y = ((1 - data[Math.floor(i / w * len)]) / 2) * h;
            i === 0 ? ctx.moveTo(i, y) : ctx.lineTo(i, y);
        }
        ctx.stroke();

        if (peakFreq) {
            ctx.fillStyle = '#f43f5e'; ctx.font = '11px -apple-system, sans-serif';
            ctx.fillText('峰值 ' + peakFreq.toFixed(1) + ' Hz', 8, 18);
        }
    }

    /* 频谱图 */
    drawSpectrum(magData, peakIdx, sampleRate, fftSize) {
        const ctx = this.specCtx;
        const w = this.specC._w, h = this.specC._h;
        if (!w || !h) return;
        ctx.clearRect(0, 0, w, h);
        const len = magData.length;
        if (len < 2) return;

        const maxFreq = 8000;
        const binWidth = sampleRate / fftSize;
        const maxBin = Math.min(len, Math.floor(maxFreq / binWidth));

        ctx.strokeStyle = 'rgba(0,0,0,0.05)'; ctx.lineWidth = 1;
        ctx.font = '10px -apple-system, sans-serif'; ctx.fillStyle = '#9ca3af';
        for (let f = 0; f <= maxFreq; f += 1000) {
            const x = (f / maxFreq) * w;
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
            if (f > 0) ctx.fillText((f/1000).toFixed(0) + 'k', x + 2, h - 4);
        }
        ctx.fillText('0', 2, h - 4);

        let minMag = Infinity, maxMag = -Infinity;
        for (let i = 1; i < maxBin; i++) {
            if (magData[i] > -100) { minMag = Math.min(minMag, magData[i]); maxMag = Math.max(maxMag, magData[i]); }
        }
        if (maxMag - minMag < 1) { minMag = -80; maxMag = 0; }
        const range = maxMag - minMag || 1;

        ctx.beginPath(); ctx.moveTo(0, h);
        for (let i = 0; i < maxBin; i++) {
            const x = (i / maxBin) * w;
            const y = h - ((magData[i] - minMag) / range) * h;
            ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h); ctx.closePath();
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, 'rgba(37,99,235,0.5)');
        grad.addColorStop(1, 'rgba(37,99,235,0.05)');
        ctx.fillStyle = grad; ctx.fill();

        ctx.beginPath();
        for (let i = 0; i < maxBin; i++) {
            const x = (i / maxBin) * w;
            const y = h - ((magData[i] - minMag) / range) * h;
            i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 1.2; ctx.stroke();

        if (peakIdx >= 0 && peakIdx < maxBin) {
            const pf = peakIdx * binWidth;
            const x = (peakIdx / maxBin) * w;
            const y = h - ((magData[peakIdx] - minMag) / range) * h;
            ctx.beginPath(); ctx.arc(x, y, 4, 0, 2*Math.PI);
            ctx.fillStyle = '#f43f5e'; ctx.fill();
            ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
            ctx.fillStyle = '#f43f5e'; ctx.font = '11px -apple-system, sans-serif';
            ctx.fillText(pf.toFixed(0) + ' Hz', x + 8, y + 4);
        }
    }

    destroy() { if (this._observer) this._observer.disconnect(); }
}
