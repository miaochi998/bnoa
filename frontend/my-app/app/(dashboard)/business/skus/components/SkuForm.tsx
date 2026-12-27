'use client';

import { useState, useEffect } from 'react';
import { apiClient } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useFieldPermissions } from '@/lib/hooks/useFieldPermissions';
import { SearchableSelect } from '@/components/shared/SearchableSelect';

interface LinkOption {
    id: string;
    name: string;
    shop?: {
        name: string;
        platform?: { name: string };
    };
}

interface FpOption {
    id: string;
    code: string;
    name: string;
    weight: number;
    totalCost: number;
}

interface ExpressOption {
    id: string;
    name: string;
    code: string;
}

interface FpItem {
    finishedProductId: string;
    quantity: number;
}

interface SkuFormProps {
    sku?: any;
    onSuccess: () => void;
    onCancel: () => void;
}

export function SkuForm({
    sku,
    onSuccess,
    onCancel,
}: SkuFormProps) {
    const fp = useFieldPermissions('sku');
    const [linkId, setLinkId] = useState(
        sku?.link?.id || '',
    );
    const [type, setType] = useState(
        sku?.type || 'SINGLE',
    );
    const [name, setName] = useState(sku?.name || '');
    const [weight, setWeight] = useState(
        sku?.weight?.toString() || '',
    );
    const [miscFee, setMiscFee] = useState(
        sku?.miscFee?.toString() || '0',
    );
    const [comboPackageFee, setComboPackageFee] = useState(
        sku?.comboPackageFee?.toString() || '0',
    );
    // 后端 SKU 返回的是 defaultExpressCompanyId（标量）与 expressCompany（对象），
    // 旧代码取不存在的 sku.defaultExpressCompany?.id → 编辑时总是显示「不设置」。
    const [expressId, setExpressId] = useState(
        sku?.defaultExpressCompanyId ||
            sku?.expressCompany?.id ||
            sku?.defaultExpressCompany?.id ||
            '',
    );
    const [status, setStatus] = useState(
        sku?.status || 'ENABLED',
    );
    const [remark, setRemark] = useState(
        sku?.remark || '',
    );

    const initFpItems = (): FpItem[] => {
        if (sku?.finishedProducts?.length) {
            return sku.finishedProducts.map(
                (fp: any) => ({
                    finishedProductId:
                        fp.finishedProduct.id,
                    quantity: fp.quantity,
                }),
            );
        }
        return [{ finishedProductId: '', quantity: 1 }];
    };

    const [fpItems, setFpItems] =
        useState<FpItem[]>(initFpItems);
    const [loading, setLoading] = useState(false);

    const [links, setLinks] =
        useState<LinkOption[]>([]);
    const [fpOptions, setFpOptions] =
        useState<FpOption[]>([]);
    const [expressList, setExpressList] =
        useState<ExpressOption[]>([]);

    // 备注快捷短语（全局共用短语库）
    const [phrases, setPhrases] = useState<
        { id: string; content: string }[]
    >([]);
    const [addingPhrase, setAddingPhrase] = useState(false);
    const [newPhrase, setNewPhrase] = useState('');
    const [editingPhraseId, setEditingPhraseId] =
        useState<string | null>(null);
    const [editingPhraseText, setEditingPhraseText] = useState('');
    const [phraseSaving, setPhraseSaving] = useState(false);

    useEffect(() => {
        loadOptions();
        // 独立加载，避免短语接口异常影响其它下拉选项
        apiClient
            .getSkuRemarkPhrases()
            .then((list) => setPhrases(list || []))
            .catch(() => {});
    }, []);

    /** 点击短语 → 追加到备注文本（纯文本，不存引用） */
    const insertPhrase = (phrase: string) => {
        if (!fp.canEdit('remark')) return;
        const text = (phrase || '').trim();
        if (!text) return;
        const cur = remark.trim();
        setRemark(cur ? `${cur}；${text}` : text);
    };

    const handleAddPhrase = async () => {
        const text = newPhrase.trim();
        if (!text) return;
        if (phrases.some((p) => p.content === text)) {
            toast.error('该快捷短语已存在');
            return;
        }
        setPhraseSaving(true);
        try {
            const created = await apiClient.createSkuRemarkPhrase(text);
            setPhrases((prev) => [...prev, created]);
            setNewPhrase('');
            setAddingPhrase(false);
        } catch (e: any) {
            toast.error(e?.message || '添加快捷短语失败');
        } finally {
            setPhraseSaving(false);
        }
    };

    const startEditPhrase = (p: { id: string; content: string }) => {
        setEditingPhraseId(p.id);
        setEditingPhraseText(p.content);
    };

    const handleSaveEditPhrase = async (id: string) => {
        const text = editingPhraseText.trim();
        if (!text) {
            toast.error('短语内容不能为空');
            return;
        }
        if (phrases.some((p) => p.id !== id && p.content === text)) {
            toast.error('该快捷短语已存在');
            return;
        }
        setPhraseSaving(true);
        try {
            const updated = await apiClient.updateSkuRemarkPhrase(id, text);
            setPhrases((prev) =>
                prev.map((p) => (p.id === id ? updated : p)),
            );
            setEditingPhraseId(null);
            setEditingPhraseText('');
        } catch (e: any) {
            toast.error(e?.message || '修改快捷短语失败');
        } finally {
            setPhraseSaving(false);
        }
    };

    const handleDeletePhrase = async (id: string) => {
        setPhraseSaving(true);
        try {
            await apiClient.deleteSkuRemarkPhrase(id);
            setPhrases((prev) => prev.filter((p) => p.id !== id));
            if (editingPhraseId === id) {
                setEditingPhraseId(null);
                setEditingPhraseText('');
            }
        } catch (e: any) {
            toast.error(e?.message || '删除快捷短语失败');
        } finally {
            setPhraseSaving(false);
        }
    };

    const loadOptions = async () => {
        try {
            const [l, fp, ex] = await Promise.all([
                apiClient.getSkuLinksForSelect(),
                apiClient
                    .getSkuFinishedProductsForSelect(),
                apiClient
                    .getExpressCompaniesForSelect(),
            ]);
            setLinks(l || []);
            setFpOptions(fp || []);
            setExpressList(ex || []);
        } catch {
            // 静默处理
        }
    };

    const addFpItem = () => {
        setFpItems([
            ...fpItems,
            { finishedProductId: '', quantity: 1 },
        ]);
    };

    const removeFpItem = (idx: number) => {
        if (fpItems.length <= 1) return;
        setFpItems(fpItems.filter((_, i) => i !== idx));
    };

    const updateFpItem = (
        idx: number,
        field: keyof FpItem,
        value: string | number,
    ) => {
        const updated = [...fpItems];
        if (field === 'finishedProductId') {
            updated[idx].finishedProductId =
                value as string;
        } else {
            updated[idx].quantity = Number(value) || 1;
        }
        setFpItems(updated);
    };

    const handleSubmit = async (
        e: React.FormEvent,
    ) => {
        e.preventDefault();

        if (!sku && !fp.canEdit('linkId')) {
            alert('没有「所属链接」的编辑权限，无法创建 SKU');
            return;
        }
        if (fp.canEdit('linkId') && !linkId) {
            alert('请选择所属链接');
            return;
        }
        if (fp.canEdit('name') && !name.trim()) {
            alert('请输入SKU名称');
            return;
        }
        if (
            fp.canEdit('weight')
            && (!weight || parseFloat(weight) <= 0)
        ) {
            alert('请输入有效的重量');
            return;
        }

        const validFps = fpItems.filter(
            (item) => item.finishedProductId,
        );
        if (fp.canEdit('finishedProducts') && validFps.length === 0) {
            alert('请至少选择一个成品');
            return;
        }

        // 只提交「可编辑」字段：被配成只读/隐藏的字段不发送，避免误改或 400
        const submitData: Record<string, any> = {};
        if (fp.canEdit('name')) submitData.name = name.trim();
        if (fp.canEdit('type')) submitData.type = type;
        if (fp.canEdit('weight')) submitData.weight = parseFloat(weight);
        if (fp.canEdit('miscFee')) submitData.miscFee = parseFloat(miscFee) || 0;
        if (fp.canEdit('comboPackageFee')) {
            submitData.comboPackageFee = parseFloat(comboPackageFee) || 0;
        }
        if (fp.canEdit('defaultExpressCompanyId')) {
            // 传 null 表示清空（选「不设置」），undefined 会让后端跳过更新清不掉
            submitData.defaultExpressCompanyId = expressId || null;
        }
        if (fp.canEdit('finishedProducts')) {
            submitData.finishedProductItems = validFps;
        }
        if (fp.canEdit('status')) submitData.status = status;
        if (fp.canEdit('remark')) submitData.remark = remark || undefined;

        if (Object.keys(submitData).length === 0) {
            alert('你没有 SKU 字段的编辑权限');
            return;
        }

        setLoading(true);
        try {
            if (sku) {
                await apiClient.updateSku(
                    sku.id,
                    submitData,
                );
            } else {
                if (fp.canEdit('linkId')) submitData.linkId = linkId;
                await apiClient.createSku(submitData);
            }
            onSuccess();
        } catch (error: any) {
            alert(
                (sku ? '更新失败: ' : '创建失败: ')
                + (error.message || '请稍后重试'),
            );
        } finally {
            setLoading(false);
        }
    };

    const selectedLink = links.find(
        (l) => l.id === linkId,
    );

    return (
        <form
            onSubmit={handleSubmit}
            className="space-y-4 max-h-[70vh] overflow-y-auto pr-2"
        >
            {/* 所属链接 */}
            {fp.canView('linkId') && (
            <div className="space-y-2">
                <Label>
                    所属链接
                    <span className="text-red-500 ml-1">
                        *
                    </span>
                </Label>
                <SearchableSelect
                    value={linkId}
                    onValueChange={setLinkId}
                    disabled={!!sku || !fp.canEdit('linkId')}
                    placeholder="选择链接"
                    searchPlaceholder="搜索链接名称/店铺..."
                    options={links.map((l) => ({
                        value: l.id,
                        label: `${l.name}${
                            l.shop ? ` (${l.shop.name})` : ''
                        }`,
                    }))}
                />
                {selectedLink?.shop && (
                    <p className="text-xs text-[#8e8e8e]">
                        店铺：{selectedLink.shop.name}
                        {selectedLink.shop.platform
                            && ` (${selectedLink.shop.platform.name})`}
                    </p>
                )}
            </div>
            )}

            <div className="grid grid-cols-2 gap-4">
                {/* SKU名称 */}
                {fp.canView('name') && (
                <div className="space-y-2">
                    <Label>
                        SKU名称
                        <span className="text-red-500 ml-1">
                            *
                        </span>
                    </Label>
                    <Input
                        value={name}
                        onChange={(e) =>
                            setName(e.target.value)}
                        placeholder="如：压缩款袋装20片"
                        disabled={!fp.canEdit('name')}
                        className="bg-[#1e1e1e] border-[#1e1e1e] text-white disabled:opacity-50"
                    />
                </div>
                )}

                {/* 类型 */}
                {fp.canView('type') && (
                <div className="space-y-2">
                    <Label>
                        SKU类型
                        <span className="text-red-500 ml-1">
                            *
                        </span>
                    </Label>
                    <Select
                        value={type}
                        onValueChange={setType}
                        disabled={!fp.canEdit('type')}
                    >
                        <SelectTrigger className="bg-[#1e1e1e] border-[#1e1e1e] text-white">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-[#2e2e2e] border-[#1e1e1e]">
                            <SelectItem
                                value="SINGLE"
                                className="text-white"
                            >
                                单品
                            </SelectItem>
                            <SelectItem
                                value="COMBO"
                                className="text-white"
                            >
                                组合
                            </SelectItem>
                        </SelectContent>
                    </Select>
                </div>
                )}
            </div>

            {/* 成品关联 */}
            {fp.canView('finishedProducts') && (
            <div className="space-y-2">
                <div className="flex items-center justify-between">
                    <Label>
                        关联成品
                        <span className="text-red-500 ml-1">
                            *
                        </span>
                    </Label>
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={addFpItem}
                        disabled={!fp.canEdit('finishedProducts')}
                        className="text-[#409fff] hover:text-[#409fff]/80 h-7"
                    >
                        <Plus className="w-3 h-3 mr-1" />
                        添加
                    </Button>
                </div>
                <div className="space-y-2">
                    {fpItems.map((item, idx) => (
                        <div
                            key={idx}
                            className="flex gap-2 items-center"
                        >
                            <SearchableSelect
                                value={item.finishedProductId}
                                onValueChange={(v) =>
                                    updateFpItem(
                                        idx,
                                        'finishedProductId',
                                        v,
                                    )
                                }
                                disabled={!fp.canEdit('finishedProducts')}
                                placeholder="选择成品"
                                searchPlaceholder="搜索成品名称/编码..."
                                className="flex-1 min-w-0"
                                options={fpOptions.map((opt) => ({
                                    value: opt.id,
                                    label: `${opt.name}(${opt.code}) - ¥${Number(
                                        opt.totalCost || 0,
                                    ).toFixed(3)}`,
                                }))}
                            />
                            <Input
                                type="number"
                                min="1"
                                value={item.quantity}
                                onChange={(e) =>
                                    updateFpItem(
                                        idx,
                                        'quantity',
                                        e.target.value,
                                    )}
                                className="w-20 shrink-0 bg-[#1e1e1e] border-[#1e1e1e] text-white text-center disabled:opacity-50"
                                placeholder="数量"
                                disabled={!fp.canEdit('finishedProducts')}
                            />
                            {fpItems.length > 1 && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    onClick={() =>
                                        removeFpItem(idx)}
                                    className="h-8 w-8 text-[#8e8e8e] hover:text-red-400"
                                >
                                    <Trash2 className="w-4 h-4" />
                                </Button>
                            )}
                        </div>
                    ))}
                </div>
            </div>
            )}

            <div className="grid grid-cols-3 gap-4">
                {/* 重量 */}
                {fp.canView('weight') && (
                <div className="space-y-2">
                    <Label>
                        重量(kg)
                        <span className="text-red-500 ml-1">
                            *
                        </span>
                    </Label>
                    <Input
                        type="number"
                        step="0.001"
                        min="0"
                        value={weight}
                        onChange={(e) =>
                            setWeight(e.target.value)}
                        placeholder="0.000"
                        disabled={!fp.canEdit('weight')}
                        className="bg-[#1e1e1e] border-[#1e1e1e] text-white disabled:opacity-50"
                    />
                </div>
                )}

                {/* 综合费用 */}
                {fp.canView('miscFee') && (
                <div className="space-y-2">
                    <Label>综合费用</Label>
                    <Input
                        type="number"
                        step="0.001"
                        min="0"
                        value={miscFee}
                        onChange={(e) =>
                            setMiscFee(e.target.value)}
                        placeholder="0.000"
                        disabled={!fp.canEdit('miscFee')}
                        className="bg-[#1e1e1e] border-[#1e1e1e] text-white disabled:opacity-50"
                    />
                </div>
                )}

                {/* 组合包装费 */}
                {fp.canView('comboPackageFee') && (
                <div className="space-y-2">
                    <Label>组合包装费</Label>
                    <Input
                        type="number"
                        step="0.001"
                        min="0"
                        value={comboPackageFee}
                        onChange={(e) =>
                            setComboPackageFee(
                                e.target.value,
                            )}
                        placeholder="0.000"
                        disabled={!fp.canEdit('comboPackageFee')}
                        className="bg-[#1e1e1e] border-[#1e1e1e] text-white disabled:opacity-50"
                    />
                </div>
                )}
            </div>

            <div className="grid grid-cols-2 gap-4">
                {/* 默认快递公司 */}
                {fp.canView('defaultExpressCompanyId') && (
                <div className="space-y-2">
                    <Label>默认快递公司</Label>
                    <Select
                        value={expressId || 'none'}
                        onValueChange={(v) =>
                            setExpressId(
                                v === 'none' ? '' : v,
                            )}
                        disabled={!fp.canEdit('defaultExpressCompanyId')}
                    >
                        <SelectTrigger className="bg-[#1e1e1e] border-[#1e1e1e] text-white">
                            <SelectValue placeholder="选择快递公司" />
                        </SelectTrigger>
                        <SelectContent className="bg-[#2e2e2e] border-[#1e1e1e]">
                            <SelectItem
                                value="none"
                                className="text-white"
                            >
                                不设置
                            </SelectItem>
                            {expressList.map((c) => (
                                <SelectItem
                                    key={c.id}
                                    value={c.id}
                                    className="text-white"
                                >
                                    {c.name}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
                )}

                {/* 状态 */}
                {fp.canView('status') && (
                <div className="space-y-2">
                    <Label>状态</Label>
                    <Select
                        value={status}
                        onValueChange={setStatus}
                        disabled={!fp.canEdit('status')}
                    >
                        <SelectTrigger className="bg-[#1e1e1e] border-[#1e1e1e] text-white">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-[#2e2e2e] border-[#1e1e1e]">
                            <SelectItem
                                value="ENABLED"
                                className="text-white"
                            >
                                启用
                            </SelectItem>
                            <SelectItem
                                value="DISABLED"
                                className="text-white"
                            >
                                停用
                            </SelectItem>
                        </SelectContent>
                    </Select>
                </div>
                )}
            </div>

            {/* 备注 */}
            {fp.canView('remark') && (
            <div className="space-y-2">
                <Label>备注</Label>
                <Input
                    value={remark}
                    onChange={(e) =>
                        setRemark(e.target.value)}
                    placeholder="请输入备注"
                    disabled={!fp.canEdit('remark')}
                    className="bg-[#1e1e1e] border-[#1e1e1e] text-white disabled:opacity-50"
                />

                {/* 快捷短语（全局共用；点击追加到备注；修改/删除短语不影响已写入备注的文字） */}
                <div className="rounded-md border border-[#1e1e1e] bg-[#1a1a1a] px-2 pt-1.5 pb-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2.5">
                        <span className="text-xs text-[#8e8e8e] shrink-0">
                            快捷短语：
                        </span>
                        {phrases.length === 0 && (
                            <span className="text-xs text-[#666]">
                                暂无
                            </span>
                        )}
                        {phrases.map((p) =>
                            editingPhraseId === p.id ? (
                                <span
                                    key={p.id}
                                    className="inline-flex items-center gap-1"
                                >
                                    <Input
                                        value={editingPhraseText}
                                        onChange={(e) =>
                                            setEditingPhraseText(e.target.value)
                                        }
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                                e.preventDefault();
                                                handleSaveEditPhrase(p.id);
                                            }
                                            if (e.key === 'Escape') {
                                                setEditingPhraseId(null);
                                                setEditingPhraseText('');
                                            }
                                        }}
                                        maxLength={200}
                                        autoFocus
                                        className="h-6 w-40 text-xs bg-[#1e1e1e] border-[#3e3e3e] text-white px-2"
                                    />
                                    <Button
                                        type="button"
                                        size="sm"
                                        onClick={() => handleSaveEditPhrase(p.id)}
                                        disabled={phraseSaving}
                                        className="h-6 px-1.5 text-xs bg-[#409fff] text-white hover:bg-[#409fff]/90"
                                    >
                                        保存
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => {
                                            setEditingPhraseId(null);
                                            setEditingPhraseText('');
                                        }}
                                        className="h-6 px-1.5 text-xs text-[#8e8e8e] hover:text-white"
                                    >
                                        取消
                                    </Button>
                                </span>
                            ) : (
                                <span
                                    key={p.id}
                                    className="group relative inline-flex items-center"
                                >
                                    <button
                                        type="button"
                                        onClick={() => insertPhrase(p.content)}
                                        disabled={!fp.canEdit('remark')}
                                        title={
                                            fp.canEdit('remark')
                                                ? `点击追加到备注：${p.content}`
                                                : p.content
                                        }
                                        className="inline-flex items-center max-w-[240px] truncate rounded border border-[#3e3e3e] bg-[#2a2a2a] px-2 py-0.5 text-xs text-[#d0d0d0] hover:border-[#409fff]/60 hover:text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors duration-200 active:scale-[0.98]"
                                    >
                                        {p.content}
                                    </button>
                                    {fp.canEdit('remark') && (
                                        <span className="absolute -top-1.5 -right-1.5 hidden group-hover:flex items-center gap-0.5">
                                            <button
                                                type="button"
                                                title="修改短语"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    startEditPhrase(p);
                                                }}
                                                className="w-4 h-4 rounded-full bg-[#3a3a3a] border border-[#555] text-[#b7b7b7] hover:text-white hover:border-[#409fff] flex items-center justify-center cursor-pointer transition-colors duration-200"
                                            >
                                                <Pencil className="w-2.5 h-2.5" />
                                            </button>
                                            <button
                                                type="button"
                                                title="删除短语（已写入备注的文字不受影响）"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleDeletePhrase(p.id);
                                                }}
                                                className="w-4 h-4 rounded-full bg-[#3a3a3a] border border-[#555] text-[#b7b7b7] hover:text-red-400 hover:border-red-400 flex items-center justify-center cursor-pointer transition-colors duration-200"
                                            >
                                                <X className="w-2.5 h-2.5" />
                                            </button>
                                        </span>
                                    )}
                                </span>
                            ),
                        )}
                        {fp.canEdit('remark') && !addingPhrase && (
                            <button
                                type="button"
                                onClick={() => setAddingPhrase(true)}
                                className="inline-flex items-center gap-0.5 rounded border border-dashed border-[#3e3e3e] px-2 py-0.5 text-xs text-[#409fff] hover:border-[#409fff]/60 hover:bg-[#409fff]/10 cursor-pointer transition-colors duration-200 active:scale-[0.98]"
                            >
                                <Plus className="w-3 h-3" />
                                添加快捷短语
                            </button>
                        )}
                    </div>
                    {addingPhrase && (
                        <div className="mt-1.5 flex items-center gap-1.5">
                            <Input
                                value={newPhrase}
                                onChange={(e) => setNewPhrase(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleAddPhrase();
                                    }
                                    if (e.key === 'Escape') {
                                        setAddingPhrase(false);
                                        setNewPhrase('');
                                    }
                                }}
                                placeholder="输入常用短语，如：已加快递袋及发货费"
                                maxLength={200}
                                autoFocus
                                className="h-7 flex-1 text-xs bg-[#1e1e1e] border-[#3e3e3e] text-white placeholder:text-[#8e8e8e]"
                            />
                            <Button
                                type="button"
                                size="sm"
                                onClick={handleAddPhrase}
                                disabled={phraseSaving || !newPhrase.trim()}
                                className="h-7 px-2 text-xs bg-[#409fff] text-white hover:bg-[#409fff]/90"
                            >
                                保存
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                    setAddingPhrase(false);
                                    setNewPhrase('');
                                }}
                                className="h-7 px-2 text-xs text-[#8e8e8e] hover:text-white"
                            >
                                取消
                            </Button>
                        </div>
                    )}
                    <p className="mt-1 text-[10px] text-[#666]">
                        点击短语追加到备注（用「；」分隔）；修改/删除短语不会改变已写入备注的文字。
                    </p>
                </div>
            </div>
            )}

            <div className="flex justify-end gap-3 pt-4">
                <Button
                    type="button"
                    variant="outline"
                    onClick={onCancel}
                    className="border-[#1e1e1e] bg-[#2e2e2e] text-white hover:bg-[#363636]"
                >
                    取消
                </Button>
                <Button
                    type="submit"
                    disabled={loading}
                    className="bg-[#409fff] hover:bg-[#409fff]/90 text-white"
                >
                    {loading
                        ? '保存中...'
                        : sku ? '保存' : '创建'}
                </Button>
            </div>
        </form>
    );
}
