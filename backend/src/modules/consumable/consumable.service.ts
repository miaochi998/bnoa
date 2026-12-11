import {
    Injectable,
    Logger,
    NotFoundException,
    ConflictException,
    BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../config/prisma.service';
import { mergeReorderIds } from '../../common/utils/reorder.util';
import { CostRecalcService } from '../cost/cost-recalc.service';
import {
    QueryConsumableDto,
    CreateConsumableDto,
    UpdateConsumableDto,
    QueryConsumableSupplierDto,
    CreateConsumableSupplierDto,
    UpdateConsumableSupplierDto,
    CreateConsumablePriceDto,
    UpdateConsumablePriceDto,
} from './dto/consumable.dto';

@Injectable()
export class ConsumableService {
    private readonly logger = new Logger(ConsumableService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly costRecalcService: CostRecalcService,
    ) {}

    // ==================== 编码生成 ====================

    private async generateCode(
        prefix: string,
        model: 'consumable' | 'consumableSupplier',
    ): Promise<string> {
        const today = new Date();
        const dateStr = today.toISOString().slice(0, 10)
            .replace(/-/g, '');
        const pattern = `${prefix}${dateStr}`;

        let lastCode: string | null = null;
        if (model === 'consumable') {
            const last = await this.prisma.consumable.findFirst({
                where: { code: { startsWith: pattern } },
                orderBy: { code: 'desc' },
                select: { code: true },
            });
            lastCode = last?.code || null;
        } else {
            const last =
                await this.prisma.consumableSupplier.findFirst({
                    where: { code: { startsWith: pattern } },
                    orderBy: { code: 'desc' },
                    select: { code: true },
                });
            lastCode = last?.code || null;
        }

        const seq = lastCode
            ? parseInt(lastCode.slice(-3), 10) + 1
            : 1;
        return `${pattern}${String(seq).padStart(3, '0')}`;
    }

    // ==================== 耗材 CRUD ====================

    async findAllConsumables(query: QueryConsumableDto) {
        const {
            keyword,
            category,
            status,
            page = 1,
            pageSize = 10,
        } = query;

        const where: any = { deletedAt: null };
        if (keyword) {
            where.OR = [
                { name: { contains: keyword, mode: 'insensitive' } },
                { code: { contains: keyword, mode: 'insensitive' } },
            ];
        }
        if (category) where.category = category;
        if (status) where.status = status;

        const [list, total] = await Promise.all([
            this.prisma.consumable.findMany({
                where,
                orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
                skip: (page - 1) * pageSize,
                take: pageSize,
                include: { consumablePrices: {
                        where: { isCurrent: true },
                        include: { consumableSupplier: true },
                    },
                },
            }),
            this.prisma.consumable.count({ where }),
        ]);

        return {
            list: list.map((c: any) => this.mapConsumable(c)),
            pagination: {
                page,
                pageSize,
                total,
                totalPages: Math.ceil(total / pageSize),
            },
        };
    }

    async findConsumableById(id: string) {
        const item = await this.prisma.consumable.findFirst({
            where: { id, deletedAt: null },
            include: { consumablePrices: {
                    include: { consumableSupplier: true },
                    orderBy: { effectDate: 'desc' },
                },
            },
        });
        if (!item) {
            throw new NotFoundException('耗材不存在');
        }
        return this.mapConsumable(item);
    }

    async createConsumable(
        dto: CreateConsumableDto,
        userId: string,
    ) {
        const code = await this.generateCode(
            'CON', 'consumable',
        );
        return this.prisma.consumable.create({
            data: {
                code,
                name: dto.name,
                category: dto.category,
                specDesc: dto.specDesc,
                image: dto.image,
                remark: dto.remark,
                createdBy: userId,
                updatedBy: userId,
            },
        });
    }

    async updateConsumable(
        id: string,
        dto: UpdateConsumableDto,
        userId: string,
    ) {
        const item = await this.prisma.consumable.findFirst({
            where: { id, deletedAt: null },
        });
        if (!item) {
            throw new NotFoundException('耗材不存在');
        }

        return this.prisma.consumable.update({
            where: { id },
            data: { ...dto, updatedBy: userId },
        });
    }

    async deleteConsumable(id: string, userId: string) {
        const item = await this.prisma.consumable.findFirst({
            where: { id, deletedAt: null },
        });
        if (!item) {
            throw new NotFoundException('耗材不存在');
        }

        const priceCount = await this.prisma.consumablePrice
            .count({ where: { consumableId: id } });
        if (priceCount > 0) {
            throw new ConflictException(
                '该耗材存在关联的价格记录，无法删除',
            );
        }

        return this.prisma.consumable.update({
            where: { id },
            data: { deletedAt: new Date(), updatedBy: userId },
        });
    }

    // ==================== 耗材价格 ====================

    async findPricesByConsumableId(consumableId: string) {
        const item = await this.prisma.consumable.findFirst({
            where: { id: consumableId, deletedAt: null },
        });
        if (!item) {
            throw new NotFoundException('耗材不存在');
        }

        const prices = await this.prisma.consumablePrice.findMany({
            where: { consumableId },
            include: { consumableSupplier: true },
            orderBy: { effectDate: 'desc' },
        });
        return prices.map((p: any) => this.mapPrice(p));
    }

    async createPrice(
        consumableId: string,
        dto: CreateConsumablePriceDto,
        userId: string,
    ) {
        const item = await this.prisma.consumable.findFirst({
            where: { id: consumableId, deletedAt: null },
        });
        if (!item) {
            throw new NotFoundException('耗材不存在');
        }

        const supplier =
            await this.prisma.consumableSupplier.findFirst({
                where: {
                    id: dto.supplierId,
                    deletedAt: null,
                },
            });
        if (!supplier) {
            throw new NotFoundException('耗材供应商不存在');
        }

        // 事务：仅把「同一供应商」的旧当前价转为历史，再插入新当前价
        const created = await this.prisma.$transaction(
            async (tx) => {
                await tx.consumablePrice.updateMany({
                    where: {
                        consumableId,
                        supplierId: dto.supplierId,
                        isCurrent: true,
                    },
                    data: { isCurrent: false },
                });

                const price =
                    await tx.consumablePrice.create({
                        data: {
                            consumableId,
                            supplierId: dto.supplierId,
                            unitPrice: dto.unitPrice,
                            effectDate: new Date(
                                dto.effectDate,
                            ),
                            isCurrent: true,
                            batchNote: dto.batchNote,
                            createdBy: userId,
                        },
                        include: {
                            consumableSupplier: true,
                        },
                    });

                // 首个报价自动成为默认供货商
                const consumable =
                    await tx.consumable.findUnique({
                        where: { id: consumableId },
                        select: {
                            defaultSupplierId: true,
                        },
                    });
                if (
                    !consumable?.defaultSupplierId
                ) {
                    await tx.consumable.update({
                        where: { id: consumableId },
                        data: {
                            defaultSupplierId:
                                dto.supplierId,
                        },
                    });
                }
                return price;
            },
        );

        // 成本联动：耗材当前价变化 → 成品/SKU 成本
        await this.costRecalcService.recalcByConsumable(
            consumableId,
        );

        return created;
    }

    async updatePrice(
        consumableId: string,
        priceId: string,
        dto: UpdateConsumablePriceDto,
        userId: string,
    ) {
        const item = await this.prisma.consumable.findFirst({
            where: { id: consumableId, deletedAt: null },
        });
        if (!item) {
            throw new NotFoundException('耗材不存在');
        }

        const price = await this.prisma.consumablePrice.findFirst({
            where: { id: priceId, consumableId },
        });
        if (!price) {
            throw new NotFoundException('价格记录不存在');
        }

        if (
            dto.supplierId !== undefined &&
            dto.supplierId !== price.supplierId
        ) {
            throw new BadRequestException(
                '价格记录的供应商不可修改，请删除后重新添加',
            );
        }

        const data: any = {};
        if (dto.unitPrice !== undefined) data.unitPrice = dto.unitPrice;
        if (dto.effectDate !== undefined) data.effectDate = new Date(dto.effectDate);
        if (dto.batchNote !== undefined) data.batchNote = dto.batchNote;

        const updated = await this.prisma.consumablePrice.update({
            where: { id: priceId },
            data,
            include: { consumableSupplier: true },
        });

        if (price.isCurrent) {
            await this.costRecalcService.recalcByConsumable(
                consumableId,
            );
        }
        return updated;
    }

    async setCurrentPrice(
        consumableId: string,
        priceId: string,
        userId: string,
    ) {
        const item = await this.prisma.consumable.findFirst({
            where: { id: consumableId, deletedAt: null },
        });
        if (!item) {
            throw new NotFoundException('耗材不存在');
        }

        const price = await this.prisma.consumablePrice
            .findFirst({
                where: { id: priceId, consumableId },
            });
        if (!price) {
            throw new NotFoundException('价格记录不存在');
        }

        const updated = await this.prisma.$transaction(
            async (tx) => {
                await tx.consumablePrice.updateMany({
                    where: {
                        consumableId,
                        supplierId: price.supplierId,
                        isCurrent: true,
                    },
                    data: { isCurrent: false },
                });
                return tx.consumablePrice.update({
                    where: { id: priceId },
                    data: { isCurrent: true },
                    include: {
                        consumableSupplier: true,
                    },
                });
            },
        );

        await this.costRecalcService.recalcByConsumable(
            consumableId,
        );
        return updated;
    }

    async deletePrice(
        consumableId: string,
        priceId: string,
        userId: string,
    ) {
        const price = await this.prisma.consumablePrice
            .findFirst({
                where: { id: priceId, consumableId },
            });
        if (!price) {
            throw new NotFoundException('价格记录不存在');
        }

        await this.prisma.consumablePrice.delete({
            where: { id: priceId },
        });

        // 删除当前价：按「同一供应商」回退到最新一条历史价
        if (price.isCurrent) {
            const latest =
                await this.prisma.consumablePrice.findFirst({
                    where: {
                        consumableId,
                        supplierId: price.supplierId,
                    },
                    orderBy: [
                        { effectDate: 'desc' },
                        { createdAt: 'desc' },
                    ],
                });
            if (latest) {
                await this.prisma.consumablePrice.update({
                    where: { id: latest.id },
                    data: { isCurrent: true },
                });
            }
        }

        await this.costRecalcService.recalcByConsumable(
            consumableId,
        );
    }

    /** 设置耗材默认供货商（决定成品成本取价） */
    async setDefaultSupplier(
        consumableId: string,
        supplierId: string,
        userId: string,
    ) {
        const item =
            await this.prisma.consumable.findFirst({
                where: {
                    id: consumableId,
                    deletedAt: null,
                },
            });
        if (!item) {
            throw new NotFoundException('耗材不存在');
        }

        const supplier =
            await this.prisma.consumableSupplier.findFirst({
                where: {
                    id: supplierId,
                    deletedAt: null,
                },
            });
        if (!supplier) {
            throw new NotFoundException(
                '耗材供应商不存在',
            );
        }

        const updated = await this.prisma.consumable.update({
            where: { id: consumableId },
            data: {
                defaultSupplierId: supplierId,
                updatedBy: userId,
            },
        });

        await this.costRecalcService.recalcByConsumable(
            consumableId,
        );
        return updated;
    }

    // ==================== 耗材供应商 CRUD ====================

    async findAllSuppliers(query: QueryConsumableSupplierDto) {
        const {
            keyword,
            status,
            page = 1,
            pageSize = 10,
        } = query;

        const where: any = { deletedAt: null };
        if (keyword) {
            where.OR = [
                { name: { contains: keyword, mode: 'insensitive' } },
                { code: { contains: keyword, mode: 'insensitive' } },
            ];
        }
        if (status) where.status = status;

        const [list, total] = await Promise.all([
            this.prisma.consumableSupplier.findMany({
                where,
                orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
                skip: (page - 1) * pageSize,
                take: pageSize,
            }),
            this.prisma.consumableSupplier.count({ where }),
        ]);

        return {
            list,
            pagination: {
                page,
                pageSize,
                total,
                totalPages: Math.ceil(total / pageSize),
            },
        };
    }

    async findAllSuppliersForSelect() {
        return this.prisma.consumableSupplier.findMany({
            where: { deletedAt: null, status: 'ACTIVE' },
            select: { id: true, name: true, code: true },
            orderBy: { name: 'asc' },
        });
    }

    // ========== 排序管理 ==========

    async reorderConsumables(ids: string[]) {
        if (!ids?.length) return;
        const all = await this.prisma.consumable.findMany({
            where: { deletedAt: null },
            select: { id: true },
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
        });
        const merged = mergeReorderIds(
            all.map((r) => r.id),
            ids,
        );
        await this.prisma.$transaction(
            merged.map((id, index) =>
                this.prisma.consumable.update({
                    where: { id },
                    data: { sortOrder: index },
                }),
            ),
        );
    }

    async reorderConsumableSuppliers(ids: string[]) {
        if (!ids?.length) return;
        const all = await this.prisma.consumableSupplier.findMany({
            where: { deletedAt: null },
            select: { id: true },
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
        });
        const merged = mergeReorderIds(
            all.map((r) => r.id),
            ids,
        );
        await this.prisma.$transaction(
            merged.map((id, index) =>
                this.prisma.consumableSupplier.update({
                    where: { id },
                    data: { sortOrder: index },
                }),
            ),
        );
    }

    async createSupplier(
        dto: CreateConsumableSupplierDto,
        userId: string,
    ) {
        const code = await this.generateCode(
            'CS', 'consumableSupplier',
        );
        return this.prisma.consumableSupplier.create({
            data: {
                code,
                name: dto.name,
                contact: dto.contact,
                phone: dto.phone,
                remark: dto.remark,
                createdBy: userId,
                updatedBy: userId,
            },
        });
    }

    async updateSupplier(
        id: string,
        dto: UpdateConsumableSupplierDto,
        userId: string,
    ) {
        const item =
            await this.prisma.consumableSupplier.findFirst({
                where: { id, deletedAt: null },
            });
        if (!item) {
            throw new NotFoundException('耗材供应商不存在');
        }

        return this.prisma.consumableSupplier.update({
            where: { id },
            data: { ...dto, updatedBy: userId },
        });
    }

    async deleteSupplier(id: string, userId: string) {
        const item =
            await this.prisma.consumableSupplier.findFirst({
                where: { id, deletedAt: null },
            });
        if (!item) {
            throw new NotFoundException('耗材供应商不存在');
        }

        const priceCount = await this.prisma.consumablePrice
            .count({ where: { supplierId: id } });
        if (priceCount > 0) {
            throw new ConflictException(
                '该供应商存在关联的价格记录，无法删除',
            );
        }

        return this.prisma.consumableSupplier.update({
            where: { id },
            data: { deletedAt: new Date(), updatedBy: userId },
        });
    }

    // ==================== 耗材供应商关联耗材 ====================

    /**
     * 某耗材供应商当前供货的耗材列表
     * - 只取 isCurrent=true 的价格；
     * - 每个耗材附带「全部当前供货商价格」（A 批当前每家一条；多供应商上线后自然多条）
     */
    async findConsumablesBySupplier(
        supplierId: string,
        query: {
            keyword?: string;
            page?: number;
            pageSize?: number;
        },
    ) {
        const supplier =
            await this.prisma.consumableSupplier.findFirst({
                where: { id: supplierId, deletedAt: null },
            });
        if (!supplier) {
            throw new NotFoundException('耗材供应商不存在');
        }

        const page = query.page ?? 1;
        const pageSize = query.pageSize ?? 20;

        const where: any = {
            supplierId,
            isCurrent: true,
            consumable: { deletedAt: null },
        };
        if (query.keyword) {
            where.consumable = {
                deletedAt: null,
                OR: [
                    {
                        name: {
                            contains: query.keyword,
                            mode: 'insensitive',
                        },
                    },
                    {
                        code: {
                            contains: query.keyword,
                            mode: 'insensitive',
                        },
                    },
                ],
            };
        }

        const [rows, total] = await Promise.all([
            this.prisma.consumablePrice.findMany({
                where,
                include: { consumable: true },
                orderBy: [
                    { effectDate: 'desc' },
                    { createdAt: 'desc' },
                ],
                skip: (page - 1) * pageSize,
                take: pageSize,
            }),
            this.prisma.consumablePrice.count({ where }),
        ]);

        const consumableIds = [
            ...new Set(rows.map((r) => r.consumableId)),
        ];
        const allCurrent = consumableIds.length
            ? await this.prisma.consumablePrice.findMany({
                where: {
                    consumableId: { in: consumableIds },
                    isCurrent: true,
                },
                include: { consumableSupplier: true },
            })
            : [];

        const list = rows.map((row) => ({
            consumable: {
                id: row.consumable.id,
                code: row.consumable.code,
                name: row.consumable.name,
                category: row.consumable.category,
                specDesc: row.consumable.specDesc,
                image: row.consumable.image,
                defaultSupplierId:
                    row.consumable.defaultSupplierId,
                status: row.consumable.status,
                remark: row.consumable.remark,
            },
            currentPrice: {
                unitPrice: row.unitPrice,
                effectDate: row.effectDate,
                batchNote: row.batchNote,
            },
            allSuppliers: allCurrent
                .filter(
                    (p) => p.consumableId === row.consumableId,
                )
                .map((p) => ({
                    supplierId: p.supplierId,
                    supplierName:
                        p.consumableSupplier?.name ?? null,
                    unitPrice: p.unitPrice,
                    effectDate: p.effectDate,
                    isDefault:
                        p.supplierId ===
                        row.consumable.defaultSupplierId,
                })),
        }));

        return {
            list,
            pagination: {
                page,
                pageSize,
                total,
                totalPages: Math.ceil(total / pageSize),
            },
        };
    }

    private mapPrice(p: any) {
        const { consumableSupplier, ...rest } = p;
        return { ...rest, supplier: consumableSupplier || null };
    }

    private mapConsumable(c: any) {
        const { consumablePrices, ...rest } = c;
        const prices = (consumablePrices || []).map((p: any) =>
            this.mapPrice(p),
        );
        return {
            ...rest,
            prices,
            supplierCount: prices.length,
        };
    }
}
