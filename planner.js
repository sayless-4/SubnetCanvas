// 普通 IPv4 局域网，每个子网预留网络地址和广播地址。
const Subnets = (() => {
  const space = 2 ** 32;
  const ip = n => [24, 16, 8, 0].map(bits => Math.floor(n / 2 ** bits) % 256).join(".");
  const mask = prefix => ip(space - 2 ** (32 - prefix));

  function parse(text) {
    const match = /^(\d{1,3}(?:\.\d{1,3}){3})\/(0|[1-9]\d?)$/.exec(text.trim());
    if (!match) throw Error("请输入 IPv4 地址和前缀，例如 192.168.10.0/24。");
    const octets = match[1].split(".");
    if (octets.some(v => Number(v) > 255 || String(Number(v)) !== v))
      throw Error("每段地址应为 0 到 255 的整数，请去掉多余的前导零。");
    const prefix = Number(match[2]);
    if (prefix > 30) throw Error("普通局域网模式支持 /0 到 /30，每个子网至少有两个可用地址。");
    const input = octets.reduce((n, v) => n * 256 + Number(v), 0);
    const size = 2 ** (32 - prefix);
    const start = Math.floor(input / size) * size;
    return { start, size, prefix, cidr: ip(start) + "/" + prefix, adjusted: start !== input };
  }

  function plan(text, rows) {
    const base = parse(text);
    if (!rows.length || rows.length > 12) throw Error("请填写 1 到 12 个子网。");
    const names = new Set();
    const blocks = rows.map(({ name, hosts }, id) => {
      name = name.trim();
      if (!name || names.has(name)) throw Error("请填写子网名称，并确保名称不重复。");
      names.add(name);
      if (!/^[1-9]\d{0,9}$/.test(String(hosts)) || Number(hosts) > space - 2)
        throw Error("请在「" + name + "」中输入 1 至 4294967294 之间的整数。");
      hosts = Number(hosts);
      const size = 2 ** Math.ceil(Math.log2(hosts + 2));
      return { id, name, hosts, size, prefix: 32 - Math.log2(size) };
    }).sort((a, b) => b.size - a.size || a.id - b.id);
    const used = blocks.reduce((sum, item) => sum + item.size, 0);
    if (used > base.size) {
      const advice = used <= space ? "可考虑使用 /" + (32 - Math.ceil(Math.log2(used))) + " 的地址块。" : "已超过 IPv4 地址空间。";
      throw Error("还差 " + (used - base.size).toLocaleString("zh-CN") + " 个地址。" + advice);
    }
    // 块大小均为 2 的幂，大块先分配时，下一个起点天然满足对齐条件。
    let cursor = base.start;
    for (const block of blocks) {
      const last = cursor + block.size - 1;
      Object.assign(block, {
        offset: cursor - base.start, cidr: ip(cursor) + "/" + block.prefix,
        first: ip(cursor + 1), last: ip(last - 1), broadcast: ip(last),
        mask: mask(block.prefix), capacity: block.size - 2
      });
      cursor = last + 1;
    }
    return { base, blocks, used, free: base.size - used };
  }

  function table(result, delimiter) {
    function encode(x) {
      const value = String(x).replace(/[\t\n\r]/g, " ");
      const safe = /^[\s\uFEFF]*[=+@\-＝＋＠－]/u.test(value) ? "'" + value : value;
      return delimiter === "," ? '"' + safe.replaceAll('"', '""') + '"' : safe;
    }
    return [
      ["子网", "需求", "可用容量", "网络地址/CIDR", "掩码", "首个可用地址", "末个可用地址", "广播地址"],
      ...result.blocks.map(b => [b.name, b.hosts, b.capacity, b.cidr, b.mask, b.first, b.last, b.broadcast])
    ].map(row => row.map(encode).join(delimiter)).join("\r\n");
  }
  const csv = result => "\uFEFF" + table(result, ",");
  const tsv = result => table(result, "\t");
  return { ip, mask, parse, plan, csv, tsv };
})();
if (typeof module !== "undefined") module.exports = Subnets;
