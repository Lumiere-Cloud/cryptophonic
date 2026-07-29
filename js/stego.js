class AudioStego {

    static MAGIC = 0xAE;
    static HEADER_BYTES = 5;

    static METHODS = {
        'LSB (1-bit)':  { method: 'lsb',   bitDepth: 1,  methodId: 0x01 },
        'LSB (2-bit)':  { method: 'lsb',   bitDepth: 2,  methodId: 0x02 },
        'LSB (4-bit)':  { method: 'lsb',   bitDepth: 4,  methodId: 0x03 },
        'Echo (50/120)': { method: 'echo',  d0: 50, d1: 120, alpha: 0.4, segSize: 1000, methodId: 0x10 },
        'Echo (80/200)': { method: 'echo',  d0: 80, d1: 200, alpha: 0.3, segSize: 1500, methodId: 0x11 },
        'Phase Coding':  { method: 'phase', frameSize: 1024, hopSize: 1024, freqStart: 2, freqEnd: 50, methodId: 0x20 },
    };

    static getMethodKeys() { return Object.keys(AudioStego.METHODS); }

    /* ==================== Public API ==================== */

    static encode(audioBuffer, message, password, methodKey) {
        const cfg = AudioStego.METHODS[methodKey];
        if (!cfg) throw new Error('Unknown method: ' + methodKey);
        if (!message) throw new Error('Message cannot be empty');

        const interleaved = AudioStego._flattenBuffer(audioBuffer);
        const msgBytes = new TextEncoder().encode(message);
        const key = AudioStego._deriveKey(password);
        const payload = AudioStego._buildPayload(msgBytes, cfg.methodId, key);

        let resultFloats;
        let numChannels = audioBuffer.numberOfChannels;

        if (cfg.method === 'lsb') {
            const int16 = AudioStego._floatToInt16(interleaved);
            const bits = AudioStego._bytesToBits(payload);
            const out = AudioStego._encodeLSB(int16, bits, password, cfg.bitDepth);
            resultFloats = AudioStego._int16ToFloat(out);
        } else if (cfg.method === 'echo') {
            const ch0 = audioBuffer.getChannelData(0);
            const int16 = AudioStego._floatToInt16(ch0);
            const bits = AudioStego._bytesToBits(payload);
            const out = AudioStego._encodeEcho(int16, bits, cfg);
            resultFloats = AudioStego._int16ToFloat(out);
            numChannels = 1;
        } else if (cfg.method === 'phase') {
            const bits = AudioStego._bytesToBits(payload);
            resultFloats = AudioStego._encodePhase(interleaved, bits, cfg);
        } else {
            throw new Error('Unknown method type');
        }

        return AudioStego._createWavBlob(resultFloats, numChannels, audioBuffer.sampleRate);
    }

    static decode(audioBuffer, password, methodKey) {
        if (methodKey === 'Auto Detect') return AudioStego._decodeAuto(audioBuffer, password);

        const cfg = AudioStego.METHODS[methodKey];
        if (!cfg) throw new Error('Unknown method: ' + methodKey);

        const interleaved = AudioStego._flattenBuffer(audioBuffer);

        let bits;
        if (cfg.method === 'lsb') {
            const int16 = AudioStego._floatToInt16(interleaved);
            const maxBits = int16.length * cfg.bitDepth;
            bits = AudioStego._decodeLSB(int16, password, cfg.bitDepth, maxBits);
        } else if (cfg.method === 'echo') {
            const ch0 = audioBuffer.getChannelData(0);
            const int16 = AudioStego._floatToInt16(ch0);
            bits = AudioStego._decodeEcho(int16, cfg, int16.length);
        } else if (cfg.method === 'phase') {
            const totalBits = Math.floor(interleaved.length / cfg.hopSize);
            bits = AudioStego._decodePhase(interleaved, cfg, totalBits);
        } else {
            throw new Error('Unknown method type');
        }

        const data = AudioStego._bitsToBytes(bits);
        const result = AudioStego._parsePayload(data);
        const msgBytes = result.bytes;

        const key = AudioStego._deriveKey(password);
        const decrypted = key ? AudioStego._xor(msgBytes, key) : msgBytes;
        return new TextDecoder().decode(decrypted);
    }

    static decodeDetailed(audioBuffer, password, methodKey) {
        if (methodKey === 'Auto Detect') {
            const order = ['LSB (1-bit)', 'LSB (2-bit)', 'LSB (4-bit)',
                           'Echo (50/120)', 'Echo (80/200)', 'Phase Coding'];
            const errors = [];
            for (const key of order) {
                try {
                    const message = AudioStego.decode(audioBuffer, password, key);
                    return { message, methodName: key };
                } catch (e) {
                    errors.push(key + ': ' + e.message);
                }
            }
            throw new Error('All methods failed:\n' + errors.join('\n'));
        }
        const message = AudioStego.decode(audioBuffer, password, methodKey);
        return { message, methodName: methodKey };
    }

    static _decodeAuto(audioBuffer, password) {
        const order = ['LSB (1-bit)', 'LSB (2-bit)', 'LSB (4-bit)',
                       'Echo (50/120)', 'Echo (80/200)', 'Phase Coding'];
        const errors = [];
        for (const key of order) {
            try {
                return AudioStego.decode(audioBuffer, password, key);
            } catch (e) {
                errors.push(key + ': ' + e.message);
            }
        }
        throw new Error('All methods failed:\n' + errors.join('\n'));
    }

    /* ==================== WAV I/O ==================== */

    static _flattenBuffer(audioBuffer) {
        const nc = audioBuffer.numberOfChannels;
        const nf = audioBuffer.length;
        const out = new Float32Array(nf * nc);
        for (let ch = 0; ch < nc; ch++) {
            const data = audioBuffer.getChannelData(ch);
            for (let i = 0; i < nf; i++) out[i * nc + ch] = data[i];
        }
        return out;
    }

    static _createWavBlob(interleaved, numChannels, sampleRate) {
        const bitDepth = 16;
        const bytesPerSample = bitDepth / 8;
        const blockAlign = numChannels * bytesPerSample;
        const numFrames = Math.floor(interleaved.length / numChannels);
        const dataSize = numFrames * blockAlign;
        const buf = new ArrayBuffer(44 + dataSize);
        const dv = new DataView(buf);

        const write = (off, str) => { for (let i = 0; i < str.length; i++) dv.setUint8(off + i, str.charCodeAt(i)); };
        write(0, 'RIFF');
        dv.setUint32(4, 36 + dataSize, true);
        write(8, 'WAVE');
        write(12, 'fmt ');
        dv.setUint32(16, 16, true);
        dv.setUint16(20, 1, true);
        dv.setUint16(22, numChannels, true);
        dv.setUint32(24, sampleRate, true);
        dv.setUint32(28, sampleRate * blockAlign, true);
        dv.setUint16(32, blockAlign, true);
        dv.setUint16(34, bitDepth, true);
        write(36, 'data');
        dv.setUint32(40, dataSize, true);

        for (let i = 0; i < numFrames * numChannels; i++) {
            let s = interleaved[i];
            s = Math.max(-1, Math.min(1, s));
            const val = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
            dv.setInt16(44 + i * 2, val, true);
        }
        return new Blob([buf], { type: 'audio/wav' });
    }

    /* ==================== Sample Conversion ==================== */

    static _floatToInt16(float32) {
        const out = new Int16Array(float32.length);
        for (let i = 0; i < float32.length; i++) {
            let s = Math.max(-1, Math.min(1, float32[i]));
            out[i] = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
        }
        return out;
    }

    static _int16ToFloat(int16) {
        const out = new Float32Array(int16.length);
        for (let i = 0; i < int16.length; i++) {
            out[i] = int16[i] / (int16[i] < 0 ? 32768 : 32767);
        }
        return out;
    }

    /* ==================== Protocol ==================== */

    static _buildPayload(msgBytes, methodId, key) {
        const toEncrypt = key ? AudioStego._xor(msgBytes, key) : msgBytes;
        return AudioStego._makePayload(toEncrypt, methodId, !!key);
    }

    static _makePayload(msgBytes, methodId, hasPassword) {
        const flags = (methodId & 0x3F) | (hasPassword ? 0x80 : 0);
        const len = msgBytes.length;
        let checksum = 0;
        for (let i = 0; i < len; i++) checksum ^= msgBytes[i];

        const hdr = new Uint8Array(AudioStego.HEADER_BYTES + len);
        hdr[0] = AudioStego.MAGIC;
        hdr[1] = flags;
        hdr[2] = (len >> 8) & 0xFF;
        hdr[3] = len & 0xFF;
        hdr[4] = checksum;
        hdr.set(msgBytes, AudioStego.HEADER_BYTES);
        return hdr;
    }

    static _parsePayload(data) {
        if (data.length < AudioStego.HEADER_BYTES) throw new Error('Data too short');
        if (data[0] !== AudioStego.MAGIC) throw new Error('Magic mismatch: no valid data or wrong password');

        const flags = data[1];
        const methodId = flags & 0x3F;
        const hasPassword = !!(flags & 0x80);
        const len = (data[2] << 8) | data[3];
        const storedCs = data[4];

        if (len < 0 || len > 0xFFFF) throw new Error('Invalid length');
        if (AudioStego.HEADER_BYTES + len > data.length) throw new Error('Data truncated');

        const msgBytes = data.slice(AudioStego.HEADER_BYTES, AudioStego.HEADER_BYTES + len);
        let calcCs = 0;
        for (let i = 0; i < msgBytes.length; i++) calcCs ^= msgBytes[i];
        if (calcCs !== storedCs) throw new Error('Checksum mismatch');

        return { bytes: msgBytes, methodId, hasPassword };
    }

    /* ==================== Bit / Byte utilities ==================== */

    static _bytesToBits(data) {
        const bits = [];
        for (let i = 0; i < data.length; i++) {
            for (let j = 7; j >= 0; j--) bits.push((data[i] >> j) & 1);
        }
        return bits;
    }

    static _bitsToBytes(bits) {
        const bytes = [];
        for (let i = 0; i < bits.length; i += 8) {
            if (i + 8 > bits.length) break;
            let byte = 0;
            for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
            bytes.push(byte);
        }
        return new Uint8Array(bytes);
    }

    /* ==================== Crypto helpers ==================== */

    static _deriveKey(password) {
        if (!password) return null;
        const data = new TextEncoder().encode(password);
        const hash = new Uint8Array(32);
        for (let i = 0; i < data.length; i++) hash[i % 32] ^= data[i] + 137 * (i + 1);
        for (let r = 0; r < 3; r++)
            for (let i = 0; i < 32; i++)
                hash[i] = (hash[i] + hash[(i + 1) % 32] * 31 + hash[(i + 7) % 32] * 17) & 0xFF;
        return hash;
    }

    static _xor(data, key) {
        const out = new Uint8Array(data.length);
        for (let i = 0; i < data.length; i++) out[i] = data[i] ^ key[i % key.length];
        return out;
    }

    static _getPositions(count, password) {
        if (!password) return Array.from({ length: count }, (_, i) => i);
        const rand = AudioStego._seededRandom(password);
        const pos = Array.from({ length: count }, (_, i) => i);
        for (let i = pos.length - 1; i > 0; i--) {
            const j = Math.floor(rand() * (i + 1));
            [pos[i], pos[j]] = [pos[j], pos[i]];
        }
        return pos;
    }

    static _seededRandom(seed) {
        let s = 0;
        for (let i = 0; i < seed.length; i++) s = ((s << 5) - s) + seed.charCodeAt(i) | 0;
        return function () {
            s = s + 0x6D2B79F5 | 0;
            let t = Math.imul(s ^ s >>> 15, 1 | s);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }

    /* ==================== LSB Methods ==================== */

    static _encodeLSB(int16, bits, password, bitDepth) {
        const avail = int16.length * bitDepth;
        if (bits.length > avail) throw new Error('Message too long: need ' + bits.length + ' bits, avail ' + avail);

        const npos = Math.ceil(bits.length / bitDepth);
        const positions = AudioStego._getPositions(int16.length, password).slice(0, npos);
        const out = new Int16Array(int16);

        for (let i = 0; i < positions.length; i++) {
            const pos = positions[i];
            for (let j = 0; j < bitDepth; j++) {
                const idx = i * bitDepth + j;
                if (idx < bits.length) {
                    if (bits[idx]) out[pos] |= (1 << j);
                    else out[pos] &= ~(1 << j);
                }
            }
        }
        return out;
    }

    static _decodeLSB(int16, password, bitDepth, totalBits) {
        const npos = Math.ceil(totalBits / bitDepth);
        const positions = AudioStego._getPositions(int16.length, password).slice(0, npos);
        const bits = [];
        for (const pos of positions) {
            for (let j = 0; j < bitDepth; j++) {
                bits.push((int16[pos] >> j) & 1);
                if (bits.length >= totalBits) break;
            }
            if (bits.length >= totalBits) break;
        }
        return bits;
    }

    /* ==================== Echo Hiding ==================== */

    static _encodeEcho(int16, bits, config) {
        const { d0, d1, alpha, segSize } = config;
        const numSegs = Math.floor(int16.length / segSize);
        if (bits.length > numSegs) throw new Error('Message too long');

        const out = new Int16Array(int16);
        const orig = new Int16Array(int16);

        for (let i = 0; i < bits.length; i++) {
            const start = i * segSize;
            const end = Math.min(start + segSize, int16.length);
            const delay = bits[i] ? d1 : d0;
            for (let j = delay; j < end - start; j++) {
                const idx = start + j;
                const val = out[idx] + Math.round(alpha * orig[idx - delay]);
                out[idx] = Math.max(-32768, Math.min(32767, val));
            }
        }
        return out;
    }

    static _decodeEcho(int16, config, totalBits) {
        const { d0, d1, segSize } = config;
        const numSegs = Math.floor(int16.length / segSize);
        const bits = [];

        for (let si = 0; si < numSegs; si++) {
            const start = si * segSize;
            const end = Math.min(start + segSize, int16.length);
            const segLen = end - start;
            let c0 = 0, c1 = 0;
            for (let j = d0; j < segLen; j++) c0 += int16[start + j] * int16[start + j - d0];
            for (let j = d1; j < segLen; j++) c1 += int16[start + j] * int16[start + j - d1];
            c0 /= (segLen - d0) || 1;
            c1 /= (segLen - d1) || 1;
            bits.push(c0 > c1 ? 0 : 1);
        }
        return bits;
    }

    /* ==================== Phase Coding ==================== */

    static _encodePhase(floatSamples, bits, config) {
        const { frameSize, hopSize, freqStart, freqEnd } = config;
        const n = floatSamples.length;
        const nFrames = Math.floor(n / hopSize);
        if (bits.length > nFrames) throw new Error('Message too long');

        const fft = new FFT(frameSize);
        const out = new Float64Array(floatSamples);

        for (let i = 0; i < bits.length; i++) {
            const start = i * hopSize;
            const end = Math.min(start + frameSize, n);
            if (end - start < 64) break;

            const re = new Float64Array(frameSize);
            const im = new Float64Array(frameSize);
            for (let j = start; j < end; j++) re[j - start] = floatSamples[j];

            fft._fft(re, im, false);

            for (let k = freqStart; k <= freqEnd && k < frameSize / 2; k++) {
                const mag = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
                if (bits[i] === 0) { re[k] = mag; im[k] = 0; }
                else { re[k] = -mag; im[k] = 0; }
                const k2 = frameSize - k;
                re[k2] = re[k];
                im[k2] = -im[k];
            }

            fft._fft(re, im, true);

            for (let j = start; j < end; j++) out[j] = re[j - start];
        }
        return out;
    }

    static _decodePhase(floatSamples, config, totalBits) {
        const { frameSize, hopSize, freqStart, freqEnd } = config;
        const n = floatSamples.length;
        const nFrames = Math.floor(n / hopSize);
        const fft = new FFT(frameSize);
        const bits = [];

        for (let i = 0; i < nFrames; i++) {
            const start = i * hopSize;
            const end = Math.min(start + frameSize, n);
            if (end - start < 64) break;

            const re = new Float64Array(frameSize);
            const im = new Float64Array(frameSize);
            for (let j = start; j < end; j++) re[j - start] = floatSamples[j];

            fft._fft(re, im, false);

            let vote1 = 0, total = 0;
            for (let k = freqStart; k <= freqEnd && k < frameSize / 2; k++) {
                const phase = Math.atan2(im[k], re[k]);
                if (Math.abs(phase) >= Math.PI / 2) vote1++;
                total++;
            }
            bits.push(total > 0 && vote1 > total / 2 ? 1 : 0);
            if (bits.length >= totalBits) break;
        }
        return bits;
    }
}
