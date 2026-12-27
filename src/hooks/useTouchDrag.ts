import { useEffect, useRef } from 'react';
import type { DragPayload, EmploymentType } from '../types';

/**
 * 平板 / 触屏上的拖拽实现（无需长按）。
 *
 * 桌面端继续使用浏览器原生 HTML5 拖拽（鼠标操作完全不变）；
 * 触屏端用 Touch Events 实现两套手势：
 * - `free`（员工卡右侧 ≡ 手柄）：按住移动即拖，任意方向；
 * - `axis`（员工卡空白处、排班卡片）：横向一拖立即进入拖拽（之后可移向任意方向）；
 *   上下滑动则交还给页面滚动，所以名单和排班表仍然可以正常上下滑。
 *
 * 进入拖拽后阻止页面滚动，跟随手指显示浮层，并按 elementFromPoint 实时找落点；
 * 拖动过程中不会触发点击（星标 / 删除 / 打开时间弹窗）。
 */

export type TouchDropHit =
  | { kind: 'pool'; poolType: EmploymentType }
  | { kind: 'cell'; positionId: string; date: string }
  | { kind: 'leave'; date: string };

interface UseTouchDragOptions {
  /** 当前显示的周（周一 ISO 日期），用于构造班次来源 payload */
  weekKey: string;
  /** 拖拽开始 / 结束；payload 为 null 表示拖拽结束 */
  onChange: (payload: DragPayload | null) => void;
  /** 命中高亮：`cell|positionId|date` 或 `leave|date` */
  onDropTargetChange: (key: string | null) => void;
  onPoolDropTargetChange: (type: EmploymentType | null) => void;
  /** 跟随手指的小浮层里显示的文字 */
  describe: (payload: DragPayload) => { title: string; meta?: string };
  /** 松手时落在有效目标上 */
  onDrop: (payload: DragPayload, hit: TouchDropHit) => void;
}

/** 手柄直接拖动时的启动距离（px） */
const HANDLE_START_DISTANCE = 4;
/** 卡片横向拖动启动距离（px） */
const AXIS_DRAG_START = 6;
/** 卡片上下滑动的判定距离（px），超过后交还给页面滚动 */
const AXIS_SCROLL_START = 8;
/** 拖动到滚动容器边缘多少像素内开始自动滚动 */
const AUTO_SCROLL_MARGIN = 30;
const AUTO_SCROLL_MAX_SPEED = 12;

type TouchDragMode = 'axis' | 'free';

interface PendingGesture {
  identifier: number;
  payload: DragPayload;
  mode: TouchDragMode;
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean;
  ghost: HTMLDivElement | null;
  lastKey: string | null;
  lastPool: EmploymentType | null;
}

interface HitResult {
  hit: TouchDropHit;
  key: string | null;
  pool: EmploymentType | null;
}

/** 根据指针位置查找落点：员工表 / 请假格 / 排班格；无效或来源自身返回 null */
function resolveHit(x: number, y: number, payload: DragPayload): HitResult | null {
  const element = document.elementFromPoint(x, y);
  if (!element) return null;

  const poolElement = element.closest<HTMLElement>('[data-drop-pool]');
  if (poolElement) {
    const poolType = poolElement.dataset.dropPool as EmploymentType | undefined;
    if (!poolType) return null;
    // 只有跨表才允许转换用工类型
    if (payload.kind === 'pool' && payload.fromType !== poolType) {
      return { hit: { kind: 'pool', poolType }, key: null, pool: poolType };
    }
    return null;
  }

  const leaveElement = element.closest<HTMLElement>('[data-drop-leave]');
  if (leaveElement && payload.kind === 'pool') {
    const date = leaveElement.dataset.dropLeave;
    if (!date) return null;
    return { hit: { kind: 'leave', date }, key: `leave|${date}`, pool: null };
  }

  const cellElement = element.closest<HTMLElement>('[data-drop-cell-position]');
  if (cellElement) {
    const positionId = cellElement.dataset.dropCellPosition;
    const date = cellElement.dataset.dropCellDate;
    if (!positionId || !date) return null;
    // 拖回原来的格子不算有效落点
    if (
      payload.kind === 'cell' &&
      payload.fromPositionId === positionId &&
      payload.fromDate === date
    ) {
      return null;
    }
    return { hit: { kind: 'cell', positionId, date }, key: `cell|${positionId}|${date}`, pool: null };
  }

  return null;
}

/** 取某个滚动容器在边缘附近的自动滚动速度 */
function edgeSpeed(distanceToEdge: number): number {
  const ratio = 1 - Math.max(0, Math.min(AUTO_SCROLL_MARGIN, distanceToEdge)) / AUTO_SCROLL_MARGIN;
  return Math.round(ratio * AUTO_SCROLL_MAX_SPEED);
}

function findTouch(list: TouchList, identifier: number): Touch | null {
  for (let index = 0; index < list.length; index += 1) {
    if (list[index].identifier === identifier) return list[index];
  }
  return null;
}

