/**
 * STL & 3MF Quick Inspector — Pure Client-Side Mesh Parser & Printability Analyzer
 * Zero external dependencies. Supports Binary STL, ASCII STL, and ZIP-compressed 3MF.
 * License: MIT
 */

(function (global) {
  'use strict';

  const UNIT_TO_MM = {
    micron: 0.001,
    millimeter: 1,
    centimeter: 10,
    inch: 25.4,
    foot: 304.8,
    meter: 1000
  };

  const PRINTER_PRESETS = [
    { id: 'a1mini', name: 'Bambu A1 mini', x: 180, y: 180, z: 180 },
    { id: 'ender3', name: 'Ender-3 / Standard', x: 220, y: 220, z: 250 },
    { id: 'mk4s', name: 'Prusa MK4S', x: 250, y: 210, z: 220 },
    { id: 'p1s', name: 'Bambu P1S / X1C', x: 256, y: 256, z: 256 },
    { id: 'large300', name: 'Large Format (300³)', x: 300, y: 300, z: 300 }
  ];

  /**
   * Auto-detect Binary vs ASCII STL and parse into Float32Array of triangle vertices (9 floats per tri).
   */
  function parseSTL(buffer) {
    if (buffer.byteLength < 84) {
      return parseAsciiSTL(buffer);
    }

    const view = new DataView(buffer);
    const triCount = view.getUint32(80, true);
    const expectedSize = 84 + triCount * 50;

    // Exact binary STL size match is the most reliable check (even if header starts with "solid")
    if (triCount > 0 && expectedSize === buffer.byteLength) {
      return parseBinarySTL(view, triCount);
    }

    // Fallback check: inspect first 256 bytes for ASCII markers
    const headBytes = new Uint8Array(buffer, 0, Math.min(256, buffer.byteLength));
    const headText = new TextDecoder('utf-8', { fatal: false }).decode(headBytes);
    if (/^\s*solid\b/i.test(headText) && /facet\s+normal|vertex\s+/i.test(headText)) {
      return parseAsciiSTL(buffer);
    }

    if (triCount > 0 && expectedSize <= buffer.byteLength + 4) {
      return parseBinarySTL(view, triCount);
    }

    return parseAsciiSTL(buffer);
  }

  function parseBinarySTL(view, triCount) {
    const positions = new Float32Array(triCount * 9);
    let offset = 84;
    let p = 0;

    for (let i = 0; i < triCount; i++) {
      // Skip 12-byte normal vector; compute geometry from vertices
      offset += 12;
      positions[p++] = view.getFloat32(offset, true);
      positions[p++] = view.getFloat32(offset + 4, true);
      positions[p++] = view.getFloat32(offset + 8, true);
      offset += 12;

      positions[p++] = view.getFloat32(offset, true);
      positions[p++] = view.getFloat32(offset + 4, true);
      positions[p++] = view.getFloat32(offset + 8, true);
      offset += 12;

      positions[p++] = view.getFloat32(offset, true);
      positions[p++] = view.getFloat32(offset + 4, true);
      positions[p++] = view.getFloat32(offset + 8, true);
      offset += 12;

      // Skip 2-byte attribute byte count
      offset += 2;
    }

    return {
      format: 'STL (Binary)',
      objectCount: 1,
      unit: 'millimeter',
      positions
    };
  }

  function parseAsciiSTL(buffer) {
    const text = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
    const vertexRegex = /vertex\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)/g;
    const coords = [];
    let match;

    while ((match = vertexRegex.exec(text)) !== null) {
      coords.push(parseFloat(match[1]), parseFloat(match[2]), parseFloat(match[3]));
    }

    const triFloats = Math.floor(coords.length / 9) * 9;
    if (triFloats === 0) {
      throw new Error('No valid STL triangles found in file.');
    }

    return {
      format: 'STL (ASCII)',
      objectCount: 1,
      unit: 'millimeter',
      positions: new Float32Array(coords.slice(0, triFloats))
    };
  }

  /**
   * Native zero-dependency ZIP reader for .3mf archives using DecompressionStream('deflate-raw').
   */
  async function extractZipEntries(buffer) {
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);

    // Locate End of Central Directory (EOCD) signature 0x06054b50
    let eocdOffset = -1;
    const minOffset = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minOffset; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) {
      throw new Error('Invalid 3MF archive (missing ZIP central directory).');
    }

    const entryCount = view.getUint16(eocdOffset + 10, true);
    let cdOffset = view.getUint32(eocdOffset + 16, true);
    const entries = new Map();
    const decoder = new TextDecoder('utf-8');

    for (let i = 0; i < entryCount; i++) {
      if (cdOffset + 46 > bytes.length || view.getUint32(cdOffset, true) !== 0x02014b50) {
        break;
      }
      const method = view.getUint16(cdOffset + 10, true);
      const compSize = view.getUint32(cdOffset + 20, true);
      const nameLen = view.getUint16(cdOffset + 28, true);
      const extraLen = view.getUint16(cdOffset + 30, true);
      const commentLen = view.getUint16(cdOffset + 32, true);
      const localHeaderOffset = view.getUint32(cdOffset + 42, true);

      const rawName = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
      const normName = rawName.replace(/^\/+/, '').toLowerCase();
      cdOffset += 46 + nameLen + extraLen + commentLen;

      // Only decompress .model files for speed & low memory
      if (!normName.endsWith('.model')) continue;

      if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue;
      const localNameLen = view.getUint16(localHeaderOffset + 26, true);
      const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const compData = bytes.subarray(dataStart, dataStart + compSize);

      let xmlBytes;
      if (method === 0) {
        xmlBytes = compData;
      } else if (method === 8) {
        xmlBytes = await inflateRaw(compData);
      } else {
        continue;
      }
      entries.set(normName, decoder.decode(xmlBytes));
    }

    return entries;
  }

  async function inflateRaw(compressedBytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('This browser version does not support native 3MF decompression.');
    }
    const stream = new DecompressionStream('deflate-raw');
    const writer = stream.writable.getWriter();
    writer.write(compressedBytes);
    writer.close();

    const chunks = [];
    const reader = stream.readable.getReader();
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.byteLength;
    }

    const out = new Uint8Array(total);
    let pos = 0;
    for (const chunk of chunks) {
      out.set(chunk, pos);
      pos += chunk.byteLength;
    }
    return out;
  }

  function parseTransformMatrix(attr) {
    if (!attr) return null;
    const nums = attr.trim().split(/\s+/).map(Number);
    if (nums.length !== 12 || nums.some(Number.isNaN)) return null;
    return nums;
  }

  function applyTransform(x, y, z, m) {
    if (!m) return [x, y, z];
    // 3MF 4x3 affine matrix: [m00 m01 m02 m10 m11 m12 m20 m21 m22 m30 m31 m32]
    return [
      x * m[0] + y * m[3] + z * m[6] + m[9],
      x * m[1] + y * m[4] + z * m[7] + m[10],
      x * m[2] + y * m[5] + z * m[8] + m[11]
    ];
  }

  function multiplyTransforms(a, b) {
    if (!a) return b;
    if (!b) return a;
    // Apply a first, then b
    return [
      a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
      a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
      a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
      a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
      a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
      a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
      a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
      a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
      a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
      a[9] * b[0] + a[10] * b[3] + a[11] * b[6] + b[9],
      a[9] * b[1] + a[10] * b[4] + a[11] * b[7] + b[10],
      a[9] * b[2] + a[10] * b[5] + a[11] * b[8] + b[11]
    ];
  }

  function parse3MFModelXml(xmlText) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    const modelEl = doc.querySelector('model');
    const unit = (modelEl && modelEl.getAttribute('unit') || 'millimeter').toLowerCase();
    const scale = UNIT_TO_MM[unit] || 1;

    const objects = new Map();
    const objEls = doc.getElementsByTagNameNS('*', 'object');

    for (let i = 0; i < objEls.length; i++) {
      const obj = objEls[i];
      const id = obj.getAttribute('id');
      if (!id) continue;

      const meshEl = obj.getElementsByTagNameNS('*', 'mesh')[0];
      let vertices = null;
      let triangles = null;

      if (meshEl) {
        const vEls = meshEl.getElementsByTagNameNS('*', 'vertex');
        vertices = new Float32Array(vEls.length * 3);
        for (let vi = 0; vi < vEls.length; vi++) {
          vertices[vi * 3] = parseFloat(vEls[vi].getAttribute('x') || '0') * scale;
          vertices[vi * 3 + 1] = parseFloat(vEls[vi].getAttribute('y') || '0') * scale;
          vertices[vi * 3 + 2] = parseFloat(vEls[vi].getAttribute('z') || '0') * scale;
        }

        const tEls = meshEl.getElementsByTagNameNS('*', 'triangle');
        triangles = new Uint32Array(tEls.length * 3);
        for (let ti = 0; ti < tEls.length; ti++) {
          triangles[ti * 3] = parseInt(tEls[ti].getAttribute('v1') || '0', 10);
          triangles[ti * 3 + 1] = parseInt(tEls[ti].getAttribute('v2') || '0', 10);
          triangles[ti * 3 + 2] = parseInt(tEls[ti].getAttribute('v3') || '0', 10);
        }
      }

      const compEls = obj.getElementsByTagNameNS('*', 'component');
      const components = [];
      for (let ci = 0; ci < compEls.length; ci++) {
        const comp = compEls[ci];
        const pathAttr = comp.getAttribute('p:path') || comp.getAttributeNS('http://schemas.microsoft.com/3dmanufacturing/production/2015/06', 'path');
        components.push({
          objectid: comp.getAttribute('objectid'),
          path: pathAttr ? pathAttr.replace(/^\/+/, '').toLowerCase() : null,
          transform: parseTransformMatrix(comp.getAttribute('transform'))
        });
      }

      objects.set(id, { id, vertices, triangles, components });
    }

    const buildItems = [];
    const itemEls = doc.getElementsByTagNameNS('*', 'item');
    for (let i = 0; i < itemEls.length; i++) {
      const item = itemEls[i];
      const pathAttr = item.getAttribute('p:path') || item.getAttributeNS('http://schemas.microsoft.com/3dmanufacturing/production/2015/06', 'path');
      buildItems.push({
        objectid: item.getAttribute('objectid'),
        path: pathAttr ? pathAttr.replace(/^\/+/, '').toLowerCase() : null,
        transform: parseTransformMatrix(item.getAttribute('transform'))
      });
    }

    return { unit, scale, objects, buildItems };
  }

  async function parse3MF(buffer) {
    const entries = await extractZipEntries(buffer);
    if (entries.size === 0) {
      throw new Error('No .model files found inside this 3MF archive.');
    }

    const parsedModels = new Map();
    for (const [name, xml] of entries.entries()) {
      parsedModels.set(name, parse3MFModelXml(xml));
    }

    // Prefer root 3d/3dmodel.model
    const mainKey = parsedModels.has('3d/3dmodel.model')
      ? '3d/3dmodel.model'
      : Array.from(parsedModels.keys())[0];
    const mainModel = parsedModels.get(mainKey);

    const outCoords = [];
    let partCount = 0;

    function emitObject(modelKey, objectId, transform, depth) {
      if (depth > 8) return;
      const model = parsedModels.get(modelKey);
      if (!model) return;
      const obj = model.objects.get(objectId);
      if (!obj) return;

      if (obj.vertices && obj.triangles && obj.triangles.length > 0) {
        partCount++;
        const v = obj.vertices;
        const t = obj.triangles;
        for (let i = 0; i < t.length; i += 3) {
          const i1 = t[i] * 3;
          const i2 = t[i + 1] * 3;
          const i3 = t[i + 2] * 3;
          if (i1 + 2 >= v.length || i2 + 2 >= v.length || i3 + 2 >= v.length) continue;

          const p1 = applyTransform(v[i1], v[i1 + 1], v[i1 + 2], transform);
          const p2 = applyTransform(v[i2], v[i2 + 1], v[i2 + 2], transform);
          const p3 = applyTransform(v[i3], v[i3 + 1], v[i3 + 2], transform);
          outCoords.push(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]);
        }
      }

      if (obj.components && obj.components.length > 0) {
        for (const comp of obj.components) {
          const nextModelKey = comp.path || modelKey;
          const nextTransform = multiplyTransforms(comp.transform, transform);
          emitObject(nextModelKey, comp.objectid, nextTransform, depth + 1);
        }
      }
    }

    if (mainModel.buildItems.length > 0) {
      for (const item of mainModel.buildItems) {
        emitObject(item.path || mainKey, item.objectid, item.transform, 0);
      }
    } else {
      // Fallback: emit all mesh objects across all model files
      for (const [mKey, model] of parsedModels.entries()) {
        for (const [objId] of model.objects.entries()) {
          emitObject(mKey, objId, null, 0);
        }
      }
    }

    if (outCoords.length < 9) {
      throw new Error('No 3D mesh triangles could be extracted from this 3MF file.');
    }

    return {
      format: '3MF (Archive)',
      objectCount: Math.max(1, partCount),
      unit: mainModel.unit,
      positions: new Float32Array(outCoords)
    };
  }

  /**
   * Compute bounding box, volume, PLA weight estimate, and mesh health metrics.
   */
  function analyzeMesh(parsed, fileSizeBytes, fileName) {
    const pos = parsed.positions;
    const triCount = Math.floor(pos.length / 9);

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let signedVolumeMm3 = 0;
    let degenerateCount = 0;

    // For meshes <= 200k triangles, run exact edge-manifold health check
    const runEdgeCheck = triCount <= 200000;
    const edgeCounts = runEdgeCheck ? new Map() : null;
    const uniqueVerts = runEdgeCheck ? new Set() : null;

    function quantizeVertex(x, y, z) {
      // 0.001 mm quantization for robust vertex welding
      const qx = Math.round(x * 1000);
      const qy = Math.round(y * 1000);
      const qz = Math.round(z * 1000);
      return `${qx},${qy},${qz}`;
    }

    function addEdge(a, b) {
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1);
    }

    for (let i = 0; i < triCount; i++) {
      const o = i * 9;
      const x1 = pos[o],     y1 = pos[o + 1], z1 = pos[o + 2];
      const x2 = pos[o + 3], y2 = pos[o + 4], z2 = pos[o + 5];
      const x3 = pos[o + 6], y3 = pos[o + 7], z3 = pos[o + 8];

      if (x1 < minX) minX = x1; if (x1 > maxX) maxX = x1;
      if (y1 < minY) minY = y1; if (y1 > maxY) maxY = y1;
      if (z1 < minZ) minZ = z1; if (z1 > maxZ) maxZ = z1;

      if (x2 < minX) minX = x2; if (x2 > maxX) maxX = x2;
      if (y2 < minY) minY = y2; if (y2 > maxY) maxY = y2;
      if (z2 < minZ) minZ = z2; if (z2 > maxZ) maxZ = z2;

      if (x3 < minX) minX = x3; if (x3 > maxX) maxX = x3;
      if (y3 < minY) minY = y3; if (y3 > maxY) maxY = y3;
      if (z3 < minZ) minZ = z3; if (z3 > maxZ) maxZ = z3;

      // Signed tetrahedron volume
      signedVolumeMm3 += (
        x1 * (y2 * z3 - y3 * z2) +
        x2 * (y3 * z1 - y1 * z3) +
        x3 * (y1 * z2 - y2 * z1)
      ) / 6.0;

      // Triangle area check for degenerate faces
      const ux = x2 - x1, uy = y2 - y1, uz = z2 - z1;
      const vx = x3 - x1, vy = y3 - y1, vz = z3 - z1;
      const cx = uy * vz - uz * vy;
      const cy = uz * vx - ux * vz;
      const cz = ux * vy - uy * vx;
      const areaSq = cx * cx + cy * cy + cz * cz;
      if (areaSq < 1e-12) {
        degenerateCount++;
      }

      if (runEdgeCheck) {
        const k1 = quantizeVertex(x1, y1, z1);
        const k2 = quantizeVertex(x2, y2, z2);
        const k3 = quantizeVertex(x3, y3, z3);
        uniqueVerts.add(k1);
        uniqueVerts.add(k2);
        uniqueVerts.add(k3);
        if (k1 !== k2) addEdge(k1, k2);
        if (k2 !== k3) addEdge(k2, k3);
        if (k3 !== k1) addEdge(k3, k1);
      }
    }

    let openEdges = 0;
    let nonManifoldEdges = 0;
    if (runEdgeCheck) {
      for (const count of edgeCounts.values()) {
        if (count === 1) openEdges++;
        else if (count > 2) nonManifoldEdges++;
      }
    }

    const sizeX = Math.max(0, maxX - minX);
    const sizeY = Math.max(0, maxY - minY);
    const sizeZ = Math.max(0, maxZ - minZ);
    const volumeCm3 = Math.abs(signedVolumeMm3) / 1000.0;
    // Typical FDM PLA estimate: ~35% effective shell+infill density * 1.24 g/cm³
    const estPlaGramsTypical = volumeCm3 * 1.24 * 0.35;
    const estPlaGramsSolid = volumeCm3 * 1.24;

    const hasMeshIssues = runEdgeCheck && (openEdges > 0 || nonManifoldEdges > 0);
    const healthStatus = !runEdgeCheck
      ? 'skipped'
      : hasMeshIssues
        ? 'warning'
        : 'clean';

    return {
      fileName,
      fileSizeBytes,
      format: parsed.format,
      is3MF: parsed.format.startsWith('3MF'),
      objectCount: parsed.objectCount,
      triangleCount: triCount,
      vertexCount: runEdgeCheck ? uniqueVerts.size : triCount * 3,
      bounds: { minX, minY, minZ, maxX, maxY, maxZ },
      dimensionsMm: { x: sizeX, y: sizeY, z: sizeZ },
      volumeCm3,
      estPlaGramsTypical,
      estPlaGramsSolid,
      health: {
        checked: runEdgeCheck,
        status: healthStatus,
        openEdges,
        nonManifoldEdges,
        degenerateCount
      },
      positions: pos
    };
  }

  /**
   * Check whether a model fits on a given printer build plate (checking 0° and 90° XY rotation).
   */
  function checkPrinterFit(dimensionsMm, preset) {
    const { x, y, z } = dimensionsMm;
    const fitsDirect = x <= preset.x + 0.01 && y <= preset.y + 0.01 && z <= preset.z + 0.01;
    const fitsRotated = y <= preset.x + 0.01 && x <= preset.y + 0.01 && z <= preset.z + 0.01;
    const fits = fitsDirect || fitsRotated;

    const overX = Math.max(0, Math.min(x - preset.x, y - preset.x));
    const overY = Math.max(0, Math.min(y - preset.y, x - preset.y));
    const overZ = Math.max(0, z - preset.z);
    const maxOverflow = Math.max(
      fitsDirect ? 0 : Math.max(x - preset.x, y - preset.y, z - preset.z),
      0
    );
    const bestOverflow = Math.min(
      Math.max(0, x - preset.x, y - preset.y, z - preset.z),
      Math.max(0, y - preset.x, x - preset.y, z - preset.z)
    );

    return {
      fits,
      needsRotation: !fitsDirect && fitsRotated,
      overflowMm: Math.max(0, bestOverflow),
      overZ: overZ > 0.01,
      overXY: (overX > 0.01 || overY > 0.01 || (!fits && overZ <= 0.01))
    };
  }

  /**
   * Built-in sample printable bracket (100% manifold watertight L-profile extrusion) for 1-click testing.
   */
  function createSampleBracketMesh() {
    // 6-vertex CCW L-profile in (y, z) extruded from x = -45 to x = +45 (90 x 60 x 68 mm)
    const prof = [
      [-30, 0],  // 0
      [30, 0],   // 1
      [30, 68],  // 2
      [14, 68],  // 3
      [14, 12],  // 4
      [-30, 12]  // 5
    ];
    const x0 = -45, x1 = 45;
    const coords = [];

    function tri(a, b, c) {
      coords.push(...a, ...b, ...c);
    }

    const capTris = [
      [0, 1, 4],
      [0, 4, 5],
      [1, 2, 3],
      [1, 3, 4]
    ];

    // +X cap (outward normal +X)
    for (const [i, j, k] of capTris) {
      tri([x1, prof[i][0], prof[i][1]], [x1, prof[j][0], prof[j][1]], [x1, prof[k][0], prof[k][1]]);
    }
    // -X cap (outward normal -X, reversed winding)
    for (const [i, j, k] of capTris) {
      tri([x0, prof[i][0], prof[i][1]], [x0, prof[k][0], prof[k][1]], [x0, prof[j][0], prof[j][1]]);
    }
    // 6 extruded side quads (each 2 triangles)
    for (let i = 0; i < prof.length; i++) {
      const next = (i + 1) % prof.length;
      const a0 = [x0, prof[i][0], prof[i][1]];
      const b0 = [x0, prof[next][0], prof[next][1]];
      const b1 = [x1, prof[next][0], prof[next][1]];
      const a1 = [x1, prof[i][0], prof[i][1]];
      tri(a0, b0, b1);
      tri(a0, b1, a1);
    }

    return analyzeMesh(
      {
        format: 'STL (Sample)',
        objectCount: 1,
        unit: 'millimeter',
        positions: new Float32Array(coords)
      },
      84 + (coords.length / 9) * 50,
      'sample-mount-bracket.stl'
    );
  }

  async function parseAndAnalyzeFile(file) {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const buffer = await file.arrayBuffer();
    let parsed;

    if (ext === '3mf') {
      parsed = await parse3MF(buffer);
    } else if (ext === 'stl') {
      parsed = parseSTL(buffer);
    } else {
      // Sniff ZIP magic header PK\x03\x04 for 3MF
      const header = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
      if (header[0] === 0x50 && header[1] === 0x4b) {
        parsed = await parse3MF(buffer);
      } else {
        parsed = parseSTL(buffer);
      }
    }

    return analyzeMesh(parsed, file.size, file.name);
  }

  global.MeshInspectorCore = {
    PRINTER_PRESETS,
    parseSTL,
    parse3MF,
    analyzeMesh,
    checkPrinterFit,
    createSampleBracketMesh,
    parseAndAnalyzeFile
  };
})(typeof window !== 'undefined' ? window : globalThis);
