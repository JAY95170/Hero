/**
 * PixelSpriteEngine.js — Plug & Play HD-2D (0 Python, 0 JSON, 0 primitive)
 * Pose juste aragorn.png, legolas.png, gimli.png, frodon.png, gandalf.png dans assets/sprites/
 */

const CELL_W = 64;
const CELL_H = 48;
const PIVOT_X = 32;
const PIVOT_Y = 46;

export const HERO_CONFIGS = {
  aragorn: { file: 'assets/sprites/aragorn.png', heightPx: 42, mode: 'melee' },
  legolas: { file: 'assets/sprites/legolas.png', heightPx: 42, mode: 'archer' },
  gimli:   { file: 'assets/sprites/gimli.png',   heightPx: 34, mode: 'melee' },
  frodon:  { file: 'assets/sprites/frodon.png',  heightPx: 26, mode: 'melee' },
  gandalf: { file: 'assets/sprites/gandalf.png', heightPx: 48, mode: 'mage' }
};

// Mapping universel de la grille 4x4 (ligne, colonne)
function getAnimationsForMode(mode) {
  const base = {
    idle_down:  { frames: [[0, 0], [0, 1]], fps: 3, loop: true },
    idle_up:    { frames: [[0, 2]], fps: 1, loop: true },
    idle_right: { frames: [[0, 3]], fps: 1, loop: true },
    walk_right: { frames: [[1, 0], [1, 1], [1, 2], [1, 3]], fps: 9, loop: true },
    walk_down:  { frames: [[0, 0], [3, 2]], fps: 7, loop: true },
    walk_up:    { frames: [[0, 2], [3, 3]], fps: 7, loop: true },
    guard:      { frames: [[3, 0]], fps: 1, loop: true },
    dash:       { frames: [[3, 1]], fps: 1, loop: true },
    attack:     { frames: [[2, 0], [2, 1], [2, 2], [2, 3]], fps: 13, loop: false }
  };

  if (mode === 'archer') {
    base.attack_bow  = { frames: [[2, 0], [2, 1]], fps: 10, loop: false };
    base.attack_dual = { frames: [[2, 2], [2, 3]], fps: 14, loop: false };
    base.attack = base.attack_bow;
  } else if (mode === 'mage') {
    base.cast        = { frames: [[2, 0], [2, 1]], fps: 9,  loop: false };
    base.attack      = { frames: [[2, 2], [2, 3]], fps: 12, loop: false };
  }
  return base;
}

export class PixelSpriteEngine {
  constructor() {
    this.heroes = new Map();
  }

  /** Charge et normalise les 5 héros d'un coup au lancement du jeu */
  async preloadAllHeroes() {
    await Promise.all(
      Object.entries(HERO_CONFIGS).map(([id, cfg]) =>
        this.loadHero(id, cfg.file, cfg.heightPx, cfg.mode)
      )
    );
  }

  async loadHero(id, url, targetHeightPx = 42, mode = 'melee') {
    const img = await this._loadImage(url);
    const { baseCanvas, emissiveCanvas } = this._normalize4x4(img, targetHeightPx);
    this.heroes.set(id, {
      baseCanvas,
      emissiveCanvas,
      anims: getAnimationsForMode(mode)
    });
  }

