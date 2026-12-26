// Draws the body, equipment, arrows and floor with WebGL, on one hidden canvas that is copied to the visible ones.
import { BONES, MUSCLE_KEYS, sculpt } from './body.js';

// A glowing hologram: brightest along its edges, with thin lines across it, and enough plain light to show the shape.
const LIGHT = `precision highp float; uniform vec3 eye, right, up;
vec3 lit(vec3 color, vec3 n, float crease, float height, float lines) {
  float face = dot(n, eye), edge = pow(1.0 - max(face, 0.0), 1.7) * smoothstep(-0.45, 0.0, face) * mix(0.4, 1.0, crease);
  float key = max(dot(n, normalize(eye * 0.6 + up * 0.7 - right * 0.5)), 0.0);
  float line = smoothstep(0.8, 1.0, sin(height * 2.6)) * lines;
  return color * ((0.14 + 0.72 * key * key) * crease * crease + 1.15 * edge + line) + (color * 0.4 + 0.25) * pow(edge, 3.0);
}`;
// While `flat` is on, only the shadow is drawn: the scene seen from below, fainter the higher it is.
const PLACE = `uniform mat4 cam; uniform mediump float flatten; varying float high;
void put(vec3 p) { high = p.y; gl_Position = cam * vec4(p, 1.0); }`;
const SHADOW = 'uniform mediump float flatten; varying float high; vec4 shade() { return vec4(0.0, 0.0, 0.0, mix(1.0, 0.25, clamp(high / 130.0, 0.0, 1.0))); }';

