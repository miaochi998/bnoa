-- 定价方案从未读写的冗余字段：成本变化提示已由 cost_snapshot 承担
ALTER TABLE "pricing_plans" DROP COLUMN "needs_update";
