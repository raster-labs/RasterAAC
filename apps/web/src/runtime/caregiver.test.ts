import test from 'node:test';
import assert from 'node:assert/strict';
import {createCaregiverLock,verifyCaregiverLock} from './caregiver';
test('caregiver convenience lock stores no plaintext and fails malformed/wrong credentials',async()=>{const lock=await createCaregiverLock('synthetic caregiver phrase');assert.equal(await verifyCaregiverLock(lock,'synthetic caregiver phrase'),true);assert.equal(await verifyCaregiverLock(lock,'incorrect passphrase'),false);assert.equal(await verifyCaregiverLock({...lock,digest:'broken'},'anything'),false);assert.ok(!JSON.stringify(lock).includes('synthetic caregiver'));});
