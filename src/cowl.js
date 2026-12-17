import * as T from './three.module.js';

// Distances from the nose tip and section dimensions in metres. The full car
// spans -1.00175 m at the rear lamp to 1.59825 m at the front.
const TIP_Z = 1.59825;
const STATIONS = [
  // Distance, half width, keel, crown, lower trim angle.
  [0,     0,    .231, .231, Math.PI],
  [.008, .101, .199, .266, Math.PI],
  [.019, .159, .176, .289, Math.PI],
  [.037, .207, .152, .314, Math.PI],
  [.063, .235, .132, .337, Math.PI],
  [.095, .253, .118, .359, Math.PI],
  [.151, .273, .104, .388, Math.PI],
  [.226, .289, .095, .420, Math.PI],
  [.323, .304, .088, .451, Math.PI],
  [.440, .314, .084, .482, Math.PI],
  [.563, .320, .084, .514, Math.PI],
  [.653, .321, .085, .531, Math.PI],
  [.708, .320, .085, .538, 2.88],
  [.760, .317, .085, .544, 2.36],
  [.823, .313, .086, .550, 1.99],
  [.926, .307, .086, .556, 1.67],
  [1.046,.293, .086, .552, 1.51],
  [1.146,.280, .086, .541, 1.38],
  [1.213,.270, .086, .521, 1.30],
];
const FACE_END = .063;
const LOWER_OPENING = .653;
const CHIN_END = .760;
const SHOULDER = .95;
const SILL = 2.36;
const THICKNESS = .003;
const END = Math.sqrt(STATIONS.at(-1)[0]);

// Sampling in sqrt(distance) gives the tip its own radius. It also makes the
// derivative along the axis zero at the pole, so the cap is tangent on all sides.
const profiles = STATIONS.map(([distance, ...values]) => [Math.sqrt(distance), ...values]);
const tangents = profiles.map((row, i) => row.slice(1).map((value, j) => {
  const previous = profiles[i - 1], next = profiles[i + 1], column = j + 1;
  if (!previous) return (next[column] - value) / (next[0] - row[0]);
  if (!next) return (value - previous[column]) / (row[0] - previous[0]);
  const before = row[0] - previous[0], after = next[0] - row[0];
  const slopeIn = (value - previous[column]) / before;
  const slopeOut = (next[column] - value) / after;
  if (slopeIn * slopeOut <= 0) return 0;
  const leftWeight = 2 * after + before, rightWeight = after + 2 * before;
  return (leftWeight + rightWeight) / (leftWeight / slopeIn + rightWeight / slopeOut);
}));

function section(u) {
  let i = 0;
  while (i + 2 < profiles.length && u > profiles[i + 1][0]) i++;
  const a = profiles[i], b = profiles[i + 1], step = b[0] - a[0];
  const t = T.MathUtils.clamp((u - a[0]) / step, 0, 1);
  const t2 = t * t, t3 = t2 * t;
  return tangents[i].map((slope, j) =>
    a[j + 1] * (2 * t3 - 3 * t2 + 1) + b[j + 1] * (3 * t2 - 2 * t3) +
    step * (slope * (t3 - 2 * t2 + t) + tangents[i + 1][j] * (t3 - t2))
  );
}

function point(u, angle) {
  const [width, keel, crown] = section(u);
  const sin = Math.sin(angle), cos = Math.cos(angle);
  // A flatter crown and rounded shoulders match the front and overhead photos.
  const arch = cos * (1 + (.24 + .12 * T.MathUtils.smoothstep(u, .19, .53)) * sin * sin);
  const upperArc = (1 + arch) / 2;
  const shoulder = 1 + .13 * sin * sin * cos;
  const rimSweep = .051 * T.MathUtils.smoothstep(u, Math.sqrt(.98), END) *
    T.MathUtils.smoothstep(Math.abs(angle), .46, 1.30);
  return new T.Vector3(width * sin * shoulder,
    keel + (crown - keel) * upperArc, TIP_Z - u * u - rimSweep);
}

function normalAt(u, angle) {
  if (u === 0) return new T.Vector3(0, 0, 1);
  const along = point(Math.min(END, u + .0002), angle).sub(point(Math.max(0, u - .0002), angle));
  const around = point(u, angle + .0003).sub(point(u, angle - .0003));
  return around.cross(along).normalize();
}

const samples = [
  ...profiles.map(row => row[0]),
  ...Array.from({length: 48}, (_, i) => END * (i + 1) / 49),
].sort((a, b) => a - b).filter((u, i, values) => !i || u - values[i - 1] > 1e-7);

function rows(start, end) {
  const from = Math.sqrt(start), to = Math.sqrt(end);
  return [from, ...samples.filter(u => u > from + 1e-7 && u < to - 1e-7), to];
}

