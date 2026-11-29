-- SKU 保本 ROI：定价方案新增口径参数
ALTER TABLE "pricing_plans" ADD COLUMN     "refund_rate" DECIMAL(5,4),
ADD COLUMN     "talent_ad_commission_rate" DECIMAL(5,4),
ADD COLUMN     "talent_ad_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "target_roi" DECIMAL(8,4);
