import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectImageHeader, cropRectangle, decodeLocalImage } from './image-processing.ts';

const png = (width: number, height: number) => { const bytes = new Uint8Array(24); bytes.set([137,80,78,71,13,10,26,10]); bytes.set([73,72,68,82],12); const view = new DataView(bytes.buffer); view.setUint32(16,width); view.setUint32(20,height); return bytes; };
test('raster preflight accepts bounded dimensions and rejects decompression-sized images before decoding', () => {
  assert.deepEqual(inspectImageHeader(png(640,480)),{width:640,height:480,mime:'image/png'});
  assert.throws(()=>inspectImageHeader(png(100000,100000)),/4096/);
  assert.throws(()=>inspectImageHeader(png(0,100)),/4096/);
  assert.throws(()=>inspectImageHeader(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')),/valid PNG/);
});
test('GIF, JPEG and WebP dimension formats are decoded without trusting MIME labels', () => {
  const gif=new Uint8Array([71,73,70,56,57,97,64,1,240,0]);assert.deepEqual(inspectImageHeader(gif),{width:320,height:240,mime:'image/gif'});
  const jpeg=new Uint8Array([255,216,255,224,0,4,0,0,255,192,0,8,8,0,100,0,200,1]);assert.deepEqual(inspectImageHeader(jpeg),{width:200,height:100,mime:'image/jpeg'});
  const webp=new Uint8Array(30);webp.set(new TextEncoder().encode('RIFF'),0);webp.set(new TextEncoder().encode('WEBPVP8X'),8);webp[24]=99;webp[27]=49;assert.deepEqual(inspectImageHeader(webp),{width:100,height:50,mime:'image/webp'});
  assert.throws(()=>inspectImageHeader(jpeg.slice(0,15)),/incomplete/);
});
test('crop remains inside image at all pan boundaries and zooms', () => {
  for(const [width,height] of [[640,480],[100,300],[4096,4096]])for(const zoom of [1,2,5])for(const horizontal of [-1,0,1])for(const vertical of [-1,0,1]) {
    const rect=cropRectangle(width,height,zoom,horizontal,vertical);assert.ok(rect.x>=0&&rect.y>=0);assert.ok(rect.x+rect.width<=width+.00001);assert.ok(rect.y+rect.height<=height+.00001);assert.equal(rect.width,rect.height);
  }
  assert.deepEqual(cropRectangle(640,480,1,-1,0),{x:0,y:0,width:480,height:480});
  assert.throws(()=>cropRectangle(640,480,Infinity,0,0),/Invalid crop/);
});
test('oversized and non-raster input is rejected without invoking a browser decoder',async()=>{
  await assert.rejects(decodeLocalImage(new Blob([png(9000,6000)],{type:'image/png'})),/4096/);
  await assert.rejects(decodeLocalImage(new Blob(['<script>'],{type:'image/png'})),/valid PNG/);
});
