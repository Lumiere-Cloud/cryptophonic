function formatTime(sec) {
    if (!isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
}

function computeWaveformOverview(buffer, numPoints) {
    const data = buffer.getChannelData(0);
    const step = Math.max(1, Math.floor(data.length / numPoints));
    const out = [];
    for (let i = 0; i < numPoints; i++) {
        let min = 0, max = 0;
        const start = i * step, end = Math.min(start + step, data.length);
        for (let j = start; j < end; j++) {
            const s = data[j];
            if (s < min) min = s;
            if (s > max) max = s;
        }
        out.push({ min, max });
    }
    return out;
}

class PitchDetector {
    constructor(sampleRate) { this.sampleRate = sampleRate; }
    detect(buffer) {
        const len = buffer.length;
        const minP = Math.floor(this.sampleRate / 2000);
        const maxP = Math.floor(this.sampleRate / 50);
        let bestOff = -1, bestC = -1;
        for (let off = minP; off <= maxP; off++) {
            let c = 0, n = len - off;
            for (let i = 0; i < n; i++) c += buffer[i] * buffer[i + off];
            c /= n;
            if (c > bestC) { bestC = c; bestOff = off; }
        }
        if (bestOff < 0 || bestC < 0.15) return null;
        return this.sampleRate / bestOff;
    }
    static freqToNote(freq) {
        const names = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
        const idx = Math.round(12 * Math.log2(freq / 440) + 69);
        return names[idx % 12] + (Math.floor(idx / 12) - 1);
    }
}
