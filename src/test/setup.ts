/**
 * 모든 테스트 공통 준비. 서버 테스트(node)에서는 아무 일도 하지 않고,
 * 화면 테스트(jsdom)에서만 화면 비교 도구와 jsdom 에 없는 브라우저 기능을 채운다
 */
import {afterEach} from 'vitest';

if (typeof window !== 'undefined') {
  await import('@testing-library/jest-dom/vitest');
  const {cleanup} = await import('@testing-library/react');
  const {modalsStore} = await import('@nemo0824/ui');
  // 테스트가 끝날 때마다 그려 둔 화면을 지운다 (다음 테스트에 남지 않게).
  // 모달은 화면 밖 전역 목록에 들어 있어서 따로 비운다 — 남아 있으면 다음 테스트 화면을 가린다
  afterEach(() => {
    cleanup();
    modalsStore.clear();
  });

  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  if (!('ResizeObserver' in window)) {
    Object.defineProperty(window, 'ResizeObserver', {writable: true, value: ResizeObserverStub});
  }
  if (!window.matchMedia) {
    // 화면 폭 판단(모바일 여부)·테마 감지가 쓴다 → 항상 "데스크톱·밝은 테마"로 답한다
    window.matchMedia = (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    });
  }
  // Radix(팝업·선택 상자)가 쓰는 포인터·스크롤 기능
  Element.prototype.scrollIntoView ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
}
