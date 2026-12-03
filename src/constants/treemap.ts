import type { BudgetItem } from "@/types/budget";
import type { DocSourceValue } from "@/constants/budget";
import type {
  TreemapGrouping,
  TreemapGroupingOption,
  TreemapNode,
} from "@/types/treemap";

export const TREEMAP_GROUPINGS: TreemapGroupingOption[] = [
  {
    value: "plan",
    label: "แผนงาน",
    rootLabel: "แผนงานทั้งหมด",
  },
  {
    value: "category",
    label: "ประเภทงบ",
    rootLabel: "ประเภทงบทั้งหมด",
  },
  {
    value: "obligation",
    label: "งบผูกพัน",
    rootLabel: "งบทั้งหมด",
  },
];

// The documents whose งบผูกพัน figures are still being checked: the
// grouping shows a notice there instead of a treemap or table.
export const OBLIGATION_UNDER_REVIEW: DocSourceValue[] = ["2569-draft-1"];

// Tile fills and their hover fills, given out in order from the largest
// tile and repeating after the fifth. Three of the design's hover shades
// aren't in the palette.
export const TREEMAP_COLORS = [
  "bg-blue-10 hover:bg-blue-30",
  "bg-cyan-20 hover:bg-[#99daff]",
  "bg-green-20 hover:bg-green-30",
  "bg-magenta-20 hover:bg-[#ffbdda]",
  "bg-purple-20 hover:bg-[#dcc7ff]",
];

// The fill of every group inside a top-level group: that group's own, so a
// level reached by a click keeps the color it was clicked from. Null at the
// top level, where each group has its own.
export function getTreemapColor(
  tree: TreemapNode,
  node: TreemapNode,
): string | null {
  if (node.path.length === 0) return null;
  const index = tree.children.findIndex((child) => child.name === node.path[0]);
  return index < 0 ? null : TREEMAP_COLORS[index % TREEMAP_COLORS.length];
}

// The groups an item falls in, from the top level down. A plan is named
// under its type without the type, which the level above already shows:
// แผนงานพื้นฐานด้านความมั่นคง is ด้านความมั่นคง under แผนงานพื้นฐาน. A plan
// whose name is only its type, e.g. แผนงานบุคลากรภาครัฐ, has no level under
// its type.
function getItemPath(item: BudgetItem, grouping: TreemapGrouping): string[] {
  if (grouping === "plan") {
    return item.plan_suffix
      ? [item.plan_prefix, item.plan_suffix]
      : [item.plan_prefix];
  }
  if (grouping === "category") {
    const levels = item.category_levels ?? [];
    return levels.length ? levels : ["ไม่ระบุประเภทงบ"];
  }
  // One level: whether the item is committed across fiscal years.
  // 2569's sheet lists a single fiscal year for every item, so in 2570 the
  // งบผูกพันข้ามปี group finds no 2569 figure and shows ไม่พบข้อมูล.
  return item.fiscal_year_list.length > 1
    ? ["งบผูกพันข้ามปี"]
    : ["ไม่ใช่งบผูกพันข้ามปี"];
}

// The group a level's items that go no deeper fall in, beside the level's
// groups: a budget category's items without a sub-category, for one.
const NO_SUBGROUP = "ไม่ระบุหมวดย่อย";

interface MutableNode {
  name: string;
  path: string[];
  amount: number;
  // The amount of the items whose path ends here.
  ownAmount: number;
  children: Map<string, MutableNode>;
}

function freeze(node: MutableNode): TreemapNode {
  const children = [...node.children.values()].map(freeze);
  if (children.length > 0 && node.ownAmount > 0) {
    children.push({
      name: NO_SUBGROUP,
      path: [...node.path, NO_SUBGROUP],
      amount: node.ownAmount,
      children: [],
    });
  }
  return {
    name: node.name,
    path: node.path,
    amount: node.amount,
    children: children.sort((a, b) => b.amount - a.amount),
  };
}

// The items summed into groups, then into the groups' own groups. Items of
// no amount are left out: they would have no area to show. A group with
// both items that stop there and deeper groups shows the stopping items as
// one more group, ไม่ระบุหมวดย่อย, so its groups add up to its amount.
export function buildTreemapTree(
  items: BudgetItem[],
  grouping: TreemapGrouping,
  rootLabel: string,
): TreemapNode {
  const root: MutableNode = {
    name: rootLabel,
    path: [],
    amount: 0,
    ownAmount: 0,
    children: new Map(),
  };
  for (const item of items) {
    if (item.amount <= 0) continue;
    root.amount += item.amount;
    let node = root;
    for (const name of getItemPath(item, grouping)) {
      let child = node.children.get(name);
      if (!child) {
        child = {
          name,
          path: [...node.path, name],
          amount: 0,
          ownAmount: 0,
          children: new Map(),
        };
        node.children.set(name, child);
      }
      child.amount += item.amount;
      node = child;
    }
    node.ownAmount += item.amount;
  }
  return freeze(root);
}

// The node at `path`, or null when that group doesn't exist, e.g. in a year
// whose items have none.
export function getTreemapNode(
  root: TreemapNode,
  path: string[],
): TreemapNode | null {
  let node: TreemapNode | undefined = root;
  for (const name of path) {
    node = node.children.find((child) => child.name === name);
    if (!node) return null;
  }
  return node;
}

// How many levels of groups lie below a node: 0 for a group with none, 1 for
// one whose groups have none, and so on.
export function getTreemapDepth(node: TreemapNode): number {
  return node.children.length === 0
    ? 0
    : 1 + Math.max(...node.children.map(getTreemapDepth));
}

export function getTreemapPathKey(path: string[]): string {
  return path.join("\u001f");
}

// Every group's amount by its path, to look up a group's previous-year total.
export function getTreemapAmounts(root: TreemapNode): Map<string, number> {
  const amounts = new Map<string, number>();
  function visit(node: TreemapNode) {
    amounts.set(getTreemapPathKey(node.path), node.amount);
    node.children.forEach(visit);
  }
  visit(root);
  return amounts;
}

// A group's share of the level shown, e.g. "44.6 %".
export function formatTreemapPercent(amount: number, total: number): string {
  return `${total > 0 ? ((amount / total) * 100).toFixed(1) : "0.0"} %`;
}