function shellStrip(samples, resolution, range, textureUV, inset = 0) {
  const positions = [], normals = [], uvs = [], indices = [];
  for (const [r, u] of samples.entries()) {
    const [a, b] = range(u, section(u)[3]);
    for (let j = 0; j <= resolution; j++) {
      const f = j / resolution, angle = T.MathUtils.lerp(a, b, f);
      const n = normalAt(u, angle);
      const p = point(u, angle).addScaledVector(n, -inset);
      positions.push(p.x, p.y, p.z);
      normals.push(...n.multiplyScalar(inset ? -1 : 1).toArray());
      uvs.push(...textureUV(u, f, p));
      if (!r || !j) continue;
      const next = r * (resolution + 1) + j, prior = next - resolution - 2;
      if (samples[r - 1] > 0) {
        if (inset) indices.push(prior, next - 1, prior + 1);
        else indices.push(prior, prior + 1, next - 1);
      }
      if (b > a + 1e-9) {
        if (inset) indices.push(prior + 1, next - 1, next);
        else indices.push(prior + 1, next, next - 1);
      }
    }
  }
  return geometry(positions, normals, uvs, indices);
}

function geometry(positions, normals, uvs, indices) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  if (normals) g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  if (uvs) g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  if (!normals) g.computeVertexNormals();
  return g;
}

function edgeStrip(samples, edge) {
  const positions = [], indices = [];
  for (const [i, value] of samples.entries()) {
    const [u, angle] = edge(value);
    const out = point(u, angle), inner = out.clone().addScaledVector(normalAt(u, angle), -THICKNESS);
    positions.push(...out.toArray(), ...inner.toArray());
    const a = i * 2 - 2;
    if (i) indices.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
  }
  return geometry(positions, null, null, indices);
}

export function addCowl(cowl, {mesh, material, imageMaterial, rod, black, silver}) {
  const paint = name => {
    const m = imageMaterial(name);
    m.side = T.FrontSide;
    m.roughness = .36;
    return m;
  };
  const add = (name, geometry, material) => {
    const surface = mesh(geometry, material, cowl);
    surface.name = name;
  };
  const total = END * END;
  const span = u => (u * u - FACE_END) / (total - FACE_END);
  const top = rows(FACE_END, total);
  const nose = rows(0, FACE_END);
  const chin = rows(FACE_END, CHIN_END);

  // All exterior strips sample the same loft, including the painted tip.
  // The folded perimeter is open aft; the side edge is trimmed for the suspension.
  const nosePaint = paint('open-cowl-face.jpg');
  const noseUV = (u, f, p) => [.5 + p.x / .43, T.MathUtils.clamp(.5 + (p.y - .226) / .100, 0, 1)];
  const topRange = () => [-SHOULDER, SHOULDER];
  add('Nose crown', shellStrip(nose, 22, topRange, noseUV), nosePaint);
  add('Carbon crown', shellStrip(top, 22, topRange, (u, f) => [f, span(u)]), paint('open-cowl-top.jpg'));

  const lining = material(0x232427, .08, .69);
  const plainUV = () => [0, 0];
  const outerRows = [...nose, ...top.slice(1)];
  const lowerRows = [...nose, ...chin.slice(1)];
  add('Inside crown', shellStrip(outerRows, 22, topRange, plainUV, THICKNESS), lining);

  const chinPaint = paint('chin.jpg');
  for (const side of [-1, 1]) {
    const signed = (a, b) => side > 0 ? [a, b] : [-b, -a];
    const flankRange = (u, limit) => signed(SHOULDER, Math.min(SILL, limit));
    const lowerRange = (u, limit) => signed(SILL, limit);
    add('Nose shoulder', shellStrip(nose, 14, flankRange, noseUV), nosePaint);
    add('Nose underside', shellStrip(nose, 8, lowerRange, noseUV), nosePaint);
    add('Carbon flank', shellStrip(top, 14, flankRange,
      (u, f) => side > 0 ? [span(u), 1 - f] : [1 - span(u), f]),
    paint(side > 0 ? 'open-cowl-left.jpg' : 'open-cowl-right.jpg'));
    add('Carbon chin', shellStrip(chin, 8, lowerRange,
      (u, f) => [1 - span(u), side > 0 ? 1 - f : f]), chinPaint);
    add('Inside flank', shellStrip(outerRows, 14, flankRange, plainUV, THICKNESS), lining);
    add('Inside chin', shellStrip(lowerRows, 8, lowerRange, plainUV, THICKNESS), lining);
  }
  const edgeMaterial = material(0x242528, .10, .63);
  edgeMaterial.side = T.DoubleSide;
  const limit = section(END)[3];
  const rim = [-limit];
  for (const [from, to, segments] of [[-limit, -SHOULDER, 14], [-SHOULDER, SHOULDER, 22], [SHOULDER, limit, 14]]) {
    for (let i = 1; i <= segments; i++) rim.push(T.MathUtils.lerp(from, to, i / segments));
  }
  add('Cockpit lip', edgeStrip(rim, angle => [END, angle]), edgeMaterial);
  for (const side of [-1, 1]) {
    add('Suspension clearance edge', edgeStrip(rows(LOWER_OPENING, total),
      u => [u, side * section(u)[3]]), edgeMaterial);
    for (const [distance, angle] of [[1.192, .78], [1.149, 1.15], [.892, 1.49], [.401, 1.72]]) {
      const u = Math.sqrt(distance), a = angle * side;
      const fastener = point(u, a), n = normalAt(u, a);
      const end = fastener.clone().addScaledVector(n, .002);
      rod(cowl, black, fastener.toArray(), end.toArray(), .0039, 10);
      rod(cowl, silver, end.toArray(), end.addScaledVector(n, .0008).toArray(), .0024, 8);
    }
  }
}
