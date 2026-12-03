// Rebuild the original, texture-free demo asset: node tools/create-model3d-demo.cjs
// Uses only Node built-ins. Distances in the glTF scene are metres.
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const gltf = {
  asset: { version: '2.0', generator: 'Ryo blog / assembly demo', copyright: 'Original demo for this blog' },
  scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [],
  accessors: [], bufferViews: [], buffers: [], animations: []
};
const chunks = [];
let byteLength = 0;
function accessor(values, type, componentType = 5126, bounds = false) {
  const array = componentType === 5126 ? new Float32Array(values) : new Uint16Array(values);
  const buffer = Buffer.from(array.buffer);
  const view = gltf.bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: buffer.length }) - 1;
  const padding = Buffer.alloc((4 - buffer.length % 4) % 4);
  chunks.push(buffer, padding);
  byteLength += buffer.length + padding.length;
  const size = { SCALAR: 1, VEC3: 3 }[type];
  const value = { bufferView: view, componentType, count: values.length / size, type };
  if (bounds) {
    value.min = Array.from({ length: size }, (_, i) => Math.min(...values.filter((_, j) => j % size === i)));
    value.max = Array.from({ length: size }, (_, i) => Math.max(...values.filter((_, j) => j % size === i)));
  }
  return gltf.accessors.push(value) - 1;
}
const positions = [], normals = [], indices = [];
for (const [normal, corners] of [
  [[0, 0, 1], [[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]],
  [[0, 0,-1], [[1,-1,-1],[-1,-1,-1],[-1,1,-1],[1,1,-1]]],
  [[1, 0, 0], [[1,-1,1],[1,-1,-1],[1,1,-1],[1,1,1]]],
  [[-1,0, 0], [[-1,-1,-1],[-1,-1,1],[-1,1,1],[-1,1,-1]]],
  [[0, 1, 0], [[-1,1,1],[1,1,1],[1,1,-1],[-1,1,-1]]],
  [[0,-1, 0], [[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1]]]
]) {
  const start = positions.length / 3;
  corners.forEach(corner => { positions.push(...corner.map(v => v / 2)); normals.push(...normal); });
  indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
}
const box = { attributes: { POSITION: accessor(positions, 'VEC3', 5126, true), NORMAL: accessor(normals, 'VEC3') }, indices: accessor(indices, 'SCALAR', 5123) };
const colours = ['#d9cba3', '#345e4e', '#bf694d', '#cda15b', '#283e38', '#a8b6ad'];
colours.forEach(hex => {
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  gltf.materials.push({ pbrMetallicRoughness: { baseColorFactor: [...rgb, 1], metallicFactor: .15, roughnessFactor: .65 } });
  gltf.meshes.push({ primitives: [{ ...box, material: gltf.materials.length - 1 }] });
});
function block(name, mesh, translation, scale, parent) {
  const index = gltf.nodes.push({ name, mesh, translation, scale }) - 1;
  if (parent !== undefined) (gltf.nodes[parent].children ||= []).push(index);
  return index;
}
// Groups keep their own scale at 1 so animated translations remain intuitive.
const base = gltf.nodes.push({ name: 'Base', translation: [0, .14, 0], children: [] }) - 1;
block('Base plate', 0, [0, 0, 0], [3, .28, 2.1], base);
for (const x of [-1.1, 1.1]) for (const z of [-.7, .7]) block('Mounting post', 3, [x, .24, z], [.13, .22, .13], base);
const board = gltf.nodes.push({ name: 'Circuit board', translation: [0, 1.3, 0], children: [] }) - 1;
block('PCB', 1, [0, 0, 0], [2.7, .12, 1.8], board);
block('Processor', 2, [-.35, .15, 0], [.75, .18, .75], board);
for (const z of [-.45, 0, .45]) block('Memory chip', 4, [.7, .12, z], [.35, .12, .26], board);
for (const x of [-.85, -.7, -.55, -.4, -.25]) block('Gold contacts', 3, [x, .069, .7], [.07, .018, .28], board);
const lid = gltf.nodes.push({ name: 'Top cover', translation: [0, 2.3, 0], children: [] }) - 1;
block('Cover plate', 2, [0, 0, 0], [3, .18, 2.1], lid);
for (let i = 0; i < 9; i++) block('Vent', 4, [-.8 + i * .2, .096, 0], [.08, .015, .9], lid);
// Derive root indices instead of coupling the scene to the number of details.
gltf.scenes[0].nodes = [base, board, lid];
const times = accessor([0, 1, 2, 2.1], 'SCALAR', 5126, true);
gltf.animations.push({
  name: 'Assembly',
  samplers: [
    { input: times, output: accessor([0,1.3,0, 0,.5,0, 0,.5,0, 0,.5,0], 'VEC3'), interpolation: 'LINEAR' },
    { input: times, output: accessor([0,2.3,0, 0,2.3,0, 0,.9,0, 0,.9,0], 'VEC3'), interpolation: 'LINEAR' }
  ],
  channels: [{ sampler: 0, target: { node: board, path: 'translation' } }, { sampler: 1, target: { node: lid, path: 'translation' } }]
});
gltf.buffers.push({ byteLength });
const json = Buffer.from(JSON.stringify(gltf));
const jsonPadding = Buffer.alloc((4 - json.length % 4) % 4, 0x20);
const binary = Buffer.concat(chunks);
const header = Buffer.alloc(20);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(28 + json.length + jsonPadding.length + binary.length, 8);
header.writeUInt32LE(json.length + jsonPadding.length, 12);
header.writeUInt32LE(0x4e4f534a, 16);
const binaryHeader = Buffer.alloc(8);
binaryHeader.writeUInt32LE(binary.length, 0);
binaryHeader.writeUInt32LE(0x004e4942, 4);
const directory = join(__dirname, '../source/models');
mkdirSync(directory, { recursive: true });
writeFileSync(join(directory, 'assembly-demo.glb'), Buffer.concat([header, json, jsonPadding, binaryHeader, binary]));
console.log('Created source/models/assembly-demo.glb');
