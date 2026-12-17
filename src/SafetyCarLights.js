// SafetyCarLights.js — SCUD Safety Car light & wheel controller (three.js)
// modes: 'off' | 'deployed'(amber flashing) | 'overtake'(amber + green: lapped cars may pass) | 'inThisLap'(bar lights out)
export class SafetyCarLights {
  constructor(root, opt = {}) {
    this.o = { flashHz: 1.6, strobeHz: 5, intensity: 3, radius: 0.345, ...opt };
    this.t = 0; this.mode = 'deployed'; this.m = {}; this.spin = []; this.steer = [];
    root.traverse(n => {
      if (n.isMesh && /^(LightBar_|Strobe_|Headlight_|Taillight_)/.test(n.name)) { n.material = n.material.clone(); this.m[n.name] = n.material; }
      if (/^Spin/.test(n.name)) this.spin.push(n);
      if (/^SteerFront/.test(n.name)) this.steer.push(n);
    });
  }
  setMode(mode) { this.mode = mode; this.t = 0; }
  _s(n, c, k) { const m = this.m[n]; if (m) { m.emissive.setRGB(c[0], c[1], c[2]); m.emissiveIntensity = k; } }
  update(dt, { speed = 0, steer = 0 } = {}) {
    const o = this.o, I = o.intensity, t = (this.t += dt);
    const A = [1, .42, 0], G = [0, 1, .15], W = [1, 1, 1], R = [1, 0, 0];
    const on = this.mode === 'deployed' || this.mode === 'overtake';
    const ph = (t * o.flashHz) % 1, q = ph % .5, dbl = q < .12 || (q > .2 && q < .32), L = ph < .5;
    const sp = (t * o.strobeHz) % 1;
    for (let i = 1; i <= 3; i++) {
      this._s(`LightBar_Amber_L${i}`, A, on && L && dbl ? I : 0);
      this._s(`LightBar_Amber_R${i}`, A, on && !L && dbl ? I : 0);
    }
    const g = this.mode === 'overtake' ? I : 0;
    this._s('LightBar_Green_L', G, g); this._s('LightBar_Green_R', G, g);
    this._s('Strobe_Front_L', W, on && sp < .25 ? I : 0); this._s('Strobe_Front_R', W, on && sp > .5 && sp < .75 ? I : 0);
    this._s('Strobe_Rear_L', A, on && sp > .5 && sp < .75 ? I : 0); this._s('Strobe_Rear_R', A, on && sp < .25 ? I : 0);
    const hl = this.mode === 'off' ? 0 : 1.5;                       // wig-wag while deployed
    this._s('Headlight_L', W, on ? (L ? 2.5 : .3) : hl); this._s('Headlight_R', W, on ? (L ? .3 : 2.5) : hl);
    this._s('Taillight_L', R, 1.2); this._s('Taillight_R', R, 1.2);
    for (const s of this.spin) s.rotation.x += speed / o.radius * dt; // speed m/s, +Z forward
    for (const s of this.steer) s.rotation.y = steer;               // rad, +left
  }
}
/* usage:
const gltf = await new GLTFLoader().loadAsync('SCUD_SafetyCar.glb');
const sc = new SafetyCarLights(gltf.scene);  sc.setMode('deployed');
// each frame: sc.update(dt, { speed, steer });   // sc.setMode('overtake' | 'inThisLap' | 'off')
*/
