const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parse, plan, mask, ip, csv, tsv } = require("./planner.js");
const rows = (...counts) => counts.map((hosts, id) => ({ name: String(id), hosts }));
test("课堂例子按需分配，剩余 16 个地址", () => {
  const r = plan("192.168.10.0/24", rows(10,45,90,20));
  assert.deepEqual(r.blocks.map(b => b.cidr), ["192.168.10.0/25","192.168.10.128/26","192.168.10.192/27","192.168.10.224/28"]);
  assert.equal(r.free,16);
  assert.equal(r.blocks[0].last,"192.168.10.126");
  assert.equal(r.blocks[3].broadcast,"192.168.10.239");
});
test("输入主机地址时对齐到网络地址", () => {
  const r = parse("10.7.15.13/21");
  assert.equal(r.cidr, "10.7.8.0/21");
  assert.equal(r.adjusted,true);
  assert.equal(mask(21), "255.255.248.0");
});
test("跨越第三个八位组和 128.0.0.0", () => {
  const r = plan("128.12.0.0/16", rows(300, 80));
  assert.equal(r.blocks[1].cidr,"128.12.2.0/25");
  assert.equal(r.blocks[0].last,"128.12.1.254");
});
test("IPv4 的上下界", () => {
  const r = plan("0.0.0.0/0", rows(4294967294));
  assert.equal(r.blocks[0].broadcast,"255.255.255.255");
  assert.equal(r.blocks[0].mask,"0.0.0.0");
  assert.equal(r.free,0);
  assert.equal(plan("255.255.255.252/30",rows(1)).blocks[0].last,"255.255.255.254");
});
test("主机数处于子网容量临界值", () => {
  for (let bits=2; bits<=31; bits++) {
    assert.equal(plan("0.0.0.0/0",rows(2**bits-2)).blocks[0].size,2**bits);
    assert.equal(plan("0.0.0.0/0",rows(2**bits-1)).blocks[0].size,2**(bits+1));
  }
});
test("容量不足时给出最小可用前缀", () => {
  assert.throws(()=>plan("10.0.0.0/24", rows(127,5)),/还差 8 个地址.*\/23/);
  assert.throws(()=>plan("0.0.0.0/0",rows(4294967294,1)),/超过/);
});
test("拒绝格式错误、重复名称及不支持的前缀", () => {
  for(const input of ["10.0.1/24","00.0.0.0/8","256.1.1.1/24","10.0.0.0/31","0.0.0.0/32","1.1.1.1/-1","1.1.1.1/08"]) assert.throws(()=>parse(input));
  for(const hosts of [0,-1,1.5,"1e3",4294967295]) assert.throws(()=>plan("0.0.0.0/0",rows(hosts)));
  assert.throws(()=>plan("10.0.0.0/8",[{name:"a",hosts:1},{name:"a ",hosts:1}]));
});
test("导出时保留逗号和引号，并保护以等号开头的名称", () => {
  const r = plan("10.0.0.0/8",[{name:'=a,"b"',hosts:1}]);
  assert.ok(csv(r).includes(`"'=a,""b"""`));
  assert.ok(tsv(r).split("\r\n")[1].startsWith(`'=a,"b"\t`));
});
test("1000 组确定性样例的边界、对齐、容量和连续性", () => {
  let state=17;
  const next=()=>state=(Math.imul(state,1664525)+1013904223)>>>0;
  for(let k=0;k<1000;k++) {
    const r=plan(ip(next())+"/16",rows(...Array.from({length:next()%12+1},()=>next()%3000+1)));
    let start=r.base.start;
    for(const b of r.blocks) {
      assert.equal(start%b.size,0);
      assert.equal(b.cidr,ip(start)+"/"+b.prefix);
      assert.ok(b.capacity>=b.hosts && b.hosts+2>b.size/2);
      start+=b.size;
      assert.equal(b.broadcast,ip(start-1));
    }
    assert.ok(r.free>=0);
    assert.equal(start+r.free,r.base.start+r.base.size);
  }
});
