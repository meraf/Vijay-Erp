const W = 640, H = 360;
const font: Record<string, string> = { '0': '3E5149453E', '1': '00427F4000', '2': '4261514946', '3': '2141454B31', '4': '1814127F10', '5': '2745454539', '6': '3C4A494930', '7': '0171090503', '8': '3649494936', '9': '064949291E', A: '7E1111117E', B: '7F49494936', H: '7F0808087F', M: '7F020C027F' };
const segments = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f];
// x, y, width, height for segments a..g
const bars = [[6, 0, 28, 6], [34, 6, 6, 28], [34, 40, 6, 28], [6, 68, 28, 6], [0, 40, 6, 28], [0, 6, 6, 28], [6, 34, 28, 6]];

/** One binary PPM frame: truck plate plus a seven-segment weight in kg. */
export function frame(camera: number, tick: number): Buffer {
  const px = Buffer.alloc(W * H * 3, 60);
  const rect = (x: number, y: number, w: number, h: number, r: number, g: number, b: number) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) px.set([r, g, b], (j * W + i) * 3);
  };
  rect(100, 60, 440, 100, 255, 255, 255);
  [...`MH12AB${1000 + camera}`].forEach((c, n) => {
    for (let col = 0; col < 5; col++) {
      const bits = parseInt(font[c]!.slice(col * 2, col * 2 + 2), 16);
      for (let row = 0; row < 7; row++) if (bits & (1 << row)) rect(125 + n * 40 + col * 6, 89 + row * 6, 6, 6, 0, 0, 0);
    }
  });
  rect(170, 220, 300, 100, 0, 0, 0);
  [...String(18000 + camera * 250)].forEach((d, n) => bars.forEach(([x, y, w, h], s) => {
    if (segments[+d]! & (1 << s)) rect(190 + n * 55 + x!, 233 + y!, w!, h!, 255, 40, 40);
  }));
  rect((tick * 8) % (W - 20), 340, 20, 10, 0, 200, 0); // moving marker shows the feed is live
  return Buffer.concat([Buffer.from(`P6\n${W} ${H}\n255\n`), px]);
}
