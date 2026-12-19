import { describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';
import { NoCacheInterceptor } from './no-cache.interceptor';

describe('NoCacheInterceptor', () => {
  it('sets Cache-Control: no-store and Pragma: no-cache headers', () => {
    const setHeader = vi.fn();
    const ctx = {
      switchToHttp: () => ({
        getResponse: () => ({ setHeader }),
      }),
    };
    const next = { handle: vi.fn().mockReturnValue(of({ ok: true })) };
    const interceptor = new NoCacheInterceptor();

    interceptor.intercept(ctx as never, next);

    expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(setHeader).toHaveBeenCalledWith('Pragma', 'no-cache');
    expect(next.handle).toHaveBeenCalled();
  });
});
