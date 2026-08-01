class CodebookModule {
    constructor() {
        this.ctx = null;
        this.keyEls = {};
        this._active = [];
        this.currentSeq = [];
        this._buildMapping();
        this._buildPiano();
        this._buildTable();
        this._bind();
    }

    _ensureCtx() {
        if (!this.ctx) {
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return this.ctx;
    }

    _buildMapping() {
        const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
        const WHITE_SEMI = [0, 2, 4, 5, 7, 9, 11];
        this.whiteKeys = [];
        this.blackKeys = [];
        this.allNotes = [];
        this.noteFreq = {};
        for (const octave of [4, 5, 6]) {
            for (let semi = 0; semi < 12; semi++) {
                const note = names[semi] + octave;
                const midi = 60 + (octave - 4) * 12 + semi;
                const freq = 440 * Math.pow(2, (midi - 69) / 12);
                const obj = { note, octave, semi, midi, freq };
                this.allNotes.push(obj);
                this.noteFreq[note] = freq;
                if (WHITE_SEMI.indexOf(semi) >= 0) this.whiteKeys.push(obj);
                else this.blackKeys.push(obj);
            }
        }
        this.letterToNote = {};
        this.noteToLetter = {};
        for (let i = 0; i < 26; i++) {
            const letter = String.fromCharCode(65 + i);
            this.letterToNote[letter] = this.allNotes[i].note;
            this.noteToLetter[this.allNotes[i].note] = letter;
        }
    }

    _buildPiano() {
        const container = document.getElementById('piano');
        const whitesEl = document.createElement('div');
        whitesEl.className = 'piano-whites';
        const blacksEl = document.createElement('div');
        blacksEl.className = 'piano-blacks';

        const WHITE_SEMI = [0, 2, 4, 5, 7, 9, 11];
        const whitePer = 100 / 21;
        const blackWidth = whitePer * 0.62;

        this.whiteKeys.forEach(k => {
            const el = document.createElement('button');
            el.className = 'piano-key white';
            const letter = this.noteToLetter[k.note];
            el.innerHTML = letter
                ? k.note + '<span class="key-letter">' + letter + '</span>'
                : k.note;
            el.dataset.note = k.note;
            el.addEventListener('click', () => this._playNote(k.note));
            whitesEl.appendChild(el);
            this.keyEls[k.note] = el;
        });

        this.blackKeys.forEach(k => {
            const semiBefore = k.semi - 1;
            const whiteInOct = WHITE_SEMI.indexOf(semiBefore);
            const afterIdx = (k.octave - 4) * 7 + whiteInOct;
            const el = document.createElement('button');
            el.className = 'piano-key black';
            const letter = this.noteToLetter[k.note];
            el.textContent = letter || '';
            el.title = k.note + (letter ? ' → ' + letter : '');
            el.style.left = ((afterIdx + 1) * whitePer - blackWidth / 2) + '%';
            el.style.width = blackWidth + '%';
            el.dataset.note = k.note;
            el.addEventListener('click', () => this._playNote(k.note));
            blacksEl.appendChild(el);
            this.keyEls[k.note] = el;
        });

        container.appendChild(whitesEl);
        container.appendChild(blacksEl);
    }

    _buildTable() {
        const el = document.getElementById('codebookTable');
        for (let i = 0; i < 26; i++) {
            const letter = String.fromCharCode(65 + i);
            const item = document.createElement('div');
            item.className = 'cb-item';
            item.innerHTML = '<span class="cb-letter">' + letter + '</span>' +
                '<span style="color:#d1d5db">&#8594;</span>' +
                '<span class="cb-note">' + this.letterToNote[letter] + '</span>';
            el.appendChild(item);
        }
    }

    _bind() {
        document.getElementById('codebookConvertBtn').addEventListener('click', () => this._convert());
        document.getElementById('codebookPlayBtn').addEventListener('click', () => this._playSequence());
    }

    _convert() {
        const input = document.getElementById('codebookInput').value.toUpperCase();
        this.currentSeq = [];
        const parts = [];
        for (const ch of input) {
            if (ch >= 'A' && ch <= 'Z') {
                const note = this.letterToNote[ch];
                this.currentSeq.push(note);
                parts.push(ch + '\u2192' + note);
            } else if (ch === ' ' || ch === '\n' || ch === '\t') {
                this.currentSeq.push(null);
                parts.push('\u00B7');
            }
        }
        document.getElementById('codebookSequence').textContent = parts.join('  ') || '--';
    }

    _playSequence() {
        const seq = this.currentSeq;
        if (!seq || !seq.length) return;
        this._stopAll();
        const ctx = this._ensureCtx();
        const dur = 0.42;
        let t = ctx.currentTime + 0.05;
        for (const note of seq) {
            if (note) this._scheduleNote(note, t, dur);
            t += dur;
        }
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

        const el = this.keyEls[noteName];
        if (el) {
            const delayMs = Math.max(0, (startTime - ctx.currentTime) * 1000);
            setTimeout(() => el.classList.add('playing'), delayMs);
            setTimeout(() => el.classList.remove('playing'), delayMs + duration * 1000);
        }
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
        const el = this.keyEls[noteName];
        if (el) {
            el.classList.add('playing');
            setTimeout(() => el.classList.remove('playing'), 400);
        }
    }

    _stopAll() {
        this._active.forEach(o => { try { o.stop(); } catch(e) {} });
        this._active = [];
        Object.keys(this.keyEls).forEach(n => this.keyEls[n].classList.remove('playing'));
    }
}
