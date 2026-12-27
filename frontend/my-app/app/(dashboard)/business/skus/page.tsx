'use client';

import { useState, useEffect, useRef } from 'react';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { apiClient } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Plus,
    Search,
    Edit,
    Trash2,
    Package,
    RefreshCw,
    ChevronDown,
    ChevronRight,
    Loader2,
    GripVertical,
    Layers,
} from 'lucide-react';
import { DictTag } from '@/components/shared/DictTag';
import { SkuForm } from './components/SkuForm';
import { SkuCompositionDialog } from '@/components/business/SkuCompositionDialog';
import { PlatformItemInfo } from '@/components/business/PlatformItemInfo';
import { PermissionGate } from '@/components/PermissionGate';
import { EditableCell } from '@/components/shared/EditableCell';
import { EditableSwitchCell } from '@/components/shared/EditableSwitchCell';
import { useFieldPermissions } from '@/lib/hooks/useFieldPermissions';
import { usePermissionStore } from '@/lib/stores/permission-store';
import {
    DndContext,
    closestCenter,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
    DragEndEvent,
} from '@dnd-kit/core';
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
    verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

interface LinkOption {
    id: string;
    name: string;
    platformItemId?: string | null;
    platformUrl?: string | null;
    shop?: {
        id: string;
        name: string;
        platform?: { name: string };
    };
}

interface Sku {
    id: string;
    name: string;
    type: string;
    weight: number;
    miscFee: number;
    comboPackageFee: number;
    productCost: number;
    expressCost: number;
    totalCost: number;
    status: string;
    remark: string | null;
    link: LinkOption;
    defaultExpressCompanyId?: string | null;
    expressCompany?: {
        id: string;
        name: string;
    } | null;
    finishedProducts: {
        finishedProduct: {
            id: string;
            name: string;
            code: string;
        };
        quantity: number;
    }[];
}

// 分组后的数据结构
interface SkuGroup {
    linkId: string;
    linkName: string;
    shopName: string;
    platformItemId: string | null;
    platformUrl: string | null;
    skus: Sku[];
    stats: {
        total: number;
        enabled: number;
        disabled: number;
    };
}

// 可排序SKU行（左侧拖拽手柄）
function SortableRow({
    id,
    disabled = false,
    children,
}: {
    id: string;
    disabled?: boolean;
    children: React.ReactNode;
}) {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({ id, disabled });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
        zIndex: isDragging ? 1000 : 'auto',
    };

    return (
        <TableRow
            ref={setNodeRef}
            style={style}
            className="border-[#1e1e1e] hover:bg-[#2a2a2a]"
        >
            <TableCell className="w-10">
                {!disabled && (
                    <div
                        {...attributes}
                        {...listeners}
                        className="cursor-grab active:cursor-grabbing text-gray-500 hover:text-gray-300"
                    >
                        <GripVertical className="w-4 h-4" />
                    </div>
                )}
            </TableCell>
            {children}
        </TableRow>
    );
}

