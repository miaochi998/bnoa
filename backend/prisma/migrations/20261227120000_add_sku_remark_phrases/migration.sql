-- CreateTable
CREATE TABLE "sku_remark_phrases" (
    "id" UUID NOT NULL,
    "content" VARCHAR(200) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "sku_remark_phrases_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sku_remark_phrases_created_at_idx" ON "sku_remark_phrases"("created_at");

