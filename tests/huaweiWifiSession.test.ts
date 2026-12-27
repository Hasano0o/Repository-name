/** قناة الواي فاي في هواوي: الراوتر طلّعنا بعد التغيير (125002) ← خطأ جلسة عشان ندخل من جديد، مو «ما لقينا إعداد القناة» (wifich-1227-141735) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
declare const require: any;
const { getWifiRadios, setWifiChannel } = require('../src/drivers/huawei/wifi');

const io = (code: string) => { const f = async () => { throw Object.assign(new Error(`انتهت الجلسة (${code})`), { code }); }; return { get: f, post: f, log() {}, page: async () => '' }; };
for (const code of ['125002', '125003', '100003']) test(`الجلسة راحت (${code}) ← يطلع الخطأ نفسه`, async () => {
  await assert.rejects(getWifiRadios(io(code)), (e: any) => e.code === code);
  await assert.rejects(setWifiChannel(io(code), '5', '44'), (e: any) => e.code === code);
});
