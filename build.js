// Copies the app and the barcode library into dist/ and draws the icons.
const fs=require('fs'),zlib=require('zlib');
fs.rmSync('dist',{recursive:true,force:true});
fs.cpSync('src','dist',{recursive:true});
fs.copyFileSync('node_modules/@zxing/library/umd/index.min.js','dist/zxing.js');
function icon(n){const k=n/512,bars=[];let x=126;for(const w of[22,10,34,12,22,12,34,10]){bars.push([x*k,(x+w)*k]);x+=w+15}
 const raw=Buffer.alloc((n*3+1)*n);
 for(let y=0;y<n;y++)for(let i=0;i<n;i++){const on=y>=146*k&&y<367*k&&bars.some(b=>i>=b[0]&&i<b[1]);raw.set(on?[255,255,255]:[217,58,11],y*(n*3+1)+1+i*3)}
 const chunk=(t,d)=>{const b=Buffer.concat([Buffer.from(t),d]),l=Buffer.alloc(4),c=Buffer.alloc(4);l.writeUInt32BE(d.length);c.writeUInt32BE(zlib.crc32(b));return Buffer.concat([l,b,c])};
 const h=Buffer.alloc(13);h.writeUInt32BE(n,0);h.writeUInt32BE(n,4);h[8]=8;h[9]=2;
 fs.writeFileSync(`dist/icon-${n}.png`,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',h),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]))}
icon(192);icon(512);
