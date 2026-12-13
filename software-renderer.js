/* Canvas software renderer for the same Three.js scene when WebGL is unavailable.
 * The cabinet remains a real projected 3D mesh. Affine triangle mapping also
 * reproduces the texture treatment of early console hardware.
 */
(function () {
  'use strict';
  const T = window.THREE;
  class InfernalSoftwareRenderer {
    constructor() {
      this.isSoftwareRenderer = true;
      this.domElement = document.createElement('canvas');
      this.context = this.domElement.getContext('2d', {alpha: false});
      if (!this.context) throw new Error('Canvas 2D is unavailable');
      this.shadowMap = {enabled: false, autoUpdate: false, needsUpdate: false};
      this.info = {render: {calls: 0, triangles: 0}};
      this._clear = '#15120f';
      this._tints = new WeakMap();
      this._patterns = new WeakMap();
      this._pixelTextures = new WeakMap();
      this._meshRecords = new WeakMap(); this._previousRecords = new Set(); this._frameNumber = 0;
      this._lastFrame = -Infinity;
      this._view = new T.Matrix4();
      this._modelView = new T.Matrix4();
      this._normal = new T.Matrix3();
      this._light = new T.Vector3(-.42, .76, .68).normalize();
      this._color = new T.Color();
      this._size = {width: 480, height: 600};
    }
    setPixelRatio() {}
    setClearColor(color) { this._clear = '#' + new T.Color(color).getHexString(); }
    setSize(width, height, updateStyle = true) {
      const scale = Math.min(1, 600 / height, 520 / width);
      const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
      if (this.domElement.width !== w) this.domElement.width = w;
      if (this.domElement.height !== h) this.domElement.height = h;
      this._size = {width: w, height: h};
      if (updateStyle) { this.domElement.style.width = width + 'px'; this.domElement.style.height = height + 'px'; }
      this._lastFrame = -Infinity;
    }
    _image(material) {
      const map = material.map, image = map && map.image;
      if (!image || !(image.width || image.videoWidth)) return null;
      const tint = material.color ? material.color.getHexString() : 'ffffff';
      if (tint === 'ffffff') return image;
      let entry = this._tints.get(material);
      const key = map.version + ':' + tint;
      if (!entry || entry.key !== key || entry.image !== image) {
        const canvas = entry ? entry.canvas : document.createElement('canvas');
        canvas.width = image.width; canvas.height = image.height;
        const c = canvas.getContext('2d'); c.imageSmoothingEnabled = false;
        c.drawImage(image, 0, 0);
        c.globalCompositeOperation = 'multiply'; c.fillStyle = '#' + tint;
        c.fillRect(0, 0, canvas.width, canvas.height);
        c.globalCompositeOperation = 'destination-in'; c.drawImage(image, 0, 0);
        c.globalCompositeOperation = 'source-over';
        entry = {key, image, canvas}; this._tints.set(material, entry);
      }
      return entry.canvas;
    }
    _project(v, projection, width, height) {
      const e = projection.elements;
      const w = e[3] * v.x + e[7] * v.y + e[11] * v.z + e[15];
      return {x: (1 + (e[0] * v.x + e[4] * v.y + e[8] * v.z + e[12]) / w) * width / 2,
        y: (1 - (e[1] * v.x + e[5] * v.y + e[9] * v.z + e[13]) / w) * height / 2,
        z: v.z, u: v.u, v: v.v};
    }
    _clipNear(vertices, near) {
      const result = [];
      for (let i = 0; i < vertices.length; i++) {
        const a = vertices[i], b = vertices[(i + 1) % vertices.length];
        const insideA = a.z <= -near, insideB = b.z <= -near;
        if (insideA) result.push(a);
        if (insideA !== insideB) {
          const t = (-near - a.z) / (b.z - a.z);
          result.push({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: -near,
            u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t});
        }
      }
      return result;
    }
    render(scene, camera) {
      const now = performance.now();
      if (now - this._lastFrame < 32) return;
      this._lastFrame = now;
      const c = this.context, {width, height} = this._size;
      c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
      c.globalCompositeOperation = 'source-over'; c.imageSmoothingEnabled = false;
      c.fillStyle = this._clear; c.fillRect(0, 0, width, height);
      scene.updateMatrixWorld(); camera.updateMatrixWorld();
      this._view.copy(camera.matrixWorldInverse);
      const queue = [], lineQueue = [], records = new Set();
      const frameNumber = ++this._frameNumber;
      const cameraKey = this._view.elements.join(',') + camera.projectionMatrix.elements.join(',') + ':' + width + ':' + height;
      let staticDirty = !this._basePixels || this._baseCameraKey !== cameraKey;
      const light = this._light.clone().transformDirection(this._view);
      scene.traverseVisible(object => {
        if (!object.isMesh && !object.isLine) return;
        const geometry = object.geometry, positions = geometry && geometry.attributes.position;
        if (!positions) return;
        const uv = geometry.attributes.uv, index = geometry.index;
        this._modelView.multiplyMatrices(this._view, object.matrixWorld);
        const matrix = this._modelView.elements;
        let record = null;
        if (object.isMesh) {
          const geometryKey = object.matrixWorld.elements.join(',') + ':' + geometry.id + ':' + positions.version + ':' + (uv ? uv.version : 0);
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          const contentKey = materials.map(m => m.id + ':' + (m.map ? m.map.version : -1) + ':' + m.opacity + ':' + m.visible).join('|');
          record = this._meshRecords.get(object);
          if (!record) {
            record = {geometryKey, contentKey, dynamic: !!this._basePixels};
            this._meshRecords.set(object, record);
          } else if (record.geometryKey !== geometryKey || record.contentKey !== contentKey) {
            if (!record.dynamic) { record.dynamic = true; staticDirty = true; }
          }
          record.seen = frameNumber; records.add(record);
          if (record.triangles && record.geometryKey === geometryKey && record.cameraKey === cameraKey) {
            record.contentKey = contentKey;
            queue.push(...record.triangles);
            return;
          }
          record.geometryKey = geometryKey; record.contentKey = contentKey; record.cameraKey = cameraKey;
          record.triangles = [];
        }
        const vertices = new Array(positions.count);
        for (let i = 0; i < positions.count; i++) {
          const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
          vertices[i] = {x: matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12],
            y: matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13],
            z: matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14],
            u: uv ? uv.getX(i) : 0, v: uv ? uv.getY(i) : 0};
        }
        const count = index ? index.count : positions.count;
        const start = geometry.drawRange.start || 0, end = Math.min(count, start + geometry.drawRange.count);
        if (object.isLine) {
          const material = object.material;
          for (let i = start; i < end - 1; i += object.isLineSegments ? 2 : 1) {
            const a = vertices[index ? index.getX(i) : i], b = vertices[index ? index.getX(i + 1) : i + 1];
            if (a.z > -camera.near || b.z > -camera.near) continue;
            lineQueue.push({a: this._project(a, camera.projectionMatrix, width, height), b: this._project(b, camera.projectionMatrix, width, height), material});
          }
          return;
        }
        if (!geometry.boundingSphere) geometry.computeBoundingSphere();
        const background = geometry.boundingSphere.radius > 15;
        const groups = Array.isArray(object.material) ? geometry.groups : null;
        for (let i = start; i + 2 < end; i += 3) {
          const group = groups && groups.find(g => i >= g.start && i < g.start + g.count);
          const material = groups ? object.material[group ? group.materialIndex : 0] : object.material;
          if (!material || material.visible === false || material.opacity <= 0) continue;
          const a = vertices[index ? index.getX(i) : i], b = vertices[index ? index.getX(i + 1) : i + 1], d = vertices[index ? index.getX(i + 2) : i + 2];
          if (a.z < -camera.far && b.z < -camera.far && d.z < -camera.far) continue;
          const polygon = this._clipNear([a, b, d], Math.max(camera.near, .06));
          if (polygon.length < 3) continue;
          const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
          const vx = d.x - a.x, vy = d.y - a.y, vz = d.z - a.z;
          let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          const normalLength = Math.hypot(nx, ny, nz) || 1;
          nx /= normalLength; ny /= normalLength; nz /= normalLength;
          const brightness = material.isMeshBasicMaterial ? 1 : .55 + Math.max(0, nx * light.x + ny * light.y + nz * light.z) * .49 + Math.max(0, ny) * .12 + (material.emissiveIntensity || 0) * .12;
          for (let j = 1; j < polygon.length - 1; j++) {
            const p = [polygon[0], polygon[j], polygon[j + 1]].map(v => this._project(v, camera.projectionMatrix, width, height));
            const area = (p[1].x - p[0].x) * (p[2].y - p[0].y) - (p[1].y - p[0].y) * (p[2].x - p[0].x);
            if (Math.abs(area) < .015) continue;
            if (material.side === T.FrontSide && area >= 0) continue;
            if (material.side === T.BackSide && area <= 0) continue;
            if (p.every(v => v.x < 0) || p.every(v => v.y < 0) || p.every(v => v.x > width) || p.every(v => v.y > height)) continue;
            const triangle = {p, material, brightness, z: (polygon[0].z + polygon[j].z + polygon[j + 1].z) / 3, background, record};
            queue.push(triangle); record.triangles.push(triangle);
          }
        }
      });
      if (!this._frame || this._frame.width !== width || this._frame.height !== height) {
        this._frame = c.createImageData(width, height);
        this._pixels = new Uint32Array(this._frame.data.buffer);
        this._depth = new Float32Array(width * height);
      }
      for (const record of this._previousRecords) if (record.seen !== frameNumber && !record.dynamic) { record.dynamic = true; staticDirty = true; }
      this._previousRecords = records;
      const clear = parseInt(this._clear.slice(1), 16);
      // Unchanged meshes are rasterized once. Moving reels and animated displays
      // are then drawn over a copy of both the color and depth buffers.
      queue.sort((a, b) => Number(!!a.material.transparent) - Number(!!b.material.transparent) || (a.material.transparent ? a.z - b.z : b.z - a.z));
      if (staticDirty) {
        this._pixels.fill((255 << 24) | ((clear & 255) << 16) | (clear & 65280) | ((clear >>> 16) & 255));
        this._depth.fill(-Infinity);
        for (const triangle of queue) if (!triangle.record.dynamic) this._rasterTriangle(triangle);
        this._basePixels = this._pixels.slice(); this._baseDepth = this._depth.slice(); this._baseCameraKey = cameraKey;
      } else { this._pixels.set(this._basePixels); this._depth.set(this._baseDepth); }
      for (const triangle of queue) if (triangle.record.dynamic) this._rasterTriangle(triangle);
      for (const line of lineQueue) this._rasterLine(line);
      c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
      c.putImageData(this._frame, 0, 0);
      this.info.render.calls = queue.length; this.info.render.triangles = queue.length;
    }
    _textureData(map) {
      const image = map && map.image;
      if (!image || !image.width || !image.height) return null;
      let entry = this._pixelTextures.get(map);
      if (entry && entry.version === map.version && entry.image === image) return entry;
      let canvas, ctx;
      if (image.getContext) { canvas = image; ctx = image.getContext('2d'); }
      else {
        canvas = entry && entry.canvas ? entry.canvas : document.createElement('canvas');
        canvas.width = image.width; canvas.height = image.height;
        ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
      }
      entry = {image, canvas, version: map.version, width: image.width, height: image.height, data: ctx.getImageData(0, 0, image.width, image.height).data};
      this._pixelTextures.set(map, entry); return entry;
    }
    _rasterTriangle({p, material, brightness}) {
      const a=p[0], b=p[1], c=p[2], width=this._size.width, height=this._size.height;
      const xmin=Math.max(0,Math.floor(Math.min(a.x,b.x,c.x))), xmax=Math.min(width-1,Math.ceil(Math.max(a.x,b.x,c.x)));
      const ymin=Math.max(0,Math.floor(Math.min(a.y,b.y,c.y))), ymax=Math.min(height-1,Math.ceil(Math.max(a.y,b.y,c.y)));
      const denominator=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);
      if (Math.abs(denominator)<.000001 || xmin>xmax || ymin>ymax) return;
      const w0x=(b.y-c.y)/denominator, w0y=(c.x-b.x)/denominator;
      const w1x=(c.y-a.y)/denominator, w1y=(a.x-c.x)/denominator;
      const first0=w0x*(xmin+.5-c.x)+w0y*(ymin+.5-c.y);
      const first1=w1x*(xmin+.5-c.x)+w1y*(ymin+.5-c.y);
      const za=-1/a.z, zb=-1/b.z, zc=-1/c.z;
      const z0=za-zc, z1=zb-zc, zdx=z0*w0x+z1*w1x;
      const texture=this._textureData(material.map), map=material.map;
      let uv=null;
      if (texture) {
        if(map.matrixAutoUpdate)map.updateMatrix();
        const m=map.matrix.elements;
        uv=p.map(v=>{const u=m[0]*v.u+m[3]*v.v+m[6], vv=m[1]*v.u+m[4]*v.v+m[7];return [u*texture.width,(map.flipY?1-vv:vv)*texture.height];});
      }
      const color=material.color?material.color.getHex():0xffffff;
      const mr=((color>>>16)&255)/255*brightness, mg=((color>>>8)&255)/255*brightness, mb=(color&255)/255*brightness;
      const solid=this._color.copy(material.color || new T.Color(0xffffff)).multiplyScalar(brightness).getHex();
      const sr=(solid>>>16)&255, sg=(solid>>>8)&255, sb=solid&255;
      const opacity=material.opacity==null?1:material.opacity;
      const pixels=this._pixels, depth=this._depth;
      let u0=0,u1=0,v0=0,v1=0,udx=0,vdx=0;
      if(uv){u0=uv[0][0]-uv[2][0];u1=uv[1][0]-uv[2][0];v0=uv[0][1]-uv[2][1];v1=uv[1][1]-uv[2][1];udx=u0*w0x+u1*w1x;vdx=v0*w0x+v1*w1x;}
      for(let y=ymin;y<=ymax;y++) {
        let wa=first0+(y-ymin)*w0y, wb=first1+(y-ymin)*w1y;
        let z=zc+wa*z0+wb*z1;
        let u=uv?uv[2][0]+wa*u0+wb*u1:0, v=uv?uv[2][1]+wa*v0+wb*v1:0;
        for(let x=xmin, at=y*width+xmin;x<=xmax;x++,at++,wa+=w0x,wb+=w1x,z+=zdx,u+=udx,v+=vdx) {
          if(wa<-.00001||wb<-.00001||wa+wb>1.00001||z<depth[at])continue;
          let r=sr,g=sg,blue=sb,alpha=opacity;
          if(texture) {
            let tx=Math.floor(u),ty=Math.floor(v);
            tx=map.wrapS===T.RepeatWrapping?((tx%texture.width)+texture.width)%texture.width:Math.max(0,Math.min(texture.width-1,tx));
            ty=map.wrapT===T.RepeatWrapping?((ty%texture.height)+texture.height)%texture.height:Math.max(0,Math.min(texture.height-1,ty));
            const ti=(ty*texture.width+tx)*4, data=texture.data;
            alpha*=data[ti+3]/255;if(alpha<.004)continue;
            r=Math.min(255,Math.round(data[ti]*mr));g=Math.min(255,Math.round(data[ti+1]*mg));blue=Math.min(255,Math.round(data[ti+2]*mb));
          }
          if(alpha<.999) {
            const previous=pixels[at], inv=1-alpha;
            r=Math.round(r*alpha+(previous&255)*inv);g=Math.round(g*alpha+((previous>>>8)&255)*inv);blue=Math.round(blue*alpha+((previous>>>16)&255)*inv);
          }
          pixels[at]=((255<<24)|(blue<<16)|(g<<8)|r)>>>0;
          if(material.depthWrite!==false)depth[at]=z;
        }
      }
    }
    _rasterLine({a,b,material}) {
      const width=this._size.width,height=this._size.height;
      const steps=Math.ceil(Math.max(Math.abs(b.x-a.x),Math.abs(b.y-a.y)));
      if(!steps)return;
      const color=material.color.getHex(), packed=((255<<24)|((color&255)<<16)|(color&65280)|((color>>>16)&255))>>>0;
      const za=-1/a.z,zb=-1/b.z;
      for(let i=0;i<=steps;i++) {
        const k=i/steps,x=Math.round(a.x+(b.x-a.x)*k),y=Math.round(a.y+(b.y-a.y)*k);
        if(x<0||y<0||x>=width||y>=height)continue;
        const at=y*width+x,z=za+(zb-za)*k;
        if(z>=this._depth[at]-.00012)this._pixels[at]=packed;
      }
    }
    dispose() { this.context = null; this._tints = new WeakMap(); this._patterns = new WeakMap(); this._pixelTextures = new WeakMap(); this._frame = this._pixels = this._depth = this._basePixels = this._baseDepth = null; this._previousRecords.clear(); }
  }
  window.InfernalSoftwareRenderer = InfernalSoftwareRenderer;
})();
