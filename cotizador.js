// Configuración de productos TOTOKA (ajusta rendimientos y precios reales en MXN aquí)
const TOTOKA_PRODUCTS = {
  imperm: {
    name: 'TOTOKA IMPERM',
    yieldPerLiter: 1.5, // m2 por litro por mano
    price1L: 185,
    price19L: 2850
  },
  color: {
    name: 'TOTOKA COLOR',
    yieldPerLiter: 8.0,
    price1L: 145,
    price19L: 2150
  },
  base: {
    name: 'TOTOKA BASE',
    yieldPerLiter: 5.0,
    price1L: 165,
    price19L: 2450
  }
};

document.addEventListener('DOMContentLoaded', () => {
  const video = document.getElementById('cameraVideo');
  const canvas = document.getElementById('photoCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  const placeholder = document.getElementById('cameraPlaceholder');
  const liveCamControls = document.getElementById('liveCamControls');
  const photoAdjustBar = document.getElementById('photoAdjustBar');
  const calibStatus = document.getElementById('calibStatus');
  const distanceBar = document.getElementById('distanceBar');
  const refDrawer = document.getElementById('refDrawer');
  const toggleRefModeBtn = document.getElementById('toggleRefModeBtn');
  const refInstruction = document.getElementById('refInstruction');

  const openCameraBtn = document.getElementById('openCameraBtn');
  const photoInput = document.getElementById('photoInput');
  const captureBtn = document.getElementById('captureBtn');
  const cancelCamBtn = document.getElementById('cancelCamBtn');
  const retakeBtn = document.getElementById('retakeBtn');

  const refPills = document.querySelectorAll('.ref-pill');
  const customRefInput = document.getElementById('customRefInput');
  const distPills = document.querySelectorAll('.preset-pill');
  const distanceRange = document.getElementById('distanceRange');
  const distanceInput = document.getElementById('distanceInput');
  const productButtons = document.querySelectorAll('.prod-chip');
  const packButtons = document.querySelectorAll('.pack-pill');
  const coatsSelect = document.getElementById('coatsSelect');
  const surfaceSelect = document.getElementById('surfaceSelect');

  const sumDims = document.getElementById('sumDims');
  const sumArea = document.getElementById('sumArea');
  const sumLiters = document.getElementById('sumLiters');
  const sumPacks = document.getElementById('sumPacks');
  const sumTotal = document.getElementById('sumTotal');

  const sendWhatsappBtn = document.getElementById('sendWhatsappBtn');
  const sendEmailBtn = document.getElementById('sendEmailBtn');

  let stream = null;
  let capturedImage = null;
  let selectedProduct = 'imperm';
  let selectedPack = 'auto'; // 'auto' | '1L' | '19L'
  let draggingCorner = -1;
  let cameraDistanceMeters = 3.5;
  let detectedFovDeg = 65; // Se actualiza si la foto trae EXIF FocalLengthIn35mmFilm
  let detectedSheet = null;
  let manualRefMode = false;
  let refPoints = [];
  let manualPpm = null;
  let lastQuote = null;

  let box = [
    { x: 0.12, y: 0.12 },
    { x: 0.88, y: 0.12 },
    { x: 0.88, y: 0.88 },
    { x: 0.12, y: 0.88 }
  ];

  const urlProd = new URLSearchParams(window.location.search).get('producto');
  if (urlProd && TOTOKA_PRODUCTS[urlProd]) {
    selectedProduct = urlProd;
    productButtons.forEach((b) => b.classList.toggle('active', b.dataset.product === urlProd));
  }

  function stopCamera() {
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    video.hidden = true;
    liveCamControls.hidden = true;
  }

  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      photoInput.click();
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false
      });
      video.srcObject = stream;
      placeholder.hidden = true;
      canvas.hidden = true;
      photoAdjustBar.hidden = true;
      video.hidden = false;
      liveCamControls.hidden = false;
    } catch (err) {
      photoInput.click();
    }
  }

  openCameraBtn.addEventListener('click', startCamera);
  retakeBtn.addEventListener('click', () => {
    capturedImage = null;
    detectedSheet = null;
    manualRefMode = false;
    refPoints = [];
    manualPpm = null;
    canvas.hidden = true;
    photoAdjustBar.hidden = true;
    refDrawer.hidden = true;
    startCamera();
  });

  cancelCamBtn.addEventListener('click', () => {
    stopCamera();
    placeholder.hidden = false;
  });

  captureBtn.addEventListener('click', () => {
    const w = video.videoWidth || 1280;
    const h = video.videoHeight || 720;
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    off.getContext('2d').drawImage(video, 0, 0, w, h);

    const img = new Image();
    img.onload = () => {
      detectedFovDeg = 65;
      stopCamera();
      showCapturedPhoto(img);
    };
    img.src = off.toDataURL('image/jpeg', 0.92);
  });

  // Lector ligero de EXIF para extraer FocalLengthIn35mmFilm de fotos de celular
  function parseExifFov(arrayBuffer) {
    try {
      const view = new DataView(arrayBuffer);
      if (view.getUint16(0, false) !== 0xFFD8) return 65;
      let offset = 2;
      while (offset < view.byteLength) {
        const marker = view.getUint16(offset, false);
        offset += 2;
        if (marker === 0xFFE1) {
          if (view.getUint32(offset + 2, false) !== 0x45786966) return 65;
          const tiffStart = offset + 8;
          const little = view.getUint16(tiffStart, false) === 0x4949;
          const ifdOffset = view.getUint32(tiffStart + 4, little);
          const entries = view.getUint16(tiffStart + ifdOffset, little);
          for (let i = 0; i < entries; i++) {
            const entryOff = tiffStart + ifdOffset + 2 + i * 12;
            const tag = view.getUint16(entryOff, little);
            if (tag === 0x8769) { // ExifIFDPointer
              const exifOff = tiffStart + view.getUint32(entryOff + 8, little);
              const exifCount = view.getUint16(exifOff, little);
              for (let j = 0; j < exifCount; j++) {
                const eOff = exifOff + 2 + j * 12;
                const eTag = view.getUint16(eOff, little);
                if (eTag === 0xA405) { // FocalLengthIn35mmFilm
                  const f35 = view.getUint16(eOff + 8, little);
                  if (f35 >= 14 && f35 <= 120) {
                    const fovRad = 2 * Math.atan(36 / (2 * f35));
                    return (fovRad * 180) / Math.PI;
                  }
                }
              }
            }
          }
          return 65;
        } else if ((marker & 0xFF00) !== 0xFF00) {
          break;
        } else {
          offset += view.getUint16(offset, false);
        }
      }
    } catch (_) {
      return 65;
    }
    return 65;
  }

  photoInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const bufReader = new FileReader();
    bufReader.onload = (ev) => {
      detectedFovDeg = parseExifFov(ev.target.result);
    };
    bufReader.readAsArrayBuffer(file.slice(0, 131072));

    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        stopCamera();
        showCapturedPhoto(img);
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });

  // Detector adaptativo de hoja blanca Carta (21.59 x 27.94 cm)
  function detectLetterSheet(img) {
    const sw = 260;
    const sh = Math.max(130, Math.round((img.height / img.width) * sw));
    const off = document.createElement('canvas');
    off.width = sw;
    off.height = sh;
    const octx = off.getContext('2d');
    octx.drawImage(img, 0, 0, sw, sh);
    const data = octx.getImageData(0, 0, sw, sh).data;

    const total = sw * sh;
    let avgLum = 0;
    for (let i = 0; i < total; i++) {
      const p = i * 4;
      avgLum += (data[p] + data[p + 1] + data[p + 2]) / 3;
    }
    avgLum /= total;
    const lumThresh = Math.max(165, Math.min(215, avgLum + 38));

    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let best = null;

    function isWhite(idx) {
      const p = idx * 4;
      const r = data[p], g = data[p + 1], b = data[p + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const lum = (r + g + b) / 3;
      return lum > lumThresh && (max - min) < 34;
    }

    for (let i = 0; i < total; i++) {
      if (visited[i] || !isWhite(i)) continue;
      let head = 0, tail = 0;
      queue[tail++] = i;
      visited[i] = 1;

      let count = 0;
      let minX = sw, maxX = 0, minY = sh, maxY = 0;

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % sw;
        const cy = (cur - cx) / sw;
        count++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        const neighbors = [cur - 1, cur + 1, cur - sw, cur + sw];
        for (let n = 0; n < 4; n++) {
          const nb = neighbors[n];
          if (nb < 0 || nb >= total || visited[nb]) continue;
          const nx = nb % sw;
          if (Math.abs(nx - cx) > 1) continue;
          if (isWhite(nb)) {
            visited[nb] = 1;
            queue[tail++] = nb;
          }
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const boxArea = bw * bh;
      const ratioArea = count / total;
      const rectangularity = count / boxArea;
      const aspect = Math.max(bw, bh) / Math.max(1, Math.min(bw, bh));

      if (
        ratioArea > 0.0018 &&
        ratioArea < 0.15 &&
        rectangularity > 0.64 &&
        aspect >= 1.05 &&
        aspect <= 1.75
      ) {
        if (!best || count > best.count) {
          best = { minX, minY, bw, bh, count };
        }
      }
    }

    if (!best) return null;

    const scaleX = canvas.width / sw;
    const scaleY = canvas.height / sh;
    const rx = best.minX * scaleX;
    const ry = best.minY * scaleY;
    const rw = best.bw * scaleX;
    const rh = best.bh * scaleY;

    const longPx = Math.max(rw, rh);
    const shortPx = Math.min(rw, rh);
    const ppm = ((longPx / 0.2794) + (shortPx / 0.2159)) / 2;

    return { x: rx, y: ry, w: rw, h: rh, ppm };
  }

  function showCapturedPhoto(img) {
    capturedImage = img;
    const maxW = 920;
    const scale = Math.min(1, maxW / img.width);
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);

    box = [
      { x: 0.10, y: 0.10 },
      { x: 0.90, y: 0.10 },
      { x: 0.90, y: 0.90 },
      { x: 0.10, y: 0.90 }
    ];
    manualRefMode = false;
    refPoints = [];
    manualPpm = null;
    refDrawer.hidden = true;
    toggleRefModeBtn.classList.remove('active-ref');

    detectedSheet = detectLetterSheet(img);
    updateCalibBadge();

    placeholder.hidden = true;
    canvas.hidden = false;
    photoAdjustBar.hidden = false;
    drawScene();
    updateQuote();
  }

  function updateCalibBadge() {
    if (manualPpm) {
      calibStatus.textContent = '✓ Calibrado con tu referencia';
      calibStatus.className = 'calib-badge ok';
      distanceBar.hidden = false;
    } else if (detectedSheet) {
      calibStatus.textContent = '✓ Hoja carta detectada (escala real)';
      calibStatus.className = 'calib-badge ok';
      distanceBar.hidden = false;
    } else {
      calibStatus.textContent = `Estimación óptica (${Math.round(detectedFovDeg)}° FOV)`;
      calibStatus.className = 'calib-badge';
      distanceBar.hidden = false;
    }
  }

  toggleRefModeBtn.addEventListener('click', () => {
    manualRefMode = !manualRefMode;
    refDrawer.hidden = !manualRefMode;
    toggleRefModeBtn.classList.toggle('active-ref', manualRefMode);
    if (manualRefMode) {
      refPoints = [];
      refInstruction.innerHTML = 'Toca <strong>2 puntos</strong> sobre un objeto de la foto cuya medida conozcas:';
    }
    drawScene();
  });

  refPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      refPills.forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      customRefInput.value = pill.dataset.len;
      recomputeManualPpm();
    });
  });

  customRefInput.addEventListener('input', () => {
    refPills.forEach((p) => p.classList.remove('active'));
    recomputeManualPpm();
  });

  function recomputeManualPpm() {
    if (refPoints.length < 2) return;
    const dx = (refPoints[1].x - refPoints[0].x) * canvas.width;
    const dy = (refPoints[1].y - refPoints[0].y) * canvas.height;
    const distPx = Math.hypot(dx, dy);
    const meters = parseFloat(customRefInput.value);
    if (distPx > 5 && meters > 0) {
      manualPpm = distPx / meters;
      updateCalibBadge();
      drawScene();
      updateQuote();
    }
  }

  function getActivePpm() {
    if (manualPpm && manualPpm > 0) return manualPpm;
    if (detectedSheet && detectedSheet.ppm > 0) return detectedSheet.ppm;
    const fullPhotoWidthMeters = 2 * cameraDistanceMeters * Math.tan((detectedFovDeg * Math.PI) / 360);
    return canvas.width / fullPhotoWidthMeters;
  }

  function getBoxDimensionsMeters() {
    const ppm = getActivePpm();
    const pts = box.map((p) => ({ x: p.x * canvas.width, y: p.y * canvas.height }));

    // Fórmula de Shoelace para área exacta de cualquier cuadrilátero (incluye perspectiva)
    let pxArea = 0;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      pxArea += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
    }
    pxArea = Math.abs(pxArea) / 2;

    const topW = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) / ppm;
    const botW = Math.hypot(pts[2].x - pts[3].x, pts[2].y - pts[3].y) / ppm;
    const leftH = Math.hypot(pts[3].x - pts[0].x, pts[3].y - pts[0].y) / ppm;
    const rightH = Math.hypot(pts[2].x - pts[1].x, pts[2].y - pts[1].y) / ppm;

    const realW = (topW + botW) / 2;
    const realH = (leftH + rightH) / 2;
    const area = pxArea / (ppm * ppm);

    return { realW, realH, area };
  }

  function drawEdgeLabel(x1, y1, x2, y2, text) {
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    ctx.save();
    ctx.font = 'bold 12px Segoe UI, sans-serif';
    const w = ctx.measureText(text).width + 12;
    ctx.fillStyle = 'rgba(17, 55, 29, 0.85)';
    ctx.beginPath();
    ctx.roundRect(mx - w / 2, my - 11, w, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, mx, my);
    ctx.restore();
  }

  function drawScene() {
    if (!capturedImage) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(capturedImage, 0, 0, canvas.width, canvas.height);

    if (detectedSheet && !manualPpm) {
      ctx.save();
      ctx.strokeStyle = '#1f65ae';
      ctx.lineWidth = 3;
      ctx.strokeRect(detectedSheet.x, detectedSheet.y, detectedSheet.w, detectedSheet.h);
      ctx.fillStyle = '#1f65ae';
      ctx.fillRect(detectedSheet.x, Math.max(0, detectedSheet.y - 22), 116, 22);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px Segoe UI, sans-serif';
      ctx.fillText('Hoja detectada', detectedSheet.x + 8, Math.max(15, detectedSheet.y - 7));
      ctx.restore();
    }

    const pts = box.map((p) => ({ x: p.x * canvas.width, y: p.y * canvas.height }));
    const ppm = getActivePpm();

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    pts.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.closePath();
    ctx.fillStyle = 'rgba(63, 123, 32, 0.22)';
    ctx.fill();
    ctx.strokeStyle = '#5d9229';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    // Medidas en los 4 lados
    const topM = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) / ppm;
    const rightM = Math.hypot(pts[2].x - pts[1].x, pts[2].y - pts[1].y) / ppm;
    drawEdgeLabel(pts[0].x, pts[0].y, pts[1].x, pts[1].y, `${topM.toFixed(2)} m`);
    drawEdgeLabel(pts[1].x, pts[1].y, pts[2].x, pts[2].y, `${rightM.toFixed(2)} m`);

    // Área central
    const { area } = getBoxDimensionsMeters();
    const cx = pts.reduce((s, p) => s + p.x, 0) / 4;
    const cy = pts.reduce((s, p) => s + p.y, 0) / 4;
    const areaText = `${area.toFixed(2)} m²`;

    ctx.font = 'bold 17px Segoe UI, sans-serif';
    const tw = ctx.measureText(areaText).width + 26;
    ctx.fillStyle = 'rgba(17, 55, 29, 0.90)';
    ctx.beginPath();
    ctx.roundRect(cx - tw / 2, cy - 19, tw, 38, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(areaText, cx, cy);

    // Esquinas arrastrables
    pts.forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#3f7b20';
      ctx.stroke();
    });

    // Línea de referencia manual si existe
    if (refPoints.length > 0) {
      const rp = refPoints.map((p) => ({ x: p.x * canvas.width, y: p.y * canvas.height }));
      ctx.beginPath();
      ctx.moveTo(rp[0].x, rp[0].y);
      if (rp.length === 2) ctx.lineTo(rp[1].x, rp[1].y);
      ctx.strokeStyle = '#1f65ae';
      ctx.lineWidth = 4;
      ctx.stroke();
      rp.forEach((p) => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
        ctx.fillStyle = '#1f65ae';
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      });
    }
    ctx.restore();
  }

  function getPointerPos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height
    };
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!capturedImage) return;
    const pos = getPointerPos(e);

    if (manualRefMode) {
      if (refPoints.length >= 2) refPoints = [];
      refPoints.push(pos);
      if (refPoints.length === 1) {
        refInstruction.innerHTML = 'Ahora toca el <strong>segundo punto</strong> de tu objeto de referencia.';
      } else if (refPoints.length === 2) {
        recomputeManualPpm();
        manualRefMode = false;
        refDrawer.hidden = true;
        toggleRefModeBtn.classList.remove('active-ref');
      }
      drawScene();
      return;
    }

    let closest = -1;
    let minDist = 0.09;
    box.forEach((p, idx) => {
      const d = Math.hypot(p.x - pos.x, p.y - pos.y);
      if (d < minDist) {
        minDist = d;
        closest = idx;
      }
    });
    draggingCorner = closest;
    if (draggingCorner !== -1) canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (draggingCorner === -1) return;
    const pos = getPointerPos(e);
    box[draggingCorner] = {
      x: Math.max(0.02, Math.min(0.98, pos.x)),
      y: Math.max(0.02, Math.min(0.98, pos.y))
    };
    drawScene();
    updateQuote();
  });

  canvas.addEventListener('pointerup', () => {
    draggingCorner = -1;
  });

  function setCameraDistance(meters) {
    const val = Math.max(0.5, Math.min(30, parseFloat(meters) || 3.5));
    cameraDistanceMeters = val;
    if (distanceRange) distanceRange.value = Math.min(20, val);
    if (distanceInput) distanceInput.value = val;
    distPills.forEach((p) => {
      p.classList.toggle('active', parseFloat(p.dataset.dist) === val);
    });
    // Si el usuario ajusta la distancia manualmente, usa cálculo óptico con esa distancia
    manualPpm = null;
    detectedSheet = null;
    updateCalibBadge();
    drawScene();
    updateQuote();
  }

  distPills.forEach((pill) => {
    pill.addEventListener('click', () => setCameraDistance(pill.dataset.dist));
  });
  if (distanceRange) {
    distanceRange.addEventListener('input', () => setCameraDistance(distanceRange.value));
  }
  if (distanceInput) {
    distanceInput.addEventListener('input', () => setCameraDistance(distanceInput.value));
  }

  productButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedProduct = btn.dataset.product;
      productButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      updateQuote();
    });
  });

  packButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedPack = btn.dataset.pack;
      packButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      updateQuote();
    });
  });

  [coatsSelect, surfaceSelect].forEach((el) => el.addEventListener('change', updateQuote));

  function updateQuote() {
    const prod = TOTOKA_PRODUCTS[selectedProduct];
    if (!capturedImage) {
      sumDims.textContent = 'Esperando foto';
      sumArea.textContent = '0.0 m²';
      sumLiters.textContent = '0.0 L';
      sumPacks.textContent = '—';
      sumTotal.textContent = '$0 MXN';
      lastQuote = null;
      return;
    }

    const dims = getBoxDimensionsMeters();
    const coats = parseInt(coatsSelect.value, 10) || 2;
    const waste = parseFloat(surfaceSelect.value) || 0;
    const totalLiters = ((dims.area * coats) / prod.yieldPerLiter) * (1 + waste);

    let buckets19 = 0;
    let cans1 = 0;

    if (selectedPack === '1L') {
      cans1 = Math.max(1, Math.ceil(totalLiters));
    } else if (selectedPack === '19L') {
      buckets19 = Math.max(1, Math.ceil(totalLiters / 19));
    } else {
      buckets19 = Math.floor(totalLiters / 19);
      const rem = Math.ceil(totalLiters - buckets19 * 19);
      if (rem * prod.price1L >= prod.price19L) {
        buckets19 += 1;
      } else {
        cans1 = rem;
      }
    }

    const totalCost = buckets19 * prod.price19L + cans1 * prod.price1L;
    const parts = [];
    if (buckets19 > 0) parts.push(`${buckets19} cubeta${buckets19 > 1 ? 's' : ''} de 19 LT`);
    if (cans1 > 0) parts.push(`${cans1} bote${cans1 > 1 ? 's' : ''} de 1 LT`);
    const packText = parts.join(' + ') || '1 bote de 1 LT';

    sumDims.textContent = `${dims.realW.toFixed(2)} m × ${dims.realH.toFixed(2)} m`;
    sumArea.textContent = `${dims.area.toFixed(2)} m²`;
    sumLiters.textContent = `${totalLiters.toFixed(1)} L`;
    sumPacks.textContent = packText;
    sumTotal.textContent = `$${totalCost.toLocaleString('es-MX')} MXN`;

    lastQuote = {
      product: prod.name,
      area: dims.area.toFixed(2),
      coats,
      liters: totalLiters.toFixed(1),
      packs: packText,
      total: totalCost.toLocaleString('es-MX')
    };
  }

  sendWhatsappBtn.addEventListener('click', () => {
    if (!lastQuote) {
      alert('Primero toma o sube una foto para calcular tu presupuesto.');
      return;
    }
    const text =
      `Hola TOTOKA, coticé con foto en su página:\n` +
      `• Producto: ${lastQuote.product}\n` +
      `• Área medida: ${lastQuote.area} m² (${lastQuote.coats} manos)\n` +
      `• Cantidad: ${lastQuote.liters} L (${lastQuote.packs})\n` +
      `• Presupuesto estimado: $${lastQuote.total} MXN`;
    window.open(`https://wa.me/524434815514?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  });

  sendEmailBtn.addEventListener('click', () => {
    if (!lastQuote) {
      alert('Primero toma o sube una foto para calcular tu presupuesto.');
      return;
    }
    const subject = `Cotización ${lastQuote.product} (${lastQuote.area} m²)`;
    const body =
      `Hola TOTOKA,\n\n` +
      `Producto: ${lastQuote.product}\n` +
      `Área: ${lastQuote.area} m² (${lastQuote.coats} manos)\n` +
      `Presentación: ${lastQuote.packs}\n` +
      `Presupuesto estimado: $${lastQuote.total} MXN`;
    if (typeof openGmailCompose === 'function') {
      openGmailCompose(subject, body);
    } else {
      window.location.href = `mailto:totokainnova@gmail.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    }
  });

  updateQuote();
});
