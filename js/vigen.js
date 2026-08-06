/* ============================================================
 * 模块五扩充 · 多表替代密码（音乐维吉尼亚）
 * 教育目标：理解多表替代、Vigenère 公式、重合指数(IC)、
 *           卡西斯基测试、逐列频率分析恢复密钥
 * ============================================================ */

class VigenereModule {
    constructor() {
        this.ctx = null;
        this._active = [];
        this._hlTimers = [];
        this._playing = false;
        this._paused = false;
        this._elapsed = 0;
        this._endTimer = null;
        this._noteDur = 0.42;
        this.plaintext = '';
        this.cipherText = '';
        this.plainLetters = [];
        this.cipherLetters = [];
        this.cipherSimple = '';
        this.keyValues = [];
        this.keyWord = '';
        this.noteSeq = [];
        this.icResults = [];
        this.kasiskiRes = null;
        this._bestLen = 0;
        this.englishPct = [8.17, 1.49, 2.78, 4.25, 12.70, 2.23, 2.02, 6.09, 6.97, 0.15,
            0.77, 4.03, 2.41, 6.75, 7.51, 1.93, 0.10, 5.99, 6.33, 9.06,
            2.76, 0.98, 2.36, 0.15, 1.97, 0.07];
        this.MAXLEN = 26;
        this.IC_EN = 0.066;
        this.IC_RND = 0.038;
        this._buildNotes();
        this._buildStrip();
        this._bind();
        this._drawFreq();
        this._drawIc(null);
    }

    _ensureCtx() {
        if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return this.ctx;
    }

    /* ---------- 字母 ↔ 音符映射（与音乐密码本一致） ---------- */

    _buildNotes() {
        const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
        const WHITE = [0, 2, 4, 5, 7, 9, 11];
        const white = [], black = [];
        for (let oct = 4; oct <= 6; oct++) {
            for (let s = 0; s < 12; s++) {
                const note = names[s] + oct;
                const midi = 60 + (oct - 4) * 12 + s;
                const freq = 440 * Math.pow(2, (midi - 69) / 12);
                (WHITE.indexOf(s) >= 0 ? white : black).push({ note, freq });
            }
        }
        this.letterToNote = {};
        this.noteFreq = {};
        this.noteToLetter = {};
        this.isBlack = {};
        for (let i = 0; i < 21; i++) this.letterToNote[String.fromCharCode(65 + i)] = white[i].note;
        for (let i = 0; i < 5; i++) {
            this.letterToNote[String.fromCharCode(86 + i)] = black[i].note;
            this.isBlack[black[i].note] = true;
        }
        for (const l in this.letterToNote) this.noteToLetter[this.letterToNote[l]] = l;
        for (const w of white) this.noteFreq[w.note] = w.freq;
        for (const b of black.slice(0, 5)) this.noteFreq[b.note] = b.freq;
    }

    _buildStrip() {
        const strip = document.getElementById('vigStrip');
        this.keyEls = {};
        for (let i = 0; i < 26; i++) {
            const letter = String.fromCharCode(65 + i);
            const note = this.letterToNote[letter];
            const el = document.createElement('button');
            el.className = 'sub-key-btn' + (this.isBlack[note] ? ' sharp' : '');
            el.innerHTML = '<span class="sub-key-letter">' + letter + '</span>' +
                '<span class="sub-key-note">' + note + '</span>';
            el.title = letter + ' → ' + note;
            el.addEventListener('click', () => this._playNote(note));
            strip.appendChild(el);
            this.keyEls[letter] = el;
        }
    }

    /* ---------- 加密 ---------- */

