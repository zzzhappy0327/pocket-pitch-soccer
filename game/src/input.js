// Keyboard and mouse state for Pocket Pitch. The game loop polls snapshot()
// once per frame; edge flags (pressed / released / clicked) are cleared by
// each snapshot, so an event is seen exactly once.

import { VIEW } from './config.js';

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mouse = { x: VIEW.w / 2, y: VIEW.h / 2, down: false };
    this.edges = {
      shootPressed: false, shootReleased: false, passPressed: false,
      clicked: false, restartPressed: false,
    };
    this.click = { x: 0, y: 0 };

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (e.code === 'Space' && !e.repeat) this.edges.passPressed = true;
      if (e.code === 'KeyR' && !e.repeat) this.edges.restartPressed = true;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('mousemove', (e) => {
      const p = this.toCanvas(e);
      this.mouse.x = p.x;
      this.mouse.y = p.y;
    });
    canvas.addEventListener('mousedown', (e) => {
      const p = this.toCanvas(e);
      this.click = p;
      this.edges.clicked = true;
      if (e.button === 0) {
        this.mouse.down = true;
        this.edges.shootPressed = true;
      }
      if (e.button === 2) this.edges.passPressed = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0 && this.mouse.down) {
        this.mouse.down = false;
        this.edges.shootReleased = true;
      }
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  toCanvas(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * VIEW.w,
      y: ((e.clientY - rect.top) / rect.height) * VIEW.h,
    };
  }

  /** One frame of input: movement axes, aim point, held state and edges. */
  snapshot() {
    const k = this.keys;
    const mx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const my = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    const out = {
      mx, my,
      aimX: this.mouse.x, aimY: this.mouse.y,
      shootHeld: this.mouse.down,
      sprint: k.has('ShiftLeft') || k.has('ShiftRight'),
      shootPressed: this.edges.shootPressed,
      shootReleased: this.edges.shootReleased,
      passPressed: this.edges.passPressed,
      clicked: this.edges.clicked,
      clickX: this.click.x, clickY: this.click.y,
      restartPressed: this.edges.restartPressed,
    };
    this.edges.shootPressed = false;
    this.edges.shootReleased = false;
    this.edges.passPressed = false;
    this.edges.clicked = false;
    this.edges.restartPressed = false;
    return out;
  }
}