export function useTouchDrag(options: UseTouchDragOptions): void {
  // 每次渲染都取最新的回调与周信息，事件监听只绑定一次
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    let pending: PendingGesture | null = null;
    let rafId = 0;

    function stopAutoScroll() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    function removeGhost(gesture: PendingGesture) {
      gesture.ghost?.remove();
      gesture.ghost = null;
    }

    function setHighlight(gesture: PendingGesture, key: string | null, pool: EmploymentType | null) {
      const opts = optionsRef.current;
      if (gesture.lastKey !== key) {
        gesture.lastKey = key;
        opts.onDropTargetChange(key);
      }
      if (gesture.lastPool !== pool) {
        gesture.lastPool = pool;
        opts.onPoolDropTargetChange(pool);
      }
    }

    function moveGhost(gesture: PendingGesture) {
      if (!gesture.ghost) return;
      gesture.ghost.style.transform = `translate3d(${Math.round(gesture.x)}px, ${Math.round(
        gesture.y,
      )}px, 0) translate(-50%, calc(-100% - 18px))`;
    }

    function updateHighlight(gesture: PendingGesture): HitResult | null {
      const result = resolveHit(gesture.x, gesture.y, gesture.payload);
      setHighlight(gesture, result?.key ?? null, result?.pool ?? null);
      return result;
    }

    function autoScrollTick() {
      rafId = 0;
      const gesture = pending;
      if (!gesture?.active) return;

      let moved = false;
      const { x, y } = gesture;
      const scroller = document.querySelector<HTMLElement>('.schedule-scroll');

      if (scroller) {
        const rect = scroller.getBoundingClientRect();
        const within =
          x >= rect.left - AUTO_SCROLL_MARGIN &&
          x <= rect.right + AUTO_SCROLL_MARGIN &&
          y >= rect.top - AUTO_SCROLL_MARGIN &&
          y <= rect.bottom + AUTO_SCROLL_MARGIN;
        if (within) {
          const dx =
            (x < rect.left + AUTO_SCROLL_MARGIN ? -edgeSpeed(x - rect.left) : 0) +
            (x > rect.right - AUTO_SCROLL_MARGIN ? edgeSpeed(rect.right - x) : 0);
          const dy =
            (y < rect.top + AUTO_SCROLL_MARGIN ? -edgeSpeed(y - rect.top) : 0) +
            (y > rect.bottom - AUTO_SCROLL_MARGIN ? edgeSpeed(rect.bottom - y) : 0);
          if (dx !== 0 || dy !== 0) {
            const beforeLeft = scroller.scrollLeft;
            const beforeTop = scroller.scrollTop;
            scroller.scrollBy(dx, dy);
            if (scroller.scrollLeft !== beforeLeft || scroller.scrollTop !== beforeTop) moved = true;
          }
        }
      }

      // 窄屏（上下堆叠布局）时整页可滚动：手指靠近视口上下边缘时滚动页面
      const doc = document.documentElement;
      const pageScrollable = doc.scrollHeight > window.innerHeight + 8;
      if (pageScrollable) {
        const overScroller = scroller
          ? (() => {
              const rect = scroller.getBoundingClientRect();
              return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
            })()
          : false;
        if (!overScroller) {
          const edge = 56;
          let dy = 0;
          if (y < edge) dy = -edgeSpeed(y);
          else if (y > window.innerHeight - edge) dy = edgeSpeed(window.innerHeight - y);
          if (dy !== 0) {
            const before = window.scrollY;
            window.scrollBy(0, dy);
            if (window.scrollY !== before) moved = true;
          }
        }
      }

      if (moved) updateHighlight(gesture);
      if (pending?.active) rafId = requestAnimationFrame(autoScrollTick);
    }

    function createGhost(gesture: PendingGesture) {
      const info = optionsRef.current.describe(gesture.payload);
      const ghost = document.createElement('div');
      ghost.className = 'drag-ghost';
      ghost.setAttribute('aria-hidden', 'true');
      const title = document.createElement('strong');
      title.className = 'drag-ghost__title';
      title.textContent = info.title;
      ghost.appendChild(title);
      if (info.meta) {
        const meta = document.createElement('span');
        meta.className = 'drag-ghost__meta';
        meta.textContent = info.meta;
        ghost.appendChild(meta);
      }
      document.body.appendChild(ghost);
      gesture.ghost = ghost;
      moveGhost(gesture);
    }

    function activate(gesture: PendingGesture) {
      if (gesture.active) return;
      gesture.active = true;
      optionsRef.current.onChange(gesture.payload);
      createGhost(gesture);
      try {
        navigator.vibrate?.(10);
      } catch {
        // 部分浏览器不支持震动，忽略即可
      }
      updateHighlight(gesture);
      rafId = requestAnimationFrame(autoScrollTick);
    }

    /** 结束或取消当前手势；active 的手势需要通知上层清理拖拽状态 */
    function cleanup(gesture: PendingGesture) {
      stopAutoScroll();
      removeGhost(gesture);
      if (pending === gesture) pending = null;
      if (gesture.active) {
        setHighlight(gesture, null, null);
        optionsRef.current.onChange(null);
      }
    }

    function onTouchStart(event: TouchEvent) {
      if (pending) cleanup(pending);
      // 多指触摸（缩放等）不启动拖拽
      if (event.touches.length !== 1) return;

      const target = event.target;
      if (!(target instanceof Element)) return;
      const source = target.closest<HTMLElement>('[data-touch-drag]');
      if (!source) return;
      // 星标、删除、编辑等按钮上的触摸不触发拖拽，保证按钮点击灵敏
      if (target.closest('button')) return;

      const kind = source.dataset.touchDrag;
      const employeeId = source.dataset.employeeId;
      if (!employeeId) return;

      let payload: DragPayload;
      if (kind === 'pool') {
        const fromType = source.dataset.fromType as EmploymentType | undefined;
        if (!fromType) return;
        payload = { kind: 'pool', employeeId, fromType };
      } else if (kind === 'cell') {
        const fromPositionId = source.dataset.positionId;
        const fromDate = source.dataset.date;
        if (!fromPositionId || !fromDate) return;
        payload = {
          kind: 'cell',
          employeeId,
          fromPositionId,
          fromDate,
          weekKey: optionsRef.current.weekKey,
        };
      } else {
        return;
      }

      const touch = event.touches[0];
      pending = {
        identifier: touch.identifier,
        payload,
        mode: source.dataset.touchMode === 'axis' ? 'axis' : 'free',
        startX: touch.clientX,
        startY: touch.clientY,
        x: touch.clientX,
        y: touch.clientY,
        active: false,
        ghost: null,
        lastKey: null,
        lastPool: null,
      };
    }

    function onTouchMove(event: TouchEvent) {
      const gesture = pending;
      if (!gesture) return;
      if (event.touches.length !== 1) {
        cleanup(gesture);
        return;
      }
      const touch = findTouch(event.touches, gesture.identifier);
      if (!touch) return;
      const x = touch.clientX;
      const y = touch.clientY;

      if (!gesture.active) {
        const dx = x - gesture.startX;
        const dy = y - gesture.startY;
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);

        if (gesture.mode === 'axis') {
          // 先判断是不是上下滑动：是的话交给页面滚动，不启动拖拽
          if (absY >= AXIS_SCROLL_START && absY > absX) {
            cleanup(gesture);
            return;
          }
          // 横向移动达到阈值才进入拖拽（进入后可移向任意方向）
          if (absX < AXIS_DRAG_START || absX < absY) return;
        } else if (Math.hypot(dx, dy) < HANDLE_START_DISTANCE) {
          return;
        }
        gesture.x = x;
        gesture.y = y;
        activate(gesture);
      } else {
        gesture.x = x;
        gesture.y = y;
      }

      // 拖拽中阻止页面跟着滚动；必须在非 passive 的 touchmove 监听里调用
      if (event.cancelable) event.preventDefault();
      moveGhost(gesture);
      updateHighlight(gesture);
    }

    function onTouchEnd(event: TouchEvent) {
      const gesture = pending;
      if (!gesture) return;
      const touch = findTouch(event.changedTouches, gesture.identifier);
      if (!touch) return;

      if (!gesture.active) {
        cleanup(gesture);
        return;
      }

      // 阻止拖拽结束后浏览器补发 click（否则会误打开时间弹窗 / 星标）
      if (event.cancelable) event.preventDefault();
      gesture.x = touch.clientX;
      gesture.y = touch.clientY;
      const result = resolveHit(gesture.x, gesture.y, gesture.payload);
      cleanup(gesture);
      if (result) optionsRef.current.onDrop(gesture.payload, result.hit);
    }

    function onTouchCancel(event: TouchEvent) {
      const gesture = pending;
      if (!gesture) return;
      if (!findTouch(event.changedTouches, gesture.identifier)) return;
      cleanup(gesture);
    }

    function onContextMenu(event: MouseEvent) {
      // 拖拽期间不弹出系统右键 / 文字菜单
      if (pending?.active) event.preventDefault();
    }

    document.addEventListener('touchstart', onTouchStart, { passive: true });
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('touchend', onTouchEnd, { passive: false });
    document.addEventListener('touchcancel', onTouchCancel, { passive: false });
    document.addEventListener('contextmenu', onContextMenu);

    return () => {
      if (pending) cleanup(pending);
      document.removeEventListener('touchstart', onTouchStart);
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('touchend', onTouchEnd);
      document.removeEventListener('touchcancel', onTouchCancel);
      document.removeEventListener('contextmenu', onContextMenu);
    };
  }, []);
}
