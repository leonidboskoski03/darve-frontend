import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useAccountSync } from './use-account-sync';
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
it('stops as soon as a canonical read synchronizes', async () => {
  vi.useFakeTimers();
  const refresh = vi.fn().mockResolvedValue(undefined);
  const { rerender } = renderHook(({ pending }) => useAccountSync(pending, refresh), {
    initialProps: { pending: true },
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
  expect(refresh).toHaveBeenCalledTimes(1);
  rerender({ pending: false });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60000);
  });
  expect(refresh).toHaveBeenCalledTimes(1);
});
it('bounds pending refreshes to 30 seconds and cancels on unmount', async () => {
  vi.useFakeTimers();
  const refresh = vi.fn().mockResolvedValue(undefined);
  const { result, unmount } = renderHook(() => useAccountSync(true, refresh));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(30000);
  });
  expect(refresh).toHaveBeenCalledTimes(5);
  expect(result.current).toBe(true);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60000);
  });
  expect(refresh).toHaveBeenCalledTimes(5);
  unmount();
  const mounted = renderHook(() => useAccountSync(true, refresh));
  mounted.unmount();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60000);
  });
  expect(refresh).toHaveBeenCalledTimes(5);
});
