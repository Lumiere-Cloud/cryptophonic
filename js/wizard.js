class StepWizard {
    constructor(root, options) {
        this.root = root;
        this.options = options || {};
        this.stepBtns = Array.from(root.querySelectorAll('.wizard-step'));
        this.panels = Array.from(root.querySelectorAll('.wizard-panel'));
        this.prevBtn = root.querySelector('.wizard-prev');
        this.nextBtn = root.querySelector('.wizard-next');
        this.countEl = root.querySelector('.wizard-count');
        this.current = 0;
        this._bind();
        this.go(0);
    }

    _bind() {
        this.stepBtns.forEach((btn, i) => {
            btn.addEventListener('click', () => this.go(i));
        });
        this.prevBtn.addEventListener('click', () => this.go(this.current - 1));
        this.nextBtn.addEventListener('click', () => {
            if (this.current < this.panels.length - 1) {
                this.go(this.current + 1);
            } else if (this.options.onFinish) {
                this.options.onFinish(this);
            }
        });
    }

    go(i) {
        if (i < 0 || i >= this.panels.length) return;
        this.current = i;

        this.panels.forEach((p, idx) => p.classList.toggle('active', idx === i));
        this.stepBtns.forEach((btn, idx) => {
            btn.classList.toggle('active', idx === i);
            btn.classList.toggle('done', idx < i);
        });

        this.prevBtn.disabled = i === 0;
        this.prevBtn.style.opacity = i === 0 ? '0.4' : '1';
        this.prevBtn.style.cursor = i === 0 ? 'not-allowed' : 'pointer';

        const last = i === this.panels.length - 1;
        this.nextBtn.innerHTML = last ? '\u2714 标记完成' : '\u2192 下一步';
        this.nextBtn.classList.toggle('primary', !last);

        if (this.countEl) {
            this.countEl.innerHTML = '步骤 <strong>' + (i + 1) + '</strong> / ' + this.panels.length;
        }

        if (this.options.onChange) this.options.onChange(i, this);
    }

    next() { this.go(this.current + 1); }
    prev() { this.go(this.current - 1); }
    jumpToLast() { this.go(this.panels.length - 1); }
}
