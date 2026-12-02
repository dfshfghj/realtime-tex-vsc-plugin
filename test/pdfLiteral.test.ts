/// <reference lib="dom" />
/// <reference path="../webview/opentype.d.ts" />
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { SP_PER_BP, type DisplayList, type Item } from '../src/protocol';
import { needsPdfForDrawing } from '../webview/pdfLiteral';
import { FontStore, ImageStore, Painter } from '../webview/render';

const bp = SP_PER_BP;
const lit = (data: string): Item => ['l', 0, data, 20 * bp, 32 * bp];
const list = (items: Item[]): DisplayList =>
  ({ kind: 'paragraph', other: items, lines: [], fonts: {}, flags: { literal: true }, width: 0, height: 0, depth: 0 });

test('resource operators, old unpositioned literals and unbalanced scopes require the PDF', () => {
  assert.equal(needsPdfForDrawing(list([lit('q'), lit('[2 1] 0 d'), lit('Q')])), false);
  assert.equal(needsPdfForDrawing(list([lit('q /Sh sh Q')])), true);
  assert.equal(needsPdfForDrawing(list([['u', 'pdf_form']])), true);
  assert.equal(needsPdfForDrawing(list([['l', 0, 'q Q']])), true);
  assert.equal(needsPdfForDrawing(list([lit('q')])), true);
  assert.equal(needsPdfForDrawing(list([lit('Q')])), true);
});

test('live literals are drawn with their origin, placement, color, transform and clip', (t) => {
  // The native canvas used by PDF.js is optional on platforms without a prebuilt binary.
  let canvas: typeof import('@napi-rs/canvas');
  try {
    canvas = createRequire(__filename)('@napi-rs/canvas');
  } catch {
    t.skip('native canvas unavailable');
    return;
  }
  const ctx = canvas.createCanvas(64, 64).getContext('2d');
  const dl = list([
    lit('q'), lit('1 0 0 1 3 1 cm'), lit('0 0 6 6 re W n'),
    ['c', 0, 1, '1 0 0 rg 0 0 1 RG'],
    lit('0 0 m'), lit('0 12 l 12 12 l 12 0 l h f'),
    lit('Q'), lit('0 1 0 rg 12 0 4 4 re f'),
  ]);
  const painter = new Painter(ctx as unknown as CanvasRenderingContext2D, [1 / bp, 0, 0, 1 / bp, 0, 0],
    new FontStore(), new ImageStore(async () => { throw new Error('unexpected image'); }));
  for (const item of dl.other) painter.draw(dl, [item], 2 * bp, 3 * bp);
  painter.finish();
  const px = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data);
  assert.deepEqual(px(27, 30), [255, 0, 0, 255]);
  assert.deepEqual(px(32, 30), [0, 0, 0, 0]); // outside the clip
  assert.deepEqual(px(35, 32), [0, 255, 0, 255]); // Q restored transform and clip
});
