import {html, css, isServer, nothing} from 'lit';
import {customElement} from 'lit/decorators.js';
import {AIUXElement} from '@servicenow/aiux/aiux-components-core';
import {i18n} from '@servicenow/aiux/aiux-services';

// Kensei: a samurai duel arena. The Three.js engine is loaded only in the browser
// (dynamic import in firstUpdated), so server-side rendering never touches WebGL.

const TOAST_TIME = 1300;

@customElement('x-snc-kensei-kensei-samurai-game-home-page')
export default class HomePage extends AIUXElement {
  static properties = {
    _snap: {state: true},
    _status: {state: true},
    _toast: {state: true},
    _banner: {state: true},
    _result: {state: true},
    _fullscreen: {state: true}
  };

  static styles = css`
    :host {
      display: block;
    }
  `;

  constructor() {
    super();
    this._snap = null;
    this._status = 'loading';
    this._toast = null;
    this._banner = null;
    this._result = null;
    this._fullscreen = false;
    this._game = null;
    this._toastTimer = 0;
    this._bannerTimer = 0;
    this._onFullscreen = null;
  }

  async firstUpdated() {
    this._onFullscreen = () => {
      this._fullscreen = !!document.fullscreenElement;
    };
    document.addEventListener('fullscreenchange', this._onFullscreen);
    const stage = this.renderRoot.querySelector('#stage');
    try {
      const probe = document.createElement('canvas');
      if (!probe.getContext('webgl2') && !probe.getContext('webgl')) throw new Error('no-webgl');
      const {createGame} = await import('../../game/game.js');
      if (!this.isConnected) return;
      this._game = createGame(stage, {
        onSnapshot: s => {
          this._snap = s;
        },
        onEvent: e => this._handleEvent(e)
      });
      this._status = 'ready';
    } catch (err) {
      this._status = err?.message === 'no-webgl' ? 'nowebgl' : 'error';
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    if (!isServer && this._onFullscreen) {
      document.removeEventListener('fullscreenchange', this._onFullscreen);
      clearTimeout(this._toastTimer);
      clearTimeout(this._bannerTimer);
    }
    this._game?.dispose();
    this._game = null;
  }

  _messages() {
    return {
      perfectParry: {text: i18n.getMessage('Perfect parry'), tone: 'aiux-badge-info'},
      blocked: {text: i18n.getMessage('Blocked'), tone: 'aiux-badge-ghost'},
      guardBreak: {text: i18n.getMessage('Guard broken'), tone: 'aiux-badge-error'},
      postureBroken: {text: i18n.getMessage('Posture broken: strike now'), tone: 'aiux-badge-warning'},
      danger: {text: i18n.getMessage('Unblockable: dodge'), tone: 'aiux-badge-error'},
      dodged: {text: i18n.getMessage('Dodged'), tone: 'aiux-badge-ghost'},
      enemyParried: {text: i18n.getMessage('Your strike was parried'), tone: 'aiux-badge-warning'},
      finisher: {text: i18n.getMessage('Finishing blow'), tone: 'aiux-badge-success'},
      bossPhase2: {text: i18n.getMessage('The ronin grows desperate'), tone: 'aiux-badge-error'}
    };
  }

  _handleEvent(e) {
    if (e.type === 'waveStart') {
      this._showBanner(
        e.boss
          ? i18n.getMessage('Final duel: Kagero, the White Ronin')
          : i18n.getMessage('Wave {0} of {1}', [String(e.wave), String(e.total)])
      );
      return;
    }
    if (e.type === 'waveClear') {
      this._showBanner(i18n.getMessage('Wave cleared. Breathe. +{0} health', [String(e.heal)]));
      return;
    }
    if (e.type === 'victory' || e.type === 'defeat') {
      this._result = {type: e.type, stats: e.stats};
      return;
    }
    if (e.type === 'start') {
      this._result = null;
      return;
    }
    const m = this._messages()[e.type];
    if (!m) return;
    this._toast = {...m, id: Date.now()};
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this._toast = null;
    }, TOAST_TIME);
  }

  _showBanner(text) {
    this._banner = text;
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => {
      this._banner = null;
    }, 2600);
  }

  _start() {
    this._game?.start();
  }

  _resume() {
    this._game?.resume();
  }

  _toggleFullscreen() {
    const shell = this.renderRoot.querySelector('#shell');
    if (document.fullscreenElement) document.exitFullscreen();
    else shell?.requestFullscreen?.();
  }

  _bar(label, value, max, tone) {
    return html`
      <div class="flex flex-col gap-1">
        <span class="text-xs font-semibold uppercase tracking-wide text-base-content">${label}</span>
        <progress class="aiux-progress ${tone} h-3 w-64 max-w-full" value=${value} max=${max} aria-label=${label}></progress>
      </div>
    `;
  }

  _renderHud() {
    const s = this._snap;
    if (!s || !['playing', 'intro', 'paused'].includes(s.phase)) return nothing;
    const foe = s.boss || s.target;
    const foeName = s.boss
      ? i18n.getMessage('Kagero, the White Ronin')
      : s.target?.kind === 'spearman'
        ? i18n.getMessage('Spearman')
        : i18n.getMessage('Swordsman');
    return html`
      <div class="pointer-events-none absolute inset-0 flex flex-col justify-between p-4">
        <div class="flex items-start justify-between gap-4">
          <div class="flex flex-col gap-2 aiux-rounded-box bg-base-300 opacity-90 p-3">
            ${this._bar(i18n.getMessage('Health'), s.hp, s.hpMax, 'aiux-progress-error')}
            ${this._bar(i18n.getMessage('Posture'), s.posture, s.postureMax, 'aiux-progress-warning')}
          </div>
          <div class="aiux-rounded-box bg-base-300 opacity-90 px-4 py-2 text-center text-base-content">
            <p class="text-sm font-semibold">${i18n.getMessage('Wave {0} of {1}', [String(s.wave), String(s.totalWaves)])}</p>
            <p class="text-xs">${i18n.getMessage('{0} enemies remaining', [String(s.enemiesLeft)])}</p>
          </div>
        </div>

        <div class="flex flex-col items-center gap-2" aria-live="polite">
          ${s.finisherReady
            ? html`<span class="aiux-badge aiux-badge-warning aiux-badge-lg">${i18n.getMessage('Left click: finishing blow')}</span>`
            : s.riposte
              ? html`<span class="aiux-badge aiux-badge-info aiux-badge-lg">${i18n.getMessage('Riposte: left click now')}</span>`
              : nothing}
          ${this._toast ? html`<span class="aiux-badge ${this._toast.tone} aiux-badge-lg">${this._toast.text}</span>` : nothing}
        </div>

        <div class="flex items-end justify-between gap-4">
          <p class="hidden aiux-rounded-box bg-base-300 opacity-90 px-3 py-2 text-xs text-base-content lg:block">
            ${i18n.getMessage('Right click or F: guard and parry. Space: dodge. E: heavy. R: lock on. Esc: pause.')}
          </p>
          ${foe
            ? html`<div class="flex flex-col gap-2 aiux-rounded-box bg-base-300 opacity-90 p-3">
                <span class="text-sm font-semibold text-base-content">${foeName}</span>
                ${this._bar(i18n.getMessage('Enemy health'), foe.hp, foe.hpMax, 'aiux-progress-error')}
                ${this._bar(i18n.getMessage('Enemy posture'), foe.posture, foe.postureMax, 'aiux-progress-warning')}
              </div>`
            : html`<span></span>`}
        </div>
      </div>
    `;
  }

  _renderControls() {
    const rows = [
      [i18n.getMessage('Mouse'), i18n.getMessage('Look around')],
      [i18n.getMessage('W A S D'), i18n.getMessage('Move (Shift to run)')],
      [i18n.getMessage('Left click'), i18n.getMessage('Light attack, up to three in a row')],
      [i18n.getMessage('E'), i18n.getMessage('Heavy attack, breaks guards')],
      [i18n.getMessage('Right click or F'), i18n.getMessage('Guard. Press just before a hit lands to parry')],
      [i18n.getMessage('Space'), i18n.getMessage('Dodge. The only answer to a red glint')],
      [i18n.getMessage('R or middle click'), i18n.getMessage('Lock on to an enemy')],
      [i18n.getMessage('M'), i18n.getMessage('Mute sound')]
    ];
    return html`
      <table class="aiux-table aiux-table-sm">
        <caption class="sr-only">${i18n.getMessage('Controls')}</caption>
        <tbody>
          ${rows.map(([k, v]) => html`<tr><th scope="row" class="font-mono">${k}</th><td>${v}</td></tr>`)}
        </tbody>
      </table>
    `;
  }

  _renderOverlay() {
    const s = this._snap;
    if (this._status === 'loading') {
      return this._panel(html`<p class="text-lg">${i18n.getMessage('Preparing the arena...')}</p>`);
    }
    if (this._status === 'nowebgl') {
      return this._panel(html`<p>${i18n.getMessage('This browser cannot run WebGL, which Kensei needs. Try a current desktop browser with hardware acceleration on.')}</p>`);
    }
    if (this._status === 'error') {
      return this._panel(html`<p>${i18n.getMessage('The game failed to load. Reload the page to try again.')}</p>`);
    }
    if (this._result) {
      const st = this._result.stats;
      const won = this._result.type === 'victory';
      return this._panel(html`
        <h2 class="text-3xl font-bold">${won ? i18n.getMessage('Victory') : i18n.getMessage('You have fallen')}</h2>
        <p>${won ? i18n.getMessage('The White Ronin is defeated. The field is quiet again.') : i18n.getMessage('Read the glint, then press guard just before the blade lands.')}</p>
        <dl class="grid grid-cols-2 gap-x-6 gap-y-1 text-left">
          <dt>${i18n.getMessage('Perfect parries')}</dt><dd class="font-mono">${st.perfectParries}</dd>
          <dt>${i18n.getMessage('Blocks')}</dt><dd class="font-mono">${st.blocks}</dd>
          <dt>${i18n.getMessage('Dodged attacks')}</dt><dd class="font-mono">${st.dodges}</dd>
          <dt>${i18n.getMessage('Hits taken')}</dt><dd class="font-mono">${st.hitsTaken}</dd>
          <dt>${i18n.getMessage('Enemies defeated')}</dt><dd class="font-mono">${st.kills}</dd>
          <dt>${i18n.getMessage('Time')}</dt><dd class="font-mono">${i18n.getMessage('{0} s', [String(Math.round(st.time))])}</dd>
        </dl>
        <button class="aiux-btn aiux-btn-primary pointer-events-auto" @click=${this._start}>${i18n.getMessage('Fight again')}</button>
      `);
    }
    if (!s || s.phase === 'title') {
      return this._panel(html`
        <p class="font-mono text-xs uppercase tracking-widest">${i18n.getMessage('A duel in the autumn grass')}</p>
        <h2 class="text-5xl font-bold tracking-wide">${i18n.getMessage('Kensei')}</h2>
        <p class="max-w-md">${i18n.getMessage('Survive three waves of swordsmen and spearmen, then face the White Ronin. A white glint means parry. A red glint means dodge.')}</p>
        ${this._renderControls()}
        <button class="aiux-btn aiux-btn-primary aiux-btn-lg pointer-events-auto" @click=${this._start}>${i18n.getMessage('Begin the duel')}</button>
      `);
    }
    if (s.phase === 'paused') {
      return this._panel(html`
        <h2 class="text-3xl font-bold">${i18n.getMessage('Paused')}</h2>
        ${this._renderControls()}
        <button class="aiux-btn aiux-btn-primary pointer-events-auto" @click=${this._resume}>${i18n.getMessage('Resume')}</button>
      `);
    }
    return nothing;
  }

  _panel(content) {
    return html`
      <div class="absolute inset-0 flex items-center justify-center p-4">
        <div class="aiux-card max-h-full max-w-xl overflow-auto bg-base-100 text-base-content opacity-95 shadow-xl">
          <div class="aiux-card-body items-center gap-4 text-center">${content}</div>
        </div>
      </div>
    `;
  }

  render() {
    return html`
      <div id="shell" class="relative h-[calc(100dvh-4rem)] min-h-[28rem] w-full overflow-hidden bg-neutral">
        <div
          id="stage"
          class="absolute inset-0"
          role="application"
          aria-label=${i18n.getMessage('Kensei game view. Click to capture the mouse, press Escape to release it.')}
        ></div>
        <div class="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,var(--color-neutral)_140%)]"></div>
        ${this._renderHud()}
        ${this._banner
          ? html`<div class="pointer-events-none absolute inset-x-0 top-1/4 text-center" role="status">
              <p class="inline-block aiux-rounded-box bg-base-300 opacity-90 px-6 py-3 text-2xl font-bold tracking-wide text-base-content">${this._banner}</p>
            </div>`
          : nothing}
        ${this._renderOverlay()}
        <button
          class="aiux-btn aiux-btn-sm aiux-btn-ghost absolute left-1/2 top-3 -translate-x-1/2 text-base-content"
          @click=${this._toggleFullscreen}
        >
          ${this._fullscreen ? i18n.getMessage('Exit full screen') : i18n.getMessage('Full screen')}
        </button>
      </div>
    `;
  }
}
