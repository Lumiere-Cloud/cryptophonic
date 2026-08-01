class CodebookModule {
    constructor() {
        this.ctx = null;
        this.keyEls = {};
        this.letterEls = {};
        this._active = [];
        this.currentSeq = [];
        this._buildMapping();
        this._buildScales();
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
        const SOLFEGE = ['do', '升do', 're', '升re', 'mi', 'fa', '升fa', 'sol', '升sol', 'la', '升la', 'si'];
        this.whiteKeys = [];
        this.blackKeys = [];
        this.allNotes = [];
        this.noteFreq = {};
        this.noteSolfege = {};
        for (const octave of [4, 5, 6]) {
            for (let semi = 0; semi < 12; semi++) {
                const note = names[semi] + octave;
                const midi = 60 + (octave - 4) * 12 + semi;
                const freq = 440 * Math.pow(2, (midi - 69) / 12);
                const obj = { note, octave, semi, midi, freq, solfege: SOLFEGE[semi] };
                this.allNotes.push(obj);
                this.noteFreq[note] = freq;
                this.noteSolfege[note] = SOLFEGE[semi];
                if (WHITE_SEMI.indexOf(semi) >= 0) this.whiteKeys.push(obj);
                else this.blackKeys.push(obj);
            }
        }
        this.blackSet = {};
        this.blackKeys.forEach(k => { this.blackSet[k.note] = true; });
        this.letterToNote = {};
        this.noteToLetter = {};
        for (let i = 0; i < 21; i++) {
            const letter = String.fromCharCode(65 + i);
            this.letterToNote[letter] = this.whiteKeys[i].note;
            this.noteToLetter[this.whiteKeys[i].note] = letter;
        }
        for (let i = 0; i < 5; i++) {
            const letter = String.fromCharCode(86 + i);
            this.letterToNote[letter] = this.blackKeys[i].note;
            this.noteToLetter[this.blackKeys[i].note] = letter;
        }
    }

    _buildScales() {
        this.scales = {
            major: ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'],
            minor: ['A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G5', 'A5'],
            pentatonic: ['C4', 'D4', 'E4', 'G4', 'A4', 'C5'],
            chromatic: ['C4', 'C#4', 'D4', 'D#4', 'E4', 'F4', 'F#4', 'G4', 'G#4', 'A4', 'A#4', 'B4', 'C5']
        };
        const song = [
            ['A', 'C4'], ['B', 'C4'], ['C', 'G4'], ['D', 'G4'], ['E', 'A4'], ['F', 'A4'], ['G', 'G4'],
            ['H', 'F4'], ['I', 'F4'], ['J', 'E4'], ['K', 'E4'], ['L', 'D4'], ['M', 'D4'], ['N', 'C4'],
            ['O', 'G4'], ['P', 'G4'], ['Q', 'F4'], ['R', 'F4'], ['S', 'E4'], ['T', 'E4'], ['U', 'D4'],
            ['V', 'D4'], ['W', 'D4'], ['X', 'C4'], ['Y', 'C4'], ['Z', 'C4']
        ];
        this.alphabetSongNotes = song.map(p => p[1]);
        const lines = [];
        let cur = [];
        song.forEach((p, i) => {
            cur.push(p[0] + '\u2192' + p[1]);
            if ((i + 1) % 7 === 0 || i === song.length - 1) { lines.push(cur.join(' ')); cur = []; }
        });
        this.alphabetSongText = lines.join('\n');
    }

    _renderScaleDisplay() {
        const key = document.getElementById('cbScaleSelect').value;
        document.getElementById('cbScaleDisplay').textContent = this.scales[key].join('  ');
    }

    _renderSongDisplay() {
        document.getElementById('cbSongDisplay').textContent = this.alphabetSongText;
    }

    _applyDisplayOptions() {
        const piano = document.getElementById('piano');
        piano.classList.toggle('hide-note', !document.getElementById('optNote').checked);
        piano.classList.toggle('hide-solfege', !document.getElementById('optSolfege').checked);
        piano.classList.toggle('hide-letter', !document.getElementById('optLetter').checked);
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
            el.innerHTML =
                '<span class="key-note">' + k.note + '</span>' +
                '<span class="key-solfege">' + k.solfege + '</span>' +
                (letter ? '<span class="key-letter">' + letter + '</span>' : '');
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
            el.innerHTML =
                '<span class="key-note">' + k.note + '</span>' +
                '<span class="key-solfege">' + k.solfege + '</span>' +
                (letter ? '<span class="key-letter">' + letter + '</span>' : '');
            el.title = k.note + ' · ' + k.solfege + (letter ? ' → ' + letter : '');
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
        this.letterEls = {};
        for (let i = 0; i < 26; i++) {
            const letter = String.fromCharCode(65 + i);
            const note = this.letterToNote[letter];
            const item = document.createElement('div');
            item.className = 'cb-item' + (this.blackSet[note] ? ' sharp' : '');
            item.innerHTML = '<span class="cb-letter">' + letter + '</span>' +
                '<span class="cb-arrow">&#8594;</span>' +
                '<span class="cb-note">' + note + '</span>' +
                '<span class="cb-solfege">' + this.noteSolfege[note] + '</span>';
            item.title = note + ' · ' + this.noteSolfege[note];
            item.addEventListener('click', () => this._playNote(note));
            el.appendChild(item);
            this.letterEls[letter] = item;
        }
    }

    _bind() {
        document.getElementById('codebookConvertBtn').addEventListener('click', () => this._convert());
        document.getElementById('codebookPlayBtn').addEventListener('click', () => this._playSequence());
        document.getElementById('cbScaleBtn').addEventListener('click', () => this._playScale());
        document.getElementById('cbSongBtn').addEventListener('click', () => this._playAlphabetSong());
        document.getElementById('cbScaleSelect').addEventListener('change', () => this._renderScaleDisplay());
        ['optNote', 'optSolfege', 'optLetter'].forEach(id => {
            document.getElementById(id).addEventListener('change', () => this._applyDisplayOptions());
        });
        this._renderScaleDisplay();
        this._renderSongDisplay();
        this._applyDisplayOptions();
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
        this._playNotes(this.currentSeq);
    }

    _playNotes(notes, dur) {
        if (!notes || !notes.length) return;
        this._stopAll();
        const ctx = this._ensureCtx();
        const d = dur || 0.42;
        let t = ctx.currentTime + 0.05;
        for (const note of notes) {
            if (note) this._scheduleNote(note, t, d);
            t += d;
        }
    }

    _playScale() {
        const key = document.getElementById('cbScaleSelect').value;
        this._playNotes(this.scales[key], 0.35);
    }

    _playAlphabetSong() {
        this._playNotes(this.alphabetSongNotes, 0.32);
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
        this._highlight(noteName, delayMs, duration * 1000);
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
        this._highlight(noteName, 0, 400);
    }

    _highlight(noteName, delayMs, durationMs) {
        const el = this.keyEls[noteName];
        const letter = this.noteToLetter[noteName];
        const letterEl = letter ? this.letterEls[letter] : null;
        const add = () => {
            if (el) el.classList.add('playing');
            if (letterEl) letterEl.classList.add('active');
        };
        const remove = () => {
            if (el) el.classList.remove('playing');
            if (letterEl) letterEl.classList.remove('active');
        };
        if (delayMs > 0) {
            setTimeout(add, delayMs);
            setTimeout(remove, delayMs + durationMs);
        } else {
            add();
            setTimeout(remove, durationMs);
        }
    }

    _stopAll() {
        this._active.forEach(o => { try { o.stop(); } catch(e) {} });
        this._active = [];
        Object.keys(this.keyEls).forEach(n => this.keyEls[n].classList.remove('playing'));
        Object.keys(this.letterEls || {}).forEach(l => this.letterEls[l].classList.remove('active'));
    }
}