const PROGRAMS = {
    body: {
        inputs: { pos: 3, nor: 3, shade: 1, bone: 4, weight: 4, col: 4 },
        vertex: `attribute vec3 pos, nor; attribute float shade; attribute vec4 bone, weight, col; uniform vec4 rows[${BONES * 3}];
varying vec3 n, at; varying vec4 c; varying float a, front; ${PLACE}
void main() { vec4 p = vec4(pos, 1.0); vec3 q = vec3(0.0), m = vec3(0.0);
  for (int i = 0; i < 4; i++) { int b = int((i == 0 ? bone.x : i == 1 ? bone.y : i == 2 ? bone.z : bone.w) + 0.5) * 3;
    float w = i == 0 ? weight.x : i == 1 ? weight.y : i == 2 ? weight.z : weight.w;
    vec4 x = rows[b], y = rows[b + 1], z = rows[b + 2];
    q += w * vec3(dot(x, p), dot(y, p), dot(z, p)); m += w * vec3(dot(x.xyz, nor), dot(y.xyz, nor), dot(z.xyz, nor)); }
  n = m; at = pos; c = col; a = shade; front = nor.x; put(q); }`,
        // Which way the body faces has to be clear at a glance: bright in front and dim behind, with a visor
        // and a light on the chest, and a row of lights down the spine.
        fragment: `${LIGHT} varying vec3 n, at; varying vec4 c; varying float a, front; ${SHADOW}
float inside(float d) { return smoothstep(0.25, -0.25, d); }
void main() { if (flatten > 0.5) { gl_FragColor = shade(); return; }
  float side = abs(at.z), ahead = smoothstep(-0.3, 0.3, front);
  vec3 color = mix(c.rgb * mix(vec3(0.34, 0.3, 0.52), vec3(1.0), ahead), c.rgb * mix(0.8, 1.0, ahead), c.a);
  vec3 o = lit(color, normalize(n), a, high, 0.1);
  float face = step(3.0, at.x) * step(56.0, at.y);
  float visor = face * inside(abs(at.y - 62.3) - 1.5 + side * 0.06) * inside(side - 6.1);
  o = mix(o, o * 0.3, face * (1.0 - visor) * inside(abs(at.y - 62.3) - 2.1) * inside(side - 6.5));
  float chest = step(2.0, at.x) * inside(abs(length(vec2(at.z, at.y - 38.5)) - 2.0) - 0.45) + step(2.0, at.x) * inside(length(vec2(at.z, at.y - 38.5)) - 0.9);
  float spine = step(at.x, -2.0) * step(4.0, at.y) * step(at.y, 52.0) * inside(max(side - 0.75, abs(mod(at.y, 3.6) - 1.8) - 0.95));
  o = mix(o, vec3(0.86, 1.0, 1.0), max(visor, chest * 0.9)); o = mix(o, vec3(0.45, 0.55, 1.0), spine * 0.85);
  gl_FragColor = vec4(min(o, 1.0), 1.0); }`,
    },
    gear: {
        inputs: { pos: 3, nor: 3, col: 4 },
        vertex: `attribute vec3 pos, nor; attribute vec4 col; varying vec3 n; varying vec4 c; ${PLACE}
void main() { n = nor; c = col; put(pos); }`,
        fragment: `${LIGHT} varying vec3 n; varying vec4 c; ${SHADOW}
void main() { gl_FragColor = flatten > 0.5 ? shade() : vec4(min(lit(c.rgb, normalize(n), 1.0, high, 0.1), 1.0), 1.0); }`,
    },
    arrows: {
        inputs: { pos: 3, nor: 3, col: 4 },
        vertex: `attribute vec3 pos, nor; attribute vec4 col; varying vec3 n; varying vec4 c; ${PLACE}
void main() { n = nor; c = col; put(pos); }`,
        fragment: `precision highp float; uniform vec3 eye, up; varying vec3 n; varying vec4 c;
void main() { vec3 m = normalize(n); float l = 0.78 + 0.22 * dot(m, normalize(eye + up)); gl_FragColor = vec4(c.rgb * l * c.a, c.a); }`,
    },
    floor: {
        inputs: { pos: 3 },
        vertex: 'attribute vec3 pos; uniform mat4 cam; uniform vec4 spot; varying vec2 at; void main() { at = pos.xz; gl_Position = cam * vec4(pos.x * spot.z + spot.x, 0.0, pos.z * spot.z + spot.y, 1.0); }',
        fragment: `precision highp float; varying vec2 at; uniform sampler2D shadow;
void main() { float s = 0.0;
  for (int i = 0; i < 24; i++) { float t = float(i) * 2.4, r = sqrt((float(i) + 0.5) / 24.0) * 0.05; s += texture2D(shadow, at * 0.5 + 0.5 + vec2(cos(t), sin(t)) * r).a; }
  vec2 g = abs(fract(at * 7.0) - 0.5); float line = smoothstep(0.475, 0.495, max(g.x, g.y));
  float fade = 1.0 - smoothstep(0.2, 0.95, length(at)); float glow = (line * 0.3 + s / 24.0 * 0.3) * fade;
  gl_FragColor = vec4(vec3(0.2, 0.62, 1.0) * glow, glow); }`,
    },
};
const SHADOW_SIZE = 256;
const SHADOW_REACH = 105;

/** An orthographic camera on the body, fitted so that every point stays in view. Angles are in degrees: around the body, and from above. */
export function camera(points, [turn, tilt], aspect, margin = 13) {
    const [a, b] = [(turn * Math.PI) / 180, (tilt * Math.PI) / 180];
    const eye = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)];
    const right = [Math.cos(a), 0, -Math.sin(a)];
    const up = [-Math.sin(a) * Math.sin(b), Math.cos(b), -Math.cos(a) * Math.sin(b)];
    const range = (axis) => {
        const along = points.map((p) => p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2]);
        return [Math.min(...along), Math.max(...along)];
    };
    const [x, y, z] = [right, up, eye].map(range);
    const half = Math.max((y[1] - y[0]) / 2 + 10, ((x[1] - x[0]) / 2 + margin) / aspect, 45);
    const [sx, sy, sz] = [1 / (half * aspect), 1 / half, -1 / 400];
    const mid = (r, s) => (-(r[0] + r[1]) / 2) * s;
    return {
        eye, right, up,
        matrix: new Float32Array([
            right[0] * sx, up[0] * sy, eye[0] * sz, 0, right[1] * sx, up[1] * sy, eye[1] * sz, 0,
            right[2] * sx, up[2] * sy, eye[2] * sz, 0, mid(x, sx), mid(y, sy), mid(z, sz), 1,
        ]),
    };
}

