// Bestdori chart preview, based on Hikawa Sayo Bot by @ReiKohaku.
// Note art from Bestdori. Chart data from HHWX or Bestdori.
const { Canvas, FontLibrary, loadImage } = require('skia-canvas');
const path = require('node:path');
const { assetsRootPath: assets } = require('../config');
const { drawCrispImage } = require('../image/resample');
const { preparePreview } = require('./previewChart');
const { chartBackground, drawFeverRail, drawNote, drawRibbons, feverRailColor, loadSprites } = require('./chartDrawing');
const headerHeight = 224;
const mirrorBadgeColor = '#6243c7';
FontLibrary.use('ChartText', [path.join(assets, 'Fonts/old.ttf')]);

function clock(seconds) {
    return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

async function loadCover(cover) {
    try {
        if (cover) return await loadImage(typeof cover === 'string' ? cover : Buffer.from(cover));
    } catch { /* Missing jacket: use the bundled placeholder. */ }
    return loadImage(path.join(assets, 'SongChart/jacket.png'));
}

const gradients = new Map();
function getGradient(accent) {
    if (gradients.has(accent)) return gradients.get(accent);
    const strip = new Canvas(1, headerHeight);
    strip.gpu = false;
    const ctx = strip.getContext('2d');
    const tint = ctx.createLinearGradient(0, 4, 0, headerHeight - 4);
    tint.addColorStop(0, accent + '33');
    tint.addColorStop(1, accent + '00');
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, 1, headerHeight);
    // Skia Canvas 1.x can draw a Canvas directly.
    gradients.set(accent, strip);
    return strip;
}

function header(ctx, layout, meta, cover, images, chart, accent) {
    const { width, top, height, bottom } = layout;
    const scale = top / headerHeight;
    const w = width / scale;
    const rates = chart.tempos.map(p => p.bpm);
    const min = Math.min(...rates), max = Math.max(...rates);
    const all = chart.rows.flatMap(row => row.notes);
    const charge = all.filter(note => note.charge).length;
    const stats = [
        ['BPM', min === max ? String(min) : min + '–' + max],
        ['COMBO', String(all.length)],
        ['TIME', clock(meta.length || chart.rows[chart.rows.length - 1].time)],
    ];
    if (charge) stats.push(['FEVER CHARGE', String(charge)]);
    if (chart.fever) stats.push(['FEVER', `${clock(chart.fever.start)}–${clock(chart.fever.end)}`]);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = chartBackground.lane;
    ctx.fillRect(0, 0, width, top);
    ctx.fillRect(0, top + height, width, bottom);
    const gradient = getGradient(accent);
    ctx.drawImage(gradient, 0, 0, width, top);
    ctx.translate(0, top + height + bottom);
    ctx.scale(1, -1);
    ctx.drawImage(gradient, 0, 0, width, bottom);
    ctx.restore();
    ctx.save();
    ctx.scale(scale, scale);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(34, 23, 164, 164, 18);
    ctx.clip();
    drawCrispImage(ctx, cover, 34, 23, 164, 164);
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const statsX = w - stats.length * 306 - 22;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 70px ChartText, sans-serif';
    ctx.fillText(meta.title || '#' + meta.id, 236, 66, statsX - 280);
    let x = 236;
    function badge(text, color, ink = '#10101b') {
        ctx.font = 'bold 31px ChartText, sans-serif';
        const width = Math.ceil(ctx.measureText(text).width) + 46;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x, 121, width, 56, 14);
        ctx.fill();
        ctx.fillStyle = ink;
        ctx.fillText(text, x + 23, 149);
        x += width + 24;
    }
    badge(`${String(meta.diff).toUpperCase()}  ${meta.level}`, accent);
    if (meta.mirror) badge('MIRROR', mirrorBadgeColor, '#ffffff');
    ctx.fillStyle = '#d1daec';
    ctx.font = '35px ChartText, sans-serif';
    ctx.fillText([meta.artist, meta.title && '#' + meta.id].filter(Boolean).join('  ·  '), x + 6, 149, statsX - x - 32);
    ctx.textAlign = 'center';
    for (const [i, [label, value]] of stats.entries()) {
        const start = statsX + 306 * i;
        ctx.fillStyle = '#34445c';
        ctx.fillRect(start, 50, 2, 106);
        const center = start + 153;
        const isCharge = label === 'FEVER CHARGE';
        ctx.fillStyle = isCharge ? '#55ffe1' : label === 'FEVER' ? feverRailColor : '#b7cae2';
        ctx.font = 'bold 28px ChartText, sans-serif';
        ctx.fillText(label, center, 62);
        ctx.font = '56px ChartText, sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(value, center + (isCharge ? 42 : 0), 134, 260);
        if (isCharge) drawNote(ctx, images, { type: 'Single', charge: true }, center - 55, 134, 78);
    }
    ctx.restore();
}

