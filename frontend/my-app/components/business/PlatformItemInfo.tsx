'use client';

/**
 * 链接「平台商品ID + 一键复制 + 查看商品」展示
 * 用于链接管理 / SKU 管理列表的链接分组标题行。
 *
 * - 显示「平台商品ID：<ID>」+ 复制图标按钮（复制成功图标变对勾并 toast 提示）
 * - 显示「查看商品」按钮，新标签页打开平台商品链接（仅 http/https）
 * - 交互元素阻止冒泡，避免触发行/分组的展开收起
 * - 可见性由调用方传入（字段权限：product-link 的 platformItemId / platformUrl）
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';

interface PlatformItemInfoProps {
  itemId?: string | null;
  url?: string | null;
  canViewId?: boolean;
  canViewUrl?: boolean;
  /** 是否阻止点击事件冒泡（宿主行有点击折叠行为时需要） */
  stopPropagation?: boolean;
}

/** 仅允许 http/https 链接，其它（如 javascript:）一律视为无效 */
function safeHttpUrl(url?: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.trim());
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export function PlatformItemInfo({
  itemId,
  url,
  canViewId = true,
  canViewUrl = true,
  stopPropagation = true,
}: PlatformItemInfoProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const stop = useCallback(
    (e: React.MouseEvent) => {
      if (stopPropagation) e.stopPropagation();
    },
    [stopPropagation],
  );

  const handleCopy = useCallback(
    async (e: React.MouseEvent) => {
      stop(e);
      const value = (itemId || '').trim();
      if (!value) return;
      let ok = false;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(value);
          ok = true;
        }
      } catch {
        ok = false;
      }
      if (!ok) {
        // 非安全上下文兜底
        try {
          const ta = document.createElement('textarea');
          ta.value = value;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          ok = document.execCommand('copy');
          document.body.removeChild(ta);
        } catch {
          ok = false;
        }
      }
      if (ok) {
        setCopied(true);
        toast.success('已复制平台商品ID');
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => setCopied(false), 1500);
      } else {
        toast.error('复制失败，请手动复制');
      }
    },
    [itemId, stop],
  );

  if (!canViewId && !canViewUrl) return null;

  const idText = (itemId || '').trim();
  const safeUrl = canViewUrl ? safeHttpUrl(url) : null;

  return (
    <span className="inline-flex items-center gap-2 shrink-0 text-xs">
      {canViewId && (
        <span className="inline-flex items-center gap-1 text-muted-foreground whitespace-nowrap">
          <span>平台商品ID：</span>
          <span className="text-foreground font-medium">{idText || '-'}</span>
          {idText && (
            <button
              type="button"
              onClick={handleCopy}
              title="复制平台商品ID"
              aria-label="复制平台商品ID"
              className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer transition-colors duration-200 active:scale-[0.98]"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-green-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </span>
      )}
      {canViewUrl && safeUrl && (
        <a
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={stop}
          title="在新标签页打开平台商品链接"
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-border text-primary hover:bg-primary/10 cursor-pointer transition-colors duration-200 active:scale-[0.98] whitespace-nowrap"
        >
          查看商品
          <ExternalLink className="w-3 h-3" />
        </a>
      )}
    </span>
  );
}
