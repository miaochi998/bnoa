/**
 * 拖拽排序通用工具
 *
 * 背景（2026-12-11 修复）：所有模块的「拖拽排序」旧实现都是
 *   `sortOrder = 全表 max + 1 + index`，
 * 即把被拖拽的这一组整组挪到列表**末尾**。配合分页的
 *   `orderBy: [sortOrder asc, createdAt desc]`，刷新后当前页会显示成
 * 别的数据（用户感知为「顺序全乱 / 第一页直接变成第二页」）。
 *
 * 正确语义：拖拽只调整「这一组记录之间」的先后顺序，
 * 不改变这组记录在整个列表中的位置。
 *
 * 做法：
 *   1. 按列表同款排序键取出全表 id（视觉顺序）；
 *   2. 把用户拖拽后的新顺序（orderedIds）按顺序填回这些 id 在全局顺序中的原槽位；
 *   3. 把整表 sortOrder 归一化为 0..N-1（唯一），保证刷新/分页后顺序稳定。
 *
 * 注意：归一化会一次性重写该表所有记录的 sortOrder（数据量通常为几十~几百，
 * 可接受；若将来单表上千可改为只重排受影响区间）。
 */
export function mergeReorderIds(
  allIds: string[],
  orderedIds: string[],
): string[] {
  // 过滤掉已不存在/不可见的 id 并去重，避免后续 update 抛错或重复占位
  const allSet = new Set(allIds);
  const seen = new Set<string>();
  const ordered = orderedIds.filter((id) => {
    if (!allSet.has(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const target = new Set(ordered);
  const out: string[] = [];
  let k = 0;
  for (const id of allIds) {
    if (target.has(id)) {
      if (k < ordered.length) out.push(ordered[k++]);
    } else {
      out.push(id);
    }
  }
  return out;
}