// Keep seven lanes wide enough to read and cap the canvas size for long charts.
function chartLayout(duration) {
    const columns = Math.max(1, Math.min(16, Math.round(Math.sqrt(duration * 0.84))));
    const width = Math.min(4480, Math.max(1440, columns * 440 + 40));
    const pitch = (width - 40) / columns;
    const lane = Math.min(60, Math.floor(pitch / 9.8));
    const top = Math.round(headerHeight * Math.min(1, width / 3200));
    const bottom = Math.max(32, lane);
    const span = duration / columns;
    const height = Math.min(Math.ceil(span * 280), Math.floor(24e6 / width) - top - bottom);
    return { columns, width, pitch, lane, top, bottom, span, height };
}

// The exact gap can be a triplet. Prefer the smallest denominator on ties.
function beatFraction(gap) {
    let best = '';
    let error = Infinity;
    for (let denominator = 1; denominator <= 48; denominator++) {
        const numerator = Math.round(gap * denominator);
        const diff = Math.abs(gap - numerator / denominator);
        if (diff < error) {
            best = `${numerator}/${denominator}`;
            error = diff;
            if (diff < 1e-8) break;
        }
    }
    return best;
}

function drawColumnFooter(ctx, layout, center, start, rows, accent) {
    const { bottom, height, lane } = layout;
    const stamp = clock(start);
    const range = rows.length
        ? `${rows[0].combo - rows[0].notes.length + 1} - ${rows[rows.length - 1].combo}`
        : '—';

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const size = Math.min(24, Math.round(bottom * 0.52));
    function measure(text, font, color) {
        ctx.font = font;
        const m = ctx.measureText(text);
        return { text, font, color, width: m.width, dy: (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2 };
    }
    const time = measure(stamp, `${size}px ChartText, sans-serif`, accent);
    const label = measure('COMBO', `${Math.round(size * 0.73)}px ChartText, sans-serif`, '#bec9de');
    const numbers = measure(range, `${Math.round(size * 0.94)}px ChartText, sans-serif`, '#eef4fc');
    const gap = size * 0.8;
    const total = time.width + 2 * gap + label.width + size * 0.6 + numbers.width;
    const scale = Math.min(1, 7 * lane / total);
    ctx.translate(center, height + bottom / 2);
    ctx.scale(scale, scale);
    function draw(item, left) {
        ctx.font = item.font;
        ctx.fillStyle = item.color;
        ctx.fillText(item.text, left + item.width / 2, item.dy);
    }
    // Center the whole row, including the divider, even as the digit counts change.
    const divider = -total / 2 + time.width + gap;
    draw(time, -total / 2);
    ctx.fillStyle = accent + '77';
    ctx.fillRect(divider - 0.75, -size * 0.4, 1.5, size * 0.8);
    draw(label, divider + gap);
    draw(numbers, total / 2 - numbers.width);
    ctx.restore();
}

function drawColumn(ctx, layout, index, rows, chart, images, accent) {
    const { pitch, lane, span, height } = layout;
    const start = index * span, end = (index + 1) * span;
    const left = Math.round(20 + (index + 0.5) * pitch - 3.5 * lane);
    const right = left + 7 * lane;
    const x = l => left + (l + 0.5) * lane;
    const rate = height / span;
    const y = time => height - (time - start) * rate;
    const labelY = time => Math.max(12, Math.min(height - 12, y(time)));
    const label = Math.round(lane * 0.51);
    // The header is already painted. Restrict the timeline, not the note
    // sprites, to the space below its divider.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, layout.width, height);
    ctx.clip();
    const line = (time, color, thickness = 1) => {
        ctx.fillStyle = color;
        ctx.fillRect(left, Math.round(y(time) - thickness / 2), right - left, thickness);
    };

    ctx.fillStyle = chartBackground.lane;
    ctx.fillRect(left, 0, 7 * lane, height);
    ctx.fillStyle = chartBackground.centerLane;
    ctx.fillRect(left + 3 * lane, 0, lane, height);
    for (let i = 0; i <= 7; i++) {
        const edge = i === 0 || i === 7;
        ctx.fillStyle = edge ? '#395778' : '#324861';
        ctx.fillRect(left + i * lane - (edge ? 2 : 1), 0, edge ? 4 : 2, height);
    }
    drawFeverRail(ctx, chart.fever, { start, end, left, y });
    const size = Math.min(22, lane * 0.47);
    ctx.textAlign = 'left';
    for (const [i, tempo] of chart.tempos.entries()) {
        const stop = Math.min(chart.tempos[i + 1]?.time ?? end, end);
        if (tempo.time >= end || stop <= start) continue;
        const step = 15 / tempo.bpm;
        // Don't let sub-beat lines turn into a solid wash at very high BPM.
        const stride = Math.max(1, Math.ceil(6 / (step * rate)));
        const first = Math.max(0, Math.ceil((start - tempo.time) / step / stride) * stride);
        for (let j = first; tempo.time + j * step < stop; j += stride) {
            const time = tempo.time + j * step;
            if (j % 4 === 0) line(time, '#22505c', 2);
            else line(time, j % 2 ? '#122634' : '#193746');
        }
        if (tempo.time >= start && chart.tempos.length > 1) {
            line(tempo.time, '#df8bff', 3);
            ctx.fillStyle = '#df8bff';
            ctx.font = `bold ${size}px ChartText, sans-serif`;
            ctx.fillText(String(tempo.bpm), right + label, labelY(tempo.time), lane);
        }
    }
    ctx.textAlign = 'right';
    ctx.font = `${size}px ChartText, sans-serif`;
    ctx.fillStyle = '#c1cddd';
    for (let sec = Math.ceil(start / 5) * 5; sec < end; sec += 5) {
        if (sec - start < 0.12) continue; // The footer already marks this column's start.
        ctx.fillText(clock(sec), left - label, labelY(sec), lane);
    }

    // Repeated subdivisions share a marker. Keep combo milestones legible in
    // dense chords; the position line and each playable note remain visible.
    ctx.textAlign = 'left';
    let previousGap = '', markerBeat = -Infinity, lastY = Infinity;
    const reserved = chart.tempos.length > 1
        ? chart.tempos.filter(t => t.time >= start && t.time < end).map(t => y(t.time)) : [];
    for (const row of rows) if (row.milestone) reserved.push(y(row.time));
    for (const row of rows) {
        const cy = y(row.time);
        line(row.time, '#bdcde344', 1);
        const showGap = row.gap && (row.gap !== previousGap || row.beat - markerBeat >= 4);
        if (row.milestone || (showGap && lastY - cy >= size && !reserved.some(v => Math.abs(cy - v) < size))) {
            ctx.font = row.milestone ? `bold ${size * 1.16}px ChartText, sans-serif` : `${size * 0.88}px ChartText, sans-serif`;
            ctx.fillStyle = row.milestone ? '#ffffff' : '#93a6c1';
            ctx.fillText(row.milestone ? String(row.milestone) : row.gap, right + label, labelY(row.time), lane);
            markerBeat = row.beat;
            previousGap = row.gap;
            lastY = cy;
        }
        const chord = row.notes.filter(n => n.type !== 'Tick');
        if (chord.length > 1) {
            const first = x(chord[0].lane);
            ctx.fillStyle = '#d0e7fcde';
            ctx.fillRect(first, cy - 1, x(chord[chord.length - 1].lane) - first, 2);
        }
    }
    drawRibbons(ctx, chart.ribbons, { start, end, left, right, lane, x, y });
    ctx.restore();
    drawColumnFooter(ctx, layout, (left + right) / 2, start, rows, accent);
    for (const row of rows) {
        const cy = y(row.time);
        for (const note of row.notes) drawNote(ctx, images, note, x(note.lane), cy, lane);
    }
}

async function DrawPreview(meta, chartData) {
    const chart = preparePreview(chartData);
    const { rows } = chart;
    const layout = chartLayout(Math.ceil(rows[rows.length - 1].time + 0.25));
    const { columns, width, height, top, span } = layout;
    const groups = Array.from({ length: columns }, () => []);
    let combo = 0;
    for (const [i, row] of rows.entries()) {
        const distance = Math.min(row.beat - (rows[i - 1]?.beat ?? -Infinity),
            (rows[i + 1]?.beat ?? Infinity) - row.beat);
        const gap = Number.isFinite(distance) ? beatFraction(distance) : '';
        const milestone = (Math.floor(combo / 50) + 1) * 50;
        combo += row.notes.length;
        // Exact boundary hits are shown once at the top of the preceding
        // column, so a release stays attached to its incoming ribbon.
        const column = Math.max(0, Math.ceil(row.time / span) - 1);
        groups[column].push({ ...row, combo, gap, milestone: combo >= milestone ? milestone : 0 });
    }
    const [images, cover] = await Promise.all([loadSprites(assets), loadCover(meta.cover)]);
    const canvas = new Canvas(width, height + top + layout.bottom);
    canvas.gpu = false;
    try {
        const ctx = canvas.getContext('2d');
        ctx.textBaseline = 'middle';
        ctx.fillStyle = chartBackground.field;
        ctx.fillRect(0, 0, width, canvas.height);
        const accent = meta.accent ?? '#b9c7dc';
        header(ctx, layout, meta, cover, images, chart, accent);
        ctx.translate(0, top);
        for (let i = 0; i < columns; i++) drawColumn(ctx, layout, i, groups[i], chart, images, accent);
        return meta.compress ? await canvas.toBuffer('jpeg', { quality: 0.7 }) : await canvas.toBuffer('png');
    } finally {
        canvas.width = 0;
        canvas.height = 0;
    }
}
module.exports.DrawPreview = DrawPreview;
