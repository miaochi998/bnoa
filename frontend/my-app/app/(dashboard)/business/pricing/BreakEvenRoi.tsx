'use client';

/**
 * SKU 保本 ROI 卡片
 *
 * 以「暂定售价」为锚，计算千川投流的保本投产比：
 *   单均净利 = 售价×(1-平台佣金率-税费率) - SKU成本 - (达人投流 ? 售价×投流佣金率 : 0)
 *   保本ROI  = 1 ÷ (净利率 × (1-退款率))
 *
 * 售价由利润售价表的「暂定」档位决定，档位变化时本表联动重算。
 */

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Card, CardContent, CardHeader, CardTitle,
} from '@/components/ui/card';
import {
    Select, SelectContent, SelectItem,
    SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { useFieldPermissions } from '@/lib/hooks/useFieldPermissions';
import {
    MatrixResult, TentativeMap, fmt, pct,
    calcBreakEvenRoi, Verdict,
} from './types';

interface Props {
    result: MatrixResult;
    commissionRate: number;
    taxRate: number;
    tentativeMap: TentativeMap;
    refundRate: string;
    onRefundRateChange: (v: string) => void;
    talentAdEnabled: boolean;
    onTalentAdEnabledChange: (v: boolean) => void;
    talentAdCommissionRate: string;
    onTalentAdCommissionRateChange: (v: string) => void;
    targetRoi: string;
    onTargetRoiChange: (v: string) => void;
}

const VERDICT_TEXT: Record<Verdict, string> = {
    PROFIT: '盈',
    BREAK_EVEN: '持平',
    LOSS: '亏',
};

const VERDICT_CLASS: Record<Verdict, string> = {
    PROFIT: 'text-[#22c55e]',
    BREAK_EVEN: 'text-[#eab308]',
    LOSS: 'text-red-400',
};

function num(v: string, fallback = 0): number {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : fallback;
}

export function BreakEvenRoi({
    result, commissionRate, taxRate, tentativeMap,
    refundRate, onRefundRateChange,
    talentAdEnabled, onTalentAdEnabledChange,
    talentAdCommissionRate, onTalentAdCommissionRateChange,
    targetRoi, onTargetRoiChange,
}: Props) {
    const fp = useFieldPermissions('pricing');

    const canViewRefund = fp.canView('refundRate');
    const canEditRefund = fp.canEdit('refundRate');
    const canViewTalentAd = fp.canView('talentAdEnabled');
    const canEditTalentAd = fp.canEdit('talentAdEnabled');
    const canViewTalentAdRate = fp.canView('talentAdCommissionRate');
    const canEditTalentAdRate = fp.canEdit('talentAdCommissionRate');
    const canViewTarget = fp.canView('targetRoi');
    const canEditTarget = fp.canEdit('targetRoi');

    const divisor = 1 - commissionRate - taxRate;
    const refundNum = num(refundRate) / 100;
    const talentAdRateNum = num(talentAdCommissionRate) / 100;
    const targetRoiNum = num(targetRoi, 0);

    // 与「当前暂定售价及利润分析」「达人佣金分析」保持一致：
    // 未选暂定售价时不显示整张卡片；每选定一个 SKU，表格就多出一行。
    const rows = result.skus
        .map((sku) => {
            const rate = tentativeMap[sku.skuId];
            const selected = rate !== undefined;

            let sellingPrice = 0;
            if (selected) {
                const cell = sku.prices.find(
                    (p) => p.profitRate === rate,
                );
                if (cell) {
                    sellingPrice = cell.sellingPrice;
                } else if (divisor > 0) {
                    const sp = sku.skuCost * (1 + rate) / divisor;
                    sellingPrice = Math.round(sp * 100) / 100;
                }
            }

            const calc = selected && sellingPrice > 0
                ? calcBreakEvenRoi({
                    sellingPrice,
                    cost: sku.skuCost,
                    commissionRate,
                    taxRate,
                    refundRate: refundNum,
                    talentAdEnabled,
                    talentAdRate: talentAdRateNum,
                    targetRoi: targetRoiNum > 0
                        ? targetRoiNum : undefined,
                })
                : null;

            const commissionAmount =
                sellingPrice * commissionRate;
            const taxAmount = sellingPrice * taxRate;
            const talentAdAmount = talentAdEnabled
                ? sellingPrice * talentAdRateNum
                : 0;

            return {
                sku,
                selected,
                sellingPrice,
                calc,
                commissionAmount,
                taxAmount,
                talentAdAmount,
            };
        })
        .filter((row) => row.selected && row.calc);

    if (rows.length === 0) return null;

    const selectedCount = rows.length;
    const showTargetCols = canViewTarget && targetRoiNum > 0;

    return (
        <Card className="bg-[#262626] border-[#1e1e1e]">
            <CardHeader className="pb-3">
                <CardTitle className="text-base text-white">
                    SKU保本ROI
                    <span className="text-xs text-[#8e8e8e] ml-2 font-normal">
                        按当前暂定售价测算千川投流盈亏线
                    </span>
                </CardTitle>
            </CardHeader>
            <CardContent>
                {/* 参数区 */}
                <div className="flex flex-wrap items-end gap-4 mb-4">
                    {canViewTalentAd && (
                        <div className="space-y-1.5">
                            <Label className="text-xs text-[#8e8e8e]">
                                投流类型
                            </Label>
                            <Select
                                value={talentAdEnabled ? 'talent' : 'normal'}
                                onValueChange={(v) =>
                                    onTalentAdEnabledChange(v === 'talent')}
                                disabled={!canEditTalentAd}
                            >
                                <SelectTrigger className="w-[140px] h-8 text-xs bg-[#1e1e1e] border-[#3e3e3e] text-white">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-[#2e2e2e] border-[#3e3e3e]">
                                    <SelectItem value="normal" className="text-white text-xs">
                                        普通投流
                                    </SelectItem>
                                    <SelectItem value="talent" className="text-white text-xs">
                                        达人投流
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    )}

                    {talentAdEnabled && canViewTalentAdRate && (
                        <div className="space-y-1.5">
                            <Label className="text-xs text-[#8e8e8e]">
                                达人投流佣金率(%)
                            </Label>
                            <Input
                                type="number"
                                step="0.1"
                                min="0"
                                max="99"
                                value={talentAdCommissionRate}
                                onChange={(e) =>
                                    onTalentAdCommissionRateChange(e.target.value)}
                                disabled={!canEditTalentAdRate}
                                className="w-[130px] h-8 text-xs bg-[#1e1e1e] border-[#3e3e3e] text-white"
                            />
                        </div>
                    )}

                    {canViewRefund && (
                        <div className="space-y-1.5">
                            <Label className="text-xs text-[#8e8e8e]">
                                退款率(%) <span className="text-[#666]">估算值</span>
                            </Label>
                            <Input
                                type="number"
                                step="0.1"
                                min="0"
                                max="99"
                                value={refundRate}
                                onChange={(e) =>
                                    onRefundRateChange(e.target.value)}
                                disabled={!canEditRefund}
                                className="w-[120px] h-8 text-xs bg-[#1e1e1e] border-[#3e3e3e] text-white"
                            />
                        </div>
                    )}

                    {canViewTarget && (
                        <div className="space-y-1.5">
                            <Label className="text-xs text-[#8e8e8e]">
                                目标ROI <span className="text-[#666]">可选</span>
                            </Label>
                            <Input
                                type="number"
                                step="0.1"
                                min="0.01"
                                placeholder="如 3"
                                value={targetRoi}
                                onChange={(e) =>
                                    onTargetRoiChange(e.target.value)}
                                disabled={!canEditTarget}
                                className="w-[120px] h-8 text-xs bg-[#1e1e1e] border-[#3e3e3e] text-white"
                            />
                        </div>
                    )}

                    <span className="text-xs text-[#8e8e8e] pb-1.5">
                        共 {result.skus.length} 个SKU，已选暂定售价 {selectedCount} 个
                    </span>
                </div>

                {/* 表格 */}
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-[#1e1e1e]">
                                <th className="text-left text-[#8e8e8e] py-3 px-3 whitespace-nowrap">
                                    SKU
                                </th>
                                <th className="text-right text-[#8e8e8e] py-3 px-3 whitespace-nowrap">
                                    成本
                                </th>
                                <th className="text-right text-[#8e8e8e] py-3 px-3 whitespace-nowrap">
                                    暂定售价
                                </th>
                                <th className="text-right text-[#8e8e8e] py-3 px-3 whitespace-nowrap">
                                    平台佣金
                                </th>
                                <th className="text-right text-[#8e8e8e] py-3 px-3 whitespace-nowrap">
                                    税费
                                </th>
                                <th className="text-right text-[#8e8e8e] py-3 px-3 whitespace-nowrap">
                                    达人投流佣金
                                </th>
                                <th className="text-right text-[#8e8e8e] py-3 px-3 whitespace-nowrap">
                                    单均净利
                                </th>
                                <th className="text-right text-[#8e8e8e] py-3 px-3 whitespace-nowrap">
                                    净利率
                                </th>
                                <th className="text-right text-[#8e8e8e] py-3 px-3 whitespace-nowrap">
                                    保本ROI
                                </th>
                                {showTargetCols && (
                                    <>
                                        <th className="text-right text-[#8e8e8e] py-3 px-3 whitespace-nowrap">
                                            目标ROI下每单广告费
                                        </th>
                                        <th className="text-right text-[#8e8e8e] py-3 px-3 whitespace-nowrap">
                                            目标ROI下单均净利
                                        </th>
                                        <th className="text-center text-[#8e8e8e] py-3 px-3 whitespace-nowrap">
                                            盈亏
                                        </th>
                                    </>
                                )}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row) => {
                                const { sku } = row;
                                const calc = row.calc!;

                                return (
                                    <tr
                                        key={sku.skuId}
                                        className="border-b border-[#1e1e1e] hover:bg-[#2e2e2e]"
                                    >
                                        <td className="py-3 px-3 text-white whitespace-nowrap">
                                            {sku.skuName}
                                        </td>
                                        <td className="py-3 px-3 text-right text-[#8e8e8e] whitespace-nowrap">
                                            {fmt(sku.skuCost)}
                                        </td>
                                        <td className="py-3 px-3 text-right text-[#22c55e] font-medium whitespace-nowrap">
                                            {fmt(row.sellingPrice)}
                                        </td>
                                        <td className="py-3 px-3 text-right text-[#eab308] whitespace-nowrap">
                                            {fmt(row.commissionAmount)}
                                        </td>
                                        <td className="py-3 px-3 text-right text-[#8e8e8e] whitespace-nowrap">
                                            {fmt(row.taxAmount)}
                                        </td>
                                        <td className="py-3 px-3 text-right text-[#8e8e8e] whitespace-nowrap">
                                            {talentAdEnabled
                                                ? fmt(row.talentAdAmount)
                                                : '—'}
                                        </td>
                                        <td className={`py-3 px-3 text-right font-medium whitespace-nowrap ${
                                            calc.netProfit < 0
                                                ? 'text-red-400'
                                                : 'text-white'
                                        }`}>
                                            {fmt(calc.netProfit)}
                                        </td>
                                        <td className={`py-3 px-3 text-right whitespace-nowrap ${
                                            calc.netRate < 0
                                                ? 'text-red-400'
                                                : 'text-[#8e8e8e]'
                                        }`}>
                                            {pct(calc.netRate)}
                                        </td>
                                        <td className="py-3 px-3 text-right whitespace-nowrap">
                                            {calc.breakEvenRoi == null ? (
                                                <span className="text-red-400 text-xs">
                                                    当前售价已亏损，投流无法保本
                                                </span>
                                            ) : (
                                                <span className="text-[#409fff] font-medium">
                                                    {calc.breakEvenRoi.toFixed(2)}
                                                </span>
                                            )}
                                        </td>
                                        {showTargetCols && (
                                            <>
                                                <td className="py-3 px-3 text-right text-[#8e8e8e] whitespace-nowrap">
                                                    {calc.adCostPerOrder != null
                                                        ? fmt(calc.adCostPerOrder)
                                                        : '—'}
                                                </td>
                                                <td className={`py-3 px-3 text-right font-medium whitespace-nowrap ${
                                                    (calc.netProfitAfterAd ?? 0) < 0
                                                        ? 'text-red-400'
                                                        : 'text-[#22c55e]'
                                                }`}>
                                                    {calc.netProfitAfterAd != null
                                                        ? fmt(calc.netProfitAfterAd)
                                                        : '—'}
                                                </td>
                                                <td className={`py-3 px-3 text-center font-medium whitespace-nowrap ${
                                                    calc.verdict
                                                        ? VERDICT_CLASS[calc.verdict]
                                                        : 'text-[#8e8e8e]'
                                                }`}>
                                                    {calc.verdict
                                                        ? VERDICT_TEXT[calc.verdict]
                                                        : '—'}
                                                </td>
                                            </>
                                        )}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                <p className="text-[11px] text-[#666] mt-3 leading-relaxed">
                    保本ROI = 1 ÷ (净利率 × (1−退款率))。普通投流不扣达人佣金；切「达人投流」时按达人投流佣金率扣减。
                    平台后台 ROI 口径可能不同（如抖音「净成交ROI」、拼多多「结算金额」），对比时请对齐口径。
                </p>
            </CardContent>
        </Card>
    );
}
