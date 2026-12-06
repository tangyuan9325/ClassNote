import React from 'react';
import { subscribe, getState } from './store.js';

// 细粒度订阅：返回一个会记录「本次渲染读了哪些顶层字段」的代理。
//
// 状态是不可变更新的（每次 set 都换新的顶层对象），所以只要被读过的字段引用没变，
// 这个组件就不可能渲染出不同的结果，直接跳过重渲染。这样 SSE 推来的转写、状态
// 轮询之类的变化只会惊动真正读这些字段的组件，设置面板、侧栏、检查器不会被带着
// 一起重算——这是保持动画流畅的关键：主线程不再为无关的树做协调。
export function useStore(selector) {
  const [, force] = React.useReducer((c) => c + 1, 0);
  // 每次渲染重置：只统计这一次真正读到的键。
  const box = React.useRef(null);
  box.current = { keys: new Set(), vals: Object.create(null) };

  const track = React.useCallback((cur) => {
    const { keys, vals } = box.current;
    for (const k of keys) {
      if (!Object.is(cur[k], vals[k])) { force(); return; }
    }
  }, []);

  React.useEffect(() => {
    const off = subscribe(() => track(getState()));
    // 订阅前可能已经错过一次变更（渲染与 effect 之间），补一次检查。
    track(getState());
    return off;
  }, [track]);

  const snap = getState();
  const proxy = new Proxy(snap, {
    get(target, key, recv) {
      if (typeof key === 'string') {
        box.current.keys.add(key);
        box.current.vals[key] = target[key];
      }
      return Reflect.get(target, key, recv);
    },
    has(target, key) {
      if (typeof key === 'string') {
        box.current.keys.add(key);
        box.current.vals[key] = target[key];
      }
      return key in target;
    },
  });

  return selector ? selector(proxy) : proxy;
}

// 显式选择器版本：只读一个切片时更直观，比较方式可自定义。
export function useSel(selector, isEqual = Object.is) {
  const value = selector(getState());
  const [, force] = React.useReducer((c) => c + 1, 0);
  const ref = React.useRef(value);
  ref.current = value;

  React.useEffect(() => subscribe(() => {
    const next = selector(getState());
    if (!isEqual(ref.current, next)) force();
  }), [selector, isEqual]);

  return value;
}