export default function SkusPage() {
    const fp = useFieldPermissions('sku');
    // 链接上的「平台商品ID / 平台链接URL」属于链接管理模块的字段权限
    const linkFp = useFieldPermissions('product-link');
    const [skus, setSkus] = useState<Sku[]>([]);
    const [skuGroups, setSkuGroups] = useState<SkuGroup[]>([]);
    const [loading, setLoading] = useState(true);
    const [keyword, setKeyword] = useState('');
    const debouncedKeyword = useDebouncedValue(keyword, 300);
    const [linkId, setLinkId] = useState('all');
    const [status, setStatus] = useState('all');
    const [page, setPage] = useState(1);
    // 分组视图需要完整数据：一次加载足够多的 SKU 再按链接分组。
    // 旧值 100 会在 SKU 超过 100 条时把部分链接的分组整个藏在「第一页」之外。
    const [pageSize] = useState(1000);
    const [total, setTotal] = useState(0);
    const [links, setLinks] = useState<LinkOption[]>([]);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [editingSku, setEditingSku] =
        useState<Sku | null>(null);
    const [recalculating, setRecalculating] = useState('');

    // SKU 成本组成弹窗
    const [compositionOpen, setCompositionOpen] = useState(false);
    const [selectedSkuId, setSelectedSkuId] = useState<string | null>(null);

    // 展开的链接ID集合
    const [expandedLinks, setExpandedLinks] = useState<Set<string>>(new Set());

    const [sorting, setSorting] = useState(false);
    const { hasPermission } = usePermissionStore();
    const canDrag = hasPermission('sku:update');

    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );

    // 将扁平SKU数据按链接分组
    const groupSkusByLink = (skuList: Sku[]): SkuGroup[] => {
        const groups: Record<string, SkuGroup> = {};
        for (const sku of skuList) {
            const linkId = sku.link?.id || 'unknown';
            if (!groups[linkId]) {
                groups[linkId] = {
                    linkId,
                    linkName: sku.link?.name || '未知链接',
                    shopName: sku.link?.shop?.platform?.name && sku.link?.shop?.name
                        ? `${sku.link.shop.platform.name} - ${sku.link.shop.name}`
                        : '',
                    platformItemId: sku.link?.platformItemId ?? null,
                    platformUrl: sku.link?.platformUrl ?? null,
                    skus: [],
                    stats: { total: 0, enabled: 0, disabled: 0 },
                };
            }
            groups[linkId].skus.push(sku);
            groups[linkId].stats.total++;
            if (sku.status === 'ENABLED') {
                groups[linkId].stats.enabled++;
            } else {
                groups[linkId].stats.disabled++;
            }
        }
        return Object.values(groups);
    };

    const loadSkus = async () => {
        setLoading(true);
        try {
            const data = await apiClient.getSkus({
                keyword: keyword || undefined,
                linkId: linkId === 'all'
                    ? undefined : linkId,
                status: status === 'all'
                    ? undefined : status,
                page,
                pageSize,
            });
            const skuList = data.list || [];
            setSkus(skuList);
            setSkuGroups(groupSkusByLink(skuList));
            setTotal(data.pagination?.total || 0);
        } catch {
            setSkus([]);
        } finally {
            setLoading(false);
        }
    };

    const loadLinks = async () => {
        try {
            const data =
                await apiClient.getSkuLinksForSelect();
            setLinks(data || []);
        } catch {
            setLinks([]);
        }
    };

    const isFirstRender = useRef(true);
    useEffect(() => { loadSkus(); }, [page]);
    useEffect(() => { loadLinks(); }, []);

    useEffect(() => {
        if (isFirstRender.current) {
            isFirstRender.current = false;
            return;
        }
        setPage(1);
        loadSkus();
    }, [debouncedKeyword, linkId, status]);

    const handleCreate = () => {
        setEditingSku(null);
        setDialogOpen(true);
    };

    const handleEdit = (sku: Sku) => {
        setEditingSku(sku);
        setDialogOpen(true);
    };

    const handleRecalculate = async (sku: Sku) => {
        setRecalculating(sku.id);
        try {
            await apiClient.recalculateSkuCost(sku.id);
            loadSkus();
        } catch (error: any) {
            alert(
                '重算失败: '
                + (error.message || '请稍后重试'),
            );
        } finally {
            setRecalculating('');
        }
    };

    // 更新SKU名称
    const handleUpdateName = async (id: string, newName: string) => {
        if (!fp.canEdit('name')) {
            alert('你没有「SKU名称」的编辑权限');
            return;
        }
        try {
            await apiClient.updateSku(id, { name: newName });
            // 更新本地列表
            setSkus(prev => prev.map(item =>
                item.id === id ? { ...item, name: newName } : item
            ));
            // 重新分组
            const updated = skus.map(item =>
                item.id === id ? { ...item, name: newName } : item
            );
            setSkuGroups(groupSkusByLink(updated));
        } catch (error: any) {
            alert('更新失败: ' + (error.message || '请稍后重试'));
            throw error;
        }
    };

    // 列表内联更新 SKU 字段（重量 / 综合费用 / 组合包装费 / 状态）
    const handleUpdateField = async (
        id: string,
        field: 'weight' | 'miscFee' | 'comboPackageFee' | 'status',
        newValue: string,
    ): Promise<void> => {
        if (!fp.canEdit(field)) {
            alert('你没有该字段的编辑权限');
            throw new Error('no permission');
        }
        let payload: Record<string, any>;
        if (field === 'status') {
            payload = { status: newValue };
        } else {
            const num = Number(newValue);
            const min = field === 'weight' ? 0.0001 : 0;
            if (
                newValue.trim() === '' ||
                !Number.isFinite(num) ||
                num < min
            ) {
                alert(
                    field === 'weight'
                        ? '重量必须为大于 0 的数字'
                        : '请输入有效的非负数字',
                );
                throw new Error('invalid value');
            }
            payload = { [field]: num };
        }
        try {
            // 后端更新后会自动重算 SKU 成本；用返回的最新 SKU 覆盖本地行
            const updated = await apiClient.updateSku(id, payload);
            const newSkus = skus.map((item) =>
                item.id === id
                    ? { ...item, ...(updated || payload) }
                    : item,
            );
            setSkus(newSkus);
            setSkuGroups(groupSkusByLink(newSkus));
        } catch (error: any) {
            alert('更新失败: ' + (error.message || '请稍后重试'));
            throw error;
        }
    };

    const handleDelete = async (sku: Sku) => {
        if (!confirm(`确定要删除SKU "${sku.name}" 吗？`)) {
            return;
        }
        try {
            await apiClient.deleteSku(sku.id);
            loadSkus();
        } catch (error: any) {
            alert(
                '删除失败: '
                + (error.message || '请稍后重试'),
            );
        }
    };

    // 组内SKU拖拽排序并保存
    const handleSkuDragEnd = async (
        group: SkuGroup,
        event: DragEndEvent,
    ) => {
        const { active, over } = event;
        if (!over || active.id === over.id) return;

        const oldIndex = group.skus.findIndex(
            (s) => s.id === active.id,
        );
        const newIndex = group.skus.findIndex(
            (s) => s.id === over.id,
        );
        if (oldIndex < 0 || newIndex < 0) return;

        const newGroupSkus = arrayMove(
            group.skus,
            oldIndex,
            newIndex,
        );

        // 同步扁平列表：组在扁平数组中的「槽位区间」保持不变，
        // 按新顺序把组内 SKU 依次填回这些槽位。
        // ⚠️ 旧写法 `byId[item.id]` 每个槽位取回的都是原来那个对象（恒等映射），
        // 新顺序被丢弃 → 界面看起来拖拽无效（但后端已保存，刷新才变）。
        const groupIdSet = new Set(group.skus.map((s) => s.id));
        let cursor = 0;
        const newSkus = skus.map((item) =>
            groupIdSet.has(item.id) ? newGroupSkus[cursor++] : item
        );
        setSkus(newSkus);
        setSkuGroups(groupSkusByLink(newSkus));

        setSorting(true);
        try {
            await apiClient.reorderSkus(
                newGroupSkus.map((s) => s.id),
            );
        } catch (error) {
            console.error('保存排序失败:', error);
            loadSkus();
        } finally {
            setSorting(false);
        }
    };

    // 展开/收起链接
    const toggleExpand = (linkId: string) => {
        const newExpanded = new Set(expandedLinks);
        if (newExpanded.has(linkId)) {
            newExpanded.delete(linkId);
        } else {
            newExpanded.add(linkId);
        }
        setExpandedLinks(newExpanded);
    };

    const handleSuccess = () => {
        setDialogOpen(false);
        loadSkus();
    };

    const totalPages = Math.ceil(total / pageSize);
    const fmt = (v: number | null | undefined) =>
        v != null
            ? `¥${Number(v).toFixed(3)}`
            : '-';

    return (
        <div className="p-6 space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-semibold text-white">
                        SKU管理
                    </h1>
                    <p className="text-sm text-[#8e8e8e] mt-1">
                        管理链接级别的SKU，关联成品并自动计算成本
                    </p>
                </div>
                <PermissionGate permission="sku:create">
                    <Button
                        onClick={handleCreate}
                        className="bg-[#409fff] hover:bg-[#409fff]/90 text-white"
                    >
                        <Plus className="w-4 h-4 mr-2" />
                        新增SKU
                    </Button>
                </PermissionGate>
            </div>

            <Card className="bg-[#262626] border-[#1e1e1e]">
                <CardContent className="p-4">
                    <div className="flex gap-4 items-center">
                        <div className="flex-1">
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8e8e8e]" />
                                <Input
                                    placeholder="搜索SKU名称..."
                                    value={keyword}
                                    onChange={(e) =>
                                        setKeyword(e.target.value)}
                                    className="pl-10 bg-[#1e1e1e] border-[#1e1e1e] text-white placeholder:text-[#8e8e8e]"
                                />
                            </div>
                        </div>
                        <Select
                            value={linkId}
                            onValueChange={setLinkId}
                        >
                            <SelectTrigger className="w-[200px] bg-[#1e1e1e] border-[#1e1e1e] text-white">
                                <SelectValue placeholder="选择链接" />
                            </SelectTrigger>
                            <SelectContent className="bg-[#2e2e2e] border-[#1e1e1e]">
                                <SelectItem
                                    value="all"
                                    className="text-white"
                                >
                                    全部链接
                                </SelectItem>
                                {links.map((l) => (
                                    <SelectItem
                                        key={l.id}
                                        value={l.id}
                                        className="text-white"
                                    >
                                        {l.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <Select
                            value={status}
                            onValueChange={setStatus}
                        >
                            <SelectTrigger className="w-[140px] bg-[#1e1e1e] border-[#1e1e1e] text-white">
                                <SelectValue placeholder="状态" />
                            </SelectTrigger>
                            <SelectContent className="bg-[#2e2e2e] border-[#1e1e1e]">
                                <SelectItem
                                    value="all"
                                    className="text-white"
                                >
                                    全部状态
                                </SelectItem>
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
                </CardContent>
            </Card>

            <Card className="bg-[#262626] border-[#1e1e1e]">
                <CardHeader className="pb-4">
                    <CardTitle className="text-lg text-white">
                        SKU列表
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    {loading ? (
                        <div className="flex items-center justify-center py-12">
                            <Loader2 className="w-6 h-6 animate-spin text-[#8e8e8e]" />
                        </div>
                    ) : skuGroups.length === 0 ? (
                        <div className="flex flex-col items-center gap-2 py-12 text-[#8e8e8e]">
                            <Package className="w-8 h-8" />
                            <p>暂无SKU数据</p>
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {skuGroups.map((group) => (
                                <div key={group.linkId} className="border border-[#1e1e1e] rounded-lg overflow-hidden">
                                    {/* 分组标题行 */}
                                    <div
                                        className="flex items-center justify-between px-4 py-3 bg-[#1e1e1e] cursor-pointer hover:bg-[#2a2a2a] transition-colors"
                                        onClick={() => toggleExpand(group.linkId)}
                                    >
                                        <div className="flex items-center gap-3">
                                            <button className="p-1 hover:bg-[#363636] rounded">
                                                {expandedLinks.has(group.linkId) ? (
                                                    <ChevronDown className="w-4 h-4 text-[#8e8e8e]" />
                                                ) : (
                                                    <ChevronRight className="w-4 h-4 text-[#8e8e8e]" />
                                                )}
                                            </button>
                                            <span className="font-medium text-white">
                                                {group.linkName}
                                            </span>
                                            {group.shopName && (
                                                <span className="text-[#8e8e8e] text-sm">
                                                    {group.shopName}
                                                </span>
                                            )}
                                            <PlatformItemInfo
                                                itemId={group.platformItemId}
                                                url={group.platformUrl}
                                                canViewId={linkFp.canView('platformItemId')}
                                                canViewUrl={linkFp.canView('platformUrl')}
                                            />
                                        </div>
                                        <div className="flex items-center gap-4 text-sm">
                                            <span className="text-[#8e8e8e]">
                                                SKU: <span className="text-white font-medium">{group.stats.total}</span>
                                            </span>
                                            {group.stats.enabled > 0 && (
                                                <span className="text-green-500">
                                                    在售: {group.stats.enabled}
                                                </span>
                                            )}
                                            {group.stats.disabled > 0 && (
                                                <span className="text-gray-500">
                                                    停用: {group.stats.disabled}
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    {/* 展开的SKU列表 */}
                                    {expandedLinks.has(group.linkId) && (
                                        <DndContext
                                            sensors={sensors}
                                            collisionDetection={closestCenter}
                                            onDragEnd={(event) =>
                                                handleSkuDragEnd(group, event)}
                                        >
                                            <SortableContext
                                                items={group.skus.map((s) => s.id)}
                                                strategy={verticalListSortingStrategy}
                                            >
                                                <Table>
                                                    <TableHeader>
                                                        <TableRow className="hover:bg-transparent border-[#1e1e1e]">
                                                            <TableHead className="text-[#8e8e8e] w-10">拖拽</TableHead>
                                                            {fp.canView('name') && (
                                                                <TableHead className="text-[#8e8e8e]">SKU名称</TableHead>
                                                            )}
                                                            {fp.canView('type') && (
                                                                <TableHead className="text-[#8e8e8e]">类型</TableHead>
                                                            )}
                                                            {fp.canView('weight') && (
                                                                <TableHead className="text-[#8e8e8e] text-right">重量</TableHead>
                                                            )}
                                                            {fp.canView('finishedProducts') && (
                                                                <TableHead className="text-[#8e8e8e]">成品</TableHead>
                                                            )}
                                                            {fp.canView('productCost') && (
                                                                <TableHead className="text-[#8e8e8e] text-right">成品成本</TableHead>
                                                            )}
                                                            {fp.canView('expressCost') && (
                                                                <TableHead className="text-[#8e8e8e] text-right">快递费</TableHead>
                                                            )}
                                                            {fp.canView('defaultExpressCompanyId') && (
                                                                <TableHead className="text-[#8e8e8e]">快递公司</TableHead>
                                                            )}
                                                            {fp.canView('miscFee') && (
                                                                <TableHead className="text-[#8e8e8e] text-right">综合费用</TableHead>
                                                            )}
                                                            {fp.canView('comboPackageFee') && (
                                                                <TableHead className="text-[#8e8e8e] text-right">组合包装费</TableHead>
                                                            )}
                                                            {fp.canView('totalCost') && (
                                                                <TableHead className="text-[#8e8e8e] text-right">总成本</TableHead>
                                                            )}
                                                            {fp.canView('status') && (
                                                                <TableHead className="text-[#8e8e8e]">状态</TableHead>
                                                            )}
                                                            <TableHead className="text-[#8e8e8e] text-right">操作</TableHead>
                                                        </TableRow>
                                                    </TableHeader>
                                                    <TableBody>
                                                        {group.skus.map((sku) => (
                                                            <SortableRow key={sku.id} id={sku.id} disabled={!canDrag}>
                                                                {fp.canView('name') && (
                                                                <TableCell className="font-medium text-white">
                                                                    <PermissionGate
                                                                        permission="sku:update"
                                                                        fallback={<span>{sku.name ?? ''}</span>}
                                                                    >
                                                                        <EditableCell
                                                                            value={sku.name}
                                                                            onSave={(newValue) => handleUpdateName(sku.id, newValue)}
                                                                            placeholder="SKU名称"
                                                                            maxLength={100}
                                                                            disabled={!fp.canEdit('name')}
                                                                        />
                                                                    </PermissionGate>
                                                                </TableCell>
                                                                )}
                                                                {fp.canView('type') && (
                                                                <TableCell>
                                                                    <DictTag typeCode="sku_type" value={sku.type} />
                                                                </TableCell>
                                                                )}
                                                                {fp.canView('weight') && (
                                                                <TableCell className="text-right">
                                                                    <PermissionGate
                                                                        permission={fp.canEdit('weight') ? 'sku:update' : 'sku:__disabled__'}
                                                                        fallback={<span className="text-white">{sku.weight != null ? `${Number(sku.weight)}kg` : '-'}</span>}
                                                                    >
                                                                        <EditableCell
                                                                            value={sku.weight ?? ''}
                                                                            onSave={(v) => handleUpdateField(sku.id, 'weight', v)}
                                                                            type="number"
                                                                            label="重量"
                                                                            disabled={!fp.canEdit('weight')}
                                                                            className="text-right text-white"
                                                                        />
                                                                    </PermissionGate>
                                                                </TableCell>
                                                                )}
                                                                {fp.canView('finishedProducts') && (
                                                                <TableCell className="text-[#8e8e8e] max-w-[200px] truncate">
                                                                    {(sku.finishedProducts ?? []).map((fp) =>
                                                                        `${fp.finishedProduct?.name ?? ''}×${fp.quantity}`
                                                                    ).join('、') || '-'}
                                                                </TableCell>
                                                                )}
                                                                {fp.canView('productCost') && (
                                                                <TableCell className="text-white text-right">
                                                                    {fmt(sku.productCost)}
                                                                </TableCell>
                                                                )}
                                                                {fp.canView('expressCost') && (
                                                                <TableCell className="text-white text-right">
                                                                    {fmt(sku.expressCost)}
                                                                </TableCell>
                                                                )}
                                                                {fp.canView('defaultExpressCompanyId') && (
                                                                <TableCell className="text-[#8e8e8e]">
                                                                    {sku.expressCompany?.name || '-'}
                                                                </TableCell>
                                                                )}
                                                                {fp.canView('miscFee') && (
                                                                <TableCell className="text-right">
                                                                    <PermissionGate
                                                                        permission={fp.canEdit('miscFee') ? 'sku:update' : 'sku:__disabled__'}
                                                                        fallback={<span className="text-white">{fmt(sku.miscFee)}</span>}
                                                                    >
                                                                        <EditableCell
                                                                            value={sku.miscFee ?? 0}
                                                                            onSave={(v) => handleUpdateField(sku.id, 'miscFee', v)}
                                                                            type="number"
                                                                            label="综合费用"
                                                                            disabled={!fp.canEdit('miscFee')}
                                                                            className="text-right text-white"
                                                                        />
                                                                    </PermissionGate>
                                                                </TableCell>
                                                                )}
                                                                {fp.canView('comboPackageFee') && (
                                                                <TableCell className="text-right">
                                                                    <PermissionGate
                                                                        permission={fp.canEdit('comboPackageFee') ? 'sku:update' : 'sku:__disabled__'}
                                                                        fallback={<span className="text-white">{fmt(sku.comboPackageFee)}</span>}
                                                                    >
                                                                        <EditableCell
                                                                            value={sku.comboPackageFee ?? 0}
                                                                            onSave={(v) => handleUpdateField(sku.id, 'comboPackageFee', v)}
                                                                            type="number"
                                                                            label="组合包装费"
                                                                            disabled={!fp.canEdit('comboPackageFee')}
                                                                            className="text-right text-white"
                                                                        />
                                                                    </PermissionGate>
                                                                </TableCell>
                                                                )}
                                                                {fp.canView('totalCost') && (
                                                                <TableCell className="text-[#409fff] font-medium text-right">
                                                                    {fmt(sku.totalCost)}
                                                                </TableCell>
                                                                )}
                                                                {fp.canView('status') && (
                                                                <TableCell>
                                                                    <PermissionGate
                                                                        permission={fp.canEdit('status') ? 'sku:update' : 'sku:__disabled__'}
                                                                        fallback={<DictTag typeCode="sku_status" value={sku.status} />}
                                                                    >
                                                                        <EditableSwitchCell
                                                                            checked={sku.status === 'ENABLED'}
                                                                            onSave={(checked) => handleUpdateField(sku.id, 'status', checked ? 'ENABLED' : 'DISABLED')}
                                                                            activeLabel="启用"
                                                                            inactiveLabel="关闭"
                                                                        />
                                                                    </PermissionGate>
                                                                </TableCell>
                                                                )}
                                                                <TableCell className="text-right">
                                                                    <div className="flex justify-end gap-1">
                                                                        <PermissionGate permission="sku:composition">
                                                                            <Button
                                                                                variant="ghost"
                                                                                size="icon"
                                                                                onClick={(e) => {
                                                                                    e.stopPropagation();
                                                                                    setSelectedSkuId(sku.id);
                                                                                    setCompositionOpen(true);
                                                                                }}
                                                                                className="h-8 w-8 text-[#8e8e8e] hover:text-[#409fff] hover:bg-[#409fff]/10 cursor-pointer"
                                                                                title="SKU成本组成"
                                                                            >
                                                                                <Layers className="w-4 h-4" />
                                                                            </Button>
                                                                        </PermissionGate>
                                                                        <Button
                                                                            variant="ghost"
                                                                            size="icon"
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                handleRecalculate(sku);
                                                                            }}
                                                                            disabled={recalculating === sku.id || !fp.canEdit('totalCost')}
                                                                            className="h-8 w-8 text-[#8e8e8e] hover:text-[#409fff] hover:bg-[#409fff]/10"
                                                                            title={fp.canEdit('totalCost') ? '重算成本' : '无「总成本」编辑权限，无法重算'}
                                                                        >
                                                                            <RefreshCw className={`w-4 h-4 ${recalculating === sku.id ? 'animate-spin' : ''}`} />
                                                                        </Button>
                                                                <PermissionGate permission="sku:update">
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="icon"
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            handleEdit(sku);
                                                                        }}
                                                                        className="h-8 w-8 text-[#8e8e8e] hover:text-white hover:bg-[#363636]"
                                                                    >
                                                                        <Edit className="w-4 h-4" />
                                                                    </Button>
                                                                </PermissionGate>
                                                                <PermissionGate permission="sku:delete">
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="icon"
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            handleDelete(sku);
                                                                        }}
                                                                        className="h-8 w-8 text-[#8e8e8e] hover:text-red-400 hover:bg-red-500/10"
                                                                    >
                                                                        <Trash2 className="w-4 h-4" />
                                                                    </Button>
                                                                </PermissionGate>
                                                            </div>
                                                        </TableCell>
                                                            </SortableRow>
                                                        ))}
                                                    </TableBody>
                                                </Table>
                                            </SortableContext>
                                        </DndContext>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}

                    {/* 保存排序中提示 */}
                    {sorting && (
                        <div className="text-sm text-[#8e8e8e] mt-2">
                            保存排序中...
                        </div>
                    )}

                    {/* 分页 */}
                    {!loading && skuGroups.length > 0 && (
                        <div className="flex items-center justify-between mt-4 pt-4 border-t border-[#1e1e1e]">
                            <div className="text-sm text-[#8e8e8e]">
                                共 {total} 条记录，第 {page} / {totalPages} 页
                            </div>
                            <div className="flex gap-2">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setPage(page - 1)}
                                    disabled={page <= 1}
                                    className="border-[#1e1e1e] bg-[#2e2e2e] text-white hover:bg-[#363636] disabled:opacity-50"
                                >
                                    上一页
                                </Button>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setPage(page + 1)}
                                    disabled={page >= totalPages}
                                    className="border-[#1e1e1e] bg-[#2e2e2e] text-white hover:bg-[#363636] disabled:opacity-50"
                                >
                                    下一页
                                </Button>
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>

            <Dialog
                open={dialogOpen}
                onOpenChange={setDialogOpen}
            >
                <DialogContent className="bg-[#262626] border-[#1e1e1e] text-white sm:max-w-5xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>
                            {editingSku ? '编辑SKU' : '新增SKU'}
                        </DialogTitle>
                    </DialogHeader>
                    <SkuForm
                        sku={editingSku}
                        onSuccess={handleSuccess}
                        onCancel={() => setDialogOpen(false)}
                    />
                </DialogContent>
            </Dialog>

            <SkuCompositionDialog
                open={compositionOpen}
                onOpenChange={(open) => {
                    setCompositionOpen(open);
                    if (!open) setSelectedSkuId(null);
                }}
                skuId={selectedSkuId}
                onRecalculated={() => loadSkus()}
            />
        </div>
    );
}