  _loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
  }

  /**
   * Découpe la 4x4, supprime les halos, met à la bonne échelle et crée le calque lumineux
   */
  _normalize4x4(img, targetHeightPx) {
    const cw = Math.floor(img.width / 4);
    const ch = Math.floor(img.height / 4);

    const tmp = document.createElement('canvas');
    tmp.width = cw;
    tmp.height = ch;
    const tctx = tmp.getContext('2d', { willReadFrequently: true });

    const outBase = document.createElement('canvas');
    outBase.width = CELL_W * 4;
    outBase.height = CELL_H * 4;
    const bctx = outBase.getContext('2d');
    bctx.imageSmoothingEnabled = false;

    const outEmissive = document.createElement('canvas');
    outEmissive.width = CELL_W * 4;
    outEmissive.height = CELL_H * 4;
    const ectx = outEmissive.getContext('2d');
    ectx.imageSmoothingEnabled = false;

    // Mesure la hauteur réelle du perso sur la case (0,0) pour garder l'échelle exacte
    const refBox = this._measureTrimBox(tctx, img, 0, 0, cw, ch);
    const scale = refBox ? targetHeightPx / refBox.h : 1;

    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const box = this._measureTrimBox(tctx, img, c * cw, r * ch, cw, ch);
        if (!box) continue;

        let newW = Math.max(1, Math.round(box.w * scale));
        let newH = Math.max(1, Math.round(box.h * scale));
        if (newW > CELL_W || newH > CELL_H - 2) {
          const fit = Math.min(CELL_W / newW, (CELL_H - 2) / newH);
          newW = Math.max(1, Math.round(newW * fit));
          newH = Math.max(1, Math.round(newH * fit));
        }

        const dx = c * CELL_W + Math.max(0, Math.min(CELL_W - newW, PIVOT_X - Math.floor(newW / 2)));
        const dy = r * CELL_H + Math.max(0, PIVOT_Y - newH);

        // 1. Pose propre en nearest-neighbor dans la cellule 64x48
        bctx.drawImage(
          box.cleanCanvas,
          0, 0, box.w, box.h,
          dx, dy, newW, newH
        );

        // 2. Calque lumineux (smears blancs, Dard, cristal Gandalf)
        ectx.drawImage(
          box.emissiveCanvas,
          0, 0, box.w, box.h,
          dx, dy, newW, newH
        );
      }
    }

    return { baseCanvas: outBase, emissiveCanvas: outEmissive };
  }

  _measureTrimBox(tctx, img, sx, sy, cw, ch) {
    tctx.clearRect(0, 0, cw, ch);
    tctx.drawImage(img, sx, sy, cw, ch, 0, 0, cw, ch);
    const data = tctx.getImageData(0, 0, cw, ch);
    const d = data.data;

    let minX = cw, minY = ch, maxX = -1, maxY = -1;
    const emissiveData = new ImageData(cw, ch);
    const ed = emissiveData.data;

    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const i = (y * cw + x) * 4;
        const a = d[i + 3];
        if (a < 45) {
          d[i + 3] = 0; // Supprime les résidus semi-transparents (anti-halo)
          continue;
        }
        if (a > 190) d[i + 3] = 255;

        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;

        // Détecte les pixels lumineux (smear blanc, lueur cyan/glace, éclat lame)
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const isBrightWhite = r > 232 && g > 235 && b > 235;
        const isMagicCyan   = b > 215 && g > 200 && (b - r) > 40;
        if (isBrightWhite || isMagicCyan) {
          ed[i] = r; ed[i + 1] = g; ed[i + 2] = b; ed[i + 3] = d[i + 3];
        }
      }
    }

    if (maxX < minX) return null;
    const w = maxX - minX + 1;
    const h = maxY - minY + 1;

    const cleanCanvas = document.createElement('canvas');
    cleanCanvas.width = w; cleanCanvas.height = h;
    tctx.putImageData(data, 0, 0);
    cleanCanvas.getContext('2d').drawImage(tctx.canvas, minX, minY, w, h, 0, 0, w, h);

    const emissiveCanvas = document.createElement('canvas');
    emissiveCanvas.width = w; emissiveCanvas.height = h;
    tctx.putImageData(emissiveData, 0, 0);
    emissiveCanvas.getContext('2d').drawImage(tctx.canvas, minX, minY, w, h, 0, 0, w, h);

    return { w, h, cleanCanvas, emissiveCanvas };
  }

  _pickFrame(hero, state, dir, animTime) {
    // Cherche d'abord l'anim directionnelle (ex. walk_down), sinon la générique (attack/guard/dash)
    const dirKey = dir === 'left' ? 'right' : (dir || 'down');
    const anim =
      hero.anims[`${state}_${dirKey}`] ||
      hero.anims[state] ||
      hero.anims.idle_down;

    const raw = Math.floor(animTime * anim.fps);
    const idx = anim.loop ? raw % anim.frames.length : Math.min(raw, anim.frames.length - 1);
    const [row, col] = anim.frames[idx];
    return { row, col, flipX: dir === 'left' };
  }

  /** Passe 1 : dessine le héros (avec plancher lumineux contre le lightmap) */
  drawBase(ctx, entity, scale = 2) {
    const hero = this.heroes.get(entity.heroId);
    if (!hero) return;
    const { row, col, flipX } = this._pickFrame(hero, entity.state, entity.dir, entity.animTime);

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(entity.x), Math.round(entity.y));
    ctx.scale(flipX ? -scale : scale, scale);
    ctx.drawImage(
      hero.baseCanvas,
      col * CELL_W, row * CELL_H, CELL_W, CELL_H,
      -PIVOT_X, -PIVOT_Y, CELL_W, CELL_H
    );
    ctx.restore();
  }

  /** Passe 2 (optionnelle, au-dessus du lightmap) : smears blancs & lueurs magiques */
  drawEmissive(ctx, entity, scale = 2) {
    const hero = this.heroes.get(entity.heroId);
    if (!hero) return;
    const { row, col, flipX } = this._pickFrame(hero, entity.state, entity.dir, entity.animTime);

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(entity.x), Math.round(entity.y));
    ctx.scale(flipX ? -scale : scale, scale);
    ctx.drawImage(
      hero.emissiveCanvas,
      col * CELL_W, row * CELL_H, CELL_W, CELL_H,
      -PIVOT_X, -PIVOT_Y, CELL_W, CELL_H
    );
    ctx.restore();
  }
}
