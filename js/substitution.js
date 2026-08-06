/* ============================================================
 * 模块五 · 单表替代密码（音乐凯撒 / 仿射）
 * 教育目标：理解单表替代、密钥空间、频率分析破解
 * ============================================================ */

class SubstitutionModule {
    constructor() {
        this.ctx = null;
        this._active = [];
        this._hlTimers = [];
        this._playing = false;
        this._paused = false;
        this._elapsed = 0;
        this._endTimer = null;
        this._noteDur = 0.42;
        this.cipherText = '';
        this.cipherLetters = [];
        this.plainLetters = [];
        this.noteSeq = [];
        this.cipherFreq = null;
        this.cipherFreqTotal = 0;
        this.cipherPct = [];
        this.guess = new Array(26).fill('');
        this.guessSel = {};
        this.keyEls = {};
        this.englishPct = [8.17, 1.49, 2.78, 4.25, 12.70, 2.23, 2.02, 6.09, 6.97, 0.15,
            0.77, 4.03, 2.41, 6.75, 7.51, 1.93, 0.10, 5.99, 6.33, 9.06,
            2.76, 0.98, 2.36, 0.15, 1.97, 0.07];
        this._buildNotes();
        this._buildStrip();
        this._buildGuessTable();
        this._bind();
        this._drawFreq();
    }

    _ensureCtx() {
        if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return this.ctx;
    }

    /* ---------- 字母 ↔ 音符映射（与音乐密码本一致：A–U→白键，V–Z→黑键） ---------- */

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

    /* ---------- 音符条带（26 个字母键，点击试听 / 播放时高亮） ---------- */

    _buildStrip() {
        const strip = document.getElementById('subStrip');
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
        const input = document.getElementById('subPlain').value;
        const method = document.getElementById('subMethod').value;
        const k = parseInt(document.getElementById('subK').value, 10);
        const a = parseInt(document.getElementById('subA').value, 10);
        const b = parseInt(document.getElementById('subB').value, 10);
        this._stopAll();

        const plainLetters = [];
        for (const ch of input) {
            const c = ch.toUpperCase().charCodeAt(0) - 65;
            if (c >= 0 && c < 26) plainLetters.push(c);
            else if (ch === ' ' || ch === '\n' || ch === '\t') plainLetters.push(-1);
        }
        this.plainLetters = plainLetters;

        const cipherLetters = [];
        const cipherChars = [];
        for (const c of plainLetters) {
            if (c < 0) { cipherLetters.push(-1); cipherChars.push(' '); continue; }
            let e;
            if (method === 'caesar') e = (c + k) % 26;
            else e = (a * c + b) % 26;
            cipherLetters.push(e);
            cipherChars.push(String.fromCharCode(65 + e));
        }
        this.cipherLetters = cipherLetters;
        this.cipherText = cipherChars.join('');

        const notes = [], parts = [];
        for (const c of cipherLetters) {
            if (c < 0) { notes.push(null); parts.push('\u00B7'); }
            else {
                const letter = String.fromCharCode(65 + c);
                const note = this.letterToNote[letter];
                notes.push(note);
                parts.push(letter + '\u2192' + note);
            }
        }
        this.noteSeq = notes;

        document.getElementById('subCipher').textContent = this.cipherText || '--';
        document.getElementById('subNotes').textContent = parts.join('  ') || '--';

        this._computeFreq();
        this._drawFreq();
        document.getElementById('subCrackResult').style.display = 'none';
        document.getElementById('subGuessWrap').style.display = 'none';
    }

    _computeFreq() {
        const counts = new Array(26).fill(0);
        let total = 0;
        for (const c of this.cipherLetters) if (c >= 0) { counts[c]++; total++; }
        this.cipherFreq = counts;
        this.cipherFreqTotal = total;
        this.cipherPct = counts.map(n => total ? n / total * 100 : 0);
    }

    _topLetters(n) {
        const arr = [];
        for (let i = 0; i < 26; i++) arr.push({ letter: i, pct: this.cipherPct[i] });
        arr.sort((x, y) => y.pct - x.pct);
        return arr.slice(0, n);
    }

