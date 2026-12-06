import { useSyncExternalStore } from 'react';
import { subscribe, getState } from './store.js';

// 全量订阅：状态对象每次变更都会换新引用，组件跟着重渲染。
export const useStore = () => useSyncExternalStore(subscribe, getState);