    _doEncrypt() {
        const plaintext = document.getElementById('vigPlain').value.toUpperCase();
        const keyWord = document.getElementById('vigKey').value.toUpperCase();
        this._stopAll();

        this.plaintext = plaintext;
        this.keyWord = keyWord;
        this.keyValues = [];
        for (const ch of keyWord) {
            const k = ch.charCodeAt(0) - 65;
            if (k >= 0 && k < 26) this.keyValues.push(k);
        }

        this.plainLetters = [];
        this.cipherLetters = [];
        const cipherChars = [];
        let pos = 0;
        for (const ch of plaintext) {
            const c = ch.charCodeAt(0) - 65;
            if (c >= 0 && c < 26) {
                const kv = this.keyValues.length ? this.keyValues[pos % this.keyValues.length] : 0;
                const e = (c + kv) % 26;
                this.plainLetters.push(c);
                this.cipherLetters.push(e);
                cipherChars.push(String.fromCharCode(65 + e));
                pos++;
            } else if (ch === ' ' || ch === '\n' || ch === '\t') {
                this.plainLetters.push(-1);
                this.cipherLetters.push(-1);
                cipherChars.push(' ');
            }
        }
        this.cipherText = cipherChars.join('');
        let simple = '';
        for (const c of this.cipherLetters) if (c >= 0) simple += String.fromCharCode(65 + c);
        this.cipherSimple = simple;

        const notes = [], parts = [];
        for (const c of this.cipherLetters) {
            if (c < 0) { notes.push(null); parts.push('\u00B7'); }
            else {
                const letter = String.fromCharCode(65 + c);
                const note = this.letterToNote[letter];
                notes.push(note);
                parts.push(letter + '\u2192' + note);
            }
        }
        this.noteSeq = notes;

        document.getElementById('vigCipher').textContent = this.cipherText || '--';
        document.getElementById('vigNotes').textContent = parts.join('  ') || '--';

        document.getElementById('vigAnalyzeResult').style.display = 'none';
        document.getElementById('vigRecoverWrap').style.display = 'none';
        this._drawFreq();
        this._drawIc(null);
    }

    _drawFreq() {
        const canvas = document.getElementById('vigFreqCanvas');
        const rect = canvas.getBoundingClientRect();
        const ctx = canvas.getContext('2d');
        const dpr = window.devicePixelRatio || 1;
        const W = rect.width, H = rect.height;
        if (W < 4 || H < 4) return;
        canvas.width = W * dpr;
        canvas.height = H * dpr;
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = '#f8f9fc';
        ctx.fillRect(0, 0, W, H);

        const padT = 18, padB = 18, padL = 4, padR = 4;
        const x0 = padL, x1 = W - padR, y0 = padT, y1 = H - padB;
        const barW = (x1 - x0) / 26;

        const N = this.cipherSimple.length;
        if (N < 1) {
            ctx.fillStyle = '#d1d5db';
            ctx.font = '12px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('加密后绘制密文字母频率 —— 维吉尼亚会把柱形「压平」，令单表频率分析失效', W / 2, H / 2 + 4);
            ctx.textAlign = 'start';
            document.getElementById('vigFreqNote').textContent =
                '仅 A–Z 参与加密·密钥逐字母移位。密钥越长，密文字母分布越均匀，越难靠单表频率分析破解。';
            return;
        }

        const counts = new Array(26).fill(0);
        for (const ch of this.cipherSimple) counts[ch.charCodeAt(0) - 65]++;
        const freqPct = counts.map(n => n / N * 100);
        const maxVal = Math.max(12.7, ...freqPct);

        ctx.fillStyle = '#e5e7eb';
        for (let i = 0; i < 26; i++) {
            const h = (this.englishPct[i] / maxVal) * (y1 - y0);
            ctx.fillRect(x0 + i * barW + 1, y1 - h, barW - 2, h);
        }
        ctx.fillStyle = 'rgba(37,99,235,0.72)';
        for (let i = 0; i < 26; i++) {
            const h = (freqPct[i] / maxVal) * (y1 - y0);
            ctx.fillRect(x0 + i * barW + 1, y1 - h, barW - 2, h);
        }

        ctx.fillStyle = '#9ca3af';
        ctx.font = '9px -apple-system, sans-serif';
        ctx.textAlign = 'center';
        for (let i = 0; i < 26; i++) ctx.fillText(String.fromCharCode(65 + i), x0 + i * barW + barW / 2, y1 + 8);
        ctx.textAlign = 'start';

        ctx.fillStyle = 'rgba(37,99,235,0.72)';
        ctx.fillRect(x0, 4, 8, 8);
        ctx.fillStyle = '#9ca3af';
        ctx.font = '9px -apple-system, sans-serif';
        ctx.fillText('密文字母频率', x0 + 12, 12);
        ctx.fillStyle = '#e5e7eb';
        ctx.fillRect(x0 + 92, 4, 8, 8);
        ctx.fillStyle = '#9ca3af';
        ctx.fillText('英语参考', x0 + 104, 12);

        const ic = this._indexOfCoincidence(this.cipherSimple);
        document.getElementById('vigFreqNote').textContent =
            '共 ' + N + ' 个密文字母，重合指数 IC = ' + ic.toFixed(3) +
            '（英语约 0.066，随机约 0.038）。密钥越长，柱形越均匀、IC 越接近随机 —— 这正是多表替代能抵抗单表频率分析的原因。';
    }

