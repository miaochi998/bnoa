-- 店铺管理新增「店铺ID」字段（平台侧店铺ID，仅允许字母和数字，可空以兼容存量店铺）
-- AlterTable
ALTER TABLE "shops" ADD COLUMN "platform_shop_id" VARCHAR(100);
