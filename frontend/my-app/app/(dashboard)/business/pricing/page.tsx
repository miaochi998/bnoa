'use client';

import { useState, useEffect, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { apiClient } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Card, CardContent, CardHeader, CardTitle,
} from '@/components/ui/card';
import {
    Select, SelectContent, SelectItem,
    SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
    Dialog, DialogContent, DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    Calculator, Save, AlertTriangle,
    Settings2, History, Loader2,
} from 'lucide-react';
import { ProfitRateDialog } from './ProfitRateDialog';
import { PricingMatrix } from './PricingMatrix';
import { TentativeAnalysis } from './TentativeAnalysis';
import { BreakEvenRoi } from './BreakEvenRoi';
import {
    TalentCommissionAnalysis,
} from './TalentCommissionAnalysis';
import {
    MatrixResult, TentativeMap, PlanData,
} from './types';
import { useFieldPermissions } from '@/lib/hooks/useFieldPermissions';
import { SearchableSelect } from '@/components/shared/SearchableSelect';
import { toast } from 'sonner';

interface LinkOption {
    id: string;
    name: string;
    status: string;
    shop?: {
        name: string;
        platform?: { name: string };
    };
}

export default function PricingPage() {
    const fp = useFieldPermissions('pricing');
    const searchParams = useSearchParams();
    const router = useRouter();
    const planLoadedRef = useRef(false);
    const taxRateDirtyRef = useRef(false);

    const [links, setLinks] =
        useState<LinkOption[]>([]);
    const [linkId, setLinkId] = useState('');
    const [selectedRates, setSelectedRates] =
        useState<number[]>([0, 10, 20, 30, 50]);
    const [rateDialogOpen, setRateDialogOpen] =
        useState(false);
    const [commissionRate, setCommissionRate] =
        useState('5');
    const [taxRate, setTaxRate] = useState('0');
    const [loading, setLoading] = useState(false);
    const [result, setResult] =
        useState<MatrixResult | null>(null);
    const [tentativeMap, setTentativeMap] =
        useState<TentativeMap>({});
    const [talentRate, setTalentRate] =
        useState('10');
    // 保本ROI 参数
    const [refundRate, setRefundRate] = useState('0');
    const [talentAdEnabled, setTalentAdEnabled] = useState(false);
    const [talentAdCommissionRate, setTalentAdCommissionRate] =
        useState('0');
    const [targetRoi, setTargetRoi] = useState('');
    const [saveOpen, setSaveOpen] = useState(false);
    const [planName, setPlanName] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        apiClient.getPricingLinksForSelect()
            .then(setLinks).catch(() => {});
    }, []);

    // 当前用户的默认税费率（个人设置）：进入页面时自动填充；
    // 通过 URL 加载历史方案时以方案自带的税费率为准，不被默认值覆盖
    useEffect(() => {
        apiClient.getCurrentUser()
            .then((u: any) => {
                const dt = u?.defaultTaxRate;
                if (
                    dt != null &&
                    Number.isFinite(Number(dt)) &&
                    !planLoadedRef.current &&
                    !taxRateDirtyRef.current
                ) {
                    setTaxRate(
                        String(Math.round(Number(dt) * 100 * 100) / 100),
                    );
                }
            })
            .catch(() => {});
    }, []);

    // 从 URL 参数自动加载方案
    // ⚠️ 必须等字段权限加载完成（fp.loaded）再判断 canView，
    // 否则带 ?planId 直接打开/刷新时会因权限未就绪而误报「无查看权限」。
    useEffect(() => {
        if (!fp.loaded) return;
        const planId = searchParams.get('planId');
        if (planId && !planLoadedRef.current) {
            planLoadedRef.current = true;
            apiClient.getPricingPlan(planId)
                .then((plan: PlanData) => {
                    handleLoadPlan(plan);
                    // 清除 URL 参数
                    router.replace('/business/pricing', { scroll: false });
                })
                .catch(() => {});
        }
    }, [searchParams, fp.loaded]);

    // 把当前税费率设为当前用户的默认税费率（仅本人生效）
    const handleSetDefaultTaxRate = async () => {
        const val = Number(taxRate);
        if (
            taxRate.trim() === '' ||
            !Number.isFinite(val) ||
            val < 0 ||
            val >= 100
        ) {
            alert('请输入 0~99 之间的税费率');
            return;
        }
        try {
            await apiClient.updateProfile({
                defaultTaxRate: val / 100,
            });
            toast.success('已设为默认税费率');
        } catch (e: any) {
            toast.error(e?.message || '设置默认税费率失败');
        }
    };

    const handleCalculate = async () => {
        if (!linkId) {
            alert('请选择链接'); return;
        }
        const rates = selectedRates.map(
            (n) => n / 100,
        );
        if (rates.length === 0) {
            alert('请先设置利润率'); return;
        }
        const cr = parseFloat(commissionRate) / 100;
        const tr = parseFloat(taxRate) / 100;
        if (isNaN(cr) || cr < 0 || cr >= 1) {
            alert('佣金率无效'); return;
        }
        setLoading(true);
        try {
            const data =
                await apiClient.calculatePricingMatrix({
                    linkId,
                    profitRates: rates,
                    commissionRate: cr,
                    taxRate: tr || 0,
                });
            setResult(data);
            setTentativeMap({});
        } catch (error: any) {
            alert('计算失败: '
                + (error.message || '请稍后重试'));
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async () => {
        if (
            !fp.canEdit('name')
            || !fp.canEdit('profitRates')
            || !fp.canEdit('commissionRate')
        ) {
            alert('没有保存定价方案所需的字段编辑权限（方案名称/利润率/平台佣金率）');
            return;
        }
        if (!planName.trim()) {
            alert('请输入方案名称'); return;
        }
        setSaving(true);
        try {
            const cr =
                parseFloat(commissionRate) / 100;
            const tr =
                parseFloat(taxRate) / 100;
            const tcr =
                parseFloat(talentRate) / 100;
            await apiClient.savePricingPlan({
                linkId,
                name: planName.trim(),
                profitRates: selectedRates.map(
                    (n) => n / 100,
                ),
                commissionRate: cr,
                taxRate: tr || 0,
                selectedPrices:
                    Object.keys(tentativeMap).length > 0
                        ? tentativeMap : undefined,
                talentCommissionRate:
                    !isNaN(tcr) ? tcr : undefined,
                refundRate: !isNaN(parseFloat(refundRate))
                    ? parseFloat(refundRate) / 100 : 0,
                talentAdEnabled,
                talentAdCommissionRate:
                    !isNaN(parseFloat(talentAdCommissionRate))
                        ? parseFloat(talentAdCommissionRate) / 100
                        : 0,
                targetRoi: parseFloat(targetRoi) > 0
                    ? parseFloat(targetRoi) : undefined,
            });
            setSaveOpen(false);
            setPlanName('');
            alert('方案保存成功');
        } catch (error: any) {
            alert('保存失败: '
                + (error.message || '请稍后重试'));
        } finally {
            setSaving(false);
        }
    };

    const handleLoadPlan = async (plan: PlanData) => {
        // 加载方案会把利润率/佣金率/税费率回填到计算参数，缺任一查看权都算不出来
        if (!fp.canView('profitRates') || !fp.canView('commissionRate')) {
            alert('没有定价方案「利润率」或「平台佣金率」的查看权限，无法加载该方案');
            return;
        }
        // 保本ROI 参数：先重置，再按方案回填（被字段权限剥离的字段保持默认）
        setRefundRate('0');
        setTalentAdEnabled(false);
        setTalentAdCommissionRate('0');
        setTargetRoi('');
        if (plan.refundRate != null) {
            setRefundRate(
                String(Number(plan.refundRate) * 100),
            );
        }
        if (plan.talentAdEnabled != null) {
            setTalentAdEnabled(!!plan.talentAdEnabled);
        }
        if (plan.talentAdCommissionRate != null) {
            setTalentAdCommissionRate(
                String(
                    Number(plan.talentAdCommissionRate) * 100,
                ),
            );
        }
        if (plan.targetRoi != null) {
            setTargetRoi(String(Number(plan.targetRoi)));
        }
        setLinkId(plan.linkId);
        setSelectedRates(
            (plan.profitRates || []).map(
                (r) => Number(r) * 100,
            ),
        );
        setCommissionRate(
            String(Number(plan.commissionRate) * 100),
        );
        setTaxRate(
            String(Number(plan.taxRate || 0) * 100),
        );
        if (plan.talentCommissionRate != null) {
            setTalentRate(
                String(
                    Number(
                        plan.talentCommissionRate,
                    ) * 100,
                ),
            );
        }
        setLoading(true);
        try {
            const data =
                await apiClient.calculatePricingMatrix({
                    linkId: plan.linkId,
                    profitRates:
                        (plan.profitRates || [])
                            .map(Number),
                    commissionRate:
                        Number(plan.commissionRate),
                    taxRate:
                        Number(plan.taxRate || 0),
                });
            setResult(data);
            setTentativeMap(
                plan.selectedPrices || {},
            );
        } catch (error: any) {
            alert('加载失败: '
                + (error.message || '请稍后重试'));
        } finally {
            setLoading(false);
        }
    };

    const cr = parseFloat(commissionRate) / 100;
    const tr = parseFloat(taxRate) / 100;

    return (
        <div className="p-6 space-y-6">
            <div>
                <h1 className="text-2xl font-semibold text-white">
                    定价计算
                </h1>
                <p className="text-sm text-[#8e8e8e] mt-1">
                    基于链接维度，生成多利润率定价矩阵和佣金分析
                </p>
            </div>
            <Card className="bg-[#262626] border-[#1e1e1e]">
                <CardHeader className="pb-3">
                    <CardTitle className="text-base text-white flex items-center gap-2">
                        <Calculator className="w-4 h-4" />
                        计算参数
                    </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label className="text-white">
                                选择链接
                                <span className="text-red-500 ml-1">*</span>
                            </Label>
                            <SearchableSelect
                                value={linkId}
                                onValueChange={setLinkId}
                                placeholder="选择链接"
                                searchPlaceholder="搜索链接名称/店铺..."
                                options={links.map((l) => ({
                                    value: l.id,
                                    label: `${l.name}${
                                        l.shop
                                            ? ` (${
                                                  l.shop.platform?.name
                                                      ? `${l.shop.platform.name} - `
                                                      : ''
                                              }${l.shop.name})`
                                            : ''
                                    }`,
                                }))}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label className="text-white">
                                利润率(%)
                                <span className="text-red-500 ml-1">*</span>
                            </Label>
                            <Button
                                variant="outline"
                                onClick={() => setRateDialogOpen(true)}
                                className="w-full justify-start bg-[#1e1e1e] border-[#1e1e1e] text-white hover:bg-[#2e2e2e] h-auto min-h-[40px] py-2"
                            >
                                <Settings2 className="w-4 h-4 mr-2 shrink-0 text-[#8e8e8e]" />
                                {selectedRates.length > 0 ? (
                                    <span className="text-left truncate">
                                        已选 {selectedRates.length} 个：{selectedRates.join('%, ')}%
                                    </span>
                                ) : (
                                    <span className="text-[#8e8e8e]">点击设置利润率</span>
                                )}
                            </Button>
                        </div>
                    </div>
                    <div className="grid grid-cols-3 gap-4">
                        <div className="space-y-2">
                            <Label className="text-white">平台佣金率(%)</Label>
                            <Input
                                type="number" step="0.1" min="0" max="99"
                                value={commissionRate}
                                onChange={(e) => setCommissionRate(e.target.value)}
                                className="bg-[#1e1e1e] border-[#1e1e1e] text-white"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label className="text-white">税费率(%)</Label>
                            <div className="flex items-center gap-2">
                                <Input
                                    type="number" step="0.1" min="0" max="99"
                                    value={taxRate}
                                    onChange={(e) => {
                                        taxRateDirtyRef.current = true;
                                        setTaxRate(e.target.value);
                                    }}
                                    className="flex-1 min-w-0 bg-[#1e1e1e] border-[#1e1e1e] text-white"
                                />
                                {taxRate.trim() !== ''
                                    && Number.isFinite(Number(taxRate))
                                    && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={handleSetDefaultTaxRate}
                                        title="把当前税费率设为我的默认税费率（只对我的账号生效，可随时重新设置）"
                                        className="shrink-0 border-[#1e1e1e] bg-[#2e2e2e] text-white hover:bg-[#363636]"
                                    >
                                        设为默认
                                    </Button>
                                )}
                            </div>
                        </div>
                        <div className="flex items-end gap-2">
                            <Button
                                onClick={handleCalculate} disabled={loading}
                                className="bg-[#409fff] hover:bg-[#409fff]/90 text-white flex-1"
                            >
                                <Calculator className="w-4 h-4 mr-2" />
                                {loading ? '计算中...' : '开始计算'}
                            </Button>
                            {result && (
                                <Button
                                    variant="outline"
                                    onClick={() => {
                                        // 方案名称默认填入当前链接名称，可在此基础上修改
                                        const cur = links.find(
                                            (l) => l.id === linkId,
                                        );
                                        setPlanName(cur?.name || '');
                                        setSaveOpen(true);
                                    }}
                                    className="border-[#1e1e1e] bg-[#2e2e2e] text-white hover:bg-[#363636]"
                                >
                                    <Save className="w-4 h-4 mr-2" />
                                    保存方案
                                </Button>
                            )}
                            <Button
                                variant="outline"
                                onClick={() => router.push('/business/pricing/plans')}
                                className="border-[#1e1e1e] bg-[#2e2e2e] text-white hover:bg-[#363636]"
                            >
                                <History className="w-4 h-4 mr-2" />
                                历史方案
                            </Button>
                        </div>
                    </div>
                </CardContent>
            </Card>
            {result && result.skus.length > 0 && (
                <PricingMatrix
                    result={result}
                    commissionRate={cr}
                    taxRate={tr}
                    tentativeMap={tentativeMap}
                    onTentativeChange={setTentativeMap}
                />
            )}
            {result && result.skus.length === 0 && (
                <Card className="bg-[#262626] border-[#1e1e1e]">
                    <CardContent className="py-12 text-center">
                        <AlertTriangle className="w-8 h-8 text-[#eab308] mx-auto mb-3" />
                        <p className="text-[#8e8e8e]">该链接下没有启用的SKU</p>
                    </CardContent>
                </Card>
            )}
            {result && result.skus.length > 0 && (
                <TentativeAnalysis
                    result={result} commissionRate={cr}
                    taxRate={tr} tentativeMap={tentativeMap}
                />
            )}
            {result && result.skus.length > 0 && (
                <BreakEvenRoi
                    result={result}
                    commissionRate={cr}
                    taxRate={tr}
                    tentativeMap={tentativeMap}
                    refundRate={refundRate}
                    onRefundRateChange={setRefundRate}
                    talentAdEnabled={talentAdEnabled}
                    onTalentAdEnabledChange={setTalentAdEnabled}
                    talentAdCommissionRate={talentAdCommissionRate}
                    onTalentAdCommissionRateChange={setTalentAdCommissionRate}
                    targetRoi={targetRoi}
                    onTargetRoiChange={setTargetRoi}
                />
            )}
            {result && result.skus.length > 0 && (
                <TalentCommissionAnalysis
                    result={result} commissionRate={cr}
                    taxRate={tr}
                    tentativeMap={tentativeMap}
                    talentRate={talentRate}
                    onTalentRateChange={setTalentRate}
                />
            )}
            <ProfitRateDialog
                open={rateDialogOpen}
                onOpenChange={setRateDialogOpen}
                selectedRates={selectedRates}
                onConfirm={setSelectedRates}
            />
            <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
                <DialogContent className="bg-[#262626] border-[#1e1e1e] text-white sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>保存定价方案</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Label className="text-white">
                                方案名称
                                <span className="text-red-500 ml-1">*</span>
                            </Label>
                            <Input
                                value={planName}
                                onChange={(e) => setPlanName(e.target.value)}
                                placeholder="如：纳米魔力擦-抖音定价方案"
                                className="bg-[#1e1e1e] border-[#1e1e1e] text-white"
                            />
                        </div>
                        <div className="flex justify-end gap-2">
                            <Button
                                variant="outline"
                                onClick={() => setSaveOpen(false)}
                                className="border-[#1e1e1e] bg-[#2e2e2e] text-white hover:bg-[#363636]"
                            >
                                取消
                            </Button>
                            <Button
                                onClick={handleSave} disabled={saving}
                                className="bg-[#409fff] hover:bg-[#409fff]/90 text-white"
                            >
                                {saving ? '保存中...' : '保存'}
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
