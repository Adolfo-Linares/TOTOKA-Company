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

  const openCameraBtn = document.getElementById('openCameraBtn');
  const photoInput = document.getElementById('photoInput');
  const captureBtn = document.getElementById('captureBtn');
  const cancelCamBtn = document.getElementById('cancelCamBtn');
  const retakeBtn = document.getElementById('retakeBtn');

  const distPills = document.querySelectorAll('.preset-pill');
  const productButtons = document.querySelectorAll('.prod-chip');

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
  let draggingCorner = -1;
  let cameraDistanceMeters = 3.5;
  let detectedSheet = null; // { x, y, w, h, ppm } en coords de canvas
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
        video: { facingMode: { ideal: 'environment' } },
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
    canvas.hidden = true;
    photoAdjustBar.hidden = true;
    startCamera();
  });

  cancelCamBtn.addEventListener('click', () => {
    stopCamera();
    placeholder.hidden = false;
  });

  captureBtn.addEventListener('click', () => {
    const w = video.videoWidth || 960;
    const h = video.videoHeight || 720;
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    off.getContext('2d').drawImage(video, 0, 0, w, h);

    const img = new Image();
    img.onload = () => {
      stopCamera();
      showCapturedPhoto(img);
    };
    img.src = off.toDataURL('image/jpeg', 0.9);
  });

  photoInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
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

  // Detecta automáticamente una hoja blanca Carta (21.6 x 27.9 cm) en la foto
  function detectLetterSheet(img) {
    const sw = 240;
    const sh = Math.max(120, Math.round((img.height / img.width) * sw));
    const off = document.createElement('canvas');
    off.width = sw;
    off.height = sh;
    const octx = off.getContext('2d');
    octx.drawImage(img, 0, 0, sw, sh);
    const data = octx.getImageData(0, 0, sw, sh).data;

    const total = sw * sh;
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let best = null;

    function isWhite(idx) {
      const p = idx * 4;
      const r = data[p], g = data[p + 1], b = data[p + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      return min > 195 && (max - min) < 35;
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

      // Hoja carta tiene relación ~1.29 (permitimos 1.05 a 1.75 por perspectiva)
      if (
        ratioArea > 0.002 &&
        ratioArea < 0.14 &&
        rectangularity > 0.62 &&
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

    // Lado largo = 0.2794 m, lado corto = 0.2159 m
    const longPx = Math.max(rw, rh);
    const shortPx = Math.min(rw, rh);
    const ppm = ((longPx / 0.2794) + (shortPx / 0.2159)) / 2;

    return { x: rx, y: ry, w: rw, h: rh, ppm };
  }

  function showCapturedPhoto(img) {
    capturedImage = img;
    const maxW = 900;
    const scale = Math.min(1, maxW / img.width);
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);

    box = [
      { x: 0.10, y: 0.10 },
      { x: 0.90, y: 0.10 },
      { x: 0.90, y: 0.90 },
      { x: 0.10, y: 0.90 }
    ];

    detectedSheet = detectLetterSheet(img);

    if (detectedSheet) {
      calibStatus.textContent = '✓ Calibrado automáticamente con hoja carta';
      calibStatus.className = 'calib-status ok';
      distanceBar.hidden = true;
    } else {
      calibStatus.textContent = 'Estimación óptica por ángulo de cámara (65° FOV)';
      calibStatus.className = 'calib-status';
      distanceBar.hidden = false;
    }

    placeholder.hidden = true;
    canvas.hidden = false;
    photoAdjustBar.hidden = false;
    drawScene();
    updateQuote();
  }

  function getBoxDimensionsMeters() {
    const topW = Math.hypot((box[1].x - box[0].x) * canvas.width, (box[1].y - box[0].y) * canvas.height);
    const botW = Math.hypot((box[2].x - box[3].x) * canvas.width, (box[2].y - box[3].y) * canvas.height);
    const leftH = Math.hypot((box[3].x - box[0].x) * canvas.width, (box[3].y - box[0].y) * canvas.height);
    const rightH = Math.hypot((box[2].x - box[1].x) * canvas.width, (box[2].y - box[1].y) * canvas.height);

    const avgWpx = (topW + botW) / 2;
    const avgHpx = (leftH + rightH) / 2;

    if (detectedSheet && detectedSheet.ppm > 0) {
      const realW = avgWpx / detectedSheet.ppm;
      const realH = avgHpx / detectedSheet.ppm;
      return { realW, realH, area: realW * realH };
    }

    // Modelo óptico real: ancho visible = 2 * distancia * tan(65° / 2)
    const fullPhotoWidthMeters = 2 * cameraDistanceMeters * Math.tan((65 * Math.PI) / 360);
    const ppm = canvas.width / fullPhotoWidthMeters;
    const realW = avgWpx / ppm;
    const realH = avgHpx / ppm;
    return { realW, realH, area: realW * realH };
  }

  function drawScene() {
    if (!capturedImage) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(capturedImage, 0, 0, canvas.width, canvas.height);

    if (detectedSheet) {
      ctx.save();
      ctx.strokeStyle = '#1f65ae';
      ctx.lineWidth = 3;
      ctx.strokeRect(detectedSheet.x, detectedSheet.y, detectedSheet.w, detectedSheet.h);
      ctx.fillStyle = '#1f65ae';
      ctx.fillRect(detectedSheet.x, Math.max(0, detectedSheet.y - 22), 118, 22);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px Segoe UI, sans-serif';
      ctx.fillText('Hoja detectada', detectedSheet.x + 8, Math.max(15, detectedSheet.y - 7));
      ctx.restore();
    }

    const pts = box.map((p) => ({ x: p.x * canvas.width, y: p.y * canvas.height }));

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    pts.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.closePath();
    ctx.fillStyle = 'rgba(63, 123, 32, 0.24)';
    ctx.fill();
    ctx.strokeStyle = '#5d9229';
    ctx.lineWidth = 4;
    ctx.stroke();

    const { realW, realH, area } = getBoxDimensionsMeters();
    const cx = pts.reduce((s, p) => s + p.x, 0) / 4;
    const cy = pts.reduce((s, p) => s + p.y, 0) / 4;
    const label = `${realW.toFixed(1)}m × ${realH.toFixed(1)}m = ${area.toFixed(1)} m²`;

    ctx.font = 'bold 16px Segoe UI, sans-serif';
    const tw = ctx.measureText(label).width + 24;
    ctx.fillStyle = 'rgba(17, 55, 29, 0.88)';
    ctx.beginPath();
    ctx.roundRect(cx - tw / 2, cy - 18, tw, 34, 10);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy - 1);

    pts.forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#3f7b20';
      ctx.stroke();
    });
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

  distPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      cameraDistanceMeters = parseFloat(pill.dataset.dist) || 3.5;
      distPills.forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      drawScene();
      updateQuote();
    });
  });

  productButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedProduct = btn.dataset.product;
      productButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      updateQuote();
    });
  });

  function updateQuote() {
    const prod = TOTOKA_PRODUCTS[selectedProduct];
    if (!capturedImage) {
      sumDims.textContent = 'Toma una foto';
      sumArea.textContent = '0.0 m²';
      sumLiters.textContent = '0.0 L';
      sumPacks.textContent = '—';
      sumTotal.textContent = '$0 MXN';
      lastQuote = null;
      return;
    }

    const dims = getBoxDimensionsMeters();
    const totalLiters = ((dims.area * 2) / prod.yieldPerLiter) * 1.1;

    let buckets19 = Math.floor(totalLiters / 19);
    const rem = Math.ceil(totalLiters - buckets19 * 19);
    let cans1 = 0;

    if (rem * prod.price1L >= prod.price19L) {
      buckets19 += 1;
    } else {
      cans1 = rem;
    }

    const totalCost = buckets19 * prod.price19L + cans1 * prod.price1L;
    const parts = [];
    if (buckets19 > 0) parts.push(`${buckets19} cubeta${buckets19 > 1 ? 's' : ''} de 19 LT`);
    if (cans1 > 0) parts.push(`${cans1} bote${cans1 > 1 ? 's' : ''} de 1 LT`);
    const packText = parts.join(' + ') || '1 bote de 1 LT';

    sumDims.textContent = `${dims.realW.toFixed(1)} m × ${dims.realH.toFixed(1)} m`;
    sumArea.textContent = `${dims.area.toFixed(1)} m²`;
    sumLiters.textContent = `${totalLiters.toFixed(1)} L`;
    sumPacks.textContent = packText;
    sumTotal.textContent = `$${totalCost.toLocaleString('es-MX')} MXN`;

    lastQuote = {
      product: prod.name,
      area: dims.area.toFixed(1),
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
      `• Área medida: ${lastQuote.area} m² (2 manos)\n` +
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
      `Área: ${lastQuote.area} m²\n` +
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
