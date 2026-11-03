import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
test('all 23 source keyboard layouts use supported actions and bounded data-driven geometry',async()=>{
 const directory=new URL('./keyboards/',import.meta.url);const files=(await readdir(directory)).filter(name=>name.endsWith('.json'));assert.equal(files.length,23);
 const allowed=new Set(['consonant','number','vowel','delete','special_character','enter','shift','undo','load','save','space','switch_mode','alert','display_diacritics_button','vowel_sign']);
 for(const file of files){const layout=JSON.parse(await readFile(new URL(file,directory),'utf8'));assert.ok(Array.isArray(layout.rows)&&layout.rows.length<=8);for(const row of layout.rows){assert.ok(row.keys.length<=25);for(const key of row.keys){assert.ok(key.key_width_weight>0&&key.key_width_weight<=10);for(const value of key.allValues){assert.ok(['alphabet','numeric'].includes(value.mode));assert.ok(value.default);for(const variant of [value.default,value.shift].filter(Boolean)){assert.ok(allowed.has(variant.type),`${file}: ${variant.type}`);assert.equal(typeof variant.value,'string');if(variant.long_press)assert.equal(typeof variant.long_press,'string');}}}}}
});
