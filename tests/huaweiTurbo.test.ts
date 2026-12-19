/** تسريع التطبيقات — الحقول والأوامر من كود صفحة هواوي نفسها */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { turboLabs, turboRun } from '../src/drivers/huawei/turbo';

function io(over: any = {}) {
  const d: any = { AppTurboEnable: 0, Scenarios: 0, ScenariosList: '0,1,2', DevicesList: [], MaxDeviceNum: 10, SaPrivacyNotice: 0, ...over };
  const posts: any[] = [];
  return { d, posts,
    get: async (p: string) => p === 'appturbo/control' ? JSON.stringify({ data: d }) : p === 'system/HostInfo'
      ? JSON.stringify([{ MACAddress: 'aa:bb:cc:dd:ee:01', HostName: 'PS5', Active: true }, { MACAddress: 'aa:bb:cc:dd:ee:02', HostName: 'old', Active: false }]) : '',
    postJson: async (p: string, b: any) => { posts.push([p, b]); if (!over.stuck) Object.assign(d, b.data); return '{}'; } };
}
test('مطفي ← زر التشغيل بس؛ شغال ← النوع والجهاز', async () => {
  const r = io();
  assert.deepEqual((await turboLabs(r)).map(x => x.id), ['hw-turbo']);
  await turboRun(r, 'hw-turbo', '1');
  assert.deepEqual(r.posts[0], ['appturbo/control', { data: { AppTurboEnable: 1 } }]);
  const l = await turboLabs(r);
  assert.deepEqual(l.map(x => x.id), ['hw-turbo', 'hw-turbo-scene', 'hw-turbo-dev']);
  assert.deepEqual(l[2].options!.map(o => o.label), ['كل الأجهزة', 'PS5']);
  await turboRun(r, 'hw-turbo-dev', 'aa:bb:cc:dd:ee:01');
  assert.deepEqual(r.posts[1][1], { data: { DevicesList: [{ MacAddr: 'aa:bb:cc:dd:ee:01' }] } });
  assert.equal((await turboLabs(r))[2].value, 'aa:bb:cc:dd:ee:01');
  await turboRun(r, 'hw-turbo-dev', 'all');
  assert.deepEqual(r.posts[2][1], { data: { DevicesList: [] } });
});
test('راوتر بدون الميزة ← ولا شي؛ إشعار الخصوصية ← تأكيد؛ ما تغيّر ← خطأ', async () => {
  assert.deepEqual(await turboLabs({ get: async () => '<error><code>100002</code></error>', postJson: async () => '' }), []);
  assert.ok((await turboLabs(io({ SaPrivacyNotice: 1 })))[0].confirm);
  await assert.rejects(turboRun(io({ stuck: true }), 'hw-turbo', '1'), /ما تغيّرت/);
});
