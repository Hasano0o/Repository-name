/** اكتشاف الراوترات المعدّلة — القوائم مختصرة من ملفات أعضاء (NoobWRT · x28 · GL-X3000 · Pro7) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modLine, modsFromHtml, modsFromMenu, srtMod } from '../src/drivers/mods';

const menu = (o: Record<string, string[]>) => JSON.stringify({ children: { admin: { children: Object.fromEntries(
  Object.entries(o).map(([s, l]) => [s, { title: s, children: Object.fromEntries(l.map(k => [k, { title: k }])) }])) } } });

test('NoobWRT: البرامج المفيدة، والخاصة ما تطلع ولا تنرسل', () => {
  const m = modsFromMenu(menu({
    modem: ['5gmodem'], services: ['adguardhome', 'auto-pci-cell', 'aw1000-voice', 'frpc', 'nlbw', 'passwall', 'tailscale', 'v2raya', 'ttyd', 'watchcat', 'wol'],
    network: ['bandix', 'firewall', 'mwan3', 'netspeedtest', 'sqm', 'network', 'dhcp'], system: ['aw1k-led', 'filemanager', 'noobwrt', 'cpufreq', 'reboot'],
    status: ['overview', 'ramfree', 'wireguard'], vpn: ['openvpn'], tools: ['netstat'],
  }))!;
  assert.deepEqual(m.tools.filter(t => t.used).map(t => t.key), ['5gmodem', 'bandix']);
  assert.deepEqual(m.tools.filter(t => !t.used).map(t => t.key), ['pci', 'sqm', 'speed', 'nlbw', 'mwan', 'adblock', 'watchcat', 'wol', 'led']);
  assert.deepEqual(m.other, ['system/noobwrt', 'system/cpufreq', 'status/ramfree', 'tools/netstat']);
  assert.ok(!/passwall|v2ray|vpn|tailscale|wireguard|frpc|ttyd/i.test(modLine(m)));
});

test('OpenWrt بدون إضافات (GL-X3000) ← فاضي', () => {
  const m = modsFromMenu(menu({ network: ['network', 'dhcp', 'hosts', 'routes', 'firewall', 'diagnostics', 'switch', 'wireless'],
    system: ['opkg', 'startup', 'system', 'mounts', 'reboot', 'admin', 'flash', 'crontab', 'leds'], status: ['syslog', 'routes', 'processes', 'channel_analysis', 'iptables', 'realtime', 'dmesg', 'overview'] }))!;
  assert.deepEqual([m.tools, m.other], [[], []]);
  assert.equal(modsFromMenu('<html>'), null);
  assert.equal(modsFromMenu('{}'), null);
});

test('Pro7 (قائمة HTML): المعروف بس، وTTL نستخدمه — وفي الحديث لا', () => {
  const a = (p: string) => `<a href="/cgi-bin/luci/;stok=abc/admin/${p}">`;
  const m = modsFromHtml(['status/nr', 'ttl/ttl', 'network/zerotier', 'modem/at_command', 'wlan/general'].map(a).join(''));
  assert.deepEqual(m.tools.map(t => [t.key, t.used]), [['ttl', true], ['at', false]]);
  assert.deepEqual(m.other, []);
  assert.equal(modsFromMenu(menu({ network: ['ttl'] }))!.tools[0].used, false);
});

test('SRT858M المعدّل', () => {
  assert.equal(modLine(srtMod(true)), 'health✓,cells✓');
  assert.equal(modLine(srtMod(false)), 'health✓,cells');
});
