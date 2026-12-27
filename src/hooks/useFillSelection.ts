import { useEffect, useRef, useState, type RefObject } from 'react';

/**
 * 复制填充模式下的「拖动框选矩形」手势（同时支持触屏与鼠标）。
 *
 * - 在格子上按住并拖动超过阈值后进入框选：起点格到当前格形成一个矩形范围；
 * - 未进入强替换时松开：只填空格，保留已有班次；
 * - 矩形范围保持不变并停住约 0.75 秒后进入「强替换模式」（轻微震动提示）：
 *   松手后不仅填空格，还会覆盖范围内已有班次；
 * - 轻点（未拖动）不在这里处理，交给格子的 click 完成单格粘贴；
 * - 拖动到滚动区域边缘会自动滚动排班表，方便框选屏幕外的行。
 */

export interface FillRectRange {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface FillSelectionState {
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
  /** 是否已进入「强替换模式」 */
  strong: boolean;
  /** 最近一次行列变化时的指针位置，用于显示跟随的提示气泡 */
  pointerX: number;
  pointerY: number;
}

interface UseFillSelectionOptions {
  /** 是否允许框选（复制填充模式且已选好模板） */
  enabled: boolean;
  /** 排班表滚动容器：监听 pointerdown，并在拖动到边缘时自动滚动 */
  scrollRef: RefObject<HTMLDivElement | null>;
  /** 从 pointer 命中的元素解析出格子行列（0 开始）；不是格子返回 null */
  resolveCell: (element: Element | null) => { row: number; col: number } | null;
  /** 框选松手回调（轻点不会触发）：range 已归一化，strong 表示是否强替换 */
  onApply: (range: FillRectRange, strong: boolean) => void;
}

/** 超过这个移动距离才算拖动框选（否则是轻点粘贴） */
const DRAG_START = 8;
/** 框选范围保持不变多久后进入强替换模式（毫秒） */
const STRONG_HOLD_MS = 750;
/** 拖到滚动容器边缘多少像素内开始自动滚动 */
const AUTO_SCROLL_MARGIN = 30;
const AUTO_SCROLL_MAX_SPEED = 12;

function edgeSpeed(distanceToEdge: number): number {
  const ratio = 1 - Math.max(0, Math.min(AUTO_SCROLL_MARGIN, distanceToEdge)) / AUTO_SCROLL_MARGIN;
  return Math.round(ratio * AUTO_SCROLL_MAX_SPEED);
}

interface ActiveGesture {
  pointerId: number;
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  moved: boolean;
  strong: boolean;
  timer: number | null;
  raf: number;
}

export function useFillSelection(options: UseFillSelectionOptions): FillSelectionState | null {
  // 每次渲染都取最新的 enabled / resolveCell / onApply，监听只绑定一次
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const [selection, setSelection] = useState<FillSelectionState | null>(null);
  const gestureRef = useRef<ActiveGesture | null>(null);
  const cancelRef = useRef<() => void>(() => {});

  useEffect(() => {
    const scroller = options.scrollRef.current;
    if (!scroller) return;
    const container: HTMLDivElement = scroller;

    function publish(gesture: ActiveGesture) {
      setSelection({
        startRow: gesture.startRow,
        startCol: gesture.startCol,
        endRow: gesture.endRow,
        endCol: gesture.endCol,
        strong: gesture.strong,
        pointerX: gesture.x,
        pointerY: gesture.y,
      });
    }

    function clearTimer(gesture: ActiveGesture) {
      if (gesture.timer !== null) {
        window.clearTimeout(gesture.timer);
        gesture.timer = null;
      }
    }

    function stopAutoScroll(gesture: ActiveGesture) {
      if (gesture.raf) {
        cancelAnimationFrame(gesture.raf);
        gesture.raf = 0;
      }
    }

    function armStrongTimer(gesture: ActiveGesture) {
      clearTimer(gesture);
      gesture.timer = window.setTimeout(() => {
        gesture.timer = null;
        if (gestureRef.current !== gesture || !gesture.moved) return;
        gesture.strong = true;
        try {
          navigator.vibrate?.(16);
        } catch {
          // 部分浏览器不支持震动，忽略即可
        }
        publish(gesture);
      }, STRONG_HOLD_MS);
    }

    function normalize(gesture: ActiveGesture): FillRectRange {
      return {
        top: Math.min(gesture.startRow, gesture.endRow),
        bottom: Math.max(gesture.startRow, gesture.endRow),
        left: Math.min(gesture.startCol, gesture.endCol),
        right: Math.max(gesture.startCol, gesture.endCol),
      };
    }

    /** 根据当前指针位置更新框选终点；只有行列变化时才重置强替换计时 */
    function updateEndFromPoint(gesture: ActiveGesture) {
      const element = document.elementFromPoint(gesture.x, gesture.y);
      const position = optionsRef.current.resolveCell(element);
      if (!position) return;
      if (position.row === gesture.endRow && position.col === gesture.endCol) return;
      gesture.endRow = position.row;
      gesture.endCol = position.col;
      gesture.strong = false; // 范围变了，需要重新停住才能进入强替换
      publish(gesture);
      armStrongTimer(gesture);
    }

    function autoScrollTick() {
      const gesture = gestureRef.current;
      if (!gesture || !gesture.moved) return;
      const rect = container.getBoundingClientRect();
      const { x, y } = gesture;
      const dx =
        (x < rect.left + AUTO_SCROLL_MARGIN ? -edgeSpeed(x - rect.left) : 0) +
        (x > rect.right - AUTO_SCROLL_MARGIN ? edgeSpeed(rect.right - x) : 0);
      const dy =
        (y < rect.top + AUTO_SCROLL_MARGIN ? -edgeSpeed(y - rect.top) : 0) +
        (y > rect.bottom - AUTO_SCROLL_MARGIN ? edgeSpeed(rect.bottom - y) : 0);
      if (dx !== 0 || dy !== 0) {
        const beforeLeft = container.scrollLeft;
        const beforeTop = container.scrollTop;
        container.scrollBy(dx, dy);
        if (container.scrollLeft !== beforeLeft || container.scrollTop !== beforeTop) {
          updateEndFromPoint(gesture);
        }
      }
      gesture.raf = requestAnimationFrame(autoScrollTick);
    }

    function removeWindowListeners() {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
    }

    function cancelGesture() {
      const gesture = gestureRef.current;
      if (!gesture) return;
      clearTimer(gesture);
      stopAutoScroll(gesture);
      removeWindowListeners();
      gestureRef.current = null;
      setSelection(null);
    }

    function finishGesture(): ActiveGesture | null {
      const gesture = gestureRef.current;
      if (!gesture) return null;
      clearTimer(gesture);
      stopAutoScroll(gesture);
      removeWindowListeners();
      gestureRef.current = null;
      setSelection(null);
      return gesture;
    }

    function onPointerDown(event: PointerEvent) {
      if (!optionsRef.current.enabled) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      // 已有手指在框选时不响应第二根手指
      if (gestureRef.current) return;

      const target = event.target instanceof Element ? event.target : null;
      const cell = target?.closest('[data-drop-cell-position]');
      if (!cell) return;
      const position = optionsRef.current.resolveCell(cell);
      if (!position) return;

      const gesture: ActiveGesture = {
        pointerId: event.pointerId,
        startRow: position.row,
        startCol: position.col,
        endRow: position.row,
        endCol: position.col,
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
        moved: false,
        strong: false,
        timer: null,
        raf: 0,
      };
      gestureRef.current = gesture;
      window.addEventListener('pointermove', onPointerMove, { passive: false });
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerCancel);
    }

    function onPointerMove(event: PointerEvent) {
      const gesture = gestureRef.current;
      if (!gesture || event.pointerId !== gesture.pointerId) return;
      gesture.x = event.clientX;
      gesture.y = event.clientY;

      if (!gesture.moved) {
        if (Math.hypot(gesture.x - gesture.startX, gesture.y - gesture.startY) < DRAG_START) {
          return;
        }
        gesture.moved = true;
        if (event.cancelable) event.preventDefault();
        updateEndFromPoint(gesture);
        publish(gesture);
        armStrongTimer(gesture);
        gesture.raf = requestAnimationFrame(autoScrollTick);
        return;
      }

      if (event.cancelable) event.preventDefault();
      updateEndFromPoint(gesture);
    }

    function onPointerUp(event: PointerEvent) {
      const gesture = gestureRef.current;
      if (!gesture || event.pointerId !== gesture.pointerId) return;
      if (!gesture.moved) {
        // 轻点：不在这里处理，交给格子的 click 完成单格粘贴
        finishGesture();
        return;
      }
      gesture.x = event.clientX;
      gesture.y = event.clientY;
      updateEndFromPoint(gesture);
      const strong = gesture.strong;
      const range = normalize(gesture);
      finishGesture();
      optionsRef.current.onApply(range, strong);
    }

    function onPointerCancel(event: PointerEvent) {
      const gesture = gestureRef.current;
      if (!gesture || event.pointerId !== gesture.pointerId) return;
      cancelGesture();
    }

    container.addEventListener('pointerdown', onPointerDown);
    cancelRef.current = cancelGesture;

    return () => {
      container.removeEventListener('pointerdown', onPointerDown);
      cancelGesture();
    };
    // 只在挂载 / 卸载时绑定一次；enabled、resolveCell、onApply 均通过 optionsRef 读取最新值
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 退出填充模式或清空模板时，取消正在进行的框选
  useEffect(() => {
    if (!options.enabled) cancelRef.current();
  }, [options.enabled]);

  return selection;
}