    _drawFreq() {
        const canvas = document.getElementById('subFreqCanvas');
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

        if (this.cipherFreqTotal === 0) {
            ctx.fillStyle = '#d1d5db';
            ctx.font = '12px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('加密后在此绘制密文字母频率分布（蓝柱）与英语参考（灰柱）', W / 2, H / 2 + 4);
            ctx.textAlign = 'start';
            return;
        }

        const padT = 18, padB = 18, padL = 4, padR = 4;
        const x0 = padL, x1 = W - padR;
        const y0 = padT, y1 = H - padB;
        const barW = (x1 - x0) / 26;
        const maxVal = Math.max(12.7, ...this.cipherPct);

        ctx.fillStyle = '#e5e7eb';
        for (let i = 0; i < 26; i++) {
            const h = (this.englishPct[i] / maxVal) * (y1 - y0);
            ctx.fillRect(x0 + i * barW + 1, y1 - h, barW - 2, h);
        }

        ctx.fillStyle = 'rgba(37,99,235,0.72)';
        for (let i = 0; i < 26; i++) {
            const h = (this.cipherPct[i] / maxVal) * (y1 - y0);
            ctx.fillRect(x0 + i * barW + 1, y1 - h, barW - 2, h);
        }

        const top = this._topLetters(3);
        ctx.fillStyle = '#f43f5e';
        ctx.font = 'bold 10px -apple-system, sans-serif';
        ctx.textAlign = 'center';
        top.forEach((t, idx) => {
            const x = x0 + t.letter * barW + barW / 2;
            ctx.fillText('#' + (idx + 1), x, y1 + 12);
        });
        ctx.textAlign = 'start';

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

        const summary = document.getElementById('subFreqSummary');
        if (this.cipherFreqTotal > 0) {
            summary.textContent = '共 ' + this.cipherFreqTotal + ' 个密文字母，频率最高的前三：' +
                top.map(t => String.fromCharCode(65 + t.letter) + '（' + t.pct.toFixed(1) + '%）').join('、') +
                '。单表替代只是给字母「换名字」，频率分布的形状不会变 —— 这正是破译的突破口。';
        } else {
            summary.textContent = '先在上方输入明文并加密，再观察频率分布。';
        }
    }

    /* 画布在向导「实验」步首次可见时由 App 调用重绘（此前可能在隐藏面板中绘制导致尺寸为 0） */
    refreshFreq() {
        this._drawFreq();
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
        const btn = document.getElementById('subPlayBtn');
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
        for (const l in this.keyEls) if (this.keyEls[l]) this.keyEls[l].classList.remove('playing');
        this._playing = false;
        this._paused = false;
        this._elapsed = 0;
        if (this._endTimer) { clearTimeout(this._endTimer); this._endTimer = null; }
        this._updatePlayBtn();
    }

    /* ---------- 频率分析破解 ---------- */

    _aInv(a) {
        for (let i = 1; i < 26; i++) if ((a * i) % 26 === 1) return i;
        return -1;
    }

