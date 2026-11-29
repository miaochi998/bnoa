export interface PriceCell {
    profitRate: number;
    sellingPrice: number;
    grossProfit: number;
    netProfitRate: number;
}

export interface SkuRow {
    skuId: string;
    skuName: string;
    skuType: string;
    skuCost: number;
    prices: PriceCell[];
}

export interface MatrixResult {
    link: {
        id: string;
        name: string;
        shop?: {
            id: string;
            name: string;
            platform?: { id: string; name: string };
        };
    } | null;
    skus: SkuRow[];
}

export type TentativeMap = Record<string, number>;

export interface PlanData {
    id: string;
    linkId: string;
    name: string;
    profitRates: number[];
    commissionRate: number;
    taxRate: number;
    selectedPrices?: TentativeMap;
    talentCommissionRate?: number;
    refundRate?: number;
    talentAdEnabled?: boolean;
    talentAdCommissionRate?: number;
    targetRoi?: number;
    link?: {
        id: string;
        name: string;
        shop?: {
            name: string;
            platform?: { name: string };
        };
    };
    createdAt: string;
}

export const fmt = (v: number): string =>
    `¥${v.toFixed(3)}`;

export const pct = (v: number): string =>
    `${(v * 100).toFixed(3)}%`;

// 反向计算：从目标售价推导利润率
export function calculateProfitRateFromPrice(
    targetPrice: number,
    cost: number,
    commissionRate: number,
    taxRate: number
): PriceCell | null {
    if (targetPrice <= 0 || cost <= 0) return null;

    const divisor = 1 - commissionRate - taxRate;
    if (divisor <= 0) return null;

    // 反向推导利润率
    // targetPrice = cost × (1 + profitRate) / divisor
    // profitRate = (targetPrice × divisor / cost) - 1
    const profitRate = (targetPrice * divisor / cost) - 1;

    // 计算毛利润
    const grossProfit = targetPrice * divisor - cost;

    // 计算净利润率
    const netProfitRate = grossProfit / targetPrice;

    return {
        profitRate: Math.round(profitRate * 10000) / 10000,
        sellingPrice: Math.round(targetPrice * 100) / 100,
        grossProfit: Math.round(grossProfit * 100) / 100,
        netProfitRate: Math.round(netProfitRate * 10000) / 10000,
    };
}

// ==================== 保本 ROI ====================

export type Verdict = 'PROFIT' | 'BREAK_EVEN' | 'LOSS';

export interface BreakEvenRoiResult {
    /** 单均净利（已扣平台佣金/税费/达人投流佣金，未扣广告费） */
    netProfit: number;
    /** 净利率 = 单均净利 / 售价 */
    netRate: number;
    /** 保本ROI；净利率 <= 0 时无法保本，返回 null */
    breakEvenRoi: number | null;
    /** 按目标ROI折算的每单可承受广告费 */
    adCostPerOrder?: number;
    /** 投流后单均净利 */
    netProfitAfterAd?: number;
    /** 投流后净利率 */
    netRateAfterAd?: number;
    /** 盈亏判断 */
    verdict?: Verdict;
}

const roiRound3 = (v: number) => Math.round(v * 1000) / 1000;
const roiRound4 = (v: number) => Math.round(v * 10000) / 10000;

/**
 * 计算单个 SKU 的保本 ROI
 *
 * 单均净利 = 售价 × (1 - 平台佣金率 - 税费率) - SKU成本 - (达人投流 ? 售价 × 投流佣金率 : 0)
 * 保本ROI  = 1 ÷ (净利率 × (1 - 退款率))
 *
 * 返回 null 表示参数不足以计算（售价<=0 或 佣金率+税费率>=100%）。
 */
export function calcBreakEvenRoi(params: {
    sellingPrice: number;
    cost: number;
    commissionRate: number;
    taxRate: number;
    refundRate: number;
    talentAdEnabled: boolean;
    talentAdRate: number;
    targetRoi?: number;
}): BreakEvenRoiResult | null {
    const sp = params.sellingPrice;
    const cost = params.cost;
    if (!(sp > 0) || !Number.isFinite(cost)) return null;

    const divisor = 1 - params.commissionRate - params.taxRate;
    if (!(divisor > 0)) return null;

    // 退款率防御性收敛到 [0, 0.9999]，避免除零
    const refundRate = Math.min(Math.max(params.refundRate, 0), 0.9999);
    const talentAdRate = Math.max(params.talentAdRate, 0);
    const talentAdCost = params.talentAdEnabled
        ? sp * talentAdRate
        : 0;

    const netProfit = sp * divisor - cost - talentAdCost;
    const netRate = netProfit / sp;
    const breakEvenRoi = netRate > 0
        ? 1 / (netRate * (1 - refundRate))
        : null;

    const result: BreakEvenRoiResult = {
        netProfit: roiRound3(netProfit),
        netRate: roiRound4(netRate),
        breakEvenRoi: breakEvenRoi == null
            ? null
            : roiRound4(breakEvenRoi),
    };

    if (
        params.targetRoi != null &&
        Number.isFinite(params.targetRoi) &&
        params.targetRoi > 0
    ) {
        const adCostPerOrder = sp / params.targetRoi;
        const netProfitAfterAd = netProfit - adCostPerOrder;
        const eps = 1e-6;
        result.adCostPerOrder = roiRound3(adCostPerOrder);
        result.netProfitAfterAd = roiRound3(netProfitAfterAd);
        result.netRateAfterAd = roiRound4(netProfitAfterAd / sp);
        result.verdict = netProfitAfterAd > eps
            ? 'PROFIT'
            : netProfitAfterAd < -eps
                ? 'LOSS'
                : 'BREAK_EVEN';
    }

    return result;
}
