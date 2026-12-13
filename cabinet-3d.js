/* Abandon All Hope — procedural PS1 cabinet, v0.5.
 * Rendering only: outcomes, persistence and all money remain in the game engine.
 * THREE r160 is vendored beside this file. No model or texture downloads.
 */
(function () {
  'use strict';
  const T = window.THREE;
  const TAU = Math.PI * 2, PANELS = 16, STEP = TAU / PANELS;
  const RADIUS = 1.32, REEL_Y = 3.03, REEL_Z = -.65;
  const mod = (a, n) => ((a % n) + n) % n;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const cash = (n) => '$' + ((Number(n) || 0) / 100).toFixed(2);

  class InfernalCabinet {
    constructor(options) {
      if (!T) throw new Error('Three.js is unavailable');
      this.options = options;
      this.mount = options.mount;
      this.state = {positions: [0, 0, 0, 0, 0], landed: [true, true, true, true, true], mode: 'base', bet: 100, credits: 0, win: 0, strips: [], wins: [], lines: [], jackpots: []};
      this.view = 'play';
      this.yaw = .065; this.pitch = .055; this.distance = 11.7;
      this.goalYaw = this.yaw; this.goalPitch = this.pitch;
      this.pickables = []; this.hitTargets = {}; this.ownedTextures = [];
      this._renderCount = 0; this._lastRender = 0; this._surfaceCache = {};
      try {
        this.renderer = new T.WebGLRenderer({antialias: false, alpha: false, powerPreference: 'high-performance'});
      } catch (error) {
        if (!window.InfernalSoftwareRenderer) throw error;
        this.renderer = new window.InfernalSoftwareRenderer({antialias: false, alpha: false});
      }
      this.isSoftware = !!this.renderer.isSoftwareRenderer;
      this.renderer.setPixelRatio(1);
      this.renderer.outputColorSpace = T.SRGBColorSpace;
      this.renderer.toneMapping = T.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.22;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = T.PCFShadowMap;
      this.renderer.setClearColor(0x15120f);
      this.canvas = this.renderer.domElement;
      this.canvas.className = 'cabinet-webgl';
      this.canvas.setAttribute('aria-label', 'Three dimensional Abandon All Hope slot machine. Use the controls below or tap its physical buttons.');
      this.canvas.setAttribute('role', 'img');
      Object.assign(this.canvas.style, {display: 'block', width: '100%', height: '100%', imageRendering: 'pixelated', touchAction: 'pan-y'});
      this.mount.appendChild(this.canvas);
      this.scene = new T.Scene();
      this.scene.fog = new T.Fog(0x15120f, 13, 29);
      this.camera = new T.PerspectiveCamera(39, 4 / 5, .1, 50);
      this.target = new T.Vector3(0, 3.43, -.05);
      this.raycaster = new T.Raycaster();
      this.pointer = new T.Vector2();
      this._materials();
      this._room();
      this.machine = new T.Group(); this.machine.name = 'abandon-all-hope-cabinet';
      this.scene.add(this.machine);
      this._cabinet(); this._reels(); this._lighting(); this._events();
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(this.mount);
      this._visibility = () => { this._lastRender = 0; };
      document.addEventListener('visibilitychange', this._visibility);
      this.resize();
    }

    _mat(color, metalness = 0, roughness = 1) {
      return new T.MeshStandardMaterial({color, metalness, roughness, flatShading: true, dithering: true});
    }
    _materials() {
      this.mat = {
        wood: this._mat(0x5c3e29, .05, .86), woodDark: this._mat(0x2d211b, .06, .93), woodLight: this._mat(0x795537, .1, .82),
        brass: this._mat(0x92724a, .65, .63), brassLight: this._mat(0xc8a268, .68, .48), bronze: this._mat(0x3c3026, .6, .72),
        iron: this._mat(0x292b29, .7, .63), black: this._mat(0x0c100f, .2, .86), red: this._mat(0x622b24, .18, .8),
        ivory: this._mat(0xd2b88a, .02, .9), rubber: this._mat(0x141513, 0, 1), green: this._mat(0x465c49, .2, .7),
        lit: new T.MeshBasicMaterial({color: 0xe5b56b}), redLit: new T.MeshBasicMaterial({color: 0xa3412c}),
        reelEdge: this._mat(0xb3a487, .62, .46), reelBody: this._mat(0x35302a, .3, .7)
      };
      const grain = this._canvas(64, 128), c = grain.getContext('2d');
      c.fillStyle = '#715035'; c.fillRect(0, 0, 64, 128);
      let seed = 1300;
      const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let i = 0; i < 290; i++) {
        c.fillStyle = i % 3 ? 'rgba(25,17,12,.22)' : 'rgba(205,159,94,.17)';
        c.fillRect(Math.floor(random() * 64), Math.floor(random() * 128), 1 + Math.floor(random() * 2), 6 + Math.floor(random() * 32));
      }
      const texture = this._texture(grain); texture.wrapS = texture.wrapT = T.RepeatWrapping;
      texture.repeat.set(2, 2);
      this.mat.wood.map = texture; this.mat.wood.color.setHex(0xc4ac8d);
      this.mat.woodDark.map = texture; this.mat.woodLight.map = texture;
    }
    _canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
    _texture(canvas) {
      const texture = new T.CanvasTexture(canvas);
      texture.colorSpace = T.SRGBColorSpace;
      texture.magFilter = T.NearestFilter; texture.minFilter = T.NearestFilter;
      texture.generateMipmaps = false; texture.anisotropy = 1;
      this.ownedTextures.push(texture); return texture;
    }
    _box(w, h, d, x, y, z, mat, parent = this.machine) {
      const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh); return mesh;
    }
    _cylinder(r1, r2, h, x, y, z, mat, sides = 8, parent = this.machine) {
      const mesh = new T.Mesh(new T.CylinderGeometry(r1, r2, h, sides), mat);
      mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh); return mesh;
    }
    _surface(canvas, w, h, x, y, z, name, parent = this.machine) {
      const texture = this._texture(canvas);
      const mesh = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({map: texture, toneMapped: false}));
      mesh.position.set(x, y, z); parent.add(mesh);
      if (name) { mesh.name = name; this.hitTargets[name] = mesh; }
      return {canvas, ctx: canvas.getContext('2d'), texture, mesh};
    }
    _label(text, w, h, x, y, z, opts = {}) {
      const canvas = this._canvas(opts.width || 256, opts.height || 64), c = canvas.getContext('2d');
      c.fillStyle = opts.bg || '#1d1a15'; c.fillRect(0, 0, canvas.width, canvas.height);
      c.strokeStyle = opts.border || '#806d50'; c.lineWidth = 2; c.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
      c.fillStyle = opts.color || '#d7bc87'; c.font = (opts.bold === false ? '' : 'bold ') + (opts.fontSize || 22) + 'px ' + (opts.font || 'monospace');
      c.textAlign = 'center'; c.textBaseline = 'middle';
      const lines = Array.isArray(text) ? text : [text];
      lines.forEach((line, i) => c.fillText(line, canvas.width / 2, canvas.height / 2 + (i - (lines.length - 1) / 2) * (opts.lineHeight || 25), canvas.width - 16));
      return this._surface(canvas, w, h, x, y, z, opts.name);
    }
    _interact(mesh, action) {
      mesh.userData.action = action; this.pickables.push(mesh); this.hitTargets[action] = mesh;
      mesh.name = action; return mesh;
    }
    _bolt(x, y, z, r = .045) {
      const bolt = this._cylinder(r, r, .045, x, y, z, this.mat.brass, 6);
      bolt.rotation.x = Math.PI / 2;
      this._box(r * 1.2, .012, .008, x, y, z + .026, this.mat.black);
    }
    _frame(x, y, z, w, h, rail = .10, mat = this.mat.brass) {
      this._box(w + rail * 2, rail, .16, x, y + h / 2 + rail / 2, z, mat);
      this._box(w + rail * 2, rail, .16, x, y - h / 2 - rail / 2, z, mat);
      this._box(rail, h, .16, x - w / 2 - rail / 2, y, z, mat);
      this._box(rail, h, .16, x + w / 2 + rail / 2, y, z, mat);
    }

    _room() {
      const floor = new T.Mesh(new T.PlaneGeometry(80, 80), this._mat(0x24251e, 0, 1));
      floor.rotation.x = -Math.PI / 2; floor.position.y = -.015; floor.receiveShadow = true; this.scene.add(floor);
      const carpet = this._canvas(64, 64), c = carpet.getContext('2d');
      c.fillStyle = '#29251f'; c.fillRect(0, 0, 64, 64);
      c.strokeStyle = '#43372a'; c.lineWidth = 2;
      [[16, 16], [48, 48]].forEach(([x, y]) => { c.beginPath(); c.moveTo(x, y - 10); c.lineTo(x + 10, y); c.lineTo(x, y + 10); c.lineTo(x - 10, y); c.closePath(); c.stroke(); });
      c.fillStyle = '#645138'; c.fillRect(15, 15, 2, 2); c.fillRect(47, 47, 2, 2);
      const texture = this._texture(carpet); texture.wrapS = texture.wrapT = T.RepeatWrapping; texture.repeat.set(28, 28); floor.material.map = texture; floor.material.color.setHex(0xffffff);
      const wall = this._box(40, 13, .5, 0, 6, -6, this._mat(0x30251f), this.scene);
      wall.receiveShadow = true;
      this._box(40, .15, .2, 0, 2.4, -5.69, this.mat.bronze, this.scene);
      this._box(40, .12, .2, 0, 0.28, -5.69, this.mat.woodLight, this.scene);
      for (let x = -18; x <= 18; x += 3) {
        this._box(.08, 2.1, .12, x, 1.22, -5.71, this.mat.woodLight, this.scene);
      }
      // A shallow pool of light, a contact shadow, and a quiet wall keep the cabinet legible.
      const shadowCanvas = this._canvas(128, 128), sc = shadowCanvas.getContext('2d');
      const gradient = sc.createRadialGradient(64, 64, 12, 64, 64, 64); gradient.addColorStop(0, '#000c'); gradient.addColorStop(1, '#0000');
      sc.fillStyle = gradient; sc.fillRect(0, 0, 128, 128);
      const shadow = new T.Mesh(new T.PlaneGeometry(7, 5.5), new T.MeshBasicMaterial({map: this._texture(shadowCanvas), transparent: true, depthWrite: false}));
      shadow.rotation.x = -Math.PI / 2; shadow.position.set(0, .008, -.2); this.scene.add(shadow);
    }
    _lighting() {
      this.scene.add(new T.HemisphereLight(0xe2ccb0, 0x2a281f, 2.1));
      const key = new T.DirectionalLight(0xffdab0, 3.1); key.position.set(-4, 9, 7); key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024); key.shadow.camera.left = -6; key.shadow.camera.right = 6; key.shadow.camera.top = 9; key.shadow.camera.bottom = -2;
      key.shadow.camera.near = .1; key.shadow.camera.far = 24; key.shadow.bias = -.0008; key.shadow.normalBias = .015;
      key.target.position.set(0, 3, 0); this.scene.add(key, key.target);
      const rim = new T.DirectionalLight(0xd79559, 1.3); rim.position.set(4, 6, -4); this.scene.add(rim);
      this.reelLight = new T.PointLight(0xffe9bf, 1.8, 5, 2); this.reelLight.position.set(0, 3.4, 2.5); this.scene.add(this.reelLight);
      const ambientRed = new T.PointLight(0xba452c, 5, 9, 2); ambientRed.position.set(-4, 4, -3); this.scene.add(ambientRed);
    }
    _controlShell(width, depth, height, material, parent, y) {
      // Eight outline vertices produce a rectangular moulded key with clipped corners,
      // while a single bevel catches the light like a plastic lens or chrome bezel.
      const bevel = .010, w = width / 2 - bevel, d = depth / 2 - bevel, corner = .022;
      const points = [[-w + corner, -d], [w - corner, -d], [w, -d + corner], [w, d - corner], [w - corner, d], [-w + corner, d], [-w, d - corner], [-w, -d + corner]];
      const shape = new T.Shape(); points.forEach(([x, z], i) => i ? shape.lineTo(x, z) : shape.moveTo(x, z)); shape.closePath();
      const body = height - bevel * 2;
      const geometry = new T.ExtrudeGeometry(shape, {depth: body, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, steps: 1});
      geometry.translate(0, 0, -body / 2); geometry.rotateX(-Math.PI / 2);
      const mesh = new T.Mesh(geometry, material); mesh.position.y = y;
      mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh); return mesh;
    }

    _cabinet() {
      // Thick cheek profiles: the cabinet has a back, bevelled shoulders and a sloping control deck.
      const profile = [[-.45, .34], [1.11, .34], [1.11, 1.30], [1.42, 1.63], [1.42, 1.89], [.77, 2.34], [.77, 4.08], [.52, 4.58], [.52, 6.50], [.17, 6.89], [-1.91, 6.89], [-2.1, 6.48], [-2.1, .34]];
      const shape = new T.Shape(); profile.forEach(([z, y], i) => i ? shape.lineTo(z, y) : shape.moveTo(z, y)); shape.closePath();
      const geom = new T.ExtrudeGeometry(shape, {depth: .22, bevelEnabled: true, bevelSize: .045, bevelThickness: .035, bevelSegments: 1, steps: 1});
      // Shape's x is cabinet depth; rotate it onto the YZ plane.
      for (const side of [-1, 1]) {
        const cheek = new T.Mesh(geom, [this.mat.wood, this.mat.woodLight]); cheek.rotation.y = -Math.PI / 2;
        cheek.position.x = side < 0 ? -1.96 : 2.18; cheek.castShadow = cheek.receiveShadow = true; this.machine.add(cheek);
        this._box(.065, 3.92, .12, side * 1.865, 4.38, .76, this.mat.brass);
        this._box(.17, 1.38, .15, side * 1.84, 1.03, 1.14, this.mat.brass);
        for (const y of [2.33, 4.08, 4.66, 6.55]) this._bolt(side * 1.87, y, .88);
      }
      this._box(4.08, .22, 3.55, 0, .16, -.32, this.mat.black);
      this._box(4.28, .12, 3.69, 0, .30, -.32, this.mat.brass);
      this._box(3.86, 6.08, .22, 0, 3.46, -2.05, this.mat.woodDark);
      this._box(3.85, .24, 2.62, 0, 6.76, -.78, this.mat.woodDark);
      this._box(3.83, .1, 2.69, 0, 6.91, -.78, this.mat.brass);
      this._box(3.84, 1.18, .24, 0, .94, .98, this.mat.woodDark);
      this._frame(0, .95, 1.12, 3.25, .91, .055, this.mat.bronze);
      this._label(['THE INFERNAL', 'AMUSEMENT COMPANY'], 1.2, .32, 0, .76, 1.135, {width: 256, height: 64, fontSize: 19, lineHeight: 22, bg: '#29231b', color: '#8f7b58', border: '#524734'});
      this._label('EST. MCCC', .74, .14, 0, .48, 1.135, {height: 32, fontSize: 17, bg: '#29231b', border: '#29231b', color: '#9b8763'});
      // Coin door, lock and low-poly hardware.
      this._box(.72, .62, .055, -1.05, .92, 1.145, this.mat.iron);
      this._frame(-1.05, .92, 1.18, .61, .51, .022, this.mat.bronze);
      this._bolt(-1.05, .93, 1.205, .064);
      for (let i = 0; i < 6; i++) this._box(.36, .018, .02, -1.05, .73 + i * .045, 1.205, this.mat.black);
      // Sloped console, physically depressed buttons, and three readable meter windows.
      const deck = this._box(3.91, .18, .91, 0, 1.76, 1.04, this.mat.bronze); deck.rotation.x = .49;
      const deckTop = this._box(3.68, .035, .84, 0, 1.85, 1.07, this.mat.woodDark); deckTop.rotation.x = .49;
      this._box(3.93, .12, .16, 0, 1.57, 1.48, this.mat.brass);
      this._box(3.89, .34, .19, 0, 2.04, .79, this.mat.woodDark);
      this.meterSurfaces = [];
      ['CREDIT', 'BET', 'WIN'].forEach((name, i) => {
        const x = (i - 1) * 1.14;
        this._frame(x, 2.06, .94, 1.03, .27, .025, this.mat.bronze);
        const s = this._surface(this._canvas(256, 80), 1.03, .27, x, 2.06, .965, 'meter-' + name.toLowerCase());
        this.meterSurfaces.push(s);
      });
      this.buttons = [];
      const chrome = this._mat(0x9b9d91, .82, .34);
      const keyWell = this._mat(0x101513, .15, .7);
      const defs = [
        {action: 'bHelp', main: 'PAYS', sub: 'HELP', x: -1.14, width: .34, tone: '#e4e9d4', shade: '#819c8c', ink: '#1b342d'},
        {action: 'bDown', main: '−', sub: 'BET', x: -.70, width: .34, tone: '#f2e8c1', shade: '#b09b60', ink: '#39341d'},
        {action: 'bUp', main: '+', sub: 'BET', x: -.29, width: .34, tone: '#f2e8c1', shade: '#b09b60', ink: '#39341d'},
        {action: 'bBuy', main: 'BONUS', sub: 'BUY', x: .14, width: .39, tone: '#ffd47d', shade: '#a86a24', ink: '#593a17'},
        {action: 'bCash', main: 'CASH', sub: 'OUT', x: .60, width: .39, tone: '#bce5de', shade: '#438c87', ink: '#153e3a'},
        {action: 'bSpin', main: 'SPIN', sub: 'STOP', x: 1.20, width: .56, tone: '#dc482c', shade: '#7c251e', ink: '#fff0c9'}
      ];
      defs.forEach(def => {
        const {action, main, sub, x, width, tone, shade, ink} = def;
        const group = new T.Group(); group.name = action + '-housing'; group.position.set(x, 1.752, 1.30); group.rotation.x = .49; this.machine.add(group);
        const spin = action === 'bSpin';
        let button, surface;
        if (!spin) {
          this._controlShell(width + .04, .325, .065, chrome, group, .015);
          this._controlShell(width, .285, .054, keyWell, group, .045);
          const plastic = this._mat(tone, 0, .27); plastic.emissive.set(tone); plastic.emissiveIntensity = .18;
          button = this._controlShell(width - .045, .247, .095, plastic, group, .08);
          const c = this._canvas(160, 112), ctx = c.getContext('2d');
          const glow = ctx.createLinearGradient(0, 0, 0, 112); glow.addColorStop(0, '#fff8dc'); glow.addColorStop(.18, tone); glow.addColorStop(.72, tone); glow.addColorStop(1, shade);
          ctx.fillStyle = glow; ctx.fillRect(0, 0, 160, 112);
          ctx.strokeStyle = shade; ctx.lineWidth = 3; ctx.strokeRect(2, 2, 156, 108);
          ctx.fillStyle = '#fffbea'; ctx.fillRect(6, 5, 148, 4); ctx.fillStyle = shade; ctx.fillRect(6, 102, 148, 4);
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = ink;
          ctx.font = 'bold 18px Arial,sans-serif'; ctx.fillText(sub, 80, 29);
          ctx.font = 'bold ' + (main.length === 1 ? 64 : main.length > 4 ? 32 : 38) + 'px Arial,sans-serif'; ctx.fillText(main, 80, 72, 145);
          surface = this._surface(c, width - .077, .217, 0, .13, 0, null, group);
          surface.mesh.rotation.x = -Math.PI / 2;
        } else {
          this._cylinder(.29, .29, .065, 0, .015, 0, chrome, 16, group);
          this._cylinder(.266, .266, .055, 0, .048, 0, keyWell, 16, group);
          const plastic = this._mat(0xc8432b, 0, .24); plastic.emissive.setHex(0xb52f19); plastic.emissiveIntensity = .32;
          const profile = [[0, -.0475], [.224, -.0475], [.245, -.023], [.245, .018], [.224, .040], [.178, .0475], [0, .0475]].map(([r, y]) => new T.Vector2(r, y));
          button = new T.Mesh(new T.LatheGeometry(profile, 16), plastic); button.position.y = .08; button.castShadow = button.receiveShadow = true; group.add(button);
          const c = this._canvas(192, 128), ctx = c.getContext('2d');
          ctx.clearRect(0, 0, 192, 128);
          // A printed legend and a short specular strip sit under the domed lens.
          ctx.fillStyle = 'rgba(255,238,191,.65)'; ctx.beginPath(); ctx.moveTo(21, 10); ctx.lineTo(171, 10); ctx.lineTo(155, 18); ctx.lineTo(37, 18); ctx.closePath(); ctx.fill();
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff1cb';
          ctx.font = 'bold 47px Arial,sans-serif'; ctx.fillText('SPIN', 96, 62, 174);
          ctx.font = 'bold 18px Arial,sans-serif'; ctx.fillStyle = '#ffcf9b'; ctx.fillText('STOP', 96, 102);
          surface = this._surface(c, .347, .236, 0, .13, 0, null, group); surface.mesh.rotation.x = -Math.PI / 2;
          surface.mesh.material.transparent = true; surface.mesh.material.depthWrite = false;
        }
        this._interact(button, action); this._interact(surface.mesh, action);
        this.buttons.push({button, label: surface.mesh, action, downUntil: 0});
      });
      this._label('20 LINES · ONE WAY DOWN', 1.82, .075, -.65, 1.57, 1.566, {height: 32, fontSize: 16, bg: '#41382b', color: '#c6af80', border: '#41382b'});
      // Reader and bill slot live in the lower apron, directly clickable.
      const reader = this._label(['REWARDS', 'INSERT CARD'], .83, .31, -.91, 1.37, 1.165, {width: 160, height: 64, fontSize: 17, lineHeight: 21, bg: '#10241c', color: '#acbda0', border: '#60735b'});
      this.readerSurface = reader; this._interact(reader.mesh, 'cardIn');
      const slit = this._box(.62, .045, .06, -.91, 1.16, 1.19, this.mat.black); this._interact(slit, 'cardIn');
      this.cardMesh = this._box(.49, .22, .018, -.91, 1.14, 1.24, this.mat.red); this.cardMesh.rotation.x = -.4; this._interact(this.cardMesh, 'cardIn');
      const acceptor = this._box(.89, .36, .15, .92, 1.34, 1.17, this.mat.iron);
      this._interact(acceptor, 'billSlit');
      this._label('BILLS / TICKETS', .72, .105, .92, 1.44, 1.253, {height: 32, fontSize: 17, bg: '#292b29', color: '#c0b28f', border: '#292b29'});
      const bills = this._box(.71, .062, .04, .92, 1.31, 1.267, this.mat.black); this._interact(bills, 'billSlit');
      this._box(.64, .019, .01, .92, 1.27, 1.29, this.mat.lit);
      const printer = this._box(.72, .055, .09, 1.04, .83, 1.205, this.mat.black); this._interact(printer, 'printSlit');
      this._label('TICKET', .49, .12, 1.04, .99, 1.15, {height: 32, fontSize: 16, bg: '#29231b', border: '#29231b', color: '#9d8a65'});
      // A deliberately faceted side lever. It moves with the first reel, without moving the camera.
      const axle = this._cylinder(.19, .19, .46, 2.30, 2.94, -.12, this.mat.brass, 8); axle.rotation.z = Math.PI / 2;
      this.lever = new T.Group(); this.lever.position.set(2.52, 2.94, -.12); this.machine.add(this.lever);
      this._cylinder(.052, .065, 1.25, 0, .57, 0, this.mat.brassLight, 6, this.lever);
      const knob = new T.Mesh(new T.IcosahedronGeometry(.22, 0), this.mat.red); knob.position.y = 1.22; knob.castShadow = true; knob.userData.lever = true; this.lever.add(knob); this._interact(knob, 'bSpin');
      // Upper cabinet, jackpots, dedicated feature rail and original interactive top-box art.
      this._box(3.74, 2.43, .26, 0, 5.42, .43, this.mat.woodDark);
      this._frame(0, 5.33, .64, 3.29, 1.54, .1, this.mat.bronze);
      this._frame(0, 5.33, .715, 3.05, 1.43, .035, this.mat.brassLight);
      this.topSurface = this._surface(this.options.topCanvas, 3.05, 1.43, 0, 5.33, .73, 'top-art');
      this.topSurface.mesh.userData.topArt = true; this.pickables.push(this.topSurface.mesh);
      this._label('CIRCLE I   /   LIMBO', 2.75, .19, 0, 6.18, .734, {height: 32, fontSize: 19, bg: '#31271b', color: '#bdab7e', border: '#31271b'});
      this.featureSurface = this._surface(this._canvas(640, 64), 3.31, .29, 0, 4.13, .87, 'feature-rail');
      this._frame(0, 4.13, .84, 3.31, .29, .035, this.mat.bronze);
      this.jackpotSurfaces = [];
      for (let i = 0; i < 4; i++) {
        const x = (i - 1.5) * .85;
        this._box(.80, .26, .13, x, 4.43, .64, this.mat.bronze);
        this.jackpotSurfaces.push(this._surface(this._canvas(144, 64), .75, .235, x, 4.43, .715, 'jackpot-' + i));
      }
      const crown = this._label(['ABANDON ALL HOPE', 'THE INFERNAL AMUSEMENT COMPANY'], 3.38, .49, 0, 6.52, .62, {width: 640, height: 104, fontSize: 45, lineHeight: 44, font: 'Georgia,serif', bg: '#301e16', color: '#e4c48c', border: '#8f7148'});
      const cc = crown.ctx; cc.fillStyle = '#301e16'; cc.fillRect(0, 0, 640, 104);
      cc.strokeStyle = '#8f7148'; cc.lineWidth = 2; cc.strokeRect(3, 3, 634, 98);
      cc.fillStyle = '#e4c48c'; cc.font = 'bold 45px Georgia,serif'; cc.fillText('ABANDON ALL HOPE', 320, 35, 614);
      cc.fillStyle = '#aa8f60'; cc.font = '16px monospace'; cc.fillText('THE INFERNAL AMUSEMENT COMPANY', 320, 81); crown.texture.needsUpdate = true;
      this._frame(0, 6.52, .59, 3.38, .49, .095, this.mat.brass);
      for (const side of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          const bulb = new T.Mesh(new T.IcosahedronGeometry(.047, 0), this.mat.lit); bulb.position.set(side * 1.82, 4.69 + i * .35, .75); this.machine.add(bulb);
        }
      }
      const seal = this._cylinder(.22, .22, .08, 0, 6.99, .28, this.mat.brass, 8); seal.rotation.x = Math.PI / 2;
      this._label('I', .23, .25, 0, 7.00, .329, {width: 64, height: 64, fontSize: 48, font: 'Georgia,serif', bg: '#79613d', color: '#e5c994', border: '#79613d'});
      // Bevelled lip and vertical dividers make a recessed mechanical reel aperture.
      this._box(3.87, .14, .48, 0, 3.99, .72, this.mat.woodDark);
      this._box(3.88, .10, .27, 0, 3.91, .82, this.mat.brass);
      this._box(3.86, .10, .21, 0, 2.21, .83, this.mat.brass);
      this._box(3.58, 1.57, .16, 0, REEL_Y, -1.89, this.mat.black);
      for (const side of [-1, 1]) {
        this._box(.18, 1.68, .61, side * 1.77, REEL_Y, .64, this.mat.brass);
        const arrow = new T.Mesh(new T.ConeGeometry(.075, .11, 3), this.mat.lit); arrow.position.set(side * 1.75, REEL_Y, .966); arrow.rotation.z = side * Math.PI / 2; this.machine.add(arrow);
      }
      this._box(3.39, .035, .04, 0, 3.835, .93, this.mat.black);
      this._box(3.39, .035, .04, 0, 2.24, .93, this.mat.black);
    }

    _panelGeometry(theta, width = .614) {
      // Four facets per printed symbol: cylindrical surface, not a scrolling flat quad.
      const vertices = [], normals = [], uvs = [], indices = [], steps = 4;
      for (let i = 0; i <= steps; i++) {
        const a = theta + STEP * (.5 - i / steps), y = Math.sin(a) * RADIUS, z = Math.cos(a) * RADIUS;
        vertices.push(-width / 2, y, z, width / 2, y, z);
        normals.push(0, Math.sin(a), Math.cos(a), 0, Math.sin(a), Math.cos(a));
        uvs.push(0, 1 - i / steps, 1, 1 - i / steps);
        if (i < steps) { const q = i * 2; indices.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
      }
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3)); geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2)); geo.setIndex(indices); return geo;
    }
    _reels() {
      this.reels = []; this.reelGroup = new T.Group(); this.reelGroup.name = 'mechanical-reels'; this.machine.add(this.reelGroup);
      for (let r = 0; r < 5; r++) {
        const group = new T.Group(); group.name = 'reel-' + r; group.position.set((r - 2) * .654, REEL_Y, REEL_Z); this.reelGroup.add(group);
        const core = this._cylinder(RADIUS - .008, RADIUS - .008, .64, 0, 0, 0, this.mat.reelBody, PANELS * 4, group); core.rotation.z = Math.PI / 2;
        for (const side of [-1, 1]) {
          const rim = this._cylinder(RADIUS + .003, RADIUS + .003, .017, side * .316, 0, 0, this.mat.reelEdge, PANELS * 4, group); rim.rotation.z = Math.PI / 2;
          const hub = this._cylinder(.14, .14, .08, side * .356, 0, 0, this.mat.brass, 8, group); hub.rotation.z = Math.PI / 2;
        }
        const panels = [];
        for (let j = 0; j < PANELS; j++) {
          const canvas = this._canvas(64, 64), texture = this._texture(canvas);
          const material = new T.MeshStandardMaterial({map: texture, roughness: .82, metalness: .08, emissive: 0x79654c, emissiveIntensity: .17, dithering: true});
          const mesh = new T.Mesh(this._panelGeometry((1 - j) * STEP), material); mesh.castShadow = false; mesh.receiveShadow = false; group.add(mesh);
          panels.push({canvas, ctx: canvas.getContext('2d'), texture, mesh, key: ''});
        }
        this.reels.push({group, panels});
      }
      // The coin feature replaces the mechanical view with its own inset bonus screen.
      this.holdSurface = this._surface(this.options.reelCanvas, 3.27, 1.49, 0, REEL_Y, .695, 'hold-screen');
      this.holdSurface.mesh.visible = false;
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(21), 3));
      this.payline = new T.Line(geo, new T.LineBasicMaterial({color: 0xefc36d, depthTest: true})); this.payline.visible = false; this.machine.add(this.payline);
      this.winFrames = [];
      for (let r = 0; r < 5; r++) for (let h = 0; h < 3; h++) {
        const angle = (1 - h) * STEP, geo = this._panelGeometry(angle, .594);
        // A thin outline hugs each winning tile; no text crosses the symbols.
        const mesh = new T.LineSegments(new T.EdgesGeometry(geo, 30), new T.LineBasicMaterial({color: 0xf2cc79}));
        mesh.position.set((r - 2) * .654, REEL_Y, REEL_Z + .012); mesh.visible = false; this.machine.add(mesh); this.winFrames.push(mesh);
        geo.dispose();
      }
    }

    _drawPanel(panel, r, q, symbol, row, landed) {
      const s = this.state, coin = symbol === 'CO' ? ((landed && row >= 0 && row <= 2 && s.coinLabels && s.coinLabels[r + ',' + row]) || (s.scrollLabels && s.scrollLabels[r] && s.scrollLabels[r][mod(q, s.strips[r].length)]) || {label: '1', mult: 1}) : null;
      const multi = symbol === 'W' && landed && row >= 0 && row <= 2 && s.mults && s.mults[r] ? s.mults[r][row] : 0;
      let coinLabel = '';
      if (coin) coinLabel = /^[A-Z]/.test(String(coin.label || '')) ? coin.label : cash((coin.mult || 1) * s.bet).replace('.00', '');
      const win = s.wins && s.wins[s.winIx || 0], dim = landed && win && win.cells && row >= 0 && row <= 2 && !win.cells.some(([a, b]) => a === r && b === row);
      const key = symbol + '|' + coinLabel + '|' + multi + '|' + !!dim;
      if (panel.key === key) return;
      panel.key = key;
      const c = panel.ctx; c.imageSmoothingEnabled = false; c.fillStyle = '#302c24'; c.fillRect(0, 0, 64, 64);
      const image = this.options.sprites[symbol];
      if (image) c.drawImage(image, 1, 1, 62, 62);
      c.fillStyle = '#ac967244'; c.fillRect(0, 0, 1, 64); c.fillStyle = '#100e0b'; c.fillRect(63, 0, 1, 64);
      if (coin) {
        const colors = {MINI: '#486244', MINOR: '#41576a', MAJOR: '#77372b', GRAND: '#8c6930'};
        c.fillStyle = colors[coin.label] || '#382818'; c.beginPath();
        for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; const x = 32 + Math.cos(a) * 20, y = 31 + Math.sin(a) * 15; i ? c.lineTo(x, y) : c.moveTo(x, y); } c.closePath(); c.fill();
        c.fillStyle = '#f3d18b'; c.font = 'bold ' + (coinLabel.length > 5 ? 8 : 10) + 'px monospace'; c.textAlign = 'center'; c.fillText(coinLabel, 32, 35);
      }
      if (multi) { c.fillStyle = '#8e3926'; c.fillRect(39, 2, 23, 14); c.fillStyle = '#fff0c8'; c.font = 'bold 10px monospace'; c.textAlign = 'center'; c.fillText('×' + multi, 50, 13); }
      if (dim) { c.fillStyle = '#0008'; c.fillRect(0, 0, 64, 64); }
      panel.texture.needsUpdate = true;
    }

    update(state) {
      this.state = Object.assign(this.state, state);
      const s = this.state;
      const reduced = !!s.reducedMotion;
      this.cardMesh.visible = !!s.cardIn;
      this.hitTargets.cardIn = s.cardIn ? this.cardMesh : this.readerSurface.mesh;
      if (s.mode === 'hold') {
        this.reelGroup.visible = false; this.holdSurface.mesh.visible = true; this.holdSurface.texture.needsUpdate = true;
      } else {
        this.reelGroup.visible = true; this.holdSurface.mesh.visible = false;
        for (let r = 0; r < 5; r++) {
          if (!s.strips[r] || !s.strips[r].length) continue;
          const p = Number(s.positions[r]) || 0, base = Math.floor(p), fractional = p - base, reel = this.reels[r];
          // Rotation and symbol identity are independent. Each physical facet carries the
          // appropriate unwrapped strip index; its wrap reassignment is behind the cabinet.
          reel.group.rotation.x = -mod(p, PANELS) * STEP;
          for (let j = 0; j < PANELS; j++) {
            const q = j + PANELS * Math.round((p + 1 - j) / PANELS);
            const panel = reel.panels[j];
            panel.mesh.visible = Math.abs((p + 1 - q) * STEP) < 1.85;
            if (!panel.mesh.visible) continue;
            const symbol = s.strips[r][mod(q, s.strips[r].length)];
            this._drawPanel(reel.panels[j], r, q, symbol, q - base, !!s.landed[r] && fractional < .001);
          }
        }
      }
      this._drawReadouts();
      const w = s.wins && s.wins[s.winIx || 0], atRest = s.landed && s.landed.every(Boolean) && s.mode !== 'hold';
      this.winFrames.forEach((mesh, i) => { mesh.visible = !!(atRest && w && w.cells && w.cells.some(([r, h]) => r * 3 + h === i)); });
      if (atRest && w && w.line != null && s.lines[w.line]) {
        const line = s.lines[w.line], arr = this.payline.geometry.attributes.position.array;
        const points = line.map((h, r) => new T.Vector3((r - 2) * .654, REEL_Y + RADIUS * Math.sin((1 - h) * STEP), .715));
        // One polyline runs across the glass, with a lead-in at either side.
        arr.set([points[0].x - .28, points[0].y, points[0].z], 0);
        points.forEach((v, i) => arr.set([v.x, v.y, v.z], (i + 1) * 3));
        arr.set([points[4].x + .28, points[4].y, points[4].z], 18);
        this.payline.geometry.attributes.position.needsUpdate = true; this.payline.geometry.computeBoundingSphere(); this.payline.visible = true;
      } else this.payline.visible = false;
      this._reducedMotion = reduced;
    }

    _drawReadouts() {
      const s = this.state;
      [s.credits, s.bet, s.win].forEach((value, i) => {
        const surface = this.meterSurfaces[i], text = cash(value), key = text;
        if (surface.key === key) return; surface.key = key;
        const c = surface.ctx; c.fillStyle = '#0b1713'; c.fillRect(0, 0, 256, 80);
        c.fillStyle = '#8b9b79'; c.font = '16px monospace'; c.textAlign = 'center'; c.fillText(['CREDIT', 'BET', 'WIN'][i], 128, 21);
        c.fillStyle = i === 2 && value > 0 ? '#e2ca91' : '#c4d0a2'; c.font = 'bold 40px monospace'; c.fillText(text, 128, 64, 242); surface.texture.needsUpdate = true;
      });
      const text = (s.featureText || (s.mode === 'free' ? 'FREE SPINS' : '20 PAYLINES · FORTUNE FAVORS THE DAMNED')).replace(/\s+/g, ' ').trim();
      if (this.featureSurface.key !== text) {
        const surf = this.featureSurface, c = surf.ctx; surf.key = text;
        c.fillStyle = '#111c16'; c.fillRect(0, 0, 640, 64); c.fillStyle = '#c9b887'; c.font = 'bold 23px monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
        if (text.length > 48) {
          const split = text.lastIndexOf(' ', Math.ceil(text.length / 2));
          const lines = split > 0 ? [text.slice(0, split), text.slice(split + 1)] : [text];
          c.font = 'bold 20px monospace'; lines.forEach((line, i) => c.fillText(line, 320, 19 + i * 27, 618));
        } else c.fillText(text, 320, 33, 618);
        surf.texture.needsUpdate = true;
      }
      this.jackpotSurfaces.forEach((surface, i) => {
        const jp = s.jackpots[i] || {label: ['GRAND', 'MAJOR', 'MINOR', 'MINI'][i], value: ['500×', '100×', '25×', '10×'][i]};
        const value = jp.value || cash(jp.amount), key = jp.label + value;
        if (surface.key === key) return; surface.key = key;
        const c = surface.ctx; c.fillStyle = ['#4b3923', '#472820', '#29323b', '#2c3727'][i]; c.fillRect(0, 0, 144, 64);
        c.fillStyle = '#c5ae7f'; c.font = '14px monospace'; c.textAlign = 'center'; c.fillText(jp.label, 72, 19);
        c.fillStyle = '#eed6a3'; c.font = 'bold 22px monospace'; c.fillText(value, 72, 48, 136); surface.texture.needsUpdate = true;
      });
      const readKey = s.cardIn ? 'CARD INSERTED' : 'INSERT CARD';
      if (this.readerSurface.key !== readKey) {
        const surf = this.readerSurface, c = surf.ctx; surf.key = readKey;
        c.fillStyle = '#10241c'; c.fillRect(0, 0, 160, 64); c.strokeStyle = '#60735b'; c.strokeRect(3, 3, 154, 58);
        c.fillStyle = '#acbda0'; c.textAlign = 'center'; c.font = '16px monospace'; c.fillText('REWARDS', 80, 24); c.fillText(readKey, 80, 47, 147); surf.texture.needsUpdate = true;
      }
    }

    resize() {
      const rect = this.mount.getBoundingClientRect();
      const width = Math.max(1, rect.width), height = Math.max(1, rect.height || width * 1.25);
      // Deliberately limited pixel density evokes the original console while keeping labels readable.
      const scale = Math.min(1.25, 900 / height, 720 / width);
      this.renderer.setSize(Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale)), false);
      this.camera.aspect = width / height;
      this.camera.fov = width / height < .64 ? 44 : 39;
      this.camera.updateProjectionMatrix(); this._applyCamera();
    }
    _applyCamera() {
      const distance = this.distance * (this.view === 'inspect' ? 1.04 : 1);
      this.camera.position.set(Math.sin(this.yaw) * distance, this.target.y + Math.sin(this.pitch) * distance, Math.cos(this.yaw) * Math.cos(this.pitch) * distance);
      this.camera.lookAt(this.target); this.camera.updateMatrixWorld();
    }
    setView(view) {
      this.view = ['play', 'reels', 'inspect'].includes(view) ? view : 'play';
      this.canvas.style.touchAction = this.view === 'inspect' ? 'none' : 'pan-y';
      if (this.view === 'reels') {
        this.target.set(0, 3.15, 0); this.goalYaw = .025; this.goalPitch = .025; this.distance = 7;
      } else {
        this.target.set(0, 3.43, -.05); this.distance = 11.7;
        this.goalYaw = this.view === 'inspect' ? .37 : .065;
        this.goalPitch = this.view === 'inspect' ? .13 : .055;
      }
      if (this._reducedMotion) { this.yaw = this.goalYaw; this.pitch = this.goalPitch; this._applyCamera(); }
      if (this.options.onViewChange) this.options.onViewChange(this.view);
    }
    resetView() { this.distance = 11.7; this.setView('play'); }
    _events() {
      this._down = (e) => {
        if (e.button !== 0 && e.pointerType !== 'touch') return;
        const hit = this.view !== 'inspect' ? this._pick(e.clientX, e.clientY) : null;
        this._gesture = {x: e.clientX, y: e.clientY, yaw: this.goalYaw, pitch: this.goalPitch, moved: false, lever: !!(hit && hit.object.userData.lever), pull: 0};
        if (this.view === 'inspect' || this._gesture.lever) this.canvas.setPointerCapture(e.pointerId);
      };
      this._move = (e) => {
        if (this._gesture && this._gesture.lever) {
          const dy = e.clientY - this._gesture.y;
          this._gesture.pull = clamp(dy / (this.canvas.getBoundingClientRect().height * .16), 0, 1);
          if (Math.abs(dy) > 5) this._gesture.moved = true;
          e.preventDefault();
        } else if (this._gesture && this.view === 'inspect') {
          const dx = e.clientX - this._gesture.x, dy = e.clientY - this._gesture.y;
          if (Math.abs(dx) + Math.abs(dy) > 5) this._gesture.moved = true;
          this.goalYaw = this._gesture.yaw - dx * .009;
          this.goalPitch = clamp(this._gesture.pitch + dy * .006, -.05, .58);
          if (this._reducedMotion) { this.yaw = this.goalYaw; this.pitch = this.goalPitch; }
        } else if (e.pointerType === 'mouse') {
          const hit = this._pick(e.clientX, e.clientY); this.canvas.style.cursor = hit ? 'pointer' : this.view === 'inspect' ? 'grab' : 'default';
        }
      };
      this._up = (e) => {
        const g = this._gesture; this._gesture = null;
        if (g && g.lever && g.pull >= .35) {
          if (this.options.onAction) this.options.onAction('bSpin');
          return;
        }
        if (!g || g.moved || Math.abs(e.clientX - g.x) + Math.abs(e.clientY - g.y) > 8) return;
        const hit = this._pick(e.clientX, e.clientY); if (!hit) return;
        if (hit.object.userData.topArt) {
          if (this.options.onTopTouch) this.options.onTopTouch({x: hit.uv.x * 320, y: (1 - hit.uv.y) * 150});
        } else {
          const action = hit.object.userData.action;
          this.buttons.filter(b => b.action === action).forEach(b => b.downUntil = performance.now() + 160);
          if (this.options.onAction) this.options.onAction(action);
        }
      };
      this._cancel = () => { this._gesture = null; };
      this._touchStart = (e) => {
        if (this.view === 'inspect' || e.touches.length !== 1) return;
        const hit = this._pick(e.touches[0].clientX, e.touches[0].clientY);
        if (hit && hit.object.userData.lever) e.preventDefault();
      };
      this._wheel = (e) => { if (this.view !== 'inspect') return; e.preventDefault(); this.distance = clamp(this.distance + e.deltaY * .008, 8.7, 14.5); };
      this.canvas.addEventListener('pointerdown', this._down);
      this.canvas.addEventListener('pointermove', this._move);
      this.canvas.addEventListener('pointerup', this._up);
      this.canvas.addEventListener('pointercancel', this._cancel);
      this.canvas.addEventListener('wheel', this._wheel, {passive: false});
      this.canvas.addEventListener('touchstart', this._touchStart, {passive: false});
    }
    _pick(x, y) {
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.set((x - rect.left) / rect.width * 2 - 1, -(y - rect.top) / rect.height * 2 + 1);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.machine.children, true);
      // Respect the cabinet enclosure: a button cannot be tapped through its back.
      const hit = hits.find(h => { for (let o = h.object; o; o = o.parent) if (!o.visible) return false; return true; });
      return hit && (hit.object.userData.action || hit.object.userData.topArt) ? hit : null;
    }
    getHitPoint(name) {
      const mesh = this.hitTargets[name]; if (!mesh) return null;
      const p = new T.Vector3(); mesh.getWorldPosition(p); p.project(this.camera);
      const rect = this.canvas.getBoundingClientRect(); return {x: rect.left + (p.x + 1) * rect.width / 2, y: rect.top + (1 - p.y) * rect.height / 2};
    }
    render(now) {
      if (document.hidden || !this.mount.isConnected) return;
      const delta = this._lastRender ? Math.min(64, now - this._lastRender) : 16.7; this._lastRender = now;
      const ease = this._reducedMotion ? 1 : 1 - Math.pow(.001, delta / 1000);
      this.yaw += (this.goalYaw - this.yaw) * ease; this.pitch += (this.goalPitch - this.pitch) * ease;
      this._applyCamera();
      this.topSurface.texture.needsUpdate = true;
      if (this.holdSurface.mesh.visible) this.holdSurface.texture.needsUpdate = true;
      const spin = this.state.landed && !this.state.landed.every(Boolean);
      const targetLever = this._gesture && this._gesture.lever ? this._gesture.pull * .9 : spin && !this._reducedMotion ? .55 : 0;
      this.lever.rotation.x += (targetLever - this.lever.rotation.x) * Math.min(1, delta / 95);
      for (const button of this.buttons) { const pressed = now < button.downUntil; button.button.position.y = pressed ? .045 : .08; button.label.position.y = pressed ? .095 : .13; }
      this.renderer.render(this.scene, this.camera); this._renderCount++;
      // The enclosure and room are static; one shadow pass avoids repeating hundreds
      // of mobile draw calls for rotating drums that do not cast moving shadows.
      if (this._renderCount === 1) this.renderer.shadowMap.autoUpdate = false;
    }
    dispose() {
      this._resizeObserver.disconnect(); document.removeEventListener('visibilitychange', this._visibility);
      this.canvas.removeEventListener('pointerdown', this._down); this.canvas.removeEventListener('pointermove', this._move); this.canvas.removeEventListener('pointerup', this._up); this.canvas.removeEventListener('pointercancel', this._cancel); this.canvas.removeEventListener('wheel', this._wheel); this.canvas.removeEventListener('touchstart', this._touchStart);
      const geometries = new Set(), materials = new Set();
      this.scene.traverse(o => { if (o.geometry) geometries.add(o.geometry); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => materials.add(m)); });
      geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); this.ownedTextures.forEach(t => t.dispose());
      this.renderer.dispose(); this.canvas.remove();
    }
  }
  window.InfernalCabinet = InfernalCabinet;
})();
