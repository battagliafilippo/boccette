/* Caricare insieme a rotella.css. Il renderer disegna solo le cifre, con currentColor. */
(() => {
  "use strict";
  let renderer = null;
  let nextId = 0;
  const active = new Set();

  function integer(text) {
    return /^-?\d+$/.test(text) && Number.isSafeInteger(Number(text)) ? Number(text) : NaN;
  }

  class TeleRotella extends HTMLElement {
    static observedAttributes = ["min", "max", "value", "aria-label"];

    static set renderNumber(fn) {
      if (fn !== null && typeof fn !== "function") throw new TypeError("Renderer non valido");
      renderer = fn;
      for (const wheel of active) wheel._paint(true);
    }

    static get renderNumber() { return renderer; }

    get value() {
      const n = integer(this._field?.value ?? this.getAttribute("value") ?? this.getAttribute("min") ?? "1");
      return n >= this._min && n <= this._max ? n : NaN;
    }
    set value(n) {
      if (!this._field) this.setAttribute("value", String(n));
      else this._reset(String(n));
    }
    get _min() { return integer(this.getAttribute("min") ?? "1"); }
    get _max() { return integer(this.getAttribute("max") ?? "150"); }
    checkValidity() { return Number.isFinite(this.value); }
    focus(options) { this._field?.focus(options); }

    connectedCallback() {
      active.add(this);
      if (!this._field) this._build();
      this._resize.observe(this._list);
      this._configure();
    }

    disconnectedCallback() {
      active.delete(this);
      this._resize.disconnect();
      clearTimeout(this._settle);
      this._settle = null;
    }

    attributeChangedCallback(name, before, after) {
      if (!this._field || before === after) return;
      if (name === "value") this._reset(after ?? String(this._min));
      else if (name === "aria-label") this._label();
      else this._configure();
    }

    _build() {
      this.innerHTML = `
        <div class="tr-list" aria-hidden="true" tabindex="-1"></div>
        <input class="tr-field" type="text" inputmode="numeric" role="spinbutton"
               enterkeyhint="done" autocomplete="off" spellcheck="false">
        <span class="tr-error" role="status"></span>`;
      const list = this._list = this.querySelector(".tr-list");
      const field = this._field = this.querySelector(".tr-field");
      this._error = this.querySelector(".tr-error");
      this._error.id = "tele-rotella-errore-" + ++nextId;
      field.setAttribute("aria-describedby", this._error.id);
      field.value = this.getAttribute("value") ?? String(this._min);
      field.addEventListener("focus", () => {
        this._original = field.value;
        field.select();
      });
      field.addEventListener("input", e => {
        e.stopPropagation();
        clearTimeout(this._settle);
        this._settle = null;
        this._sync();
        this._emit("input");
      });
      field.addEventListener("change", e => e.stopPropagation());
      field.addEventListener("blur", () => this._commit());
      field.addEventListener("keydown", e => this._key(e));
      list.addEventListener("mousedown", e => e.preventDefault());
      list.addEventListener("click", e => {
        const y = e.clientY - list.getBoundingClientRect().top;
        if (Math.floor(5 * y / list.getBoundingClientRect().height) !== 2) return;
        field.focus({ preventScroll: true });
        field.select();
      });
      list.addEventListener("scroll", () => this._scroll());
      list.addEventListener("scrollend", () => { if (this._settle) this._commit(); });
      this._resize = new ResizeObserver(() => this._align());
    }

    _label() {
      this._field.setAttribute("aria-label", this.getAttribute("aria-label") || "Valore");
    }

    _configure() {
      this._label();
      this._field.setAttribute("aria-valuemin", this._min);
      this._field.setAttribute("aria-valuemax", this._max);
      this._list.replaceChildren();
      this._visible = [];
      for (let i = this._min; i <= this._max; i++) {
        const row = document.createElement("div");
        row.className = "tr-row";
        this._list.append(row);
      }
      this._index = 0;
      this._reset(this._field.value);
    }

    _reset(text) {
      clearTimeout(this._settle);
      this._settle = null;
      this._field.value = this._original = this._committed = text;
      this._sync();
    }

    _height() { return this._list.clientHeight ? parseFloat(getComputedStyle(this._list).height) / 5 : 0; }
    _align() { this._list.scrollTop = this._index * this._height(); }

    _sync() {
      if (this.checkValidity()) this._index = this.value - this._min;
      if (this._height()) this._align();
      else requestAnimationFrame(() => this._align());
      this._paint();
    }

    _paint(force = false) {
      const valid = this.checkValidity();
      const raw = this._field.value;
      const message = valid ? "" : `Inserisci un numero intero da ${this._min} a ${this._max}.`;
      this._field.setCustomValidity(message);
      this._field.setAttribute("aria-invalid", !valid);
      this.toggleAttribute("data-invalid", !valid);
      if (valid) this._field.setAttribute("aria-valuenow", this.value);
      else this._field.removeAttribute("aria-valuenow");
      if (this._error.textContent !== message) this._error.textContent = message;

      // Una riga di riserva per lato durante lo scorrimento inerziale.
      const rows = this._list.children;
      const visible = [];
      for (let i = Math.max(0, this._index - 3); i <= Math.min(rows.length - 1, this._index + 3); i++) {
        const row = rows[i];
        visible.push(row);
        const distance = Math.abs(i - this._index);
        const text = distance ? String(i + this._min) : raw;
        row.dataset.distance = distance;
        if (force || row.dataset.text !== text) {
          row.replaceChildren();
          row.dataset.text = text;
          if (renderer && /^-?\d+$/.test(text)) renderer(row, text);
        }
      }
      for (const row of this._visible) {
        if (visible.includes(row)) continue;
        row.replaceChildren();
        delete row.dataset.text;
        delete row.dataset.distance;
      }
      this._visible = visible;
    }

    _emit(type) { this.dispatchEvent(new Event(type, { bubbles: true })); }
    _commit() {
      clearTimeout(this._settle);
      this._settle = null;
      if (this._field.value === this._committed) return;
      this._committed = this._field.value;
      this._emit("change");
    }

    _scroll() {
      const height = this._height();
      if (!height) return;
      const index = Math.max(0, Math.min(this._list.children.length - 1, Math.round(this._list.scrollTop / height)));
      if (index === this._index) return;
      this._index = index;
      this._field.value = String(index + this._min);
      this._paint();
      this._emit("input");
      clearTimeout(this._settle);
      this._settle = "onscrollend" in this._list ? -1 : setTimeout(() => this._commit(), 220);
    }

    _key(e) {
      if (e.key === "Escape" || e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Escape" && this._field.value !== this._original) {
          this._field.value = this._original;
          this._sync();
          this._emit("input");
        }
        if (e.key === "Escape" || this.checkValidity()) this._field.blur();
        else this._commit();
        return;
      }
      const n = this._index + this._min;
      const target = { ArrowUp: n + 1, ArrowDown: n - 1, Home: this._min, End: this._max }[e.key];
      if (typeof target !== "number") return;
      e.preventDefault();
      if (target < this._min || target > this._max || target === this.value) return;
      this._field.value = String(target);
      this._sync();
      this._field.select();
      this._emit("input");
      this._commit();
    }
  }

  window.TeleRotella = TeleRotella;
  customElements.define("tele-rotella", TeleRotella);
})();