class Stage {
    constructor() {
        this.canvas = document.createElement('canvas');
        this.canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
        this.canvas.addEventListener('webglcontextrestored', () => this.setUp());
        this.setUp();
    }

    setUp() {
        const gl = this.canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true });
        this.gl = gl;
        if (!gl) return;
        this.programs = Object.fromEntries(Object.entries(PROGRAMS).map(([name, { inputs, vertex, fragment }]) => {
            const program = gl.createProgram();
            for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
                const shader = gl.createShader(type);
                gl.shaderSource(shader, source);
                gl.compileShader(shader);
                gl.attachShader(program, shader);
            }
            gl.linkProgram(program);
            const uniforms = {};
            for (const u of ['cam', 'eye', 'right', 'up', 'flatten', 'rows', 'spot', 'shadow']) uniforms[u] = gl.getUniformLocation(program, u);
            const attributes = Object.entries(inputs).map(([key, size]) => ({ key, size, at: gl.getAttribLocation(program, key) }));
            return [name, { program, uniforms, attributes }];
        }));
        const body = sculpt();
        this.body = this.upload({ pos: body.pos, nor: body.nor, shade: body.shade, bone: body.bone, weight: body.weight, col: new Float32Array(body.count * 4) }, body.index);
        this.floor = this.upload({ pos: new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]) }, new Uint16Array([0, 1, 2, 0, 2, 3]));
        this.loose = { gear: this.upload({ pos: null, nor: null, col: null }), arrows: this.upload({ pos: null, nor: null, col: null }) };
        this.paint = null;
        this.hands = '0,0';

        this.shadow = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.shadow);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SHADOW_SIZE, SHADOW_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        this.under = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.under);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.shadow, 0);
        const depth = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, SHADOW_SIZE, SHADOW_SIZE);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
        gl.enable(gl.DEPTH_TEST);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    upload(arrays, index) {
        const { gl } = this;
        const mesh = { buffers: {}, index: gl.createBuffer(), count: 0 };
        for (const key in arrays) mesh.buffers[key] = gl.createBuffer();
        if (index) this.fill(mesh, arrays, index, gl.STATIC_DRAW);
        return mesh;
    }

    fill(mesh, arrays, index, use) {
        const { gl } = this;
        for (const key in mesh.buffers) {
            gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffers[key]);
            gl.bufferData(gl.ARRAY_BUFFER, arrays[key] instanceof Float32Array ? arrays[key] : new Float32Array(arrays[key]), use);
        }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.index);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index instanceof Uint16Array ? index : new Uint16Array(index), use);
        mesh.count = index.length;
    }

    /** Colors the body: `tones` has a color per muscle, and `skin` covers the rest. */
    tint(tones, skin) {
        const key = JSON.stringify([tones, skin]);
        if (key === this.paint) return;
        this.paint = key;
        const { count, muscle } = sculpt();
        const out = new Float32Array(count * 4);
        for (let i = 0; i < count; i++) {
            const color = [...skin, 0];
            MUSCLE_KEYS.forEach((key, m) => {
                const part = tones[key] ? muscle[i * MUSCLE_KEYS.length + m] : 0;
                if (part) for (let c = 0; c < 4; c++) color[c] += ((tones[key][c] ?? 1) - (skin[c] ?? 0)) * part;
            });
            out.set(color, i * 4);
        }
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.body.buffers.col);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, out, this.gl.DYNAMIC_DRAW);
    }

    /** Closes the right and left hand: 0 is flat and 1 is a fist. */
    close(grip) {
        if (String(grip) === this.hands) return;
        this.hands = String(grip);
        const body = sculpt();
        for (const key of ['pos', 'nor']) {
            const out = body[key].slice();
            for (let i = 0; i < out.length; i++) {
                const by = grip[body.pos[i - (i % 3) + 2] < 0 ? 1 : 0];
                out[i] += (body.grip[key][i] - out[i]) * by;
            }
            this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.body.buffers[key]);
            this.gl.bufferData(this.gl.ARRAY_BUFFER, out, this.gl.STATIC_DRAW);
        }
    }

    use(name, mesh, view, flatten = 0) {
        const { gl } = this;
        const { program, uniforms, attributes } = this.programs[name];
        gl.useProgram(program);
        gl.uniformMatrix4fv(uniforms.cam, false, view.matrix);
        for (const v of ['eye', 'right', 'up']) if (uniforms[v]) gl.uniform3fv(uniforms[v], view[v]);
        if (uniforms.flatten) gl.uniform1f(uniforms.flatten, flatten);
        if (uniforms.rows) gl.uniform4fv(uniforms.rows, view.bones);
        if (uniforms.spot) gl.uniform4fv(uniforms.spot, view.spot);
        for (let i = 0; i < 6; i++) gl.disableVertexAttribArray(i);
        for (const { key, size, at } of attributes) {
            gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffers[key]);
            gl.enableVertexAttribArray(at);
            gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0);
        }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.index);
        gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    }

    /** Draws one frame from `figure.js` onto a visible canvas. `shots` are `{ points, angle, left, width, margin }`, with `left` and `width` as parts of the canvas. */
    draw(target, { bones, grip, gear, arrows }, shots) {
        const { gl, canvas } = this;
        const scale = Math.min(2, window.devicePixelRatio || 1);
        const [w, h] = [Math.round(target.clientWidth * scale), Math.round(target.clientHeight * scale)];
        if (!w || !h || gl.isContextLost()) return;
        for (const c of [canvas, target]) if (c.width !== w || c.height !== h) Object.assign(c, { width: w, height: h });
        this.close(grip);
        for (const [name, m] of [['gear', gear], ['arrows', arrows]]) if (m) this.fill(this.loose[name], m, m.index, gl.DYNAMIC_DRAW);

        const { points } = shots[0];
        const mid = (axis) => (Math.min(...points.map((p) => p[axis])) + Math.max(...points.map((p) => p[axis]))) / 2;
        const [x, z] = [mid(0), mid(2)];
        const s = 1 / SHADOW_REACH;
        const below = { bones, eye: [0, 1, 0], right: [1, 0, 0], up: [0, 0, 1], matrix: new Float32Array([s, 0, 0, 0, 0, 0, 1 / 100, 0, 0, s, 0, 0, -x * s, -z * s, -1, 1]) };
        gl.disable(gl.BLEND);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.under);
        gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        this.use('body', this.body, below, 1);
        if (gear) this.use('gear', this.loose.gear, below, 1);

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        for (const { points: fit, angle, left = 0, width = 1, margin } of shots) {
            gl.viewport(Math.round(left * w), 0, Math.round(width * w), h);
            const view = { ...camera(fit, angle, (width * w) / h, margin), bones, spot: [x, z, SHADOW_REACH, 0] };
            gl.enable(gl.BLEND);
            gl.depthMask(false);
            this.use('floor', this.floor, view);
            gl.depthMask(true);
            gl.disable(gl.BLEND);
            this.use('body', this.body, view);
            if (gear) this.use('gear', this.loose.gear, view);
            if (arrows) {
                // Arrows sit on top of the body, so a limb never hides them.
                gl.clear(gl.DEPTH_BUFFER_BIT);
                gl.enable(gl.BLEND);
                this.use('arrows', this.loose.arrows, view);
            }
        }
        const pen = target.getContext('2d');
        pen.clearRect(0, 0, w, h);
        pen.drawImage(canvas, 0, 0);
        // Shrinking the picture and stretching it back blurs it, which makes a soft glow.
        this.small ??= document.createElement('canvas');
        const tiny = [Math.ceil(w / 14), Math.ceil(h / 14)];
        Object.assign(this.small, { width: tiny[0], height: tiny[1] });
        const blur = this.small.getContext('2d');
        blur.imageSmoothingQuality = 'high';
        blur.drawImage(canvas, 0, 0, ...tiny);
        pen.save();
        pen.globalCompositeOperation = 'lighter';
        pen.globalAlpha = 0.6;
        pen.imageSmoothingQuality = 'high';
        pen.drawImage(this.small, 0, 0, w, h);
        pen.restore();
    }
}

let shared = null;
/** The one stage for the page, or null when the browser has no WebGL. */
export function stage() {
    shared ??= new Stage();
    return shared.gl ? shared : null;
}
