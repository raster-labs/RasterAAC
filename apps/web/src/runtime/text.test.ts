import test from 'node:test';
import assert from 'node:assert/strict';
import {editText} from './text';
test('onscreen keys replace the caret selection and preserve following text',()=>{assert.deepEqual(editText('I want juice',7,12,'water'),{text:'I want water',caret:12});assert.deepEqual(editText('I water',2,2,'want '),{text:'I want water',caret:7});});
test('backspace removes whole emoji/combining/Indic graphemes',()=>{for(const word of ['👨‍👩‍👧‍👦','e\u0301','கி'])assert.equal(editText('a'+word,1+word.length,1+word.length,'',true).text,'a');});
test('a stale or programmatic caret inside a grapheme never splits the cluster',()=>{assert.deepEqual(editText('a👨‍👩‍👧‍👦',8,8,'',true),{text:'a',caret:1});assert.equal(editText('a👨‍👩‍👧‍👦',8,8,'b').text,'a👨‍👩‍👧‍👦b');});