    /* 画布在向导「实验」步首次可见时由 App 调用重绘 */
    refresh() {
        this._drawFreq();
        this._drawIc(this._bestLen || null);
    }

    /* ---------- 播放密文音乐（支持暂停 / 继续 / 重新开始） ---------- */

    _play() {
        if (!this.noteSeq || !this.noteSeq.length) return;
        if (this._playing) { this._pause(); return; }
        if (this._paused) { this._resume(); return; }
        this._start();
    }

    _start() {
        this._stopAll();
        const ctx = this._ensureCtx();
        const d = this._noteDur;
        this._total = this.noteSeq.length * d;
        this._playing = true;
        this._paused = false;
        this._elapsed = 0;
        this._playStart = ctx.currentTime;
        this._scheduleFrom(0, ctx.currentTime + 0.05);
        this._updatePlayBtn();
        this._endTimer = setTimeout(() => this._finish(), this._total * 1000 + 300);
    }

    _resume() {
        const ctx = this._ensureCtx();
        const d = this._noteDur;
        const idx = Math.max(0, Math.min(this.noteSeq.length - 1, Math.floor(this._elapsed / d)));
        const offset = this._elapsed - idx * d;
        this._playing = true;
        this._paused = false;
        this._playStart = ctx.currentTime - offset;
        this._scheduleFrom(idx, ctx.currentTime + 0.05);
        this._updatePlayBtn();
        const remaining = Math.max(0, this._total - this._elapsed);
        this._endTimer = setTimeout(() => this._finish(), remaining * 1000 + 300);
    }

    _pause() {
        if (!this._playing) return;
        const ctx = this._ensureCtx();
        this._elapsed += (ctx.currentTime - (this._playStart || ctx.currentTime));
        this._stopAll();
        this._paused = true;
        this._playing = false;
        this._updatePlayBtn();
    }

    _restart() {
        if (!this.noteSeq || !this.noteSeq.length) return;
        this._stopAll();
        this._start();
    }

    _finish() {
        this._playing = false;
        this._paused = false;
        this._elapsed = 0;
        this._endTimer = null;
        this._updatePlayBtn();
    }

    _scheduleFrom(startIdx, startTime) {
        const d = this._noteDur;
        let t = startTime;
        for (let i = startIdx; i < this.noteSeq.length; i++) {
            const note = this.noteSeq[i];
            if (note) this._scheduleNote(note, t, d);
            t += d;
        }
    }

    _updatePlayBtn() {
        const btn = document.getElementById('vigPlayBtn');
        if (!btn) return;
        if (this._playing) btn.textContent = '\u23F8 暂停';
        else if (this._paused) btn.textContent = '\u25B6 继续播放';
        else btn.textContent = '\u25B6 播放密文音乐';
    }

