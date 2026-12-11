-- 2026-12-11 拖拽排序修复配套数据归一化
-- 背景：历史拖拽排序把所有记录 sortOrder 写成「全表 max+1」，导致大量重复/大值，
-- 分页 + 拖拽后顺序不稳定。这里按当前「视觉顺序」(sortOrder asc, createdAt desc, id asc)
-- 把每张业务表的 sortOrder 归一化为 0..N-1（只重编号，不改变当前显示顺序）。
-- 幂等：重复执行结果不变。

WITH ranked AS (
  SELECT id,
         (ROW_NUMBER() OVER (ORDER BY sort_order ASC, created_at DESC, id ASC) - 1)::int AS rn
  FROM platforms
  WHERE deleted_at IS NULL
)
UPDATE platforms p SET sort_order = r.rn FROM ranked r WHERE p.id = r.id;

WITH ranked AS (
  SELECT id,
         (ROW_NUMBER() OVER (ORDER BY sort_order ASC, created_at DESC, id ASC) - 1)::int AS rn
  FROM shops
  WHERE deleted_at IS NULL
)
UPDATE shops p SET sort_order = r.rn FROM ranked r WHERE p.id = r.id;

WITH ranked AS (
  SELECT id,
         (ROW_NUMBER() OVER (ORDER BY sort_order ASC, created_at DESC, id ASC) - 1)::int AS rn
  FROM products
  WHERE deleted_at IS NULL
)
UPDATE products p SET sort_order = r.rn FROM ranked r WHERE p.id = r.id;

WITH ranked AS (
  SELECT id,
         (ROW_NUMBER() OVER (ORDER BY sort_order ASC, created_at DESC, id ASC) - 1)::int AS rn
  FROM suppliers
  WHERE deleted_at IS NULL
)
UPDATE suppliers p SET sort_order = r.rn FROM ranked r WHERE p.id = r.id;

WITH ranked AS (
  SELECT id,
         (ROW_NUMBER() OVER (ORDER BY sort_order ASC, created_at DESC, id ASC) - 1)::int AS rn
  FROM supplier_products
  WHERE deleted_at IS NULL
)
UPDATE supplier_products p SET sort_order = r.rn FROM ranked r WHERE p.id = r.id;

WITH ranked AS (
  SELECT id,
         (ROW_NUMBER() OVER (ORDER BY sort_order ASC, created_at DESC, id ASC) - 1)::int AS rn
  FROM consumables
  WHERE deleted_at IS NULL
)
UPDATE consumables p SET sort_order = r.rn FROM ranked r WHERE p.id = r.id;

WITH ranked AS (
  SELECT id,
         (ROW_NUMBER() OVER (ORDER BY sort_order ASC, created_at DESC, id ASC) - 1)::int AS rn
  FROM consumable_suppliers
  WHERE deleted_at IS NULL
)
UPDATE consumable_suppliers p SET sort_order = r.rn FROM ranked r WHERE p.id = r.id;

WITH ranked AS (
  SELECT id,
         (ROW_NUMBER() OVER (ORDER BY sort_order ASC, created_at DESC, id ASC) - 1)::int AS rn
  FROM labor_types
  WHERE deleted_at IS NULL
)
UPDATE labor_types p SET sort_order = r.rn FROM ranked r WHERE p.id = r.id;

WITH ranked AS (
  SELECT id,
         (ROW_NUMBER() OVER (ORDER BY sort_order ASC, created_at DESC, id ASC) - 1)::int AS rn
  FROM finished_products
  WHERE deleted_at IS NULL
)
UPDATE finished_products p SET sort_order = r.rn FROM ranked r WHERE p.id = r.id;

WITH ranked AS (
  SELECT id,
         (ROW_NUMBER() OVER (ORDER BY sort_order ASC, created_at DESC, id ASC) - 1)::int AS rn
  FROM product_links
  WHERE deleted_at IS NULL
)
UPDATE product_links p SET sort_order = r.rn FROM ranked r WHERE p.id = r.id;

WITH ranked AS (
  SELECT id,
         (ROW_NUMBER() OVER (ORDER BY sort_order ASC, created_at DESC, id ASC) - 1)::int AS rn
  FROM skus
  WHERE deleted_at IS NULL
)
UPDATE skus p SET sort_order = r.rn FROM ranked r WHERE p.id = r.id;

WITH ranked AS (
  SELECT id,
         (ROW_NUMBER() OVER (ORDER BY sort_order ASC, created_at DESC, id ASC) - 1)::int AS rn
  FROM express_companies
  WHERE deleted_at IS NULL
)
UPDATE express_companies p SET sort_order = r.rn FROM ranked r WHERE p.id = r.id;
