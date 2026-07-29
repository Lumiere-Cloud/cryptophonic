class FFT {
    constructor(n) {
        if (!n || (n & (n - 1)) !== 0) throw new Error('FFT size must be power of 2');
        this.n = n;
    }

    powerSpectrum(real) {
        const n = this.n;
        const re = new Float64Array(real);
        const im = new Float64Array(n);
        this._fft(re, im, false);
        const mag = new Float64Array(n >> 1);
        for (let i = 0; i < n >> 1; i++) {
            mag[i] = 20 * Math.log10(Math.max(Math.sqrt(re[i] * re[i] + im[i] * im[i]), 1e-10));
        }
        return mag;
    }

    _fft(re, im, inverse) {
        const n = this.n;
        for (let i = 1, j = 0; i < n; i++) {
            let bit = n >> 1;
            for (; j & bit; bit >>= 1) j ^= bit;
            j ^= bit;
            if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
        }
        for (let len = 2; len <= n; len <<= 1) {
            const half = len >> 1;
            const angle = (inverse ? 2 : -2) * Math.PI / len;
            const wRe = Math.cos(angle), wIm = Math.sin(angle);
            for (let i = 0; i < n; i += len) {
                let curRe = 1, curIm = 0;
                for (let j = 0; j < half; j++) {
                    const tRe = curRe * re[i + j + half] - curIm * im[i + j + half];
                    const tIm = curRe * im[i + j + half] + curIm * re[i + j + half];
                    const uRe = re[i + j], uIm = im[i + j];
                    re[i + j] = uRe + tRe; im[i + j] = uIm + tIm;
                    re[i + j + half] = uRe - tRe; im[i + j + half] = uIm - tIm;
                    const nr = curRe * wRe - curIm * wIm;
                    curIm = curRe * wIm + curIm * wRe;
                    curRe = nr;
                }
            }
        }
        if (inverse) { for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; } }
    }
}

function applyHannWindow(buf) {
    const n = buf.length, out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = buf[i] * 0.5 * (1 - Math.cos(2 * Math.PI * i / (n - 1)));
    return out;
}