    _scheduleNote(noteName, startTime, duration) {
        const ctx = this._ensureCtx();
        const freq = this.noteFreq[noteName];
        if (!freq) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        osc.connect(gain);
        gain.connect(ctx.destination);
        gain.gain.setValueAtTime(0.001, startTime);
        gain.gain.exponentialRampToValueAtTime(0.25, startTime + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
        osc.start(startTime);
        osc.stop(startTime + duration + 0.05);
        this._active.push(osc);
        const delayMs = Math.max(0, (startTime - ctx.currentTime) * 1000);
        this._highlight(this.noteToLetter[noteName], delayMs, duration * 1000);
    }

    _playNote(noteName) {
        const ctx = this._ensureCtx();
        const freq = this.noteFreq[noteName];
        if (!freq) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        osc.connect(gain);
        gain.connect(ctx.destination);
        const t = ctx.currentTime;
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
        osc.start(t);
        osc.stop(t + 0.45);
        this._highlight(this.noteToLetter[noteName], 0, 400);
    }

    _highlight(letter, delayMs, durationMs) {
        const el = this.keyEls[letter];
        const add = () => { if (el) el.classList.add('playing'); };
        const remove = () => { if (el) el.classList.remove('playing'); };
        let t1 = null, t2;
        if (delayMs > 0) {
            t1 = setTimeout(add, delayMs);
            t2 = setTimeout(remove, delayMs + durationMs);
        } else {
            add();
            t2 = setTimeout(remove, durationMs);
        }
        if (t1) this._hlTimers.push(t1);
        this._hlTimers.push(t2);
    }

    _stopAll() {
        this._active.forEach(o => { try { o.stop(); } catch (e) {} });
        this._active = [];
        (this._hlTimers || []).forEach(t => clearTimeout(t));
        this._hlTimers = [];
        for (const l in this.keyEls || {}) if (this.keyEls[l]) this.keyEls[l].classList.remove('playing');
        this._playing = false;
        this._paused = false;
        this._elapsed = 0;
        if (this._endTimer) { clearTimeout(this._endTimer); this._endTimer = null; }
        this._updatePlayBtn();
    }

    /* ---------- 分析：重合指数 IC + 卡西斯基 ---------- */

    _indexOfCoincidence(s) {
        const counts = new Array(26).fill(0);
        let N = 0;
        for (const ch of s) {
            const c = ch.charCodeAt(0) - 65;
            if (c >= 0 && c < 26) { counts[c]++; N++; }
        }
        if (N < 2) return 0;
        let num = 0;
        for (const n of counts) num += n * (n - 1);
        return num / (N * (N - 1));
    }

    _gcd(a, b) {
        a = Math.abs(a); b = Math.abs(b);
        while (b) { [a, b] = [b, a % b]; }
        return a;
    }

    _kasiski(text, n) {
        const distances = [], firstSeen = {};
        for (let i = 0; i <= text.length - n; i++) {
            const sub = text.substr(i, n);
            if (sub in firstSeen) distances.push(i - firstSeen[sub]);
            else firstSeen[sub] = i;
        }
        const fcount = {};
        for (const d of distances) {
            for (let f = 2; f <= Math.min(d, this.MAXLEN); f++) if (d % f === 0) fcount[f] = (fcount[f] || 0) + 1;
        }
        const factors = Object.entries(fcount).sort((a, b) => b[1] - a[1]);
        return {
            distanceCount: distances.length,
            factors: factors,
            gcd: distances.reduce((g, d) => this._gcd(g, d), 0)
        };
    }

    _analyze() {
        if (this.cipherSimple.length < 40) {
            const el = document.getElementById('vigAnalyzeResult');
            el.innerHTML = '密文偏短，统计结果不可靠（最好 100+ 个字母）。';
            el.className = 'stego-result-box error';
            el.style.display = 'block';
            document.getElementById('vigRecoverWrap').style.display = 'none';
            return;
        }

        this.icResults = [];
        const maxLen = Math.max(6, Math.min(this.MAXLEN, Math.floor(this.cipherSimple.length / 12)));
        for (let m = 1; m <= maxLen; m++) {
            const cols = Array.from({ length: m }, () => []);
            for (let i = 0; i < this.cipherSimple.length; i++) cols[i % m].push(this.cipherSimple[i]);
            let sum = 0;
            for (const col of cols) sum += this._indexOfCoincidence(col.join(''));
            this.icResults.push({ m, ic: sum / m });
        }
        let maxIc = -1;
        for (const r of this.icResults) if (r.ic > maxIc) maxIc = r.ic;
        // 阈值取最小峰：避免大 m 时列太短导致 IC 噪声误峰
        const thr = maxIc - 0.008;
        let best = 1;
        for (const r of this.icResults) {
            if (r.m >= 2 && r.ic >= thr) { best = r.m; break; }
        }
        this._bestLen = best;

        this.kasiskiRes = this._kasiski(this.cipherSimple, 3);
        const k = this.kasiskiRes;
        const ksText = '卡西斯基（三连字重复间距）：共 ' + k.distanceCount + ' 组重复，间距 GCD = ' +
            (k.gcd || '--') + '；候选长度（出现次数）：' +
            (k.factors.length ? k.factors.slice(0, 5).map(f => f[0] + '(×' + f[1] + ')').join('　') : '无明显规律');

        const slider = document.getElementById('vigKeyLen');
        slider.value = best;
        document.getElementById('vigKeyLenDisplay').textContent = best;

        const el = document.getElementById('vigAnalyzeResult');
        el.innerHTML = '<strong>密钥长度检测：</strong>重合指数法推断 <strong>' + best + '</strong>' +
            '（各长度平均 IC 见上图，前三名：' +
            this.icResults.slice().sort((a, b) => b.ic - a.ic).slice(0, 3).map(r => r.m + '(' + r.ic.toFixed(2) + ')').join('　') + '）。' +
            '<br><span style="color:#9ca3af">卡西斯基：' + ksText + '</span>';
        el.className = 'stego-result-box info';
        el.style.display = 'block';
        this._drawIc(best);

        document.getElementById('vigRecoverWrap').style.display = 'block';
        this._applyRecover();
    }

    /* ---------- 逐列恢复密钥 ---------- */

    _caesarShift(col) {
        const counts = new Array(26).fill(0);
        let N = 0;
        for (const ch of col) {
            const v = ch.charCodeAt(0) - 65;
            if (v >= 0 && v < 26) { counts[v]++; N++; }
        }
        if (N < 3) return 0;
        let bestK = 0, bestChi = Infinity;
        for (let k = 0; k < 26; k++) {
            let sum = 0;
            for (let i = 0; i < 26; i++) {
                const obs = counts[(i + k) % 26];
                const exp = this.englishPct[i] / 100 * N;
                sum += (obs - exp) * (obs - exp) / Math.max(exp, 0.01);
            }
            if (sum < bestChi) { bestChi = sum; bestK = k; }
        }
        return bestK;
    }

    _recoverKeyAt(m) {
        const s = this.cipherSimple;
        const key = [];
        for (let c = 0; c < m; c++) {
            let col = '';
            for (let i = c; i < s.length; i += m) col += s[i];
            key.push(String.fromCharCode(65 + this._caesarShift(col)));
        }
        return key.join('');
    }

    _decryptWith(kv) {
        const out = [];
        let pos = 0;
        for (const c of this.cipherLetters) {
            if (c < 0) { out.push(-1); continue; }
            const k = kv.length ? kv[pos % kv.length] : 0;
            out.push((c - k + 26) % 26);
            pos++;
        }
        return out;
    }

    _applyRecover() {
        const m = parseInt(document.getElementById('vigKeyLen').value, 10) || 1;
        const key = this._recoverKeyAt(m);
        const kv = [];
        for (const ch of key) kv.push(ch.charCodeAt(0) - 65);
        const out = this._decryptWith(kv);

        let text = '', letterStr = '';
        for (const v of out) {
            if (v < 0) { text += ' '; }
            else { const L = String.fromCharCode(65 + v); text += L; letterStr += L; }
        }
        document.getElementById('vigRecoverKey').textContent = key || '--';
        document.getElementById('vigRecoverText').textContent = text || '--';

        const chi = this._chiSquare(letterStr);
        const realKey = this.keyValues.map(k => String.fromCharCode(65 + k)).join('');

        let hit = 0, total = 0;
        for (let i = 0; i < out.length && i < this.plainLetters.length; i++) {
            const p = this.plainLetters[i];
            if (p < 0) continue;
            total++;
            if (out[i] === p) hit++;
        }

        let html = '密钥长度 m = <strong>' + m + '</strong> · 恢复密钥为 <strong>' + key + '</strong> · 明文卡方 <strong>' +
            (chi === Infinity ? '--' : chi.toFixed(1)) + '</strong>';
        if (document.getElementById('vigShowAnswer').checked) {
            html += '<br>· 恢复 vs 实际密钥（' + realKey + '）：<strong>' + this._keyMatch(key, realKey) + '</strong>/' +
                Math.max(m, realKey.length) + ' 位 · 恢复明文 vs 原文：<strong>' + hit + '/' + total + '</strong> 个字母';
        } else {
            html += '<br><span style="color:#9ca3af">勾选「显示原文对照」可查看与本次加密密钥 / 明文的匹配数量。</span>';
        }
        document.getElementById('vigRecoverStatus').innerHTML = html;
    }

    _keyMatch(key, real) {
        let c = 0;
        for (let i = 0; i < key.length && i < real.length; i++) if (key[i] === real[i]) c++;
        return c;
    }

    _chiSquare(text) {
        const counts = new Array(26).fill(0);
        let total = 0;
        for (const ch of text) {
            const c = ch.charCodeAt(0) - 65;
            if (c >= 0 && c < 26) { counts[c]++; total++; }
        }
        if (total < 3) return Infinity;
        let sum = 0;
        for (let i = 0; i < 26; i++) {
            const exp = this.englishPct[i] / 100 * total;
            const obs = counts[i];
            sum += (obs - exp) * (obs - exp) / Math.max(exp, 0.01);
        }
        return sum;
    }

    /* ---------- IC 柱状图 ---------- */

    _drawIc(bestM) {
        const canvas = document.getElementById('vigIcCanvas');
        const rect = canvas.getBoundingClientRect();
        const ctx = canvas.getContext('2d');
        const dpr = window.devicePixelRatio || 1;
        const W = rect.width, H = rect.height;
        canvas.width = W * dpr;
        canvas.height = H * dpr;
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = '#f8f9fc';
        ctx.fillRect(0, 0, W, H);

        const padT = 24, padB = 20, padL = 4, padR = 4;
        const x0 = padL, x1 = W - padR, y0 = padT, y1 = H - padB;
        const n = this.icResults ? this.icResults.length : 0;
        const barW = (x1 - x0) / Math.max(1, n || 20);
        const maxVal = this.IC_EN * 1.3;

        for (const item of [['随机', this.IC_RND, '#f43f5e'], ['英语', this.IC_EN, '#10b981']]) {
            const label = item[0], val = item[1], color = item[2];
            const y = y1 - (val / maxVal) * (y1 - y0);
            ctx.strokeStyle = color;
            ctx.setLineDash([4, 3]);
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = color;
            ctx.font = '9px -apple-system, sans-serif';
            ctx.fillText(label, x0, y - 3);
        }

        if (n && this.icResults) {
            for (let i = 0; i < n; i++) {
                const r = this.icResults[i];
                const h = (r.ic / maxVal) * (y1 - y0);
                const x = x0 + i * barW + 1;
                ctx.fillStyle = (bestM && r.m === bestM) ? 'rgba(244,63,94,0.85)' : 'rgba(37,99,235,0.7)';
                ctx.fillRect(x, y1 - h, barW - 2, h);
            }
            ctx.fillStyle = '#9ca3af';
            ctx.font = '9px -apple-system, sans-serif';
            ctx.textAlign = 'center';
            const step = Math.max(1, Math.ceil(n / 18));
            for (let i = 0; i < n; i += step) {
                ctx.fillText(String(this.icResults[i].m), x0 + i * barW + barW / 2, y1 + 9);
            }
            ctx.textAlign = 'start';
        } else {
            ctx.fillStyle = '#d1d5db';
            ctx.font = '12px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('点击「检测密钥长度」后，绘制各候选长度 m 的平均重合指数（IC）柱状图', W / 2, H / 2 + 4);
            ctx.textAlign = 'start';
        }
    }

    /* ---------- 绑定 ---------- */

    _bind() {
        document.getElementById('vigEncryptBtn').addEventListener('click', () => this._doEncrypt());
        document.getElementById('vigPlayBtn').addEventListener('click', () => this._play());
        document.getElementById('vigRestartBtn').addEventListener('click', () => this._restart());
        document.getElementById('vigAnalyzeBtn').addEventListener('click', () => this._analyze());
        document.getElementById('vigKeyLen').addEventListener('input', () => {
            const v = document.getElementById('vigKeyLen').value;
            document.getElementById('vigKeyLenDisplay').textContent = v;
            if (this.cipherText) this._applyRecover();
        });
        document.getElementById('vigShowAnswer').addEventListener('change', () => this._applyRecover());
    }
}