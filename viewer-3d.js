/**
 * STL & 3MF Quick Inspector — Lightweight Zero-Dependency Canvas 3D Renderer
 * Renders interactive shaded / wireframe 3D preview with drag orbit & zoom.
 * License: MIT
 */

(function (global) {
  'use strict';

  class MeshCanvasViewer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.tris = [];
      this.yaw = -0.68;
      this.pitch = 0.52;
      this.zoom = 1.0;
      this.wireframe = false;
      this.dragging = false;
      this.lastX = 0;
      this.lastY = 0;
      this.boundSize = 1;

      this._bindEvents();
      this.resize();
      this.renderEmpty();
    }

    _bindEvents() {
      const c = this.canvas;
      c.addEventListener('pointerdown', (e) => {
        this.dragging = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        c.setPointerCapture(e.pointerId);
      });

      c.addEventListener('pointermove', (e) => {
        if (!this.dragging) return;
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        this.yaw += dx * 0.011;
        this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + dy * 0.011));
        this.render();
      });

      const endDrag = () => { this.dragging = false; };
      c.addEventListener('pointerup', endDrag);
      c.addEventListener('pointercancel', endDrag);

      c.addEventListener('wheel', (e) => {
        if (this.tris.length === 0) return;
        e.preventDefault();
        const factor = e.deltaY > 0 ? 0.92 : 1.08;
        this.zoom = Math.max(0.4, Math.min(3.5, this.zoom * factor));
        this.render();
      }, { passive: false });

      c.addEventListener('dblclick', () => {
        this.resetView();
      });
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = this.canvas.getBoundingClientRect();
      const w = Math.max(240, Math.round(rect.width || 400));
      const h = Math.max(180, Math.round(rect.height || 220));
      this.canvas.width = w * dpr;
      this.canvas.height = h * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.width = w;
      this.height = h;
      if (this.tris.length > 0) this.render();
      else this.renderEmpty();
    }

    setWireframe(enabled) {
      this.wireframe = Boolean(enabled);
      this.render();
    }

    resetView() {
      this.yaw = -0.68;
      this.pitch = 0.52;
      this.zoom = 1.0;
      this.render();
    }

    loadMesh(analysis) {
      const pos = analysis.positions;
      const b = analysis.bounds;
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;
      const cz = (b.minZ + b.maxZ) / 2;
      const maxDim = Math.max(
        analysis.dimensionsMm.x,
        analysis.dimensionsMm.y,
        analysis.dimensionsMm.z,
        1e-4
      );
      this.boundSize = maxDim;

      const totalTris = Math.floor(pos.length / 9);
      // Cap preview draw count to 12,000 triangles for silky 60fps software rendering
      const maxRenderTris = 12000;
      const step = totalTris > maxRenderTris ? Math.ceil(totalTris / maxRenderTris) : 1;

      const tris = [];
      const inv = 1.0 / maxDim;

      for (let i = 0; i < totalTris; i += step) {
        const o = i * 9;
        // Convert 3D printing Z-up to viewer Y-up: (x, z, -y)
        const x1 = (pos[o] - cx) * inv;
        const y1 = (pos[o + 2] - cz) * inv;
        const z1 = -(pos[o + 1] - cy) * inv;

        const x2 = (pos[o + 3] - cx) * inv;
        const y2 = (pos[o + 5] - cz) * inv;
        const z2 = -(pos[o + 4] - cy) * inv;

        const x3 = (pos[o + 6] - cx) * inv;
        const y3 = (pos[o + 8] - cz) * inv;
        const z3 = -(pos[o + 7] - cy) * inv;

        // Precompute unit normal
        const ux = x2 - x1, uy = y2 - y1, uz = z2 - z1;
        const vx = x3 - x1, vy = y3 - y1, vz = z3 - z1;
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const nLen = Math.hypot(nx, ny, nz);
        if (nLen < 1e-9) continue;
        nx /= nLen; ny /= nLen; nz /= nLen;

        tris.push([x1, y1, z1, x2, y2, z2, x3, y3, z3, nx, ny, nz]);
      }

      this.tris = tris;
      this.resetView();
    }

    renderEmpty() {
      const ctx = this.ctx;
      const w = this.width || 400;
      const h = this.height || 220;
      ctx.clearRect(0, 0, w, h);

      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#24211c');
      grad.addColorStop(1, '#181612');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Subtle isometric grid hint
      ctx.strokeStyle = 'rgba(226, 180, 92, 0.12)';
      ctx.lineWidth = 1;
      for (let i = -4; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo(w / 2 + i * 28 - 80, h * 0.72 + i * 10);
        ctx.lineTo(w / 2 + i * 28 + 80, h * 0.72 - 42 + i * 10);
        ctx.stroke();
      }
    }

    render() {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;

      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#26231e');
      grad.addColorStop(1, '#191713');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      if (this.tris.length === 0) {
        this.renderEmpty();
        return;
      }

      const cosY = Math.cos(this.yaw), sinY = Math.sin(this.yaw);
      const cosP = Math.cos(this.pitch), sinP = Math.sin(this.pitch);
      const scale = Math.min(w, h) * 0.62 * this.zoom;
      const cx = w * 0.5;
      const cy = h * 0.52;
      const camDist = 2.6;

      // Draw subtle build-plate reference grid at y = -0.52
      this._drawGrid(ctx, cosY, sinY, cosP, sinP, scale, cx, cy, camDist);

      // Transform & sort triangles (painter's algorithm)
      const projected = [];
      for (let i = 0; i < this.tris.length; i++) {
        const t = this.tris[i];

        // Rotate vertices
        const rx1 = t[0] * cosY + t[2] * sinY;
        const rz1 = -t[0] * sinY + t[2] * cosY;
        const ry1 = t[1] * cosP - rz1 * sinP;
        const fz1 = t[1] * sinP + rz1 * cosP;

        const rx2 = t[3] * cosY + t[5] * sinY;
        const rz2 = -t[3] * sinY + t[5] * cosY;
        const ry2 = t[4] * cosP - rz2 * sinP;
        const fz2 = t[4] * sinP + rz2 * cosP;

        const rx3 = t[6] * cosY + t[8] * sinY;
        const rz3 = -t[6] * sinY + t[8] * cosY;
        const ry3 = t[7] * cosP - rz3 * sinP;
        const fz3 = t[7] * sinP + rz3 * cosP;

        // Perspective projection
        const d1 = camDist / Math.max(0.3, camDist - fz1);
        const d2 = camDist / Math.max(0.3, camDist - fz2);
        const d3 = camDist / Math.max(0.3, camDist - fz3);

        const sx1 = cx + rx1 * scale * d1;
        const sy1 = cy - ry1 * scale * d1;
        const sx2 = cx + rx2 * scale * d2;
        const sy2 = cy - ry2 * scale * d2;
        const sx3 = cx + rx3 * scale * d3;
        const sy3 = cy - ry3 * scale * d3;

        // Rotate normal for directional lighting
        const rnx = t[9] * cosY + t[11] * sinY;
        const rnz = -t[9] * sinY + t[11] * cosY;
        const rny = t[10] * cosP - rnz * sinP;
        const fnz = t[10] * sinP + rnz * cosP;

        // Two-sided warm studio light
        const light = Math.abs(rnx * 0.35 + rny * 0.65 + fnz * 0.67);
        const depth = (fz1 + fz2 + fz3) / 3;
        projected.push({ sx1, sy1, sx2, sy2, sx3, sy3, depth, light });
      }

      projected.sort((a, b) => a.depth - b.depth);

      if (this.wireframe) {
        ctx.strokeStyle = 'rgba(226, 180, 92, 0.72)';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        for (let i = 0; i < projected.length; i++) {
          const p = projected[i];
          ctx.moveTo(p.sx1, p.sy1);
          ctx.lineTo(p.sx2, p.sy2);
          ctx.lineTo(p.sx3, p.sy3);
          ctx.closePath();
        }
        ctx.stroke();
      } else {
        for (let i = 0; i < projected.length; i++) {
          const p = projected[i];
          const shade = 0.32 + p.light * 0.68;
          // Warm MeshTooly bronze-gold ceramic material
          const r = Math.round(232 * shade);
          const g = Math.round(188 * shade);
          const b = Math.round(108 * shade);
          ctx.fillStyle = `rgb(${r},${g},${b})`;
          ctx.strokeStyle = `rgba(32, 30, 26, ${projected.length > 2500 ? 0.08 : 0.22})`;
          ctx.lineWidth = 0.6;
          ctx.beginPath();
          ctx.moveTo(p.sx1, p.sy1);
          ctx.lineTo(p.sx2, p.sy2);
          ctx.lineTo(p.sx3, p.sy3);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    _drawGrid(ctx, cosY, sinY, cosP, sinP, scale, cx, cy, camDist) {
      const y = -0.52;
      const half = 0.65;
      const lines = 6;
      ctx.strokeStyle = 'rgba(226, 180, 92, 0.14)';
      ctx.lineWidth = 1;

      const proj = (x, yy, z) => {
        const rx = x * cosY + z * sinY;
        const rz = -x * sinY + z * cosY;
        const ry = yy * cosP - rz * sinP;
        const fz = yy * sinP + rz * cosP;
        const d = camDist / Math.max(0.3, camDist - fz);
        return [cx + rx * scale * d, cy - ry * scale * d];
      };

      ctx.beginPath();
      for (let i = 0; i <= lines; i++) {
        const t = -half + (i / lines) * half * 2;
        const [ax, ay] = proj(t, y, -half);
        const [bx, by] = proj(t, y, half);
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);

        const [cx1, cy1] = proj(-half, y, t);
        const [dx1, dy1] = proj(half, y, t);
        ctx.moveTo(cx1, cy1);
        ctx.lineTo(dx1, dy1);
      }
      ctx.stroke();
    }
  }

  global.MeshCanvasViewer = MeshCanvasViewer;
})(typeof window !== 'undefined' ? window : globalThis);
