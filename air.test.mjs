import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {flights, assignSeat, checkIn, payload, gateFor, parseGate, validate, CABINS} from './air-core.mjs';
const require=createRequire(import.meta.url),qrcode=require('./vendor/qrcode.js'),jsQR=require('./vendor/jsQR.js');
function booking(aircraft='A321'){return {id:'SIM-00000000-0000-4000-8000-000000000001',flight:flights('GRU','SSA','2027-03-12').find(f=>f.aircraft===aircraft),passengers:Array.from({length:4},(_,i)=>({id:'P'+(i+1),seat:'',checked:false}))};}
function ready(){const b=booking();['1A','1B','1C','1D'].forEach((s,i)=>assignSeat(b,i,s));checkIn(b);return b;}
test('validates routes, dates and all three cabin boundaries',()=>{assert.throws(()=>flights('GRU','GRU','2027-03-12'));assert.throws(()=>flights('GRU','SSA','2027-02-31'));for(const [type,cabin] of Object.entries(CABINS)){const b=booking(type);assert.throws(()=>assignSeat(b,0,(cabin.rows+1)+'A'));assert.throws(()=>assignSeat(b,0,'0A'));assert.throws(()=>assignSeat(b,0,'1E'));assert.throws(()=>checkIn(b));}});
test('prevents duplicate seats and locks cabin after check-in',()=>{const b=booking();assignSeat(b,0,'1A');assert.throws(()=>assignSeat(b,1,'1A'));assert.throws(()=>checkIn(b));const r=ready();assert.throws(()=>assignSeat(r,0,'2A'));});
test('four individual QR images decode to exclusively fictitious payloads',()=>{const b=ready(),g=gateFor(b);for(const p of b.passengers){const raw=payload(b,p),qr=qrcode(0,'M');qr.addData(raw,'Byte');qr.make();const cells=qr.getModuleCount(),scale=5,border=5,w=(cells+border*2)*scale,rgba=new Uint8ClampedArray(w*w*4).fill(255);for(let y=0;y<w;y++)for(let x=0;x<w;x++){const r=Math.floor(y/scale)-border,c=Math.floor(x/scale)-border;if(r>=0&&r<cells&&c>=0&&c<cells&&qr.isDark(r,c)){const i=(y*w+x)*4;rgba[i]=rgba[i+1]=rgba[i+2]=0;}}const decoded=jsQR(rgba,w,w);assert.equal(decoded?.data,raw);assert.equal(validate(decoded.data,g).passenger,p.id);}assert.equal(g.boarded.length,4);});
test('gate rejects real-looking, malformed, foreign, modified and duplicate cards',()=>{const b=ready(),g=gateFor(b),raw=payload(b,b.passengers[0]);for(const s of ['M1DOE/JOHN TEST','{}','null',JSON.stringify({...JSON.parse(raw),session:'SIM-00000000-0000-4000-8000-000000000002'}),JSON.stringify({...JSON.parse(raw),seat:'2A'})])assert.throws(()=>validate(s,g));validate(raw,g);assert.throws(()=>validate(raw,g),/já embarcou/);assert.equal(g.boarded.length,1);const restored=JSON.parse(JSON.stringify(g));assert.throws(()=>validate(raw,restored),/já embarcou/);});
test('pairing manifest roundtrip and invalid manifests',()=>{const g=gateFor(ready());assert.deepEqual(parseGate(JSON.stringify(g)),g);assert.throws(()=>parseGate(JSON.stringify({...g,manifest:[g.manifest[0],g.manifest[0]]})));assert.throws(()=>parseGate(JSON.stringify({...g,boarded:['P1']})));});

test('seat identifiers must be canonical; leading zeroes cannot bypass duplicate checks',()=>{
  const b=booking();assignSeat(b,0,'1A');
  assert.throws(()=>assignSeat(b,1,'01A'));
  assert.throws(()=>assignSeat(b,1,['1B']));
  assert.throws(()=>checkIn({...b,passengers:[]}));
});
test('gate rejects impossible routes, mismatched flight models and unavailable seats',()=>{
  const g=gateFor(ready());
  for(const invalid of [
    {...g,route:'GRU-GRU'},
    {...g,flight:'DEMO-TA101'},
    {...g,session:'SIM-'+ '-'.repeat(36)},
    {...g,manifest:[null]},
    {...g,manifest:[{id:'P1',seat:'01A'}]},
    {...g,manifest:[{id:'P1',seat:'1E'}]},
  ]) assert.throws(()=>parseGate(JSON.stringify(invalid)),/Sessão inválida/);
  assert.deepEqual(parseGate(JSON.stringify({...g,extra:'ignored'})),g);
});
