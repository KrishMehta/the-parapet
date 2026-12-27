/** House of the Eyrie. A blade flanked by two saw-edged wings. */
export const wing =
  'M103 74C94 47 79 30 57 22C39 15 18 15 1 3C9 18 17 25 34 33L28 34L15 30C22 40 35 53 53 55L44 58L32 56C45 69 60 73 74 72L66 76L55 76C72 87 89 88 100 81C90 80 84 76 82 67L79 53L86 58L93 71L99 78Z M80 48C61 28 42 32 22 17C41 25 57 19 80 48Z M73 55Q50 36 36 38Q48 45 66 52L70 66L61 55L49 52Q56 60 77 68Z';
export const blade =
  'M110 2L116 28L113 48L114 63L126 48L121 69L115 79L115 91L110 116L105 91L105 79L99 69L94 48L106 63L107 48L104 28ZM110 57L108 72L110 95L112 72Z';
export const crest = (color = 'currentColor') =>
  `<svg aria-hidden="true" viewBox="0 0 220 118" fill="${color}" fill-rule="evenodd"><path d="${wing}"/><path transform="translate(220) scale(-1 1)" d="${wing}"/><path d="${blade}"/></svg>`;

export function flagTexture(row: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 1024;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#1f2228';
  c.fillRect(0, 0, 384, 1024);
  c.strokeStyle = '#938162';
  c.lineWidth = 3;
  c.strokeRect(18, 16, 348, 1060);
  c.strokeStyle = '#50432d';
  c.lineWidth = 6;
  c.strokeRect(7, 7, 370, 1020);
  c.strokeStyle = '#967447';
  c.lineWidth = 2;
  c.setLineDash([4, 5]);
  c.strokeRect(26, 23, 332, 1020);
  c.setLineDash([]);
  for (const x of [19, 365]) {
    for (let y = 44; y < 1024; y += 72) {
      c.strokeStyle = '#cfad6a';
      c.fillStyle = '#6d4f2d';
      c.beginPath();
      c.moveTo(x, y - 14);
      c.lineTo(x + 6, y);
      c.lineTo(x, y + 14);
      c.lineTo(x - 6, y);
      c.closePath();
      c.fill();
      c.stroke();
    }
  }
  const thread = c.createLinearGradient(0, 154, 0, 375);
  thread.addColorStop(0, '#ffdda0');
  thread.addColorStop(0.33, '#e8bd75');
  thread.addColorStop(0.76, '#ae7839');
  thread.addColorStop(1, '#fbd593');
  c.fillStyle = thread;
  c.shadowColor = '#100d08';
  c.shadowOffsetY = 4;
  c.shadowBlur = 5;
  c.save();
  c.translate(34, 145);
  c.scale(1.44, 1.44);
  c.fill(new Path2D(wing), 'evenodd');
  c.fill(new Path2D(blade), 'evenodd');
  c.translate(220, 0);
  c.scale(-1, 1);
  c.fill(new Path2D(wing), 'evenodd');
  c.restore();
  c.beginPath();
  c.moveTo(192, 343);
  c.lineTo(199, 425);
  c.lineTo(192, 467);
  c.lineTo(185, 425);
  c.closePath();
  c.fill();
  c.shadowBlur = 0;
  c.shadowOffsetY = 0;
  c.fillStyle = '#cea265';
  c.font = '72px Cinzel, Georgia, serif';
  c.textAlign = 'center';
  if (row % 2) {
    c.translate(384, 0);
    c.scale(-1, 1);
  }
  c.fillText(['I', 'II', 'III', 'IV', 'V'][row], 192, 583);
  c.strokeStyle = '#b39961';
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(61, 638);
  c.lineTo(192, 844);
  c.lineTo(323, 638);
  c.stroke();
  c.lineWidth = 1.8;
  c.beginPath();
  c.moveTo(55, 646);
  c.lineTo(192, 862);
  c.lineTo(329, 646);
  c.stroke();
  const img = c.getImageData(0, 0, 384, 1024);
  let seed = 5654;
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    const x = (i / 4) % 384,
      y = Math.floor(i / (384 * 4));
    const fleck = (seed / 2147483647) * 0.231;
    const hem = 1 - 0.3 * Math.abs(y / 1024 - 0.5);
    const weave = ((x + y) % 3 === 0 ? 0.806 : 1.05) * ((x - y) % 5 === 0 ? 0.91 : 1);
    const shade = weave * (hem + fleck + 0.084 * Math.cos(0.137 * x + Math.sin(0.052 * y)));
    for (let j = 0; j < 3; j++) img.data[i + j] *= shade;
  }
  c.putImageData(img, 0, 0);
  return canvas;
}
