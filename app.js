"use strict";
const $ = id => document.getElementById(id);
const colors = ["#88e3b3","#a5b7ff","#ffce80","#fa9987","#88daef","#dba6ee","#def08b","#64c9aa","#fd99bc","#91a3d5","#cbbe97","#e5e9ed"];
const format = n => n.toLocaleString("zh-CN");
let result, selected = null, timer;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function notify(msg) {
  clearTimeout(timer);
  $("toast").textContent = msg;
  timer = setTimeout(() => { $("toast").textContent = ""; }, 2200);
}
function dot(color) {
  const mark = element("span", null, "dot");
  mark.style.setProperty("--color", color);
  return mark;
}
function addRow(name, hosts) {
  const row = element("div", null, "row");
  const field = element("input", null, "name");
  field.maxLength = 24;
  field.value = name;
  const count = element("input", null, "hosts");
  count.inputMode = "numeric";
  count.maxLength = 10;
  count.value = hosts;
  const remove = element("button", "×", "remove");
  remove.onclick = () => {
    row.remove();
    refresh();
    $("add").focus();
  };
  row.append(field, count, remove);
  $("rows").append(row);
  return field;
}
function reset() {
  $("base").value = "192.168.10.0/24";
  $("rows").replaceChildren();
  [["教学楼",90],["办公区",45],["实验室",20],["机房",10]].forEach(pair => addRow(...pair));
  refresh();
}
function refresh() {
  selected = null;
  const rows = [...$("rows").children];
  $("add").disabled = rows.length >= 12;
  const input = rows.map(({ children }, index) => {
    ["子网名称","所需主机数","删除子网"].forEach((label, i) =>
      children[i].setAttribute("aria-label", "第" + (index + 1) + "行" + label));
    children[2].disabled = rows.length === 1;
    return { name: children[0].value, hosts: children[1].value };
  });
  try {
    result = Subnets.plan($("base").value, input);
  } catch (error) {
    result = null;
    $("warning").textContent = error.message;
  }
  $("warning").hidden = !!result;
  $("save").disabled = $("diagram").hidden = $("results").hidden = !result;
  if (result) draw();
}
function draw() {
  const { base, used, free, blocks } = result;
  $("range").textContent = base.cidr;
  $("stats").replaceChildren();
  const percent = used / base.size * 100;
  const ratio = percent < 0.01 ? "<0.01%" : free && percent > 99.99 ? ">99.99%" : Number(percent.toFixed(2)) + "%";
  for (const [label, value] of [["分配率",ratio],["已分配地址",format(used)],["剩余地址",format(free)]]) {
    const stat = element("span");
    stat.append(element("b", value), label);
    $("stats").append(stat);
  }
  $("start").textContent = Subnets.ip(base.start);
  $("end").textContent = Subnets.ip(base.start + base.size - 1);
  const areas = blocks.map(b => ({ ...b, color: colors[b.id] }));
  if (free) areas.push({ id:-1, name:"未分配", offset:used, size:free, color:"#47655e" });
  $("grid").replaceChildren();
  // 一格占总空间的 1/256。跨越边界的格子按各子网的实际占比着色。
  const unit = base.size / 256;
  for (let i = 0; i < 256; i++) {
    const cell = element("i");
    const parts = areas.filter(a => a.offset < (i+1)*unit && a.offset+a.size > i*unit);
    const stops = parts.map(a => {
      const start = Math.max(0, (a.offset / unit - i) * 100);
      const end = Math.min(100, ((a.offset + a.size) / unit - i) * 100);
      return a.color + " " + start + "% " + end + "%";
    });
    cell.style.background = parts.length === 1 ? parts[0].color : "linear-gradient(to right," + stops.join(",") + ")";
    if (selected !== null && !parts.some(a => a.id === selected)) cell.style.opacity = ".2";
    $("grid").append(cell);
  }
  $("legend").replaceChildren();
  for (const area of areas) {
    const button = element("button");
    button.append(dot(area.color), area.name + " " + format(area.size));
    button.setAttribute("aria-pressed", String(area.id === selected));
    button.onclick = () => {
      selected = area.id === selected ? null : area.id;
      draw();
      $("legend").children[areas.indexOf(area)].focus({ preventScroll:true });
    };
    $("legend").append(button);
  }
  const picked = areas.find(a => a.id === selected);
  const info = picked ? picked.name + " · " + Subnets.ip(base.start + picked.offset) + " 至 " +
    Subnets.ip(base.start + picked.offset + picked.size - 1) + " · " + format(picked.size) + " 个地址"
    : "每格占整个网段的 1/256，点击图例查看对应地址范围。";
  $("selection").textContent = (base.adjusted ? "已按网络边界对齐至 " + base.cidr + "。" : "") + info;
  $("list").replaceChildren();
  $("explain").replaceChildren(element("p","按地址块从大到小分配。主机数加 2 后，向上取到最近的 2 的幂，得到所需地址块大小。"));
  for (const b of blocks) {
    const row = element("tr", null, selected === b.id ? "active" : "");
    const title = element("td");
    title.append(dot(colors[b.id]), b.name);
    row.append(title);
    for (const value of [format(b.hosts) + " / " + format(b.capacity), b.cidr, b.mask, b.first + " – " + b.last, b.broadcast])
      row.append(element("td",value));
    $("list").append(row);
    $("explain").append(element("p",b.name + "需要 " + format(b.hosts) + " + 2 = " + format(b.hosts+2) +
      " 个地址，分配 " + format(b.size) + " 个，前缀为 32 − " + (32-b.prefix) + " = " + b.prefix + "，还可增加 " + format(b.capacity-b.hosts) + " 台主机。"));
  }
}
$("base").oninput = $("rows").oninput = refresh;
$("add").onclick = () => {
  let n = 1;
  const names = [...document.querySelectorAll(".name")].map(el => el.value.trim());
  while (names.includes("子网 " + n)) n++;
  addRow("子网 " + n, 2).select();
  refresh();
};
$("reset").onclick = reset;
$("save").onclick = () => {
  const link = element("a");
  link.href = URL.createObjectURL(new Blob([Subnets.csv(result)], { type:"text/csv;charset=utf-8" }));
  link.download = "SubnetCanvas-" + result.base.cidr.replace("/", "-") + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
};
$("copy").onclick = async () => {
  const text = Subnets.tsv(result);
  try {
    await navigator.clipboard.writeText(text);
    notify("表格已复制，可以粘贴到 Excel");
  } catch {
    const box = document.querySelector("textarea");
    box.value = text;
    $("fallback").showModal();
    box.select();
  }
};
reset();