    _chiSquare(text) {
        const counts = new Array(26).fill(0);
        let total = 0;
        for (const ch of text) {
            const c = ch.toUpperCase().charCodeAt(0) - 65;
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

    _affineDec(text, ainv, b) {
        let out = '';
        for (const ch of text) {
            const c = ch.charCodeAt(0) - 65;
            if (c < 0 || c >= 26) { out += ch; continue; }
            const p = (ainv * (((c - b) % 26) + 26)) % 26;
            out += String.fromCharCode(65 + p);
        }
        return out;
    }

    _crack() {
        const text = this.cipherLetters.map(c => c >= 0 ? String.fromCharCode(65 + c) : '').join('');
        if (text.length < 3) {
            const el = document.getElementById('subCrackResult');
            el.innerHTML = '密文过短，无法进行频率分析（至少需要几个字母）。';
            el.className = 'stego-result-box error';
            el.style.display = 'block';
            return;
        }

        const COPRIME = [1, 3, 5, 7, 9, 11, 15, 17, 19, 21, 23, 25];
        const results = [];
        for (const a of COPRIME) {
            const ainv = this._aInv(a);
            for (let b = 0; b < 26; b++) {
                const dec = this._affineDec(text, ainv, b);
                results.push({ a, b, score: this._chiSquare(dec), dec });
            }
        }
        results.sort((x, y) => x.score - y.score);
        const best = results[0];
        const top3 = results.slice(0, 3);

        const map = new Array(26).fill('');
        let decIdx = 0;
        for (let i = 0; i < this.cipherLetters.length; i++) {
            const c = this.cipherLetters[i];
            if (c < 0) continue;
            if (!map[c]) map[c] = best.dec[decIdx];
            decIdx++;
        }
        this.guess = map;
        this._syncGuessSel();
        this._renderRecover();

        const methodLabel = best.a === 1 ? '凯撒密码（仿射 a=1 的特例）' : '仿射密码';
        const keyLabel = best.a === 1 ? '移位 k = ' + best.b : '密钥 a = ' + best.a + ', b = ' + best.b;
        const match = this._matchScore(best.dec, this.plainLetters);
        let html = '<strong>破解结果：</strong>疑似 <strong>' + methodLabel + '</strong>，' + keyLabel +
            '（卡方 ' + best.score.toFixed(1) + '）<br>';
        html += '恢复的明文：<span class="mono">' + best.dec + '</span><br>';
        html += '<span style="color:#9ca3af">与真实明文对比（本轮加密）：' +
            match.hit + '/' + match.total + ' 个字母一致</span><br>';
        html += '<span style="color:#9ca3af">候选密钥 Top 3：' +
            top3.map(r => (r.a === 1 ? 'k=' + r.b : 'a=' + r.a + ',b=' + r.b) + '（' + r.score.toFixed(1) + '）').join('　') +
            '　—— 卡方越小越接近英语</span>';

        const el = document.getElementById('subCrackResult');
        el.innerHTML = html;
        el.className = 'stego-result-box info';
        el.style.display = 'block';
        document.getElementById('subGuessWrap').style.display = 'block';
    }

    _matchScore(dec, plainLetters) {
        let hit = 0, total = 0, decIdx = 0;
        for (let i = 0; i < plainLetters.length; i++) {
            const p = plainLetters[i];
            if (p < 0) continue;
            if (decIdx < dec.length && dec.charCodeAt(decIdx) - 65 === p) hit++;
            total++;
            decIdx++;
        }
        return { hit, total };
    }

    /* ---------- 交互式猜测映射表 ---------- */

    _buildGuessTable() {
        const wrap = document.getElementById('subGuessGrid');
        for (let c = 0; c < 26; c++) {
            const letter = String.fromCharCode(65 + c);
            const item = document.createElement('div');
            item.className = 'sub-guess-item';
            const sel = document.createElement('select');
            const none = document.createElement('option');
            none.value = '';
            none.textContent = '?';
            sel.appendChild(none);
            for (let p = 0; p < 26; p++) {
                const op = document.createElement('option');
                op.value = String.fromCharCode(65 + p);
                op.textContent = String.fromCharCode(65 + p);
                sel.appendChild(op);
            }
            sel.addEventListener('change', () => {
                this.guess[c] = sel.value;
                this._renderRecover();
            });
            item.innerHTML = '<span class="sub-guess-c">' + letter + '</span>' +
                '<span class="sub-guess-arrow">&#8594;</span>';
            item.appendChild(sel);
            wrap.appendChild(item);
            this.guessSel[c] = sel;
        }
    }

    _syncGuessSel() {
        for (let c = 0; c < 26; c++) {
            if (this.guessSel[c]) this.guessSel[c].value = this.guess[c] || '';
        }
    }

    _letterMapCorrectness() {
        const actual = new Array(26).fill(null);
        for (let i = 0; i < this.cipherLetters.length; i++) {
            const c = this.cipherLetters[i];
            if (c < 0) continue;
            if (actual[c] === null) actual[c] = this.plainLetters[i];
        }
        let correct = 0, total = 0;
        for (let c = 0; c < 26; c++) {
            if (actual[c] !== null) {
                total++;
                if (this.guess[c] === String.fromCharCode(65 + actual[c])) correct++;
            }
        }
        return { correct, total };
    }

    _renderRecover() {
        let out = '';
        for (const c of this.cipherLetters) {
            if (c < 0) out += ' ';
            else out += this.guess[c] || '\u00B7';
        }
        document.getElementById('subRecoverText').textContent = out || '--';

        const lettersOnly = out.replace(/[^A-Z]/g, '');
        const chi = this._chiSquare(lettersOnly);
        const mc = this._letterMapCorrectness();
        const show = document.getElementById('subShowAnswer').checked;
        let html = '已指定 <strong>' + this.guess.filter(g => g !== '').length + '</strong>/26 个字母映射 · ' +
            '恢复文本卡方 <strong>' + (chi === Infinity ? '--' : chi.toFixed(1)) + '</strong>' +
            (show ? ' · 正确映射 <strong>' + mc.correct + '/' + mc.total + '</strong>' : '');
        document.getElementById('subRecoverScore').innerHTML = html;
    }

    /* ---------- 绑定 ---------- */

    _toggleKeys() {
        const m = document.getElementById('subMethod').value;
        document.getElementById('subKeyCaesar').style.display = m === 'caesar' ? 'block' : 'none';
        document.getElementById('subKeyAffine').style.display = m === 'affine' ? 'block' : 'none';
    }

    _bind() {
        document.getElementById('subMethod').addEventListener('change', () => this._toggleKeys());
        document.getElementById('subK').addEventListener('input', () => {
            document.getElementById('subKDisplay').textContent = document.getElementById('subK').value;
        });
        document.getElementById('subB').addEventListener('input', () => {
            document.getElementById('subBDisplay').textContent = document.getElementById('subB').value;
        });
        document.getElementById('subEncryptBtn').addEventListener('click', () => this._doEncrypt());
        document.getElementById('subPlayBtn').addEventListener('click', () => this._play());
        document.getElementById('subRestartBtn').addEventListener('click', () => this._restart());
        document.getElementById('subCrackBtn').addEventListener('click', () => this._crack());
        document.getElementById('subShowAnswer').addEventListener('change', () => this._renderRecover());
        this._toggleKeys();
    }
}
